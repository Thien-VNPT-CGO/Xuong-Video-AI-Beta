import type { FastifyInstance } from 'fastify';
import { resolveLicense } from '../lib/auth.js';
import { accountSummary } from './muse/muse.service.js';
import { proxyStats } from './proxy/proxy.service.js';
import { batchSummary } from './batch/batch.service.js';
import { prisma } from '../db.js';

export async function statusRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    req.license = await resolveLicense(req);
  });

  app.get('/overview', async (req) => {
    const licenseKeyId = req.license!.id;
    const [accounts, proxies, batch, tokens, gateways, runningJobs] = await Promise.all([
      accountSummary(req.license),
      proxyStats(),
      batchSummary(licenseKeyId),
      prisma.tokenUsageLog.aggregate({
        where: { licenseKeyId },
        _sum: { inputTokens: true, outputTokens: true, totalTokens: true, estimatedCostUsd: true }
      }),
      prisma.apiGatewayKey.count({ where: { isActive: true } }),
      prisma.batchJob.findMany({
        where: { licenseKeyId, status: { in: ['RUNNING', 'STITCHING', 'QUEUED'] } },
        select: { id: true, code: true, progress: true, status: true },
        take: 5
      })
    ]);

    return {
      accounts,
      proxies,
      batch,
      tokens: {
        inputTokens: tokens._sum.inputTokens ?? 0,
        outputTokens: tokens._sum.outputTokens ?? 0,
        totalTokens: tokens._sum.totalTokens ?? 0,
        estimatedCostUsd: tokens._sum.estimatedCostUsd ?? 0
      },
      gateways,
      runningJobs,
      serverTime: new Date().toISOString()
    };
  });
}
