import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { requireAdmin, resolveLicense } from '../../lib/auth.js';
import { prisma } from '../../db.js';
import {
  activateLicense,
  adminStats,
  deleteKey,
  generateKeys,
  heartbeatLicense,
  licenseView,
  listKeys,
  patchKey,
  resetHwid
} from './license.service.js';
import {
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  isTwoFactorEnabled,
  requireTwoFactorCode,
  startTwoFactorSetup,
  verifyTwoFactor
} from './admin2fa.service.js';
import { isClientLicenseMode, remoteActivate, remoteHeartbeat } from './remote.service.js';
import {
  buildEntitlements,
  PLAN_PROXY_QUOTA,
  planProxyQuota,
  resolveProxyQuota
} from './entitlements.service.js';
import {
  deleteProxy,
  healthCheckAll,
  importProxies,
  listProxies,
  proxyStats
} from '../proxy/proxy.service.js';
import { createAccount, deleteAccount, listAccounts, updateAccount } from '../muse/muse.service.js';
import { config, desktopMode } from '../../config.js';
import { PLANS, PLAN_IDS, type PlanId } from '../../lib/plans.js';
import { hardwareHwid } from '../../lib/machine.js';

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ── Chống dò mã Admin: tối đa 8 lần sai / 10 phút / IP ──
const ADMIN_MAX_FAILURES = 8;
const ADMIN_WINDOW_MS = 10 * 60_000;
const adminFailures = new Map<string, number[]>();

function adminFailuresFor(ip: string): number[] {
  const now = Date.now();
  const recent = (adminFailures.get(ip) ?? []).filter((time) => now - time < ADMIN_WINDOW_MS);
  if (recent.length) adminFailures.set(ip, recent);
  else adminFailures.delete(ip);
  return recent;
}

function assertAdminAttemptsAllowed(ip: string): void {
  if (adminFailuresFor(ip).length >= ADMIN_MAX_FAILURES) {
    const err = new Error('Sai quá nhiều lần. Vui lòng thử lại sau 10 phút.');
    (err as any).statusCode = 429;
    (err as any).code = 'ADMIN_LOGIN_THROTTLED';
    throw err;
  }
}

function recordAdminFailure(ip: string): void {
  const recent = [...adminFailuresFor(ip), Date.now()];
  adminFailures.set(ip, recent);
}

export async function licenseRoutes(app: FastifyInstance) {
  const clientMode = isClientLicenseMode();

  // Bản cài khách hàng không có Admin Panel (không thể tự phát hành key tại máy khách).
  if (clientMode) {
    app.addHook('onRequest', async (req) => {
      if (/\/admin(\/|$|\?)/.test(req.url)) {
        const err = new Error('Bản cài này không có Admin Panel.');
        (err as any).statusCode = 404;
        (err as any).code = 'ADMIN_DISABLED';
        throw err;
      }
    });
  }

  // ── Public: kích hoạt key ──
  app.post('/activate', async (req) => {
    if (!clientMode) {
      const result = await activateLicense(req.body);
      const key = await prisma.licenseKey.findFirst({ where: { keyCode: result.license.keyCode } });
      return { ...result, entitlements: key ? await buildEntitlements(key) : null };
    }

    const body = (req.body ?? {}) as { hwid?: string; keyCode?: string };
    const result = await remoteActivate(req.body);
    const local = await prisma.licenseKey.findFirst({ where: { keyCode: result.license.keyCode } });
    if (!local || !body.hwid) {
      throw Object.assign(new Error('Máy chủ bản quyền trả dữ liệu không hợp lệ.'), {
        statusCode: 502,
        code: 'LICENSE_SERVER_BAD_RESPONSE'
      });
    }
    const { signLicenseToken } = await import('../../lib/auth.js');
    return {
      token: signLicenseToken(local, body.hwid),
      license: licenseView(local),
      serverTime: result.serverTime
    };
  });

  // ── Cần license token: nhịp tim + thông tin ──
  app.post('/heartbeat', async (req) => {
    const key = await resolveLicense(req);
    const body = (req.body ?? {}) as { hwid?: string };

    if (clientMode) {
      const result = await remoteHeartbeat(body.hwid || key.boundHwid || '');
      const local = await prisma.licenseKey.findFirst({ where: { keyCode: key.keyCode } });
      return {
        ...result,
        license: local ? licenseView(local) : result.license
      };
    }

    const result = await heartbeatLicense(key, body.hwid);
    return { ...result, entitlements: await buildEntitlements(key) };
  });

  // ── Proxy/tài khoản admin cấp cho Key hiện tại ──
  app.get('/entitlements', async (req) => {
    const key = await resolveLicense(req);
    if (clientMode) return { ...(await buildEntitlements(key)), local: true };
    return buildEntitlements(key);
  });

  app.get('/me', async (req) => {
    const key = await resolveLicense(req);
    return { license: licenseView(key), serverTime: new Date().toISOString() };
  });

  // ── Máy tính chạy tool: HWID phần cứng (chỉ app desktop) ──
  app.get('/machine', async () => {
    if (!desktopMode) return { hwid: null, source: 'BROWSER' as const };
    return { hwid: hardwareHwid(), source: 'HARDWARE' as const };
  });

  app.get('/plans', async () => ({
    plans: Object.values(PLANS).map((plan) => ({
      id: plan.id,
      name: plan.shortName,
      priceVnd: plan.priceVnd,
      durationDays: plan.durationDays
    }))
  }));

  // ── Admin ──
  app.post('/admin/login', async (req) => {
    const ip = req.ip || 'unknown';
    assertAdminAttemptsAllowed(ip);
    const body = (req.body ?? {}) as { adminCode?: string; totp?: string };
    const provided = String(body.adminCode ?? '');
    if (!provided || !safeEqual(provided, config.adminSecret)) {
      recordAdminFailure(ip);
      const err = new Error('Mã quản trị không đúng.');
      (err as any).statusCode = 401;
      (err as any).code = 'ADMIN_CODE_INVALID';
      throw err;
    }

    if (await isTwoFactorEnabled()) {
      const code = String(body.totp ?? '').trim();
      if (!code) {
        const err = new Error('Cần mã xác thực 2FA.');
        (err as any).statusCode = 401;
        (err as any).code = 'ADMIN_2FA_REQUIRED';
        throw err;
      }
      const valid = await verifyTwoFactor(code);
      if (!valid) {
        recordAdminFailure(ip);
        const err = new Error('Mã 2FA không đúng hoặc đã được dùng. Thử mã mới từ ứng dụng xác thực.');
        (err as any).statusCode = 401;
        (err as any).code = 'ADMIN_2FA_INVALID';
        throw err;
      }
    }

    adminFailures.delete(ip);
    const { signAdminToken } = await import('../../lib/auth.js');
    return {
      token: signAdminToken('Mr. Thiên Admin'),
      label: 'Mr. Thiên Admin',
      twoFactorEnabled: await isTwoFactorEnabled()
    };
  });

  app.get('/admin/2fa/status', async (req) => {
    await requireAdmin(req);
    return getTwoFactorStatus();
  });

  app.post('/admin/2fa/setup', async (req) => {
    await requireAdmin(req);
    return startTwoFactorSetup();
  });

  app.post('/admin/2fa/enable', async (req) => {
    await requireAdmin(req);
    const body = (req.body ?? {}) as { code?: string };
    return enableTwoFactor(requireTwoFactorCode(body.code));
  });

  app.post('/admin/2fa/disable', async (req) => {
    await requireAdmin(req);
    const body = (req.body ?? {}) as { code?: string };
    return disableTwoFactor(requireTwoFactorCode(body.code));
  });

  app.get('/admin/stats', async (req) => {
    await requireAdmin(req);
    return adminStats();
  });

  app.post('/admin/keys/generate', async (req) => {
    await requireAdmin(req);
    return { items: await generateKeys(req.body) };
  });

  app.get('/admin/keys', async (req) => {
    await requireAdmin(req);
    return listKeys(req.query as any);
  });

  app.post('/admin/keys/:id/reset-hwid', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    return resetHwid(id);
  });

  // ── Hạn mức proxy mặc định theo gói ──
  app.get('/admin/proxy-quotas', async (req) => {
    await requireAdmin(req);
    const rows = await prisma.appSetting.findMany({ where: { key: { startsWith: 'plan.proxyQuota.' } } });
    const overrides = new Map(rows.map((row) => [row.key.replace('plan.proxyQuota.', ''), Number(row.value)]));
    return {
      plans: PLAN_IDS.map((id) => ({
        plan: id,
        name: PLANS[id].shortName,
        quota: overrides.has(id) ? overrides.get(id) : PLAN_PROXY_QUOTA[id],
        isDefault: !overrides.has(id)
      }))
    };
  });

  app.put('/admin/proxy-quotas', async (req) => {
    await requireAdmin(req);
    const body = (req.body ?? {}) as { plan?: string; quota?: number | null };
    const plan = String(body.plan ?? '');
    if (!PLAN_IDS.includes(plan as PlanId)) {
      throw Object.assign(new Error('Gói không hợp lệ.'), { statusCode: 400, code: 'INVALID_PLAN' });
    }
    const settingKey = `plan.proxyQuota.${plan}`;
    if (body.quota === null || body.quota === undefined) {
      await prisma.appSetting.deleteMany({ where: { key: settingKey } });
    } else {
      const quota = Math.max(0, Math.min(1000, Math.floor(Number(body.quota))));
      await prisma.appSetting.upsert({
        where: { key: settingKey },
        update: { value: String(quota) },
        create: { key: settingKey, value: String(quota) }
      });
    }
    return { plan, quota: await planProxyQuota(plan) };
  });

  // ── Cấp proxy cho từng Key ──
  app.get('/admin/keys/:id/proxies', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    const key = await prisma.licenseKey.findUnique({ where: { id } });
    if (!key) throw Object.assign(new Error('Không tìm thấy Key.'), { statusCode: 404, code: 'NOT_FOUND' });
    const [assigned, available] = await Promise.all([
      prisma.proxyNode.findMany({ where: { assignedKeyId: key.id }, orderBy: { createdAt: 'asc' } }),
      prisma.proxyNode.findMany({ where: { assignedKeyId: null }, orderBy: { createdAt: 'desc' }, take: 300 })
    ]);
    const brief = (node: (typeof assigned)[number]) => ({
      id: node.id,
      label: node.label,
      host: node.host,
      port: node.port,
      protocol: node.protocol,
      regionCode: node.regionCode,
      status: node.status,
      pingMs: node.pingMs
    });
    return {
      quota: await resolveProxyQuota(key),
      quotaOverride: key.proxyQuota,
      planQuota: await planProxyQuota(key.planType),
      assigned: assigned.map(brief),
      available: available.map(brief)
    };
  });

  app.post('/admin/keys/:id/proxies', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { proxyId?: string };
    if (!body.proxyId) {
      throw Object.assign(new Error('Thiếu proxyId.'), { statusCode: 400, code: 'BAD_REQUEST' });
    }
    const [key, proxy] = await Promise.all([
      prisma.licenseKey.findUnique({ where: { id } }),
      prisma.proxyNode.findUnique({ where: { id: body.proxyId } })
    ]);
    if (!key) throw Object.assign(new Error('Không tìm thấy Key.'), { statusCode: 404, code: 'NOT_FOUND' });
    if (!proxy) throw Object.assign(new Error('Không tìm thấy proxy.'), { statusCode: 404, code: 'NOT_FOUND' });
    if (proxy.assignedKeyId && proxy.assignedKeyId !== key.id) {
      throw Object.assign(new Error('Proxy đang cấp cho Key khác.'), { statusCode: 409, code: 'PROXY_IN_USE' });
    }
    const quota = await resolveProxyQuota(key);
    const count = await prisma.proxyNode.count({ where: { assignedKeyId: key.id } });
    if (proxy.assignedKeyId !== key.id && count >= quota) {
      throw Object.assign(new Error(`Key này chỉ được cấp tối đa ${quota} proxy. Tăng hạn mức rồi thử lại.`), {
        statusCode: 409,
        code: 'PROXY_QUOTA_EXCEEDED'
      });
    }
    await prisma.proxyNode.update({ where: { id: proxy.id }, data: { assignedKeyId: key.id } });
    return { ok: true, quota, assignedCount: proxy.assignedKeyId === key.id ? count : count + 1 };
  });

  app.delete('/admin/keys/:id/proxies/:proxyId', async (req) => {
    await requireAdmin(req);
    const { id, proxyId } = req.params as { id: string; proxyId: string };
    await prisma.proxyNode.updateMany({ where: { id: proxyId, assignedKeyId: id }, data: { assignedKeyId: null } });
    return { ok: true };
  });


  app.patch('/admin/keys/:id', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    return patchKey(id, req.body);
  });

  app.delete('/admin/keys/:id', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    await deleteKey(id);
    return { ok: true };
  });

  app.get('/admin/settings', async (req) => {
    await requireAdmin(req);
    const [rows, rotation] = await Promise.all([
      prisma.appSetting.findMany(),
      prisma.proxyRotationConfig.findUnique({ where: { id: 'singleton' } })
    ]);
    return {
      settings: Object.fromEntries(rows.map((r) => [r.key, r.value])),
      rotation,
      // Không bao giờ trả mã Admin về client, kể cả khi đã đăng nhập Admin.
      adminSecret: ''
    };
  });

  app.put('/admin/settings', async (req) => {
    await requireAdmin(req);
    const body = (req.body ?? {}) as { key?: string; value?: string };
    if (!body.key) {
      (req as any).log.warn('missing key');
      throw Object.assign(new Error('Thiếu key cài đặt.'), { statusCode: 400, code: 'BAD_REQUEST' });
    }
    const row = await prisma.appSetting.upsert({
      where: { key: body.key },
      update: { value: body.value ?? '' },
      create: { key: body.key, value: body.value ?? '' }
    });
    return row;
  });

  // ── Admin: kho proxy của máy chủ bản quyền ──
  app.get('/admin/proxies', async (req) => {
    await requireAdmin(req);
    const [items, stats] = await Promise.all([listProxies(), proxyStats()]);
    return { items, stats };
  });

  app.post('/admin/proxies/import', async (req) => {
    await requireAdmin(req);
    const body = (req.body ?? {}) as { text?: string; region?: string; protocol?: string };
    return importProxies({ text: body.text ?? '', region: body.region, protocol: body.protocol });
  });

  app.post('/admin/proxies/health-check', async (req) => {
    await requireAdmin(req);
    return healthCheckAll();
  });

  app.delete('/admin/proxies/:id', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    return deleteProxy(id);
  });

  // ── Admin: tài khoản Muse cấp cho gói Vĩnh Viễn ──
  app.get('/admin/accounts', async (req) => {
    await requireAdmin(req);
    return { items: await listAccounts() };
  });

  app.post('/admin/accounts', async (req) => {
    await requireAdmin(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    return createAccount({
      label: typeof body.label === 'string' ? body.label : undefined,
      email: String(body.email ?? ''),
      authMode: typeof body.authMode === 'string' ? body.authMode : undefined,
      password: typeof body.password === 'string' ? body.password : undefined,
      credentials: typeof body.credentials === 'string' ? body.credentials : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
      dailyLimit: typeof body.dailyLimit === 'number' ? body.dailyLimit : undefined
    });
  });

  app.patch('/admin/accounts/:id', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    return updateAccount(id, {
      label: typeof body.label === 'string' ? body.label : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
      dailyLimit: typeof body.dailyLimit === 'number' ? body.dailyLimit : undefined,
      authMode: typeof body.authMode === 'string' ? body.authMode : undefined,
      password: typeof body.password === 'string' ? body.password : undefined,
      credentials: typeof body.credentials === 'string' ? body.credentials : undefined
    });
  });

  app.delete('/admin/accounts/:id', async (req) => {
    await requireAdmin(req);
    const { id } = req.params as { id: string };
    return deleteAccount(id);
  });
}
