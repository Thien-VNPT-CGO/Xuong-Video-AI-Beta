import type { FastifyInstance } from 'fastify';
import { resolveLicense } from '../../lib/auth.js';
import { prisma } from '../../db.js';
import {
  deleteProxy,
  getConfigView,
  healthCheckAll,
  importProxies,
  listProxies,
  proxyStats,
  proxyView,
  retryFailedProxies,
  rotateAccountProxy,
  testProxy,
  updateRotationConfig
} from './proxy.service.js';

export async function proxyRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    await resolveLicense(req);
  });

  app.get('/', async () => ({ items: await listProxies() }));

  app.get('/stats', async () => proxyStats());

  app.get('/config', async () => getConfigView());

  app.put('/config', async (req) => updateRotationConfig((req.body ?? {}) as Record<string, unknown>));

  app.get('/logs', async (req) => {
    const { limit } = req.query as { limit?: string };
    const take = Math.min(200, Math.max(1, Number(limit) || 60));
    const items = await prisma.proxyRotationLog.findMany({ orderBy: { createdAt: 'desc' }, take });
    return {
      items: items.map((log) => ({
        id: log.id,
        proxyId: log.proxyId,
        proxyLabel: log.proxyLabel,
        accountId: log.accountId,
        accountLabel: log.accountLabel,
        type: log.type,
        message: log.message,
        createdAt: log.createdAt.toISOString()
      }))
    };
  });

  app.post('/import', async (req) => {
    const body = (req.body ?? {}) as { text?: string; region?: string; protocol?: string };
    return importProxies({ text: body.text ?? '', region: body.region, protocol: body.protocol });
  });

  app.post('/health-check', async () => {
    const results = await healthCheckAll();
    return { results, stats: await proxyStats() };
  });

  app.post('/retry-failed', async () => retryFailedProxies());

  app.post('/rotate-all', async (req) => {
    const body = (req.body ?? {}) as { reason?: string };
    const { rotateAllProxies } = await import('./proxy.service.js');
    const results = await rotateAllProxies(body.reason || 'Xoay thủ công toàn bộ');
    return { results };
  });

  app.post('/:id/test', async (req) => {
    const { id } = req.params as { id: string };
    return testProxy(id);
  });

  app.post('/:id/assign', async (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { accountId?: string };
    if (!body.accountId) {
      throw Object.assign(new Error('Thiếu accountId.'), { statusCode: 400, code: 'BAD_REQUEST' });
    }
    const node = await prisma.proxyNode.findUnique({
      where: { id },
      include: { assignedAccount: true }
    });
    if (!node) {
      throw Object.assign(new Error('Không tìm thấy proxy.'), { statusCode: 404, code: 'NOT_FOUND' });
    }
    if (node.assignedAccountId && node.assignedAccountId !== body.accountId) {
      throw Object.assign(new Error('Proxy đang được gắn cho tài khoản khác.'), {
        statusCode: 409,
        code: 'PROXY_IN_USE'
      });
    }
    // Gỡ proxy cũ của account (nếu có) rồi gán proxy này
    const account = await prisma.museAccount.findUnique({
      where: { id: body.accountId },
      include: { proxy: true }
    });
    if (!account) {
      throw Object.assign(new Error('Không tìm thấy tài khoản Muse.'), { statusCode: 404, code: 'NOT_FOUND' });
    }
    if (account.proxy && account.proxy.id !== node.id) {
      await prisma.proxyNode.update({
        where: { id: account.proxy.id },
        data: { assignedAccountId: null }
      });
    }
    const updated = await prisma.proxyNode.update({
      where: { id: node.id },
      data: { assignedAccountId: body.accountId, lastRotatedAt: new Date() },
      include: { assignedAccount: true }
    });
    await prisma.proxyRotationLog.create({
      data: {
        proxyId: updated.id,
        proxyLabel: updated.label,
        accountId: account.id,
        accountLabel: account.label,
        type: 'MANUAL',
        message: `Gán thủ công proxy ${updated.label ?? updated.host} cho ${account.label}`
      }
    });
    const { realtime } = await import('../../lib/realtime.js');
    realtime.broadcast('proxy:rotated', { accountId: account.id, proxyId: updated.id });
    return proxyView(updated);
  });

  app.post('/:id/rotate', async (req) => {
    const { id } = req.params as { id: string };
    const node = await prisma.proxyNode.findUnique({ where: { id } });
    if (!node) {
      throw Object.assign(new Error('Không tìm thấy proxy.'), { statusCode: 404, code: 'NOT_FOUND' });
    }
    if (!node.assignedAccountId) {
      throw Object.assign(new Error('Proxy chưa gắn tài khoản nào để xoay.'), {
        statusCode: 409,
        code: 'NOT_ASSIGNED'
      });
    }
    const proxy = await rotateAccountProxy(node.assignedAccountId, {
      type: 'MANUAL',
      reason: 'Người dùng bấm đổi proxy'
    });
    return { proxy };
  });

  app.delete('/:id', async (req) => {
    const { id } = req.params as { id: string };
    return deleteProxy(id);
  });
}
