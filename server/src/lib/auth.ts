import type { ApiGatewayKey, LicenseKey } from '@prisma/client';
import jwt from 'jsonwebtoken';
import type { FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { sha256 } from './crypto.js';
import { AppError, forbidden, unauthorized } from './http.js';

declare module 'fastify' {
  interface FastifyRequest {
    license?: LicenseKey;
    adminSession?: { role: 'admin'; label: string };
    gatewayKey?: ApiGatewayKey;
  }
}

export interface LicenseTokenPayload {
  sub: string; // license id
  hwid: string;
  plan: string;
  role: 'license';
}

export function signLicenseToken(key: LicenseKey, hwid: string): string {
  const payload: LicenseTokenPayload = { sub: key.id, hwid, plan: key.planType, role: 'license' };
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.licenseTokenTtl });
}

export function signAdminToken(label = 'Administrator'): string {
  return jwt.sign({ role: 'admin', label }, config.jwtSecret, { expiresIn: config.adminTokenTtl });
}

function getBearer(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

function isExpired(key: LicenseKey): boolean {
  return Boolean(key.expiresAt && key.expiresAt.getTime() < Date.now());
}

export async function resolveLicense(req: FastifyRequest): Promise<LicenseKey> {
  const token = getBearer(req);
  if (!token) throw unauthorized('Thiếu License Token. Vui lòng đăng nhập Key.');
  let payload: LicenseTokenPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret) as LicenseTokenPayload;
  } catch {
    throw unauthorized('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'TOKEN_INVALID');
  }
  if (payload.role !== 'license') throw forbidden('Token không hợp lệ cho License.', 'TOKEN_WRONG_ROLE');

  const key = await prisma.licenseKey.findUnique({ where: { id: payload.sub } });
  if (!key) throw unauthorized('License Key không còn tồn tại.', 'LICENSE_NOT_FOUND');
  if (key.status === 'REVOKED') throw forbidden('Key đã bị khóa bởi Admin.', 'LICENSE_REVOKED');
  if (isExpired(key)) {
    if (key.status !== 'EXPIRED') {
      await prisma.licenseKey.update({ where: { id: key.id }, data: { status: 'EXPIRED' } });
    }
    throw forbidden('Gói đã hết hạn. Vui lòng gia hạn để tiếp tục.', 'LICENSE_EXPIRED');
  }
  if (!key.boundHwid || key.boundHwid !== payload.hwid) {
    throw forbidden('Thiết bị không khớp với Key đã kích hoạt.', 'HWID_MISMATCH');
  }
  return key;
}

export async function requireAdmin(req: FastifyRequest): Promise<{ role: 'admin'; label: string }> {
  const token = getBearer(req);
  if (!token) throw unauthorized('Cần mã quản trị Admin.', 'ADMIN_UNAUTHORIZED');
  try {
    const payload = jwt.verify(token, config.jwtSecret) as { role?: string; label?: string };
    if (payload.role !== 'admin') throw new Error('not admin');
    return { role: 'admin', label: payload.label || 'Administrator' };
  } catch {
    throw unauthorized('Phiên Admin không hợp lệ hoặc đã hết hạn.', 'ADMIN_TOKEN_INVALID');
  }
}

// ── Gateway key rate limiting (in-memory sliding window) ──
const rateBuckets = new Map<string, number[]>();

export async function requireGatewayKey(req: FastifyRequest): Promise<ApiGatewayKey> {
  const token = getBearer(req);
  if (!token || !token.startsWith('gwk_')) {
    throw unauthorized('Cần Gateway API Key (Authorization: Bearer gwk_...).', 'GATEWAY_KEY_REQUIRED');
  }
  const key = await prisma.apiGatewayKey.findUnique({ where: { keyHash: sha256(token) } });
  if (!key || !key.isActive) {
    throw new AppError(403, 'Gateway API Key không hợp lệ hoặc đã bị vô hiệu hóa.', 'GATEWAY_KEY_INVALID');
  }

  const now = Date.now();
  const windowStart = now - 60_000;
  const bucket = (rateBuckets.get(key.id) ?? []).filter((t) => t > windowStart);
  if (bucket.length >= key.rateLimitPerMinute) {
    throw new AppError(429, `Vượt giới hạn ${key.rateLimitPerMinute} request/phút.`, 'RATE_LIMIT');
  }
  bucket.push(now);
  rateBuckets.set(key.id, bucket);

  return key;
}

export function requestIp(req: FastifyRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.ip;
}
