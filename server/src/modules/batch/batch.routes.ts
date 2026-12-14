import type { FastifyInstance } from 'fastify';
import { resolveLicense } from '../../lib/auth.js';
import {
  batchSummary,
  cancelJob,
  createJobs,
  deleteJob,
  getJob,
  listJobs,
  pauseJob,
  resumeJob,
  retryJob,
  type StreamPayload
} from './batch.service.js';

export async function batchRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    req.license = await resolveLicense(req);
  });

  app.get('/', async (req) => {
    const { status, limit } = req.query as { status?: string; limit?: string };
    const licenseKeyId = req.license!.id;
    const [items, summary] = await Promise.all([
      listJobs({ licenseKeyId, status, limit: Number(limit) || 100 }),
      batchSummary(licenseKeyId)
    ]);
    return { items, summary };
  });

  app.get('/summary', async (req) => batchSummary(req.license!.id));

  app.post('/start', async (req) => {
    const body = (req.body ?? {}) as { streams?: StreamPayload[] };
    if (!Array.isArray(body.streams) || !body.streams.length) {
      throw Object.assign(new Error('Thiếu danh sách "streams" để chạy hàng loạt.'), {
        statusCode: 400,
        code: 'BAD_REQUEST'
      });
    }
    const jobs = await createJobs({
      streams: body.streams,
      licenseKeyId: req.license!.id
    });
    return { jobs, count: jobs.length };
  });

  app.get('/:id', async (req) => {
    const { id } = req.params as { id: string };
    return getJob(id, req.license!.id);
  });

  app.post('/:id/pause', async (req) => {
    const { id } = req.params as { id: string };
    return pauseJob(id, req.license!.id);
  });

  app.post('/:id/resume', async (req) => {
    const { id } = req.params as { id: string };
    return resumeJob(id, req.license!.id);
  });

  app.post('/:id/retry', async (req) => {
    const { id } = req.params as { id: string };
    return retryJob(id, req.license!.id);
  });

  app.post('/:id/cancel', async (req) => {
    const { id } = req.params as { id: string };
    return cancelJob(id, req.license!.id);
  });

  app.delete('/:id', async (req) => {
    const { id } = req.params as { id: string };
    return deleteJob(id, req.license!.id);
  });
}
