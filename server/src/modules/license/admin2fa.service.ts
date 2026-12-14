import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { prisma } from '../../db.js';
import { decryptSecret, encryptSecret, randomHex, sha256 } from '../../lib/crypto.js';
import { AppError, badRequest, unauthorized } from '../../lib/http.js';

const ISSUER = 'Mr. Thien - Xuong Video AI';
const ACCOUNT = 'admin';
const RECOVERY_CODE_COUNT = 8;
const STEP_SECONDS = 30;

const KEYS = {
  enabled: 'admin_totp_enabled',
  secret: 'admin_totp_secret',
  pending: 'admin_totp_pending',
  recovery: 'admin_totp_recovery',
  lastCounter: 'admin_totp_last_counter'
} as const;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// ── TOTP (RFC 6238, SHA-1, 6 chữ số, 30 giây) ──

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.replace(/[\s=]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error('Mã TOTP không hợp lệ.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

function hotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', key).update(buffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const code =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Trả về counter (bước 30 giây) khớp mã, null nếu sai. Cho phép lệch ±1 bước. */
export function verifyTotp(token: string, secret: string, window = 1): number | null {
  const code = token.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code) || !secret) return null;
  const current = Math.floor(Date.now() / 1000 / STEP_SECONDS);
  for (let delta = -window; delta <= window; delta += 1) {
    const counter = current + delta;
    if (safeEqual(hotp(secret, counter), code)) return counter;
  }
  return null;
}

export function totpUri(secret: string): string {
  const label = encodeURIComponent(`${ISSUER}:${ACCOUNT}`);
  const issuer = encodeURIComponent(ISSUER);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
}

// ── Lưu trữ cấu hình 2FA ──

async function getValue(key: string): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? '';
}

async function setValue(key: string, value: string): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value }
  });
}

async function deleteValue(key: string): Promise<void> {
  await prisma.appSetting.deleteMany({ where: { key } });
}

function parseRecoveryHashes(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(decryptSecret(raw));
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function normalizeRecovery(code: string): string {
  return code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export async function isTwoFactorEnabled(): Promise<boolean> {
  return (await getValue(KEYS.enabled)) === '1';
}

export async function getTwoFactorStatus() {
  const [enabled, pending, recovery] = await Promise.all([
    getValue(KEYS.enabled),
    getValue(KEYS.pending),
    getValue(KEYS.recovery)
  ]);
  return {
    enabled: enabled === '1',
    pending: Boolean(pending),
    recoveryCodesRemaining: parseRecoveryHashes(recovery).length
  };
}

export async function startTwoFactorSetup() {
  if (await isTwoFactorEnabled()) {
    throw new AppError(409, 'Xác thực 2FA đang bật. Hãy tắt 2FA trước khi thiết lập lại.', 'ADMIN_2FA_ALREADY_ENABLED');
  }

  const secret = generateTotpSecret();
  await setValue(KEYS.pending, encryptSecret(secret));
  const uri = totpUri(secret);
  const qrDataUrl = await QRCode.toDataURL(uri, {
    width: 260,
    margin: 1,
    color: { dark: '#241109', light: '#ffffff' }
  });

  return { secret, otpauthUrl: uri, qrDataUrl };
}

export async function enableTwoFactor(code: string) {
  const pending = decryptSecret(await getValue(KEYS.pending));
  if (!pending) {
    throw new AppError(409, 'Chưa có phiên thiết lập 2FA. Hãy bấm "Bật 2FA" để lấy mã QR.', 'ADMIN_2FA_NOT_STARTED');
  }
  const counter = verifyTotp(code, pending);
  if (counter === null) {
    throw unauthorized('Mã 2FA không đúng hoặc đã hết hiệu lực. Kiểm tra đồng hồ điện thoại rồi thử lại.', 'ADMIN_2FA_INVALID');
  }

  await Promise.all([
    setValue(KEYS.secret, encryptSecret(pending)),
    setValue(KEYS.enabled, '1'),
    setValue(KEYS.lastCounter, String(counter)),
    deleteValue(KEYS.pending)
  ]);

  const recoveryCodes: string[] = [];
  const hashes: string[] = [];
  while (recoveryCodes.length < RECOVERY_CODE_COUNT) {
    const raw = randomHex(4);
    const display = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (recoveryCodes.includes(display)) continue;
    recoveryCodes.push(display);
    hashes.push(sha256(normalizeRecovery(display)));
  }
  await setValue(KEYS.recovery, encryptSecret(JSON.stringify(hashes)));

  return { enabled: true, recoveryCodes };
}

/** Kiểm tra mã 2FA hoặc mã khôi phục. Ghi nhận chống dùng lại mã TOTP. */
export async function verifyTwoFactor(code: string): Promise<boolean> {
  if (!(await isTwoFactorEnabled())) return true;
  const secret = decryptSecret(await getValue(KEYS.secret));
  if (!secret) {
    throw new AppError(500, 'Thiếu khóa 2FA trên server. Hãy thiết lập lại 2FA.', 'ADMIN_2FA_BROKEN');
  }

  const counter = verifyTotp(code, secret);
  if (counter !== null) {
    const last = Number(await getValue(KEYS.lastCounter)) || 0;
    if (counter <= last) return false;
    await setValue(KEYS.lastCounter, String(counter));
    return true;
  }

  // Mã khôi phục dùng một lần
  const normalized = normalizeRecovery(code);
  if (normalized.length < 8) return false;
  const hashes = parseRecoveryHashes(await getValue(KEYS.recovery));
  const target = sha256(normalized);
  if (!hashes.some((hash) => safeEqual(hash, target))) return false;
  await setValue(KEYS.recovery, encryptSecret(JSON.stringify(hashes.filter((hash) => hash !== target))));
  return true;
}

export async function disableTwoFactor(code: string) {
  if (!(await isTwoFactorEnabled())) {
    throw new AppError(409, 'Xác thực 2FA chưa bật.', 'ADMIN_2FA_NOT_ENABLED');
  }
  const secret = decryptSecret(await getValue(KEYS.secret));
  const counter = secret ? verifyTotp(code, secret) : null;
  let valid = counter !== null;

  if (!valid) {
    const normalized = normalizeRecovery(code);
    const hashes = parseRecoveryHashes(await getValue(KEYS.recovery));
    const target = sha256(normalized);
    valid = normalized.length >= 8 && hashes.some((hash) => safeEqual(hash, target));
  }
  if (!valid) {
    throw unauthorized('Mã 2FA không đúng. Không thể tắt 2FA.', 'ADMIN_2FA_INVALID');
  }

  await Promise.all([
    deleteValue(KEYS.enabled),
    deleteValue(KEYS.secret),
    deleteValue(KEYS.recovery),
    deleteValue(KEYS.lastCounter),
    deleteValue(KEYS.pending)
  ]);
  return { enabled: false };
}

export function requireTwoFactorCode(value: unknown): string {
  const code = String(value ?? '').trim();
  if (!code) throw badRequest('Nhập mã 2FA 6 số hoặc mã khôi phục.', 'ADMIN_2FA_REQUIRED');
  return code;
}
