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
import { config, desktopMode } from '../../config.js';
import { PLANS } from '../../lib/plans.js';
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
    if (!clientMode) return activateLicense(req.body);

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

    return heartbeatLicense(key, body.hwid);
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
}
