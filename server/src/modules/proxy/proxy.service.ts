import type { MuseAccount, ProxyNode } from '@prisma/client';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { AppError, badRequest, notFound } from '../../lib/http.js';
import { decryptSecret, encryptSecret } from '../../lib/crypto.js';
import { realtime } from '../../lib/realtime.js';
import { checkProxy } from './proxy.checker.js';
import { normalizeRegion, parseProxyBulk, type ProxyProtocolId } from './proxy.parser.js';

export interface ProxyView {
  id: string;
  label: string | null;
  protocol: string;
  host: string;
  port: number;
  regionCode: string;
  status: string;
  pingMs: number | null;
  exitIp: string | null;
  rotationCount: number;
  failCount: number;
  hasAuth: boolean;
  username: string | null;
  password: string | null;
  assignedAccountId: string | null;
  assignedAccountLabel: string | null;
  /** LOCAL = khách tự nhập · ADMIN = admin cấp (chỉ đọc trên máy khách) */
  source: string;
  remoteId: string | null;
  assignedKeyId: string | null;
  assignedKeyCode: string | null;
  lastCheckedAt: string | null;
  lastRotatedAt: string | null;
  createdAt: string;
}

export interface RotationConfigView {
  enabled247: boolean;
  rotateIntervalMinutes: number;
  rotateAfterJobs: number;
  maxPingMs: number;
  allowedRegions: string[];
  autoRetry: boolean;
  concurrency: number;
  loadBalanceStrategy: string;
  cooldownMinSeconds: number;
  cooldownMaxSeconds: number;
  nextRotationAt: string | null;
  lastRotationAt: string | null;
  updatedAt: string;
}

type ProxyWithAccount = ProxyNode & {
  assignedAccount?: MuseAccount | null;
  assignedKey?: { keyCode: string } | null;
};

// ── Engine state ──
let lastIntervalRotationAt = Date.now();

export async function getRotationConfig() {
  return prisma.proxyRotationConfig.upsert({
    where: { id: 'singleton' },
    update: {},
    create: { id: 'singleton' }
  });
}

export function allowedRegionList(raw: string): string[] {
  return raw
    .split(',')
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean);
}

export async function getConfigView(): Promise<RotationConfigView> {
  const cfg = await getRotationConfig();
  const enabled = cfg.enabled247;
  return {
    enabled247: enabled,
    rotateIntervalMinutes: cfg.rotateIntervalMinutes,
    rotateAfterJobs: cfg.rotateAfterJobs,
    maxPingMs: cfg.maxPingMs,
    allowedRegions: allowedRegionList(cfg.allowedRegions),
    autoRetry: cfg.autoRetry,
    concurrency: cfg.concurrency,
    loadBalanceStrategy: cfg.loadBalanceStrategy,
    cooldownMinSeconds: cfg.cooldownMinSeconds,
    cooldownMaxSeconds: cfg.cooldownMaxSeconds,
    nextRotationAt:
      enabled && cfg.rotateIntervalMinutes > 0
        ? new Date(lastIntervalRotationAt + cfg.rotateIntervalMinutes * 60_000).toISOString()
        : null,
    lastRotationAt: new Date(lastIntervalRotationAt).toISOString(),
    updatedAt: cfg.updatedAt.toISOString()
  };
}

export async function updateRotationConfig(input: Record<string, unknown>): Promise<RotationConfigView> {
  const cfg = await getRotationConfig();
  const data: Record<string, unknown> = {};

  if (typeof input.enabled247 === 'boolean') data.enabled247 = input.enabled247;
  if (input.rotateIntervalMinutes !== undefined) {
    const n = Math.round(Number(input.rotateIntervalMinutes));
    if (!Number.isFinite(n) || n < 1 || n > 1440) throw badRequest('Chu kỳ xoay phải từ 1 đến 1440 phút.');
    data.rotateIntervalMinutes = n;
  }
  if (input.rotateAfterJobs !== undefined) {
    const n = Math.round(Number(input.rotateAfterJobs));
    if (!Number.isFinite(n) || n < 1 || n > 200) throw badRequest('Số tác vụ xoay phải từ 1 đến 200.');
    data.rotateAfterJobs = n;
  }
  if (input.maxPingMs !== undefined) {
    const n = Math.round(Number(input.maxPingMs));
    if (!Number.isFinite(n) || n < 100 || n > 60_000) throw badRequest('Ngưỡng ping không hợp lệ.');
    data.maxPingMs = n;
  }
  if (input.allowedRegions !== undefined) {
    const list = Array.isArray(input.allowedRegions)
      ? (input.allowedRegions as string[])
      : String(input.allowedRegions).split(',');
    const cleaned = [...new Set(list.map((r) => normalizeRegion(r, '')).filter(Boolean))];
    if (!cleaned.length) throw badRequest('Cần ít nhất 1 vùng hỗ trợ.');
    data.allowedRegions = cleaned.join(',');
  }
  if (typeof input.autoRetry === 'boolean') data.autoRetry = input.autoRetry;
  if (input.concurrency !== undefined) {
    const n = Math.round(Number(input.concurrency));
    if (!Number.isFinite(n) || n < 1 || n > 5) throw badRequest('Số luồng song song phải từ 1 đến 5.');
    data.concurrency = n;
  }
  if (typeof input.loadBalanceStrategy === 'string') {
    if (!['ROUND_ROBIN', 'LEAST_LOADED', 'STICKY_REGION'].includes(input.loadBalanceStrategy)) {
      throw badRequest('Chiến lược điều phối không hợp lệ.');
    }
    data.loadBalanceStrategy = input.loadBalanceStrategy;
  }
  if (input.cooldownMinSeconds !== undefined || input.cooldownMaxSeconds !== undefined) {
    const min = Math.round(Number(input.cooldownMinSeconds ?? cfg.cooldownMinSeconds));
    const max = Math.round(Number(input.cooldownMaxSeconds ?? cfg.cooldownMaxSeconds));
    if (min < 0 || max < min || max > 600) throw badRequest('Cooldown không hợp lệ.');
    data.cooldownMinSeconds = min;
    data.cooldownMaxSeconds = max;
  }

  await prisma.proxyRotationConfig.update({ where: { id: 'singleton' }, data });
  if (data.enabled247 === true) lastIntervalRotationAt = Date.now();
  realtime.broadcast('proxy:config_update', {});
  return getConfigView();
}

export function proxyView(node: ProxyWithAccount): ProxyView {
  return {
    id: node.id,
    label: node.label,
    protocol: node.protocol,
    host: node.host,
    port: node.port,
    regionCode: node.regionCode,
    status: node.status,
    pingMs: node.pingMs,
    exitIp: node.exitIp,
    rotationCount: node.rotationCount,
    failCount: node.failCount,
    hasAuth: Boolean(node.usernameEncrypted),
    username: node.usernameEncrypted ? decryptSecret(node.usernameEncrypted) : null,
    password: node.passwordEncrypted ? decryptSecret(node.passwordEncrypted) : null,
    assignedAccountId: node.assignedAccountId,
    assignedAccountLabel: node.assignedAccount?.label ?? null,
    source: node.source,
    remoteId: node.remoteId,
    assignedKeyId: node.assignedKeyId,
    assignedKeyCode: node.assignedKey?.keyCode ?? null,
    lastCheckedAt: node.lastCheckedAt?.toISOString() ?? null,
    lastRotatedAt: node.lastRotatedAt?.toISOString() ?? null,
    createdAt: node.createdAt.toISOString()
  };
}

export async function listProxies(): Promise<ProxyView[]> {
  const rows = await prisma.proxyNode.findMany({
    include: { assignedAccount: true, assignedKey: { select: { keyCode: true } } }
  });
  return sortHealthyFirst(rows).map(proxyView);
}

const STATUS_RANK: Record<string, number> = { LIVE: 0, SLOW: 1, DEAD: 2, QUARANTINED: 3 };

/** Proxy đang sống luôn đứng trên proxy lỗi; trong cùng trạng thái ưu tiên ping thấp. */
export function sortHealthyFirst<T extends { status: string; pingMs: number | null; createdAt: Date }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const rank = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
    if (rank !== 0) return rank;
    const ping = (a.pingMs ?? Number.MAX_SAFE_INTEGER) - (b.pingMs ?? Number.MAX_SAFE_INTEGER);
    if (ping !== 0) return ping;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });
}

export async function getProxy(id: string) {
  const node = await prisma.proxyNode.findUnique({
    where: { id },
    include: { assignedAccount: true }
  });
  if (!node) throw notFound('Không tìm thấy proxy.');
  return node;
}

export async function proxyStats() {
  const [all, cfg, logs] = await Promise.all([
    prisma.proxyNode.findMany({ select: { status: true, assignedAccountId: true, regionCode: true } }),
    getRotationConfig(),
    prisma.proxyRotationLog.findFirst({ orderBy: { createdAt: 'desc' } })
  ]);

  const count = (predicate: (p: (typeof all)[number]) => boolean) => all.filter(predicate).length;

  return {
    total: all.length,
    live: count((p) => p.status === 'LIVE'),
    slow: count((p) => p.status === 'SLOW'),
    dead: count((p) => p.status === 'DEAD'),
    quarantined: count((p) => p.status === 'QUARANTINED'),
    assigned: count((p) => Boolean(p.assignedAccountId)),
    spare: count((p) => !p.assignedAccountId && (p.status === 'LIVE' || p.status === 'SLOW')),
    rotationEnabled: cfg.enabled247,
    lastRotationAt: logs?.createdAt.toISOString() ?? null
  };
}

export async function importProxies(input: {
  text: string;
  region?: string;
  protocol?: string;
}): Promise<{ imported: number; skipped: number; invalid: string[] }> {
  const cfg = await getRotationConfig();
  const defaultRegion = normalizeRegion(input.region, 'US');
  const { items, invalid } = parseProxyBulk(input.text ?? '', defaultRegion);
  if (!items.length) {
    throw badRequest(
      invalid.length
        ? 'Không đọc được proxy nào. Kiểm tra định dạng: ip:port hoặc ip:port:user:pass.'
        : 'Danh sách proxy trống.'
    );
  }

  let imported = 0;
  let skipped = 0;

  for (const item of items) {
    const existing = await prisma.proxyNode.findFirst({
      where: { host: item.host, port: item.port, protocol: item.protocol as ProxyProtocolId }
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    const created = await prisma.proxyNode.create({
      data: {
        label: item.label ?? `${item.regionCode ?? defaultRegion} · ${item.host}:${item.port}`,
        protocol: item.protocol,
        host: item.host,
        port: item.port,
        usernameEncrypted: item.username ? encryptSecret(item.username) : null,
        passwordEncrypted: item.password ? encryptSecret(item.password) : null,
        regionCode: normalizeRegion(item.regionCode, defaultRegion),
        status: 'LIVE',
        pingMs: null
      }
    });
    imported += 1;
    void runHealthCheck(created.id);
  }

  await prisma.proxyRotationLog.create({
    data: {
      type: 'IMPORT',
      message: `Nhập ${imported} proxy mới (bỏ qua ${skipped} trùng, ${invalid.length} dòng lỗi) · vùng mặc định ${defaultRegion}`
    }
  });

  // Tự động gán proxy sạch cho tài khoản chưa có proxy
  const accountsWithoutProxy = await prisma.museAccount.findMany({
    where: { proxy: null },
    select: { id: true, label: true }
  });
  for (const acc of accountsWithoutProxy) {
    try {
      await assignCleanProxy(acc.id);
    } catch {
      /* kho chưa đủ proxy */
    }
  }

  realtime.broadcast('proxy:imported', { imported, skipped });
  void proxyStats();
  return { imported, skipped, invalid };
}

async function runHealthCheck(id: string) {
  try {
    await testProxy(id, { silent: true });
  } catch {
    /* ignore */
  }
}

export async function testProxy(id: string, options: { silent?: boolean } = {}) {
  const node = await getProxy(id);
  const cfg = await getRotationConfig();
  const result = await checkProxy(node, { maxPingMs: cfg.maxPingMs });

  const status = result.ok ? result.status : node.status === 'QUARANTINED' ? 'QUARANTINED' : 'DEAD';
  const updated = await prisma.proxyNode.update({
    where: { id },
    data: {
      pingMs: result.pingMs,
      status,
      exitIp: result.exitIp ?? node.exitIp,
      lastCheckedAt: new Date(),
      failCount: result.ok ? 0 : { increment: 1 }
    },
    include: { assignedAccount: true }
  });

  if (!options.silent) {
    await prisma.proxyRotationLog.create({
      data: {
        proxyId: updated.id,
        proxyLabel: updated.label,
        type: 'HEALTHCHECK',
        message: result.ok
          ? `Kiểm tra ${updated.label ?? updated.host}: ${result.pingMs}ms${result.exitIp ? ` · IP ${result.exitIp}` : ''}`
          : `Proxy ${updated.label ?? updated.host} lỗi: ${result.error ?? 'không phản hồi'}`
      }
    });
  }

  realtime.broadcast('proxy:status_update', {
    id: updated.id,
    status: updated.status,
    pingMs: updated.pingMs,
    exitIp: updated.exitIp
  });

  // Nếu proxy đang gắn tài khoản mà chết → failover ngay
  if (!result.ok && updated.assignedAccountId) {
    await failoverAccountProxy(updated.assignedAccountId, `Proxy ${updated.label ?? updated.host} không phản hồi`);
  }

  return { proxy: proxyView(updated), health: result };
}

export async function deleteProxy(id: string) {
  const node = await getProxy(id);
  if (node.source === 'ADMIN') {
    throw new AppError(409, 'Proxy do Admin cấp — không thể xóa trên máy khách.', 'PROXY_MANAGED');
  }
  await prisma.proxyRotationLog.create({
    data: {
      proxyId: null,
      proxyLabel: node.label,
      type: 'IMPORT',
      message: `Đã xóa proxy ${node.label ?? `${node.host}:${node.port}`}`
    }
  });
  await prisma.proxyNode.delete({ where: { id } });
  realtime.broadcast('proxy:deleted', { id });
  return { ok: true };
}

// ── Assignment & rotation ──

interface RotateOptions {
  type: 'MANUAL' | 'INTERVAL' | 'JOBS' | 'FAILOVER';
  reason?: string;
  quarantineOld?: boolean;
}

async function pickCleanProxy(regionPreference: string[]): Promise<ProxyNode | null> {
  const cfg = await getRotationConfig();
  const allowed = allowedRegionList(cfg.allowedRegions);
  // Máy khách: ưu tiên proxy Admin cấp cho gói trước proxy khách tự nhập.
  const preferAdmin =
    Boolean(config.licenseServerUrl) &&
    (await prisma.proxyNode.count({ where: { source: 'ADMIN', assignedAccountId: null } })) > 0;
  const sourceWhere = preferAdmin ? { source: 'ADMIN' } : {};

  // Ưu tiên vùng mong muốn
  for (const region of regionPreference) {
    if (!allowed.includes(region)) continue;
    const found = await prisma.proxyNode.findFirst({
      where: {
        ...sourceWhere,
        assignedAccountId: null,
        regionCode: region,
        status: 'LIVE',
        pingMs: { not: null, lte: cfg.maxPingMs }
      },
      orderBy: { pingMs: 'asc' }
    });
    if (found) return found;
    const anyPing = await prisma.proxyNode.findFirst({
      where: { ...sourceWhere, assignedAccountId: null, regionCode: region, status: 'LIVE' },
      orderBy: { createdAt: 'asc' }
    });
    if (anyPing) return anyPing;
  }

  // Bất kỳ vùng được phép
  return prisma.proxyNode.findFirst({
    where: { ...sourceWhere, assignedAccountId: null, regionCode: { in: allowed }, status: 'LIVE' },
    orderBy: { pingMs: 'asc' }
  });
}

export async function assignCleanProxy(accountId: string, preferredRegion?: string) {
  const account = await prisma.museAccount.findUnique({
    where: { id: accountId },
    include: { proxy: true }
  });
  if (!account) throw notFound('Không tìm thấy tài khoản Muse.');
  if (account.proxy) return proxyView(account.proxy);

  const candidate = await pickCleanProxy(preferredRegion ? [preferredRegion] : []);
  if (!candidate) throw new AppError(409, 'Kho proxy sạch đã cạn. Vui lòng nhập thêm proxy.', 'NO_PROXY');

  const updated = await prisma.proxyNode.update({
    where: { id: candidate.id },
    data: { assignedAccountId: accountId, lastRotatedAt: new Date() },
    include: { assignedAccount: true }
  });

  await prisma.proxyRotationLog.create({
    data: {
      proxyId: updated.id,
      proxyLabel: updated.label,
      accountId,
      accountLabel: account.label,
      type: 'ASSIGN',
      message: `Gán proxy ${updated.label ?? `${updated.host}:${updated.port}`} (${updated.regionCode}) cho tài khoản ${account.label}`
    }
  });

  realtime.broadcast('proxy:rotated', { accountId, proxyId: updated.id });
  return proxyView(updated);
}

export async function rotateAccountProxy(
  accountId: string,
  options: RotateOptions = { type: 'MANUAL' }
) {
  const account = await prisma.museAccount.findUnique({
    where: { id: accountId },
    include: { proxy: true }
  });
  if (!account) throw notFound('Không tìm thấy tài khoản Muse.');

  const oldProxy = account.proxy;
  const preferred = oldProxy && oldProxy.regionCode ? [oldProxy.regionCode] : [];
  const candidate = await pickCleanProxy(preferred);
  if (!candidate) {
    throw new AppError(409, 'Không còn proxy sạch dự phòng để xoay vòng.', 'NO_PROXY_LEFT');
  }

  await prisma.$transaction(async (tx) => {
    if (oldProxy) {
      await tx.proxyNode.update({
        where: { id: oldProxy.id },
        data: {
          assignedAccountId: null,
          lastRotatedAt: new Date(),
          status: options.quarantineOld ? 'QUARANTINED' : oldProxy.status,
          failCount: options.quarantineOld ? { increment: 1 } : oldProxy.failCount
        }
      });
    }
    await tx.proxyNode.update({
      where: { id: candidate.id },
      data: {
        assignedAccountId: accountId,
        lastRotatedAt: new Date(),
        rotationCount: { increment: 1 },
        status: 'LIVE'
      }
    });
    if (account.status === 'ERROR') {
      await tx.museAccount.update({
        where: { id: accountId },
        data: { status: 'ONLINE', lastError: null }
      });
    }
  });

  const logMessage = oldProxy
    ? `Xoay proxy ${oldProxy.label ?? `${oldProxy.host}:${oldProxy.port}`} → ${candidate.label ?? `${candidate.host}:${candidate.port}`} (${candidate.regionCode}) cho ${account.label}`
    : `Gán proxy ${candidate.label ?? `${candidate.host}:${candidate.port}`} cho ${account.label}`;

  await prisma.proxyRotationLog.create({
    data: {
      proxyId: candidate.id,
      proxyLabel: candidate.label,
      accountId,
      accountLabel: account.label,
      type: options.type,
      message: options.reason ? `${logMessage} · Lý do: ${options.reason}` : logMessage
    }
  });

  if (options.type === 'INTERVAL') lastIntervalRotationAt = Date.now();

  realtime.broadcast('proxy:rotated', {
    accountId,
    accountLabel: account.label,
    from: oldProxy?.label ?? null,
    to: candidate.label,
    type: options.type
  });

  const view = await prisma.proxyNode.findUnique({
    where: { id: candidate.id },
    include: { assignedAccount: true }
  });
  return proxyView(view!);
}

export async function failoverAccountProxy(accountId: string, reason: string) {
  try {
    return await rotateAccountProxy(accountId, {
      type: 'FAILOVER',
      reason,
      quarantineOld: true
    });
  } catch (error) {
    await prisma.museAccount.update({
      where: { id: accountId },
      data: {
        status: 'ERROR',
        lastError: error instanceof Error ? error.message : 'Không thể đổi proxy dự phòng'
      }
    });
    realtime.broadcast('account:status_update', { id: accountId, status: 'ERROR' });
    return null;
  }
}

export async function rotateAllProxies(reason: string) {
  const accounts = await prisma.museAccount.findMany({
    where: { proxy: { isNot: null } },
    select: { id: true, label: true }
  });

  const results: Array<{ accountId: string; ok: boolean; error?: string }> = [];
  for (const account of accounts) {
    try {
      await rotateAccountProxy(account.id, { type: 'INTERVAL', reason });
      results.push({ accountId: account.id, ok: true });
    } catch (error) {
      results.push({
        accountId: account.id,
        ok: false,
        error: error instanceof Error ? error.message : 'lỗi'
      });
    }
  }
  return results;
}

/** Tick của engine 24/7 — gọi định kỳ bởi scheduler */
export async function rotationTick(): Promise<{ rotated: boolean; results?: unknown[] }> {
  const cfg = await getRotationConfig();
  if (!cfg.enabled247 || cfg.rotateIntervalMinutes <= 0) return { rotated: false };
  const dueAt = lastIntervalRotationAt + cfg.rotateIntervalMinutes * 60_000;
  if (Date.now() < dueAt) return { rotated: false };

  const results = await rotateAllProxies(`Chu kỳ 24/7 · mỗi ${cfg.rotateIntervalMinutes} phút`);
  lastIntervalRotationAt = Date.now();
  await prisma.proxyRotationLog.create({
    data: {
      type: 'INTERVAL',
      message: `Bộ xoay 24/7: đã xoay proxy cho ${results.filter((r) => r.ok).length}/${results.length} tài khoản`
    }
  });
  realtime.broadcast('proxy:rotation_tick', { count: results.length });
  return { rotated: true, results };
}

export async function healthCheckAll(options: { silent?: boolean } = {}) {
  const nodes = await prisma.proxyNode.findMany({ include: { assignedAccount: true } });
  const results: Array<{ id: string; status: string; pingMs: number | null }> = [];
  const cfg = await getRotationConfig();

  for (const node of nodes) {
    try {
      const result = await checkProxy(node, { maxPingMs: cfg.maxPingMs });
      const status = result.ok
        ? result.status
        : node.status === 'QUARANTINED'
          ? 'QUARANTINED'
          : 'DEAD';
      const updated = await prisma.proxyNode.update({
        where: { id: node.id },
        data: {
          status,
          pingMs: result.pingMs,
          exitIp: result.exitIp ?? node.exitIp,
          lastCheckedAt: new Date(),
          failCount: result.ok ? 0 : { increment: 1 }
        },
        select: { id: true, status: true, pingMs: true, assignedAccountId: true, label: true }
      });
      results.push({ id: updated.id, status: updated.status, pingMs: updated.pingMs });

      if (!result.ok && updated.assignedAccountId) {
        await failoverAccountProxy(updated.assignedAccountId, `Health-check: ${updated.label ?? 'proxy'} không phản hồi`);
      }
    } catch {
      /* bỏ qua node lỗi */
    }
  }

  await prisma.proxyRotationLog.create({
    data: {
      type: 'HEALTHCHECK',
      message: `Health-check toàn bộ ${nodes.length} proxy · ${results.filter((r) => r.status === 'LIVE' || r.status === 'SLOW').length} đang sống`
    }
  });

  realtime.broadcast('proxy:healthcheck', { results });
  if (!options.silent) void proxyStats();
  return results;
}

/**
 * Thử lại toàn bộ proxy đang ở trạng thái lỗi (DEAD / QUARANTINED).
 * Proxy hồi phục sẽ tự trở về nhóm LIVE và được đẩy lên đầu danh sách.
 */
export async function retryFailedProxies() {
  const nodes = await prisma.proxyNode.findMany({
    where: { status: { in: ['DEAD', 'QUARANTINED'] } },
    orderBy: { failCount: 'desc' }
  });

  const results: Array<{ id: string; ok: boolean; status: string; pingMs: number | null }> = [];
  for (const node of nodes) {
    try {
      const result = await testProxy(node.id, { silent: true });
      results.push({
        id: node.id,
        ok: result.health.ok,
        status: result.proxy.status,
        pingMs: result.proxy.pingMs
      });
    } catch {
      results.push({ id: node.id, ok: false, status: node.status, pingMs: node.pingMs });
    }
  }

  const recovered = results.filter((item) => item.ok).length;
  if (nodes.length) {
    await prisma.proxyRotationLog.create({
      data: {
        type: 'HEALTHCHECK',
        message: `Thử lại ${nodes.length} proxy lỗi · ${recovered} đã hoạt động lại`
      }
    });
  }
  realtime.broadcast('proxy:retry_failed', { attempted: nodes.length, recovered });
  return { attempted: nodes.length, recovered, results };
}
