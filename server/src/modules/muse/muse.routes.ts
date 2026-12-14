import type { FastifyInstance } from 'fastify';
import { resolveLicense } from '../../lib/auth.js';
import { config } from '../../config.js';
import {
  accountSummary,
  bulkImportAccounts,
  checkAccount,
  confirmAccountOtp,
  createAccount,
  createGatewayKey,
  deleteAccount,
  deleteGatewayKey,
  gatewayOverview,
  getAccount,
  listAccounts,
  listGatewayKeys,
  listGatewayLogs,
  loginAccountPassword,
  logoutAccountSession,
  regenerateGatewayKey,
  rotateProxyForAccount,
  sendAccountOtp,
  togglePool,
  updateAccount,
  updateGatewayKey
} from './muse.service.js';
import { proxyStats } from '../proxy/proxy.service.js';

export async function museRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    req.license = await resolveLicense(req);
  });

  // ── Tài khoản Muse ──
  app.get('/capabilities', async () => ({
    loginConfigured: Boolean(config.museLoginEndpoint),
    otpConfigured: Boolean(config.museOtpRequestEndpoint && config.museOtpVerifyEndpoint),
    videoConfigured: Boolean(config.museVideoEndpoint),
    scriptConfigured: Boolean(config.museScriptEndpoint),
    copilotUrl: config.copilotUrl
  }));

  app.get('/accounts', async () => ({ items: await listAccounts() }));

  app.get('/accounts/summary', async (req) => accountSummary(req.license));

  app.get('/accounts/:id', async (req) => {
    const { id } = req.params as { id: string };
    const account = await getAccount(id);
    const { accountView } = await import('./muse.service.js');
    return accountView(account);
  });

  app.post('/accounts', async (req) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    return createAccount({
      label: body.label as string | undefined,
      email: String(body.email ?? ''),
      authMode: body.authMode as string | undefined,
      password: body.password as string | undefined,
      credentials: body.credentials as string | undefined,
      note: body.note as string | undefined,
      dailyLimit: body.dailyLimit as number | undefined,
      licenseKey: req.license
    });
  });

  app.post('/accounts/bulk', async (req) => {
    const body = (req.body ?? {}) as { text?: string; dailyLimit?: number };
    return bulkImportAccounts({
      text: body.text ?? '',
      defaultDailyLimit: body.dailyLimit,
      licenseKey: req.license
    });
  });

  app.patch('/accounts/:id', async (req) => {
    const { id } = req.params as { id: string };
    return updateAccount(id, (req.body ?? {}) as Record<string, never>);
  });

  app.post('/accounts/:id/check', async (req) => {
    const { id } = req.params as { id: string };
    return checkAccount(id);
  });

  // ── Đăng nhập Muse: mật khẩu / OTP ──
  app.post('/accounts/:id/login', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { password?: string };
    return loginAccountPassword(id, body.password);
  });

  app.post('/accounts/:id/otp/request', async (req) => {
    const { id } = req.params as { id: string };
    return sendAccountOtp(id);
  });

  app.post('/accounts/:id/otp/verify', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { code?: string };
    return confirmAccountOtp(id, String(body.code ?? ''));
  });

  app.post('/accounts/:id/logout', async (req) => {
    const { id } = req.params as { id: string };
    return logoutAccountSession(id);
  });

  app.post('/accounts/:id/rotate-proxy', async (req) => {
    const { id } = req.params as { id: string };
    return rotateProxyForAccount(id);
  });

  app.post('/accounts/:id/toggle-pool', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { inPool?: boolean };
    return togglePool(id, body.inPool);
  });

  app.delete('/accounts/:id', async (req) => {
    const { id } = req.params as { id: string };
    return deleteAccount(id);
  });

  // ── Gateway Keys & Playground ──
  app.get('/gateway-keys', async () => ({ items: await listGatewayKeys() }));

  app.post('/gateway-keys', async (req) => {
    const body = (req.body ?? {}) as { name?: string; rateLimitPerMinute?: number };
    return createGatewayKey(body);
  });

  app.post('/gateway-keys/:id/regenerate', async (req) => {
    const { id } = req.params as { id: string };
    return regenerateGatewayKey(id);
  });

  app.patch('/gateway-keys/:id', async (req) => {
    const { id } = req.params as { id: string };
    return updateGatewayKey(id, (req.body ?? {}) as Record<string, never>);
  });

  app.delete('/gateway-keys/:id', async (req) => {
    const { id } = req.params as { id: string };
    return deleteGatewayKey(id);
  });

  app.get('/gateway-logs', async (req) => {
    const { limit } = req.query as { limit?: string };
    return { items: await listGatewayLogs(Number(limit) || 60) };
  });

  app.get('/gateway-overview', async () => {
    const [overview, proxies] = await Promise.all([gatewayOverview(), proxyStats()]);
    return { ...overview, proxies };
  });
}
