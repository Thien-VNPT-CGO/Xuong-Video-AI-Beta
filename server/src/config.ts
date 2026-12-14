import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Thư mục gốc của server (chứa prisma/, uploads/, media/) */
export const SERVER_ROOT = path.resolve(here, '..');
/**
 * Thư mục ghi dữ liệu thật sự. Khi chạy trong app desktop, Electron đặt
 * APP_DATA_ROOT vào %APPDATA% để không cần quyền ghi vào thư mục cài đặt.
 */
export const APP_DATA_ROOT = process.env.APP_DATA_ROOT?.trim()
  ? path.resolve(process.env.APP_DATA_ROOT.trim())
  : SERVER_ROOT;
export const UPLOADS_DIR = path.join(APP_DATA_ROOT, 'uploads');
export const MEDIA_DIR = path.join(APP_DATA_ROOT, 'media');
export const DATA_DIR = path.join(APP_DATA_ROOT, 'data');
export const CLIENT_DIST = process.env.CLIENT_DIST_DIR?.trim()
  ? path.resolve(process.env.CLIENT_DIST_DIR.trim())
  : path.resolve(SERVER_ROOT, '..', 'client', 'dist');
export const SECRETS_FILE = path.join(APP_DATA_ROOT, '.secrets.json');
/** Chạy trong app desktop đóng gói: HWID lấy từ phần cứng máy, không dùng fingerprint trình duyệt. */
export const desktopMode = process.env.DESKTOP_MODE === '1';

for (const dir of [UPLOADS_DIR, MEDIA_DIR, DATA_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

interface StoredSecrets {
  jwtSecret?: string;
  masterKey?: string;
  adminSecret?: string;
}

function loadOrCreateSecrets(): Required<StoredSecrets> {
  let existing: StoredSecrets = {};
  if (fs.existsSync(SECRETS_FILE)) {
    try {
      existing = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8')) as StoredSecrets;
    } catch {
      existing = {};
    }
  }
  const merged: Required<StoredSecrets> = {
    jwtSecret: existing.jwtSecret || crypto.randomBytes(48).toString('hex'),
    masterKey: existing.masterKey || crypto.randomBytes(32).toString('hex'),
    adminSecret: existing.adminSecret || crypto.randomBytes(18).toString('base64url')
  };
  if (
    merged.jwtSecret !== existing.jwtSecret ||
    merged.masterKey !== existing.masterKey ||
    merged.adminSecret !== existing.adminSecret
  ) {
    fs.writeFileSync(SECRETS_FILE, JSON.stringify(merged, null, 2), { mode: 0o600 });
  }
  return merged;
}

const stored = loadOrCreateSecrets();

function asInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

const isProd = process.env.NODE_ENV === 'production';

function readAdminSecret(): string {
  const fromEnv = process.env.ADMIN_SECRET?.trim();
  if (isProd && !desktopMode) {
    if (!fromEnv || fromEnv === 'MRTHIEN-ADMIN-2027' || fromEnv.length < 16) {
      throw new Error(
        'ADMIN_SECRET chưa được đặt an toàn. Chạy production bắt buộc đặt ADMIN_SECRET riêng (tối thiểu 16 ký tự) trong server/.env.production.'
      );
    }
    return fromEnv;
  }
  return fromEnv || stored.adminSecret;
}

function readLicenseServerUrl(): string {
  const fromEnv = (process.env.LICENSE_SERVER_URL || '').trim().replace(/\/$/, '');
  if (!fromEnv) return '';
  if (!/^https?:\/\/[^\s]+$/i.test(fromEnv)) {
    throw new Error('LICENSE_SERVER_URL không hợp lệ. Ví dụ đúng: https://banquyen.tenmien.com');
  }
  return fromEnv;
}

function readPublicBaseUrl(): string {
  const fromEnv = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/$/, '');
  if (desktopMode) return fromEnv || `http://127.0.0.1:${process.env.PORT || 8787}`;
  if (!isProd) return fromEnv || 'http://localhost:8787';
  if (!fromEnv) {
    throw new Error('Thiếu PUBLIC_BASE_URL khi chạy production (ví dụ: https://video.tenmien.com).');
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(fromEnv)) {
    throw new Error('PUBLIC_BASE_URL đang là địa chỉ nội bộ. Production cần URL công khai mà khách hàng truy cập.');
  }
  return fromEnv;
}

/** Tìm Chrome/Edge đã cài để mở cửa sổ Muse hiển thị (Copilot thủ công). */
function detectBrowserPath(): string {
  const fromEnv = process.env.COPILOT_BROWSER_PATH?.trim();
  if (fromEnv) return fromEnv;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? '';
}

function readCopilotDownloadDir(): string {
  const fromEnv = process.env.COPILOT_DOWNLOAD_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(os.homedir(), 'Downloads');
}

export const config = {
  port: asInt(process.env.PORT, 8787),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  desktopMode,
  /** Máy chủ bản quyền trung tâm. Có URL này = bản cài khách hàng (admin bị khóa). */
  licenseServerUrl: readLicenseServerUrl(),
  trustProxy: (process.env.TRUST_PROXY ?? (isProd ? 'true' : 'false')).toLowerCase() === 'true',
  jwtSecret: process.env.JWT_SECRET?.trim() || stored.jwtSecret,
  masterKeyHex: process.env.MASTER_ENCRYPTION_KEY?.trim() || stored.masterKey,
  adminSecret: readAdminSecret(),
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  /** ── Muse AI: sinh kịch bản (nguồn AI duy nhất) ── */
  museScriptEndpoint: process.env.MUSE_SCRIPT_ENDPOINT?.trim() || '',
  museScriptApiKey: process.env.MUSE_SCRIPT_API_KEY?.trim() || '',
  museScriptModel: process.env.MUSE_SCRIPT_MODEL?.trim() || 'muse-ai',
  museScriptTimeoutMs: asInt(process.env.MUSE_SCRIPT_TIMEOUT_MS, 90_000),

  /** ── Muse AI: đăng nhập email/mật khẩu hoặc OTP email ── */
  museLoginEndpoint: process.env.MUSE_LOGIN_ENDPOINT?.trim() || '',
  museOtpRequestEndpoint: process.env.MUSE_OTP_REQUEST_ENDPOINT?.trim() || '',
  museOtpVerifyEndpoint: process.env.MUSE_OTP_VERIFY_ENDPOINT?.trim() || '',
  museLoginApiKey: process.env.MUSE_LOGIN_API_KEY?.trim() || '',
  museSessionTtlMinutes: asInt(process.env.MUSE_SESSION_TTL_MINUTES, 720),

  /** ── Muse AI: tạo video thật (bắt buộc để chạy batch) ── */
  museVideoEndpoint: process.env.MUSE_VIDEO_ENDPOINT?.trim() || '',
  museVideoStatusEndpoint: process.env.MUSE_VIDEO_STATUS_ENDPOINT?.trim() || '',
  museVideoApiKey: process.env.MUSE_VIDEO_API_KEY?.trim() || '',
  museVideoModel: process.env.MUSE_VIDEO_MODEL?.trim() || 'muse-video',
  museVideoTimeoutMs: asInt(process.env.MUSE_VIDEO_TIMEOUT_MS, 120_000),
  museVideoPollIntervalMs: asInt(process.env.MUSE_VIDEO_POLL_INTERVAL_MS, 4_000),
  museVideoMaxWaitMs: asInt(process.env.MUSE_VIDEO_MAX_WAIT_MS, 900_000),

  /** ── Muse Copilot: mở trình duyệt hiển thị + nhận video người dùng tải về ── */
  copilotUrl: process.env.COPILOT_URL?.trim() || 'https://muse.ai/',
  copilotBrowserPath: detectBrowserPath(),
  copilotProfileDir: process.env.COPILOT_PROFILE_DIR?.trim() || path.join(DATA_DIR, 'copilot-profile'),
  copilotDownloadDir: readCopilotDownloadDir(),
  copilotWatchEnabled: (process.env.COPILOT_WATCH ?? 'true').toLowerCase() !== 'false',

  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
  ffprobePath: process.env.FFPROBE_PATH || 'ffprobe',
  publicBaseUrl: readPublicBaseUrl(),
  licenseTokenTtl: '365d',
  adminTokenTtl: '12h',
  maxUploadBytes: 20 * 1024 * 1024
} as const;

/** 32-byte Buffer for AES-256-GCM (accepts 64-char hex or arbitrary string) */
export const masterKey: Buffer = /^[0-9a-fA-F]{64}$/.test(config.masterKeyHex)
  ? Buffer.from(config.masterKeyHex, 'hex')
  : crypto.createHash('sha256').update(config.masterKeyHex).digest();
