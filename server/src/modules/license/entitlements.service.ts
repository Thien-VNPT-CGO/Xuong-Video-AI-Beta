import type { LicenseKey, ProxyProtocol, ProxyStatus } from '@prisma/client';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { decryptSecret, encryptSecret } from '../../lib/crypto.js';
import { PLAN_IDS, type PlanId } from '../../lib/plans.js';

function clientLicenseMode(): boolean {
  return Boolean(config.licenseServerUrl);
}

/**
 * Hạn mức proxy mặc định theo gói. Admin có thể ghi đè từng gói
 * (AppSetting `plan.proxyQuota.<PLAN>`) hoặc từng Key (`LicenseKey.proxyQuota`).
 */
export const PLAN_PROXY_QUOTA: Record<PlanId, number> = {
  TRIAL_3D: 1,
  MONTH_1: 5,
  MONTH_3: 15,
  YEAR_1: 30,
  LIFETIME: 100
};

export interface EntitlementProxy {
  remoteId: string;
  label: string | null;
  protocol: string;
  host: string;
  port: number;
  username: string | null;
  password: string | null;
  regionCode: string;
  status: string;
  pingMs: number | null;
  exitIp: string | null;
}

export interface EntitlementAccount {
  remoteId: string;
  label: string;
  email: string;
  authMode: string;
  password: string | null;
  token: string | null;
  /** Phiên Muse đang mở trên máy chủ bản quyền (nếu có) */
  sessionToken: string | null;
  sessionExpiresAt: string | null;
  lastLoginAt: string | null;
  status: string;
  dailyLimit: number;
  inPool: boolean;
  note: string | null;
}

export interface Entitlements {
  plan: string;
  proxyQuota: number;
  proxies: EntitlementProxy[];
  accounts: EntitlementAccount[];
  serverTime: string;
}

export async function planProxyQuota(plan: string): Promise<number> {
  if (!PLAN_IDS.includes(plan as PlanId)) return 1;
  const row = await prisma.appSetting.findUnique({ where: { key: `plan.proxyQuota.${plan}` } });
  if (row) {
    const parsed = Number(row.value);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
  }
  return PLAN_PROXY_QUOTA[plan as PlanId];
}

export async function resolveProxyQuota(key: Pick<LicenseKey, 'planType' | 'proxyQuota'>): Promise<number> {
  if (typeof key.proxyQuota === 'number' && key.proxyQuota >= 0) return key.proxyQuota;
  return planProxyQuota(key.planType);
}

/** Danh sách proxy + tài khoản admin cấp cho Key (chạy trên máy chủ bản quyền). */
export async function buildEntitlements(key: LicenseKey): Promise<Entitlements> {
  const [quota, proxies, accounts] = await Promise.all([
    resolveProxyQuota(key),
    prisma.proxyNode.findMany({ where: { assignedKeyId: key.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    key.planType === 'LIFETIME'
      ? prisma.museAccount.findMany({ where: { source: 'ADMIN' }, orderBy: { createdAt: 'asc' } })
      : Promise.resolve([])
  ]);

  const proxyItems: EntitlementProxy[] = proxies.map((node) => ({
    remoteId: node.id,
    label: node.label,
    protocol: node.protocol,
    host: node.host,
    port: node.port,
    username: decryptSecret(node.usernameEncrypted) || null,
    password: decryptSecret(node.passwordEncrypted) || null,
    regionCode: node.regionCode,
    status: node.status,
    pingMs: node.pingMs,
    exitIp: node.exitIp
  }));

  const accountItems: EntitlementAccount[] = accounts
    .map((account) => {
      let credential: { mode?: string; password?: string; token?: string } = {};
      try {
        credential = JSON.parse(decryptSecret(account.credentialsEncrypted) || '{}');
      } catch {
        credential = {};
      }
      return {
        remoteId: account.id,
        label: account.label,
        email: account.email,
        authMode: account.authMode,
        password: credential.password ?? null,
        token: credential.token ?? null,
        sessionToken: decryptSecret(account.sessionEncrypted) || null,
        sessionExpiresAt: account.sessionExpiresAt?.toISOString() ?? null,
        lastLoginAt: account.lastLoginAt?.toISOString() ?? null,
        status: account.status,
        dailyLimit: account.dailyLimit,
        inPool: account.inPool,
        note: account.note
      };
    })
    .filter((item) => Boolean(item.password || item.token || item.sessionToken || item.authMode === 'SESSION'));

  return {
    plan: key.planType,
    proxyQuota: quota,
    proxies: proxyItems,
    accounts: accountItems,
    serverTime: new Date().toISOString()
  };
}

function normalizeProxyStatus(value: unknown): ProxyStatus {
  const status = String(value ?? '').toUpperCase();
  if (status === 'SLOW' || status === 'DEAD' || status === 'QUARANTINED') return status;
  return 'LIVE';
}

/**
 * Áp dữ liệu admin cấp vào DB máy khách (chỉ chạy ở chế độ CLIENT).
 * - Proxy/tài khoản nguồn ADMIN: thêm mới, cập nhật, hoặc xóa nếu admin thu hồi.
 * - Dữ liệu khách tự tạo (LOCAL) không bị đụng tới.
 */
export async function applyEntitlements(
  payload: Partial<Entitlements> | null | undefined
): Promise<{ proxies: number; accounts: number }> {
  if (!clientLicenseMode()) return { proxies: 0, accounts: 0 };
  const proxies = Array.isArray(payload?.proxies) ? payload!.proxies! : [];
  const accounts = Array.isArray(payload?.accounts) ? payload!.accounts! : [];
  const keepProxyIds = proxies.map((item) => item.remoteId).filter(Boolean);
  const keepAccountIds = accounts.map((item) => item.remoteId).filter(Boolean);

  for (const item of proxies) {
    if (!item?.remoteId) continue;
    const data = {
      label: item.label ?? null,
      protocol: String(item.protocol || 'HTTP') as ProxyProtocol,
      host: item.host,
      port: Number(item.port),
      usernameEncrypted: item.username ? encryptSecret(item.username) : null,
      passwordEncrypted: item.password ? encryptSecret(item.password) : null,
      regionCode: item.regionCode || 'US',
      status: normalizeProxyStatus(item.status),
      source: 'ADMIN',
      remoteId: item.remoteId
    };
    const existing = await prisma.proxyNode.findFirst({ where: { remoteId: item.remoteId, source: 'ADMIN' } });
    if (existing) {
      await prisma.proxyNode.update({ where: { id: existing.id }, data });
    } else {
      await prisma.proxyNode.create({ data });
    }
  }

  const removedProxies = await prisma.proxyNode.deleteMany({
    where: { source: 'ADMIN', remoteId: { notIn: keepProxyIds.length ? keepProxyIds : ['__none__'] } }
  });

  let keptAccounts = 0;
  for (const item of accounts) {
    if (!item?.remoteId || !item.email) continue;
    const credential = {
      mode: item.authMode || 'PASSWORD',
      ...(item.password ? { password: item.password } : {}),
      ...(item.token ? { token: item.token } : {})
    };
    const sessionToken = item.sessionToken || null;
    const sessionExpiresAt = item.sessionExpiresAt ? new Date(item.sessionExpiresAt) : null;
    const sessionValid =
      Boolean(sessionToken && sessionExpiresAt && sessionExpiresAt.getTime() > Date.now());
    const data = {
      label: item.label || item.email,
      email: item.email,
      authMode: item.authMode || 'PASSWORD',
      credentialsEncrypted: encryptSecret(JSON.stringify(credential)),
      note: item.note ?? null,
      inPool: typeof item.inPool === 'boolean' ? item.inPool : true,
      dailyLimit: Number.isFinite(Number(item.dailyLimit))
        ? Math.max(1, Math.min(1000, Math.floor(Number(item.dailyLimit))))
        : 100,
      source: 'ADMIN',
      remoteId: item.remoteId,
      // Chỉ ghi đè phiên khi admin thực sự có phiên mới, tránh xóa phiên khách vừa đăng nhập.
      ...(sessionToken
        ? { sessionEncrypted: encryptSecret(sessionToken), sessionExpiresAt }
        : {}),
      ...(item.lastLoginAt ? { lastLoginAt: new Date(item.lastLoginAt) } : {})
    };
    const existing = await prisma.museAccount.findFirst({ where: { remoteId: item.remoteId, source: 'ADMIN' } });
    if (existing) {
      await prisma.museAccount.update({
        where: { id: existing.id },
        data: { ...data, ...(sessionValid ? { status: 'ONLINE' as const } : {}) }
      });
    } else {
      await prisma.museAccount.create({ data: { ...data, status: sessionValid ? 'ONLINE' : 'OFFLINE' } });
    }
    keptAccounts += 1;
  }

  for (const stale of await prisma.museAccount.findMany({
    where: { source: 'ADMIN', remoteId: { notIn: keepAccountIds.length ? keepAccountIds : ['__none__'] } },
    select: { id: true }
  })) {
    try {
      await prisma.museAccount.delete({ where: { id: stale.id } });
    } catch {
      // Còn job tham chiếu → gỡ khỏi pool thay vì xóa cứng
      await prisma.museAccount.update({ where: { id: stale.id }, data: { inPool: false } });
    }
  }

  return { proxies: keepProxyIds.length, accounts: keptAccounts };
}

/** Xóa toàn bộ dữ liệu admin cấp (dùng khi Key hết hạn / bị khóa). */
export async function clearEntitlements(): Promise<void> {
  if (!clientLicenseMode()) return;
  await prisma.proxyNode.deleteMany({ where: { source: 'ADMIN' } });
  for (const stale of await prisma.museAccount.findMany({ where: { source: 'ADMIN' }, select: { id: true } })) {
    try {
      await prisma.museAccount.delete({ where: { id: stale.id } });
    } catch {
      await prisma.museAccount.update({ where: { id: stale.id }, data: { inPool: false } });
    }
  }
}
