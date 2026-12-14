import type { LicenseKey } from '@prisma/client';
import { z } from 'zod';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { signLicenseToken } from '../../lib/auth.js';
import { AppError, badRequest, forbidden, notFound } from '../../lib/http.js';
import { PLANS, expiryFromPlan, generateKeyCode, isPlanId, type PlanId } from '../../lib/plans.js';
import { PLAN_PROXY_QUOTA } from './entitlements.service.js';

export interface LicenseView {
  id: string;
  keyCode: string;
  planType: PlanId;
  planName: string;
  planShortName: string;
  priceVnd: number;
  priceLabel: string;
  status: LicenseKey['status'];
  isLifetime: boolean;
  boundHwid: string | null;
  activatedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number | null;
  totalActiveSeconds: number;
  resetCount: number;
  maxResets: number;
  note: string | null;
  lastHeartbeatAt: string | null;
  createdAt: string;
  /** Hạn mức proxy riêng của Key (null = theo gói) */
  proxyQuota?: number | null;
}

export function remainingSecondsOf(key: LicenseKey, now = Date.now()): number | null {
  if (key.planType === 'LIFETIME' || !key.expiresAt) return null;
  return Math.max(0, Math.floor((key.expiresAt.getTime() - now) / 1000));
}

export function licenseView(key: LicenseKey): LicenseView {
  const plan = PLANS[key.planType as PlanId] ?? PLANS.TRIAL_3D;
  return {
    id: key.id,
    keyCode: key.keyCode,
    planType: key.planType as PlanId,
    planName: plan.name,
    planShortName: plan.shortName,
    priceVnd: key.priceVnd,
    priceLabel: plan.priceLabel,
    status: key.status,
    isLifetime: plan.durationDays === null,
    boundHwid: key.boundHwid,
    activatedAt: key.activatedAt?.toISOString() ?? null,
    expiresAt: key.expiresAt?.toISOString() ?? null,
    remainingSeconds: remainingSecondsOf(key),
    totalActiveSeconds: key.totalActiveSeconds,
    resetCount: key.resetCount,
    maxResets: key.maxResets,
    note: key.note,
    lastHeartbeatAt: key.lastHeartbeatAt?.toISOString() ?? null,
    createdAt: key.createdAt.toISOString(),
    proxyQuota: key.proxyQuota
  };
}

const activateSchema = z.object({
  keyCode: z.string().min(6).max(120),
  hwid: z.string().min(8).max(200),
  deviceInfo: z.record(z.unknown()).optional()
});

export async function activateLicense(input: unknown) {
  const data = activateSchema.parse(input);
  const keyCode = data.keyCode.trim().toUpperCase();

  let key = await prisma.licenseKey.findUnique({ where: { keyCode } });
  if (!key) throw notFound('License Key không tồn tại. Vui lòng kiểm tra lại.', 'LICENSE_NOT_FOUND');

  if (key.status === 'REVOKED') {
    throw forbidden('Key này đã bị khóa bởi Admin. Vui lòng liên hệ hỗ trợ.', 'LICENSE_REVOKED');
  }
  if (key.expiresAt && key.expiresAt.getTime() < Date.now()) {
    if (key.status !== 'EXPIRED') {
      key = await prisma.licenseKey.update({ where: { id: key.id }, data: { status: 'EXPIRED' } });
    }
    throw forbidden('Gói đã hết hạn. Vui lòng gia hạn để tiếp tục sử dụng.', 'LICENSE_EXPIRED');
  }

  if (!key.boundHwid) {
    // Kích hoạt lần đầu (hoặc sau khi Admin reset HWID)
    const now = new Date();
    key = await prisma.licenseKey.update({
      where: { id: key.id },
      data: {
        boundHwid: data.hwid,
        status: 'ACTIVE',
        activatedAt: key.activatedAt ?? now,
        expiresAt: key.expiresAt ?? expiryFromPlan(key.planType as PlanId, now),
        lastHeartbeatAt: now
      }
    });
  } else if (key.boundHwid !== data.hwid) {
    throw forbidden(
      'Key này đã được kích hoạt trên thiết bị khác. Mỗi Key chỉ dùng cho 1 máy duy nhất. Liên hệ Admin để hỗ trợ reset máy.',
      'HWID_MISMATCH'
    );
  } else {
    key = await prisma.licenseKey.update({
      where: { id: key.id },
      data: { status: 'ACTIVE', lastHeartbeatAt: new Date() }
    });
  }

  const token = signLicenseToken(key, data.hwid);
  return { token, license: licenseView(key), serverTime: new Date().toISOString() };
}

export async function heartbeatLicense(key: LicenseKey, hwid?: string) {
  if (hwid && key.boundHwid && hwid !== key.boundHwid) {
    throw forbidden('Mã máy không khớp với Key.', 'HWID_MISMATCH');
  }
  if (key.expiresAt && key.expiresAt.getTime() < Date.now()) {
    await prisma.licenseKey.update({ where: { id: key.id }, data: { status: 'EXPIRED' } });
    throw forbidden('Gói đã hết hạn. Vui lòng gia hạn để tiếp tục sử dụng.', 'LICENSE_EXPIRED');
  }

  const now = new Date();
  const last = key.lastHeartbeatAt?.getTime() ?? now.getTime();
  // Cộng dồn thời gian hoạt động, giới hạn 120s/lần để tránh inflate khi tab bị treo
  const deltaSeconds = Math.min(120, Math.max(0, Math.floor((now.getTime() - last) / 1000)));

  const updated = await prisma.licenseKey.update({
    where: { id: key.id },
    data: {
      totalActiveSeconds: key.totalActiveSeconds + deltaSeconds,
      lastHeartbeatAt: now
    }
  });

  return {
    license: licenseView(updated),
    remainingSeconds: remainingSecondsOf(updated),
    totalActiveSeconds: updated.totalActiveSeconds,
    isLifetime: updated.planType === 'LIFETIME' || !updated.expiresAt,
    status: updated.status,
    serverTime: now.toISOString()
  };
}

// ───────────────────────── ADMIN ─────────────────────────

const generateSchema = z.object({
  planType: z.string(),
  quantity: z.number().int().min(1).max(200).default(1),
  note: z.string().max(300).optional()
});

export async function generateKeys(input: unknown) {
  const data = generateSchema.parse(input);
  if (!isPlanId(data.planType)) throw badRequest('Gói không hợp lệ.', 'INVALID_PLAN');
  const plan = PLANS[data.planType];
  const created: LicenseKey[] = [];

  for (let i = 0; i < data.quantity; i += 1) {
    let keyCode = generateKeyCode(plan.id);
    // đảm bảo unique
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const exists = await prisma.licenseKey.findUnique({ where: { keyCode } });
      if (!exists) break;
      keyCode = generateKeyCode(plan.id);
    }
    const key = await prisma.licenseKey.create({
      data: {
        keyCode,
        planType: plan.id,
        priceVnd: plan.priceVnd,
        durationDays: plan.durationDays,
        status: 'UNUSED',
        maxResets: 2,
        note: data.note?.trim() || `Phát hành ${plan.shortName} · ${new Date().toLocaleDateString('vi-VN')}`
      }
    });
    created.push(key);
  }

  return created.map(licenseView);
}

export async function listKeys(query: {
  status?: string;
  planType?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(200, Math.max(5, Number(query.pageSize) || 20));
  const where: Record<string, unknown> = {};
  if (query.status && query.status !== 'ALL') where.status = query.status;
  if (query.planType && query.planType !== 'ALL') where.planType = query.planType;
  if (query.search) {
    where.OR = [
      { keyCode: { contains: query.search.trim().toUpperCase() } },
      { boundHwid: { contains: query.search.trim() } },
      { note: { contains: query.search.trim() } }
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.licenseKey.count({ where }),
    prisma.licenseKey.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize
    })
  ]);

  const ids = rows.map((row) => row.id);
  const [quotaRows, groups] = await Promise.all([
    prisma.appSetting.findMany({ where: { key: { startsWith: 'plan.proxyQuota.' } } }),
    ids.length
      ? prisma.proxyNode.groupBy({ by: ['assignedKeyId'], where: { assignedKeyId: { in: ids } }, _count: { _all: true } })
      : Promise.resolve([])
  ]);
  const planQuota = new Map(quotaRows.map((row) => [row.key.replace('plan.proxyQuota.', ''), Number(row.value)]));
  const counts = new Map(groups.map((group) => [group.assignedKeyId, group._count._all]));

  return {
    total,
    page,
    pageSize,
    items: rows.map((row) => ({
      ...licenseView(row),
      proxyQuota: row.proxyQuota,
      proxyCount: counts.get(row.id) ?? 0,
      effectiveProxyQuota:
        typeof row.proxyQuota === 'number'
          ? row.proxyQuota
          : (planQuota.get(row.planType) ?? PLAN_PROXY_QUOTA[row.planType as PlanId] ?? 1)
    }))
  };
}

export async function resetHwid(id: string) {
  const key = await prisma.licenseKey.findUnique({ where: { id } });
  if (!key) throw notFound('Không tìm thấy Key.');
  if (key.resetCount >= key.maxResets) {
    throw new AppError(409, `Key đã dùng hết ${key.maxResets} lần reset HWID.`, 'RESET_LIMIT');
  }
  const updated = await prisma.licenseKey.update({
    where: { id },
    data: {
      boundHwid: null,
      resetCount: { increment: 1 },
      status: key.expiresAt && key.expiresAt.getTime() < Date.now() ? 'EXPIRED' : 'UNUSED'
    }
  });
  return licenseView(updated);
}

const patchSchema = z.object({
  action: z.enum(['EXTEND', 'REVOKE', 'UNREVOKE', 'NOTE', 'MAX_RESETS']).optional(),
  days: z.number().int().min(1).max(3650).optional(),
  note: z.string().max(300).optional(),
  maxResets: z.number().int().min(0).max(50).optional(),
  /** null = dùng hạn mức mặc định của gói */
  proxyQuota: z.number().int().min(0).max(1000).nullable().optional()
});

export async function patchKey(id: string, input: unknown) {
  const data = patchSchema.parse(input);
  const key = await prisma.licenseKey.findUnique({ where: { id } });
  if (!key) throw notFound('Không tìm thấy Key.');

  const update: Record<string, unknown> = {};

  if (data.action === 'EXTEND') {
    const days = data.days ?? 30;
    const base =
      key.expiresAt && key.expiresAt.getTime() > Date.now() ? key.expiresAt.getTime() : Date.now();
    update.expiresAt = new Date(base + days * 86_400_000);
    update.status = key.status === 'REVOKED' ? 'REVOKED' : 'ACTIVE';
    if (key.durationDays !== null) update.durationDays = key.durationDays + days;
  }
  if (data.action === 'REVOKE') update.status = 'REVOKED';
  if (data.action === 'UNREVOKE') {
    update.status =
      key.expiresAt && key.expiresAt.getTime() < Date.now()
        ? 'EXPIRED'
        : key.boundHwid
          ? 'ACTIVE'
          : 'UNUSED';
  }
  if (data.action === 'NOTE') update.note = data.note ?? '';
  if (data.action === 'MAX_RESETS' && data.maxResets !== undefined) update.maxResets = data.maxResets;
  if (data.proxyQuota !== undefined) update.proxyQuota = data.proxyQuota;

  const updated = await prisma.licenseKey.update({ where: { id }, data: update });
  return licenseView(updated);
}

export async function deleteKey(id: string) {
  await prisma.licenseKey.delete({ where: { id } });
  return { ok: true };
}

export async function adminStats() {
  const [keys, activeKeys, revoked, accounts, proxies, liveProxies, jobs, completedJobs, gateways, tokens] =
    await Promise.all([
      prisma.licenseKey.count(),
      prisma.licenseKey.count({ where: { status: 'ACTIVE' } }),
      prisma.licenseKey.count({ where: { status: 'REVOKED' } }),
      prisma.museAccount.count(),
      prisma.proxyNode.count(),
      prisma.proxyNode.count({ where: { status: 'LIVE' } }),
      prisma.batchJob.count(),
      prisma.batchJob.count({ where: { status: 'COMPLETED' } }),
      prisma.apiGatewayKey.count(),
      prisma.tokenUsageLog.aggregate({ _sum: { totalTokens: true, estimatedCostUsd: true } })
    ]);

  const revenue = await prisma.licenseKey.aggregate({
    where: { status: { in: ['ACTIVE', 'EXPIRED'] } },
    _sum: { priceVnd: true }
  });

  return {
    keys,
    activeKeys,
    revokedKeys: revoked,
    accounts,
    proxies,
    liveProxies,
    jobs,
    completedJobs,
    gateways,
    totalTokens: tokens._sum.totalTokens ?? 0,
    totalCostUsd: tokens._sum.estimatedCostUsd ?? 0,
    estimatedRevenueVnd: revenue._sum.priceVnd ?? 0
  };
}
