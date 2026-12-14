import type { AccountStatus, ApiGatewayKey, MuseAccount, ProxyNode } from '@prisma/client';
import { prisma } from '../../db.js';
import { AppError, badRequest, notFound } from '../../lib/http.js';
import { decryptSecret, encryptSecret, generateGatewayKey, sha256 } from '../../lib/crypto.js';
import { realtime } from '../../lib/realtime.js';
import { assignCleanProxy, getRotationConfig, rotateAccountProxy, testProxy } from '../proxy/proxy.service.js';
import { absoluteUrl } from '../batch/batch.service.js';
import { isClientLicenseMode } from '../license/remote.service.js';
import {
  hasStoredPassword,
  isSessionActive,
  loginWithPassword,
  logoutAccount,
  normalizeAuthMode,
  provisionAccountAuth,
  readCredential,
  requestOtp,
  sessionStatus,
  verifyOtp
} from './muse.auth.js';
import type { LicenseKey } from '@prisma/client';

const ACCOUNT_LIMITS: Record<string, number | null> = {
  TRIAL_3D: 2,
  MONTH_1: 5,
  MONTH_3: 15,
  YEAR_1: null,
  LIFETIME: null
};

interface AccountWithProxy extends MuseAccount {
  proxy: ProxyNode | null;
}

/** Tài khoản admin cấp cho gói Vĩnh Viễn: khách chỉ dùng, không sửa/xóa. */
function assertAccountEditable(account: MuseAccount): void {
  if (isClientLicenseMode() && account.source === 'ADMIN') {
    throw new AppError(409, 'Tài khoản do Admin quản lý — không thể sửa hoặc xóa.', 'ACCOUNT_MANAGED');
  }
}

export interface AccountView {
  id: string;
  label: string;
  email: string;
  status: string;
  cooldownUntil: string | null;
  jobsCompletedTotal: number;
  jobsCompletedToday: number;
  dailyLimit: number;
  successRate: number;
  lastActiveAt: string | null;
  lastError: string | null;
  inPool: boolean;
  note: string | null;
  /** LOCAL = khách tự thêm · ADMIN = admin cấp (chỉ đọc trên máy khách) */
  source: string;
  hasCredentials: boolean;
  authMode: 'PASSWORD' | 'OTP' | 'SESSION';
  hasPassword: boolean;
  sessionStatus: 'ACTIVE' | 'EXPIRED' | 'NONE';
  lastLoginAt: string | null;
  sessionExpiresAt: string | null;
  otpPending: boolean;
  otpExpiresAt: string | null;
  createdAt: string;
  proxy: {
    id: string;
    label: string | null;
    host: string;
    port: number;
    protocol: string;
    regionCode: string;
    status: string;
    pingMs: number | null;
    exitIp: string | null;
  } | null;
}

export function accountView(account: AccountWithProxy): AccountView {
  return {
    id: account.id,
    label: account.label,
    email: account.email,
    status: account.status,
    cooldownUntil: account.cooldownUntil?.toISOString() ?? null,
    jobsCompletedTotal: account.jobsCompletedTotal,
    jobsCompletedToday: account.jobsCompletedToday,
    dailyLimit: account.dailyLimit,
    successRate: account.successRate,
    lastActiveAt: account.lastActiveAt?.toISOString() ?? null,
    lastError: account.lastError,
    inPool: account.inPool,
    note: account.note,
    source: account.source,
    hasCredentials: Boolean(account.credentialsEncrypted),
    authMode: normalizeAuthMode(account.authMode),
    hasPassword: hasStoredPassword(account),
    sessionStatus: sessionStatus(account),
    lastLoginAt: account.lastLoginAt?.toISOString() ?? null,
    sessionExpiresAt: account.sessionExpiresAt?.toISOString() ?? null,
    otpPending: Boolean(account.otpExpiresAt && account.otpExpiresAt.getTime() > Date.now()),
    otpExpiresAt: account.otpExpiresAt?.toISOString() ?? null,
    createdAt: account.createdAt.toISOString(),
    proxy: account.proxy
      ? {
          id: account.proxy.id,
          label: account.proxy.label,
          host: account.proxy.host,
          port: account.proxy.port,
          protocol: account.proxy.protocol,
          regionCode: account.proxy.regionCode,
          status: account.proxy.status,
          pingMs: account.proxy.pingMs,
          exitIp: account.proxy.exitIp
        }
      : null
  };
}

export async function listAccounts(): Promise<AccountView[]> {
  const rows = await prisma.museAccount.findMany({
    include: { proxy: true },
    orderBy: { createdAt: 'asc' }
  });
  return rows.map(accountView);
}

export async function accountSummary(licenseKey?: LicenseKey | null) {
  const [total, online, busy, cooldown, error, offline, inPool, proxies] = await Promise.all([
    prisma.museAccount.count(),
    prisma.museAccount.count({ where: { status: 'ONLINE' } }),
    prisma.museAccount.count({ where: { status: 'BUSY' } }),
    prisma.museAccount.count({ where: { status: 'COOLDOWN' } }),
    prisma.museAccount.count({ where: { status: 'ERROR' } }),
    prisma.museAccount.count({ where: { status: 'OFFLINE' } }),
    prisma.museAccount.count({ where: { inPool: true } }),
    prisma.proxyNode.count({ where: { status: { in: ['LIVE', 'SLOW'] } } })
  ]);

  const limit = licenseKey ? ACCOUNT_LIMITS[licenseKey.planType] ?? null : null;
  return {
    total,
    online,
    busy,
    cooldown,
    error,
    offline,
    inPool,
    liveProxies: proxies,
    limit,
    available: limit === null ? null : Math.max(0, limit - total),
    planType: licenseKey?.planType ?? null
  };
}

async function assertQuota(licenseKey: LicenseKey | null | undefined) {
  if (!licenseKey) return;
  const limit = ACCOUNT_LIMITS[licenseKey.planType] ?? null;
  if (limit === null) return;
  const count = await prisma.museAccount.count();
  if (count >= limit) {
    throw new AppError(
      409,
      `Gói ${licenseKey.planType} chỉ cho phép tối đa ${limit} tài khoản Muse. Nâng cấp gói để thêm.`,
      'ACCOUNT_QUOTA'
    );
  }
}

async function ensureProxyForNewAccount(accountId: string): Promise<ProxyNode | null> {
  try {
    const view = await assignCleanProxy(accountId);
    return prisma.proxyNode.findUnique({ where: { id: view.id } });
  } catch {
    return null;
  }
}

export async function createAccount(input: {
  label?: string;
  email: string;
  authMode?: string;
  password?: string;
  credentials?: string;
  note?: string;
  dailyLimit?: number;
  licenseKey?: LicenseKey | null;
}): Promise<AccountView> {
  const email = (input.email ?? '').trim();
  if (!email) throw badRequest('Email / ID tài khoản Muse là bắt buộc.');
  await assertQuota(input.licenseKey);

  const existing = await prisma.museAccount.findFirst({ where: { email } });
  if (existing) throw new AppError(409, 'Tài khoản Muse với email này đã tồn tại.', 'ACCOUNT_EXISTS');

  const legacyToken = input.credentials?.trim() || '';
  const password = input.password?.trim() || '';
  const mode = legacyToken && !password ? 'SESSION' : normalizeAuthMode(input.authMode);
  const credential =
    mode === 'PASSWORD'
      ? { mode, password }
      : mode === 'SESSION'
        ? { mode, token: legacyToken }
        : { mode: 'OTP' };

  const account = await prisma.museAccount.create({
    data: {
      label: (input.label || email.split('@')[0]).trim(),
      email,
      authMode: mode,
      credentialsEncrypted: encryptSecret(JSON.stringify(credential)),
      note: input.note?.trim() || null,
      dailyLimit: Math.max(1, Math.min(1000, Math.round(Number(input.dailyLimit) || 100))),
      status: 'OFFLINE',
      successRate: 100,
      // Máy chủ bản quyền: tài khoản admin tạo được cấp cho gói Vĩnh Viễn.
      source: isClientLicenseMode() ? 'LOCAL' : 'ADMIN'
    }
  });

  await ensureProxyForNewAccount(account.id);
  await provisionAccountAuth(account.id);
  const fresh = await prisma.museAccount.findUnique({
    where: { id: account.id },
    include: { proxy: true }
  });
  realtime.broadcast('account:created', { id: account.id });
  return accountView(fresh!);
}

export async function bulkImportAccounts(input: {
  text: string;
  defaultDailyLimit?: number;
  licenseKey?: LicenseKey | null;
}): Promise<{ created: number; skipped: number; errors: string[] }> {
  const text = (input.text ?? '').trim();
  if (!text) throw badRequest('Danh sách tài khoản trống.');

  const rows: Array<{
    label: string;
    email: string;
    authMode: 'PASSWORD' | 'OTP' | 'SESSION';
    password?: string;
    token?: string;
    note?: string;
  }> = [];

  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text) as Array<Record<string, unknown>>;
      for (const item of parsed) {
        const email = String(item.email ?? item.id ?? '').trim();
        if (!email) continue;
        const password = String(item.password ?? item.pass ?? '').trim();
        const token = String(item.credentials ?? item.sessionToken ?? item.cookie ?? '').trim();
        const wantsOtp =
          item.otp === true ||
          String(item.authMode ?? item.mode ?? '').toUpperCase() === 'OTP';
        rows.push({
          email,
          label: String(item.label ?? item.name ?? email.split('@')[0]),
          authMode: password ? 'PASSWORD' : token ? 'SESSION' : wantsOtp ? 'OTP' : 'PASSWORD',
          password: password || undefined,
          token: token || undefined,
          note: item.note ? String(item.note) : undefined
        });
      }
    } catch {
      throw badRequest('JSON không hợp lệ. Kiểm tra lại định dạng nhập hàng loạt.');
    }
  } else {
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split(/\s*\|\s*|\t/).filter((part, index) => part.length > 0 || index === 0);
      if (parts.length === 1) {
        // email:password (password có thể chứa dấu ':')
        const colon = parts[0].indexOf(':');
        if (colon > 0) {
          const email = parts[0].slice(0, colon).trim();
          const secret = parts[0].slice(colon + 1).trim();
          rows.push({
            email,
            label: email.split('@')[0],
            authMode: secret.toUpperCase() === 'OTP' ? 'OTP' : 'PASSWORD',
            password: secret.toUpperCase() === 'OTP' ? undefined : secret
          });
        } else {
          rows.push({ email: parts[0], label: parts[0].split('@')[0], authMode: 'PASSWORD' });
        }
        continue;
      }
      const [first, second, third, ...rest] = parts;
      // Định dạng khuyến nghị: Label | Email | Mật khẩu | Ghi chú
      if (second && second.includes('@')) {
        const secret = (third ?? '').trim();
        const isOtp = secret.toUpperCase() === 'OTP';
        rows.push({
          label: first || second.split('@')[0],
          email: second.trim(),
          authMode: isOtp ? 'OTP' : 'PASSWORD',
          password: isOtp ? undefined : secret || undefined,
          note: rest.join(' | ') || undefined
        });
      } else if (first.includes('@')) {
        // Email | Mật khẩu | Ghi chú (hoặc Email | OTP)
        const secret = (second ?? '').trim();
        const isOtp = secret.toUpperCase() === 'OTP';
        rows.push({
          email: first.trim(),
          label: first.split('@')[0],
          authMode: isOtp ? 'OTP' : 'PASSWORD',
          password: isOtp ? undefined : secret || undefined,
          note: third || undefined
        });
      } else {
        rows.push({ email: first, label: first, authMode: 'PASSWORD' });
      }
    }
  }

  if (!rows.length) throw badRequest('Không đọc được tài khoản nào từ danh sách.');

  let created = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const row of rows) {
    if (!row.email) {
      skipped += 1;
      continue;
    }
    const existing = await prisma.museAccount.findFirst({ where: { email: row.email } });
    if (existing) {
      skipped += 1;
      continue;
    }
    if (input.licenseKey) {
      const limit = ACCOUNT_LIMITS[input.licenseKey.planType] ?? null;
      if (limit !== null) {
        const count = await prisma.museAccount.count();
        if (count >= limit) {
          errors.push(`Dừng: gói ${input.licenseKey.planType} giới hạn ${limit} tài khoản.`);
          break;
        }
      }
    }
    try {
      const credential =
        row.authMode === 'PASSWORD'
          ? { mode: row.authMode, password: row.password ?? '' }
          : row.authMode === 'SESSION'
            ? { mode: row.authMode, token: row.token ?? '' }
            : { mode: row.authMode };
      const account = await prisma.museAccount.create({
        data: {
          label: (row.label || row.email.split('@')[0]).trim(),
          email: row.email,
          authMode: row.authMode,
          credentialsEncrypted: encryptSecret(JSON.stringify(credential)),
          note: row.note ?? null,
          dailyLimit: input.defaultDailyLimit ?? 100,
          status: 'OFFLINE',
          successRate: 100,
          source: isClientLicenseMode() ? 'LOCAL' : 'ADMIN'
        }
      });
      await ensureProxyForNewAccount(account.id);
      await provisionAccountAuth(account.id);
      created += 1;
    } catch (error) {
      errors.push(`${row.email}: ${error instanceof Error ? error.message : 'lỗi'}`);
      skipped += 1;
    }
  }

  realtime.broadcast('account:created', { created, skipped });
  return { created, skipped, errors };
}

export async function getAccount(id: string) {
  const account = await prisma.museAccount.findUnique({
    where: { id },
    include: { proxy: true }
  });
  if (!account) throw notFound('Không tìm thấy tài khoản Muse.');
  return account;
}

export async function updateAccount(
  id: string,
  input: {
    label?: string;
    note?: string;
    dailyLimit?: number;
    authMode?: string;
    password?: string;
    credentials?: string;
  }
) {
  const account = await getAccount(id);
  assertAccountEditable(account);
  const data: Record<string, unknown> = {};
  let authChanged = false;
  if (typeof input.label === 'string' && input.label.trim()) data.label = input.label.trim();
  if (typeof input.note === 'string') data.note = input.note;
  if (input.dailyLimit !== undefined) {
    data.dailyLimit = Math.max(1, Math.min(1000, Math.round(Number(input.dailyLimit) || 100)));
  }

  const current = readCredential(account);
  const nextPassword = input.password?.trim() || '';
  const legacyToken = input.credentials?.trim() || '';

  if (nextPassword) {
    data.authMode = 'PASSWORD';
    data.credentialsEncrypted = encryptSecret(JSON.stringify({ mode: 'PASSWORD', password: nextPassword }));
    data.sessionEncrypted = null;
    data.sessionExpiresAt = null;
    data.otpExpiresAt = null;
    authChanged = true;
  } else if (legacyToken) {
    data.authMode = 'SESSION';
    data.credentialsEncrypted = encryptSecret(JSON.stringify({ mode: 'SESSION', token: legacyToken }));
    data.sessionEncrypted = null;
    data.sessionExpiresAt = null;
    data.otpExpiresAt = null;
    authChanged = true;
  } else if (input.authMode) {
    const mode = normalizeAuthMode(input.authMode);
    data.authMode = mode;
    data.credentialsEncrypted = encryptSecret(
      JSON.stringify({ mode, password: current.password, token: current.token })
    );
    if (mode !== normalizeAuthMode(account.authMode)) {
      data.sessionEncrypted = null;
      data.sessionExpiresAt = null;
      data.otpExpiresAt = null;
      authChanged = true;
    }
  }

  await prisma.museAccount.update({ where: { id }, data });
  if (authChanged) await provisionAccountAuth(id);

  const updated = await prisma.museAccount.findUnique({ where: { id }, include: { proxy: true } });
  return accountView(updated!);
}

// ── Đăng nhập Muse: mật khẩu / OTP ──

export async function loginAccountPassword(id: string, password?: string): Promise<AccountView> {
  const updated = await loginWithPassword(id, password);
  return accountView(updated);
}

export async function sendAccountOtp(id: string) {
  return requestOtp(id);
}

export async function confirmAccountOtp(id: string, code: string): Promise<AccountView> {
  const updated = await verifyOtp(id, code);
  return accountView(updated);
}

export async function logoutAccountSession(id: string): Promise<AccountView> {
  const updated = await logoutAccount(id);
  return accountView(updated);
}

export async function checkAccount(id: string) {
  const account = await getAccount(id);
  if (!account.proxy) {
    const updated = await prisma.museAccount.update({
      where: { id },
      data: { status: 'ERROR', lastError: 'Chưa được gán proxy. Hãy nhập proxy và gán cho tài khoản.' }
    });
    return accountView({ ...updated, proxy: null });
  }

  const result = await testProxy(account.proxy.id, { silent: true });
  const proxyOk = result.health.ok;
  if (!proxyOk) {
    const failed = await prisma.museAccount.update({
      where: { id },
      data: {
        status: 'ERROR',
        lastError: `Proxy lỗi: ${result.health.error ?? 'không phản hồi'}`,
        lastActiveAt: new Date()
      },
      include: { proxy: true }
    });
    realtime.broadcast('account:status_update', { id, status: failed.status });
    return accountView(failed);
  }

  const mode = normalizeAuthMode(account.authMode);
  if (mode !== 'SESSION' && !isSessionActive(account)) {
    if (mode === 'PASSWORD' && hasStoredPassword(account)) {
      return loginAccountPassword(id);
    }
    const waiting = await prisma.museAccount.update({
      where: { id },
      data: {
        status: 'OFFLINE',
        lastError: null,
        lastActiveAt: new Date()
      },
      include: { proxy: true }
    });
    realtime.broadcast('account:status_update', { id, status: waiting.status });
    return accountView(waiting);
  }

  const updated = await prisma.museAccount.update({
    where: { id },
    data: {
      status: 'ONLINE',
      lastError: null,
      lastActiveAt: new Date()
    },
    include: { proxy: true }
  });
  realtime.broadcast('account:status_update', { id, status: updated.status });
  return accountView(updated);
}

export async function togglePool(id: string, inPool?: boolean) {
  const account = await getAccount(id);
  const next = typeof inPool === 'boolean' ? inPool : !account.inPool;
  let status: AccountStatus;
  if (!next) {
    status = 'OFFLINE';
  } else if (!account.proxy) {
    status = 'ERROR';
  } else if (normalizeAuthMode(account.authMode) === 'SESSION' || isSessionActive(account)) {
    status = 'ONLINE';
  } else {
    status = 'OFFLINE';
  }
  const updated = await prisma.museAccount.update({
    where: { id },
    data: {
      inPool: next,
      status,
      lastError:
        status === 'ERROR'
          ? account.lastError ?? 'Chưa gán proxy. Hãy gán proxy trước khi đưa tài khoản vào pool.'
          : null
    },
    include: { proxy: true }
  });
  realtime.broadcast('account:status_update', { id, status: updated.status, inPool: updated.inPool });
  return accountView(updated);
}

export async function rotateProxyForAccount(id: string) {
  const account = await getAccount(id);
  if (!account.proxy) {
    await assignCleanProxy(id);
  } else {
    await rotateAccountProxy(id, { type: 'MANUAL', reason: 'Người dùng yêu cầu đổi proxy cho tài khoản' });
  }
  const fresh = await getAccount(id);
  return accountView(fresh);
}

export async function deleteAccount(id: string) {
  const account = await getAccount(id);
  assertAccountEditable(account);
  await prisma.proxyNode.updateMany({ where: { assignedAccountId: id }, data: { assignedAccountId: null } });
  await prisma.museAccount.delete({ where: { id } });
  realtime.broadcast('account:deleted', { id });
  return { ok: true };
}

// ───────────────────────── GATEWAY KEYS ─────────────────────────

export interface GatewayKeyView {
  id: string;
  name: string;
  keyPrefix: string;
  key: string;
  isActive: boolean;
  rateLimitPerMinute: number;
  totalRequests: number;
  createdAt: string;
}

export function gatewayKeyView(key: ApiGatewayKey): GatewayKeyView {
  return {
    id: key.id,
    name: key.name,
    keyPrefix: key.keyPrefix,
    key: decryptSecret(key.keyEncrypted),
    isActive: key.isActive,
    rateLimitPerMinute: key.rateLimitPerMinute,
    totalRequests: key.totalRequests,
    createdAt: key.createdAt.toISOString()
  };
}

export async function listGatewayKeys(): Promise<GatewayKeyView[]> {
  const rows = await prisma.apiGatewayKey.findMany({ orderBy: { createdAt: 'asc' } });
  return rows.map(gatewayKeyView);
}

export async function createGatewayKey(input: { name?: string; rateLimitPerMinute?: number }) {
  const name = input.name?.trim() || `Gateway Key ${new Date().toLocaleDateString('vi-VN')}`;
  const secret = generateGatewayKey();
  const key = await prisma.apiGatewayKey.create({
    data: {
      name,
      keyPrefix: secret.slice(0, 18),
      keyHash: sha256(secret),
      keyEncrypted: encryptSecret(secret),
      rateLimitPerMinute: Math.max(1, Math.min(10_000, Math.round(Number(input.rateLimitPerMinute) || 120)))
    }
  });
  realtime.broadcast('gateway:key_created', { id: key.id });
  return gatewayKeyView(key);
}

export async function regenerateGatewayKey(id: string) {
  const existing = await prisma.apiGatewayKey.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy Gateway Key.');
  const secret = generateGatewayKey();
  const updated = await prisma.apiGatewayKey.update({
    where: { id },
    data: {
      keyPrefix: secret.slice(0, 18),
      keyHash: sha256(secret),
      keyEncrypted: encryptSecret(secret)
    }
  });
  return gatewayKeyView(updated);
}

export async function updateGatewayKey(id: string, input: { name?: string; isActive?: boolean; rateLimitPerMinute?: number }) {
  const existing = await prisma.apiGatewayKey.findUnique({ where: { id } });
  if (!existing) throw notFound('Không tìm thấy Gateway Key.');
  const updated = await prisma.apiGatewayKey.update({
    where: { id },
    data: {
      name: input.name?.trim() || existing.name,
      isActive: typeof input.isActive === 'boolean' ? input.isActive : existing.isActive,
      rateLimitPerMinute:
        input.rateLimitPerMinute !== undefined
          ? Math.max(1, Math.min(10_000, Math.round(Number(input.rateLimitPerMinute))))
          : existing.rateLimitPerMinute
    }
  });
  return gatewayKeyView(updated);
}

export async function deleteGatewayKey(id: string) {
  await prisma.apiGatewayKey.delete({ where: { id } });
  return { ok: true };
}

export async function listGatewayLogs(limit = 60) {
  const rows = await prisma.gatewayRequestLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: Math.min(200, limit)
  });
  return rows.map((log) => ({
    id: log.id,
    endpoint: log.endpoint,
    method: log.method,
    statusCode: log.statusCode,
    latencyMs: log.latencyMs,
    jobId: log.jobId,
    summary: log.summary,
    ip: log.ip,
    createdAt: log.createdAt.toISOString()
  }));
}

export async function gatewayOverview() {
  const cfg = await getRotationConfig();
  const [keys, logs, totalRequests] = await Promise.all([
    prisma.apiGatewayKey.count(),
    prisma.gatewayRequestLog.count(),
    prisma.apiGatewayKey.aggregate({ _sum: { totalRequests: true } })
  ]);
  return {
    strategy: cfg.loadBalanceStrategy,
    concurrency: cfg.concurrency,
    autoRetry: cfg.autoRetry,
    keys,
    totalLogs: logs,
    totalRequests: totalRequests._sum.totalRequests ?? 0,
    baseUrl: '/api/v1/muse'
  };
}

export async function markGatewayRequest(input: {
  gatewayKeyId: string;
  endpoint: string;
  method: string;
  statusCode: number;
  latencyMs: number;
  jobId?: string | null;
  summary?: string;
  ip?: string;
}) {
  await prisma.apiGatewayKey.update({
    where: { id: input.gatewayKeyId },
    data: { totalRequests: { increment: 1 } }
  });
  const log = await prisma.gatewayRequestLog.create({
    data: {
      gatewayKeyId: input.gatewayKeyId,
      endpoint: input.endpoint,
      method: input.method,
      statusCode: input.statusCode,
      latencyMs: input.latencyMs,
      jobId: input.jobId ?? null,
      summary: input.summary ?? null,
      ip: input.ip ?? null
    }
  });
  realtime.broadcast('gateway:log', {
    id: log.id,
    endpoint: log.endpoint,
    statusCode: log.statusCode,
    latencyMs: log.latencyMs,
    createdAt: log.createdAt.toISOString()
  });
}

export function gatewayAbsoluteUrl(url: string | null): string | null {
  return absoluteUrl(url);
}
