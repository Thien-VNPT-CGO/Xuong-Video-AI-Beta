import type { MuseAccount, ProxyNode } from '@prisma/client';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { AppError, badRequest, notFound } from '../../lib/http.js';
import { decryptSecret, encryptSecret } from '../../lib/crypto.js';
import { realtime } from '../../lib/realtime.js';
import { errorMessageFrom, museRequest } from './muse.http.js';

/**
 * Đăng nhập Muse AI bằng tài khoản thật:
 *  - PASSWORD: email + mật khẩu
 *  - OTP: email + mã OTP gửi về mail
 *  - SESSION: token/cookie dán sẵn
 *
 * Không có chế độ mô phỏng: thiếu endpoint Muse thì trả lỗi cấu hình rõ ràng.
 */

export type MuseAuthMode = 'PASSWORD' | 'OTP' | 'SESSION';

export interface MuseCredential {
  mode: MuseAuthMode;
  password?: string;
  token?: string;
}

export type MuseAccountWithProxy = MuseAccount & { proxy: ProxyNode | null };

const OTP_TTL_MS = 5 * 60 * 1000;
const SESSION_SAFETY_MS = 30 * 1000;

export function normalizeAuthMode(value: unknown): MuseAuthMode {
  const mode = String(value ?? '').toUpperCase();
  if (mode === 'OTP' || mode === 'EMAIL_OTP' || mode === 'OTP_EMAIL') return 'OTP';
  if (mode === 'SESSION' || mode === 'TOKEN' || mode === 'COOKIE') return 'SESSION';
  return 'PASSWORD';
}

export function readCredential(account: MuseAccount): MuseCredential {
  const raw = decryptSecret(account.credentialsEncrypted);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        return {
          mode: normalizeAuthMode(parsed.mode ?? account.authMode),
          password: typeof parsed.password === 'string' ? parsed.password : undefined,
          token: typeof parsed.token === 'string' ? parsed.token : undefined
        };
      }
    } catch {
      /* dữ liệu cũ: token/cookie dạng chuỗi thuần */
    }
  }
  return {
    mode: normalizeAuthMode(account.authMode),
    token: raw || undefined
  };
}

export function isSessionActive(account: MuseAccount): boolean {
  if (normalizeAuthMode(account.authMode) === 'SESSION') return true;
  if (!account.sessionEncrypted) return false;
  if (!account.sessionExpiresAt) return false;
  return account.sessionExpiresAt.getTime() - SESSION_SAFETY_MS > Date.now();
}

export function sessionStatus(account: MuseAccount): 'ACTIVE' | 'EXPIRED' | 'NONE' {
  if (normalizeAuthMode(account.authMode) === 'SESSION') return 'ACTIVE';
  if (!account.sessionEncrypted) return 'NONE';
  return isSessionActive(account) ? 'ACTIVE' : 'EXPIRED';
}

export function hasStoredPassword(account: MuseAccount): boolean {
  return Boolean(readCredential(account).password);
}

export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  const head = name.slice(0, 2);
  return `${head}${'•'.repeat(Math.max(2, Math.min(6, name.length - 2)))}@${domain}`;
}

async function getAccount(id: string): Promise<MuseAccountWithProxy> {
  const account = await prisma.museAccount.findUnique({ where: { id }, include: { proxy: true } });
  if (!account) throw notFound('Không tìm thấy tài khoản Muse.');
  return account;
}

function extractSessionToken(payload: unknown, raw: string): string {
  if (payload && typeof payload === 'object') {
    const json = payload as Record<string, any>;
    const candidates = [
      json.token,
      json.access_token,
      json.accessToken,
      json.sessionToken,
      json.session_token,
      json.session,
      json.jwt,
      json.data?.token,
      json.data?.access_token,
      json.data?.sessionToken,
      json.result?.token,
      json.result?.access_token
    ];
    for (const value of candidates) {
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  if (raw.trim() && !raw.trim().startsWith('{')) {
    const text = raw.trim();
    if (text.length <= 4096) return text;
  }
  throw new AppError(502, 'Muse không trả về session token. Kiểm tra lại endpoint đăng nhập.', 'MUSE_NO_TOKEN');
}

function extractExpiry(payload: unknown): Date {
  const now = Date.now();
  const defaultTtl = config.museSessionTtlMinutes * 60 * 1000;
  if (payload && typeof payload === 'object') {
    const json = payload as Record<string, any>;
    const expiresIn = Number(json.expires_in ?? json.expiresIn ?? json.data?.expires_in ?? 0);
    if (Number.isFinite(expiresIn) && expiresIn > 0) {
      // Một số API trả milliseconds thay vì seconds.
      return new Date(now + (expiresIn > 86_400 * 30 ? expiresIn : expiresIn * 1000));
    }
    const expiresAt = json.expires_at ?? json.expiresAt ?? json.data?.expires_at;
    if (expiresAt) {
      const parsed = new Date(expiresAt);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  }
  return new Date(now + defaultTtl);
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (config.museLoginApiKey) {
    headers.authorization = `Bearer ${config.museLoginApiKey}`;
    headers['x-api-key'] = config.museLoginApiKey;
  }
  return headers;
}

async function callLoginEndpoint(account: MuseAccountWithProxy, password: string): Promise<{ token: string; expiresAt: Date }> {
  if (!config.museLoginEndpoint) {
    throw new AppError(
      503,
      'Chưa cấu hình MUSE_LOGIN_ENDPOINT. Thêm endpoint đăng nhập Muse vào server/.env để dùng tài khoản thật.',
      'MUSE_LOGIN_NOT_CONFIGURED'
    );
  }

  let response;
  try {
    response = await museRequest(config.museLoginEndpoint, {
      method: 'POST',
      body: { email: account.email, password, account: account.email },
      headers: authHeaders(),
      proxy: account.proxy
    });
  } catch (error) {
    throw new AppError(
      502,
      `Không kết nối được Muse qua proxy: ${error instanceof Error ? error.message : 'lỗi mạng'}`,
      'MUSE_LOGIN_NETWORK'
    );
  }

  if (response.status < 200 || response.status >= 300) {
    throw new AppError(401, `Đăng nhập Muse thất bại: ${errorMessageFrom(response)}`, 'MUSE_LOGIN_FAILED');
  }

  return { token: extractSessionToken(response.json, response.text), expiresAt: extractExpiry(response.json) };
}

async function applySession(account: MuseAccountWithProxy, token: string, expiresAt: Date, mode: MuseAuthMode, credential: MuseCredential) {
  const updated = await prisma.museAccount.update({
    where: { id: account.id },
    data: {
      authMode: mode,
      credentialsEncrypted: encryptSecret(JSON.stringify({ ...credential, mode })),
      sessionEncrypted: encryptSecret(token),
      sessionExpiresAt: expiresAt,
      lastLoginAt: new Date(),
      lastActiveAt: new Date(),
      status: account.inPool ? 'ONLINE' : 'OFFLINE',
      lastError: null,
      otpExpiresAt: null,
      otpRequestedAt: null
    },
    include: { proxy: true }
  });
  realtime.broadcast('account:status_update', { id: account.id, status: updated.status, authMode: updated.authMode });
  return updated;
}

export async function loginWithPassword(accountId: string, password?: string): Promise<MuseAccountWithProxy> {
  const account = await getAccount(accountId);
  const stored = readCredential(account);
  const plain = password?.trim() || stored.password || '';
  if (!plain) {
    throw badRequest('Chưa có mật khẩu Muse. Nhập mật khẩu để đăng nhập.');
  }
  const { token, expiresAt } = await callLoginEndpoint(account, plain);
  return applySession(account, token, expiresAt, 'PASSWORD', { mode: 'PASSWORD', password: plain });
}

export async function requestOtp(accountId: string) {
  const account = await getAccount(accountId);
  if (!account.email.includes('@')) {
    throw badRequest('Tài khoản Muse cần email hợp lệ để nhận OTP.');
  }
  if (!config.museOtpRequestEndpoint) {
    throw new AppError(
      503,
      'Chưa cấu hình MUSE_OTP_REQUEST_ENDPOINT. Thêm endpoint gửi OTP Muse vào server/.env để dùng tài khoản thật.',
      'MUSE_OTP_NOT_CONFIGURED'
    );
  }

  let response;
  try {
    response = await museRequest(config.museOtpRequestEndpoint, {
      method: 'POST',
      body: { email: account.email, account: account.email, channel: 'email' },
      headers: authHeaders(),
      proxy: account.proxy
    });
  } catch (error) {
    throw new AppError(
      502,
      `Không gửi được OTP qua proxy: ${error instanceof Error ? error.message : 'lỗi mạng'}`,
      'MUSE_OTP_NETWORK'
    );
  }
  if (response.status < 200 || response.status >= 300) {
    throw new AppError(502, `Muse từ chối gửi OTP: ${errorMessageFrom(response)}`, 'MUSE_OTP_FAILED');
  }

  const expiresAt = new Date(Date.now() + OTP_TTL_MS);
  const credential = readCredential(account);
  await prisma.museAccount.update({
    where: { id: account.id },
    data: {
      authMode: 'OTP',
      credentialsEncrypted: encryptSecret(JSON.stringify({ ...credential, mode: 'OTP' })),
      otpExpiresAt: expiresAt,
      otpRequestedAt: new Date(),
      lastError: null
    }
  });
  realtime.broadcast('account:otp_requested', { id: account.id, email: maskEmail(account.email), expiresAt: expiresAt.toISOString() });

  return {
    ok: true,
    email: maskEmail(account.email),
    expiresAt: expiresAt.toISOString(),
    message: `Mã OTP đã được Muse gửi tới ${maskEmail(account.email)}.`
  };
}

export async function verifyOtp(accountId: string, code: string): Promise<MuseAccountWithProxy> {
  const account = await getAccount(accountId);
  const clean = String(code ?? '').replace(/\s+/g, '');
  if (!/^\d{4,8}$/.test(clean)) throw badRequest('Mã OTP phải là 4–8 chữ số.');
  if (!config.museOtpVerifyEndpoint) {
    throw new AppError(
      503,
      'Chưa cấu hình MUSE_OTP_VERIFY_ENDPOINT. Thêm endpoint xác thực OTP Muse vào server/.env.',
      'MUSE_OTP_NOT_CONFIGURED'
    );
  }

  if (!account.otpExpiresAt) {
    throw new AppError(409, 'Chưa có mã OTP nào được yêu cầu. Bấm “Gửi mã OTP” trước.', 'MUSE_OTP_MISSING');
  }
  if (account.otpExpiresAt.getTime() < Date.now()) {
    await prisma.museAccount.update({
      where: { id: account.id },
      data: { otpExpiresAt: null, lastError: 'Mã OTP đã hết hạn. Gửi lại mã mới.' }
    });
    throw new AppError(410, 'Mã OTP đã hết hạn. Bấm “Gửi lại mã”.', 'MUSE_OTP_EXPIRED');
  }

  let response;
  try {
    response = await museRequest(config.museOtpVerifyEndpoint, {
      method: 'POST',
      body: { email: account.email, code: clean, otp: clean, account: account.email },
      headers: authHeaders(),
      proxy: account.proxy
    });
  } catch (error) {
    throw new AppError(
      502,
      `Không xác thực OTP được qua proxy: ${error instanceof Error ? error.message : 'lỗi mạng'}`,
      'MUSE_OTP_NETWORK'
    );
  }
  if (response.status < 200 || response.status >= 300) {
    throw new AppError(401, `Xác thực OTP thất bại: ${errorMessageFrom(response)}`, 'MUSE_OTP_FAILED');
  }

  const token = extractSessionToken(response.json, response.text);
  const expiresAt = extractExpiry(response.json);
  const credential = readCredential(account);
  return applySession(account, token, expiresAt, 'OTP', { ...credential, mode: 'OTP' });
}

export async function logoutAccount(accountId: string): Promise<MuseAccountWithProxy> {
  const account = await getAccount(accountId);
  const updated = await prisma.museAccount.update({
    where: { id: account.id },
    data: {
      sessionEncrypted: null,
      sessionExpiresAt: null,
      status: 'OFFLINE',
      lastError: 'Đã đăng xuất Muse. Bấm Đăng nhập để tạo phiên mới.'
    },
    include: { proxy: true }
  });
  realtime.broadcast('account:status_update', { id: account.id, status: 'OFFLINE' });
  return updated;
}

/** Trả về token còn hạn, tự đăng nhập lại bằng mật khẩu đã lưu nếu cần. */
export async function ensureMuseSession(account: MuseAccount): Promise<string> {
  const mode = normalizeAuthMode(account.authMode);
  if (mode === 'SESSION') {
    const token = readCredential(account).token;
    if (!token) throw new AppError(401, 'Tài khoản Muse chưa có session token.', 'MUSE_NO_SESSION');
    return token;
  }
  if (isSessionActive(account)) {
    return decryptSecret(account.sessionEncrypted);
  }
  if (mode === 'PASSWORD') {
    const credential = readCredential(account);
    if (credential.password) {
      const refreshed = await loginWithPassword(account.id);
      return decryptSecret(refreshed.sessionEncrypted);
    }
    throw new AppError(401, `Tài khoản ${account.label} chưa có mật khẩu Muse. Vào Tài khoản Muse để đăng nhập.`, 'MUSE_NO_PASSWORD');
  }
  throw new AppError(
    401,
    `Tài khoản ${account.label} cần xác thực OTP. Vào Tài khoản Muse bấm Đăng nhập → Gửi mã OTP.`,
    'MUSE_OTP_REQUIRED'
  );
}

/** Gọi sau khi tạo tài khoản để tự đăng nhập nếu đủ thông tin. */
export async function provisionAccountAuth(accountId: string): Promise<void> {
  try {
    const account = await getAccount(accountId);
    const credential = readCredential(account);
    if (normalizeAuthMode(account.authMode) === 'PASSWORD' && credential.password) {
      await loginWithPassword(account.id);
      return;
    }
    if (normalizeAuthMode(account.authMode) === 'SESSION' && credential.token) {
      await applySession(account, credential.token, new Date(Date.now() + config.museSessionTtlMinutes * 60 * 1000), 'SESSION', credential);
      return;
    }
    await prisma.museAccount.update({
      where: { id: account.id },
      data: { status: 'OFFLINE', lastError: null }
    });
  } catch (error) {
    await prisma.museAccount
      .update({
        where: { id: accountId },
        data: {
          status: 'ERROR',
          lastError: error instanceof Error ? error.message : 'Đăng nhập Muse thất bại.'
        }
      })
      .catch(() => undefined);
  }
}
