import type { LicenseKey, PlanType } from '@prisma/client';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { AppError, notFound } from '../../lib/http.js';
import type { LicenseView } from './license.service.js';
import type { Entitlements } from './entitlements.service.js';

/** Khi máy chủ bản quyền không truy cập được, app vẫn chạy trong khoảng này. */
const OFFLINE_GRACE_MS = 72 * 3_600_000;
const REQUEST_TIMEOUT_MS = 20_000;

export interface RemoteActivateResult {
  token: string;
  license: LicenseView;
  serverTime: string;
  entitlements?: Entitlements | null;
}

export interface RemoteHeartbeatResult {
  license: LicenseView;
  remainingSeconds: number | null;
  totalActiveSeconds: number;
  isLifetime: boolean;
  status: string;
  serverTime: string;
  entitlements?: Entitlements | null;
}

export function licenseServerUrl(): string {
  return config.licenseServerUrl.replace(/\/$/, '');
}

/** Bản cài khách hàng: bản quyền xác thực ở máy chủ trung tâm, không dùng DB máy khách. */
export function isClientLicenseMode(): boolean {
  return Boolean(config.licenseServerUrl);
}

async function readSetting(key: string): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

async function writeSetting(key: string, value: string): Promise<void> {
  await prisma.appSetting.upsert({
    where: { key },
    update: { value },
    create: { key, value }
  });
}

async function callServer<T>(pathname: string, init: RequestInit): Promise<T> {
  const url = `${licenseServerUrl()}${pathname}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(init.headers ?? {})
      }
    });
  } catch {
    throw new AppError(
      503,
      'Không kết nối được máy chủ bản quyền. Kiểm tra Internet rồi thử lại.',
      'LICENSE_SERVER_UNREACHABLE'
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const code = payload?.error?.code || `HTTP_${response.status}`;
    const message =
      payload?.error?.message ||
      (response.status >= 500
        ? 'Máy chủ bản quyền đang lỗi. Vui lòng thử lại sau ít phút.'
        : 'Máy chủ bản quyền từ chối yêu cầu.');
    throw new AppError(response.status, message, code);
  }

  if (!payload) {
    throw new AppError(502, 'Máy chủ bản quyền trả dữ liệu không hợp lệ.', 'LICENSE_SERVER_BAD_RESPONSE');
  }
  return payload as T;
}

/**
 * Ghi bản sao license từ máy chủ trung tâm vào DB máy khách.
 * Chỉ dùng để hiển thị và cho phép offline ngắn hạn — mọi quyết định
 * kích hoạt/gia hạn/khóa đều do máy chủ trung tâm quyết định.
 */
async function mirrorLicense(view: LicenseView): Promise<LicenseKey> {
  const data = {
    keyCode: view.keyCode,
    planType: view.planType as PlanType,
    priceVnd: view.priceVnd ?? 0,
    boundHwid: view.boundHwid,
    status: view.status,
    activatedAt: view.activatedAt ? new Date(view.activatedAt) : null,
    expiresAt: view.expiresAt ? new Date(view.expiresAt) : null,
    totalActiveSeconds: view.totalActiveSeconds ?? 0,
    lastHeartbeatAt: view.lastHeartbeatAt ? new Date(view.lastHeartbeatAt) : null,
    resetCount: view.resetCount ?? 0,
    maxResets: view.maxResets ?? 2,
    note: view.note
  };

  const existing = await prisma.licenseKey.findFirst({
    where: { OR: [{ id: view.id }, { keyCode: view.keyCode }] }
  });

  if (existing) {
    return prisma.licenseKey.update({
      where: { id: existing.id },
      data: { ...data, durationDays: null }
    });
  }

  return prisma.licenseKey.create({
    data: {
      id: view.id,
      ...data,
      durationDays: null
    }
  });
}

export async function remoteActivate(input: unknown): Promise<RemoteActivateResult> {
  const payload = await callServer<RemoteActivateResult>('/api/v1/license/activate', {
    method: 'POST',
    body: JSON.stringify(input)
  });

  if (!payload?.license || !payload.token) {
    throw new AppError(502, 'Máy chủ bản quyền trả dữ liệu không hợp lệ.', 'LICENSE_SERVER_BAD_RESPONSE');
  }

  await mirrorLicense(payload.license);
  await writeSetting('license.remoteToken', payload.token);
  await writeSetting('license.lastSyncAt', new Date().toISOString());
  const { applyEntitlements } = await import('./entitlements.service.js');
  await applyEntitlements(payload.entitlements);
  return payload;
}

export async function remoteHeartbeat(hwid: string): Promise<RemoteHeartbeatResult & { offline?: boolean }> {
  const token = await readSetting('license.remoteToken');
  if (!token) {
    throw new AppError(401, 'Chưa kích hoạt bản quyền trên máy này.', 'LICENSE_REQUIRED');
  }

  try {
    const payload = await callServer<RemoteHeartbeatResult>('/api/v1/license/heartbeat', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ hwid })
    });
    if (!payload?.license) {
      throw new AppError(502, 'Máy chủ bản quyền trả dữ liệu không hợp lệ.', 'LICENSE_SERVER_BAD_RESPONSE');
    }
    await mirrorLicense(payload.license);
    await writeSetting('license.lastSyncAt', new Date().toISOString());
    const { applyEntitlements } = await import('./entitlements.service.js');
    await applyEntitlements(payload.entitlements);
    return payload;
  } catch (error) {
    // Máy chủ trung tâm từ chối dứt khoát (hết hạn / bị khóa / sai máy) → dừng ngay.
    if (error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500) {
      if (error.code === 'LICENSE_EXPIRED' || error.code === 'LICENSE_REVOKED' || error.code === 'HWID_MISMATCH') {
        await prisma.licenseKey.updateMany({
          where: { boundHwid: hwid },
          data: { status: error.code === 'LICENSE_REVOKED' ? 'REVOKED' : 'EXPIRED' }
        });
        // Key mất hiệu lực → gỡ proxy/tài khoản admin cấp khỏi máy khách.
        const { clearEntitlements } = await import('./entitlements.service.js');
        await clearEntitlements();
      }
      throw error;
    }

    // Mất mạng / máy chủ lỗi tạm thời → cho phép chạy offline trong thời gian ân hạn.
    const lastSyncRaw = await readSetting('license.lastSyncAt');
    const lastSync = lastSyncRaw ? Date.parse(lastSyncRaw) : NaN;
    const withinGrace = Number.isFinite(lastSync) && Date.now() - lastSync < OFFLINE_GRACE_MS;
    if (!withinGrace) {
      throw new AppError(
        503,
        'Không xác thực được bản quyền do mất kết nối quá lâu. Kết nối Internet rồi thử lại.',
        'LICENSE_RECHECK_REQUIRED'
      );
    }

    const local = await prisma.licenseKey.findFirst({ where: { boundHwid: hwid } });
    if (!local) throw error;

    return {
      license: {
        ...(await import('./license.service.js')).licenseView(local)
      },
      remainingSeconds:
        local.expiresAt ? Math.max(0, Math.floor((local.expiresAt.getTime() - Date.now()) / 1000)) : null,
      totalActiveSeconds: local.totalActiveSeconds,
      isLifetime: local.planType === 'LIFETIME' || !local.expiresAt,
      status: local.status,
      serverTime: new Date().toISOString(),
      offline: true
    };
  }
}

/** Xóa dấu vết kích hoạt cục bộ (dùng khi đăng xuất thiết bị). */
export async function clearRemoteSession(): Promise<void> {
  await prisma.appSetting.deleteMany({ where: { key: { in: ['license.remoteToken', 'license.lastSyncAt'] } } });
}

export function assertAdminAvailable(): void {
  if (isClientLicenseMode()) {
    throw notFound('Bản cài này không có Admin Panel.', 'ADMIN_DISABLED');
  }
}
