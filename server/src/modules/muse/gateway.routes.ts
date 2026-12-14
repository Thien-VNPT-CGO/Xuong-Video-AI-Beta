import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requestIp, requireGatewayKey } from '../../lib/auth.js';
import { AppError, badRequest, notFound } from '../../lib/http.js';
import { createJobs, getJob, jobView, type ScenePayload, type StreamPayload } from '../batch/batch.service.js';
import { accountSummary, gatewayAbsoluteUrl, markGatewayRequest } from './muse.service.js';
import { proxyStats } from '../proxy/proxy.service.js';

interface GatewayContext {
  endpoint: string;
  summary: string;
  jobIds?: string[];
}

async function withGatewayLog<T>(
  req: FastifyRequest,
  reply: FastifyReply,
  context: GatewayContext,
  fn: () => Promise<T>,
  extractJobId?: (result: T) => string | undefined
): Promise<T> {
  const started = Date.now();
  const key = req.gatewayKey!;
  try {
    const result = await fn();
    const jobId = extractJobId?.(result);
    void markGatewayRequest({
      gatewayKeyId: key.id,
      endpoint: context.endpoint,
      method: req.method,
      statusCode: 200,
      latencyMs: Date.now() - started,
      jobId: jobId ?? null,
      summary: context.summary,
      ip: requestIp(req)
    });
    return result;
  } catch (error) {
    const statusCode = error instanceof AppError ? error.statusCode : 500;
    void markGatewayRequest({
      gatewayKeyId: key.id,
      endpoint: context.endpoint,
      method: req.method,
      statusCode,
      latencyMs: Date.now() - started,
      jobId: null,
      summary: `${context.summary} · LỖI: ${error instanceof Error ? error.message : 'unknown'}`,
      ip: requestIp(req)
    });
    throw error;
  }
}

function normalizeStreams(body: Record<string, unknown>): StreamPayload[] {
  const rawStreams = (body.streams ?? body.scripts ?? body.items) as unknown;
  const list = Array.isArray(rawStreams) ? rawStreams : null;

  if (!list) {
    // Payload đơn
    if (!body.prompt && !body.scenes) {
      throw badRequest('Thiếu "prompt" hoặc "streams" trong payload.');
    }
    const scenes: ScenePayload[] = Array.isArray(body.scenes)
      ? (body.scenes as ScenePayload[])
      : [{ prompt: String(body.prompt ?? ''), title: String(body.title ?? 'Cảnh 1') }];
    return [
      {
        title: String(body.title ?? 'Video đơn'),
        productName: body.productName as string | undefined,
        scenes,
        aspectRatio: body.aspectRatio as string | undefined,
        duration: Number(body.duration) || 5,
        resolution: body.resolution as string | undefined,
        autoMerge: Boolean(body.autoMerge),
        characterImageUrl: (body.characterRef ?? body.characterImageUrl) as string | null | undefined,
        productImageUrl: (body.productRef ?? body.productImageUrl) as string | null | undefined,
        characterDescription: body.characterDescription as string | undefined,
        mode: 'VIDEO'
      }
    ];
  }

  return list.map((item, index) => {
    const stream = item as Record<string, unknown>;
    const scenesRaw = stream.scenes as unknown;
    let scenes: ScenePayload[];
    if (Array.isArray(scenesRaw)) {
      scenes = scenesRaw as ScenePayload[];
    } else if (Array.isArray(stream.prompts)) {
      scenes = (stream.prompts as string[]).map((prompt, i) => ({ prompt, title: `Cảnh ${i + 1}` }));
    } else if (stream.prompt) {
      scenes = [{ prompt: String(stream.prompt) }];
    } else {
      throw badRequest(`Luồng #${index + 1} thiếu "scenes" hoặc "prompt".`);
    }
    return {
      title: String(stream.title ?? stream.name ?? `Luồng ${index + 1}`),
      productName: stream.productName as string | undefined,
      scenes,
      aspectRatio: stream.aspectRatio as string | undefined,
      duration: Number(stream.duration) || 5,
      resolution: stream.resolution as string | undefined,
      autoMerge: Boolean(stream.autoMerge ?? Number(stream.duration) >= 20),
      characterImageUrl: (stream.characterRef ?? stream.characterImageUrl) as string | null | undefined,
      productImageUrl: (stream.productRef ?? stream.productImageUrl) as string | null | undefined,
      characterDescription: stream.characterDescription as string | undefined,
      mode: String(stream.mode ?? 'VIDEO')
    };
  });
}

export async function gatewayRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    req.gatewayKey = await requireGatewayKey(req);
  });

  // Tạo 1 hoặc nhiều video
  app.post('/video/create', async (req, reply) => {
    return withGatewayLog(
      req,
      reply,
      { endpoint: '/api/v1/muse/video/create', summary: 'Tạo video đơn' },
      async () => {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const streams = normalizeStreams(body);
        const jobs = await createJobs({ streams, licenseKeyId: null });
        reply.code(202);
        return {
          ok: true,
          count: jobs.length,
          jobs: jobs.map((job) => ({
            jobId: job.id,
            code: job.code,
            title: job.title,
            status: job.status,
            sceneCount: job.sceneCount,
            autoMerge: job.autoMerge,
            pollUrl: `/api/v1/muse/jobs/${job.id}`
          }))
        };
      },
      (result) => result.jobs[0]?.jobId
    );
  });

  // Batch: đa luồng × đa cảnh
  app.post('/video/batch', async (req, reply) => {
    return withGatewayLog(
      req,
      reply,
      { endpoint: '/api/v1/muse/video/batch', summary: 'Chạy batch đa luồng' },
      async () => {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const streams = normalizeStreams(body);
        const jobs = await createJobs({ streams, licenseKeyId: null });
        reply.code(202);
        return {
          ok: true,
          count: jobs.length,
          jobs: jobs.map((job) => ({
            jobId: job.id,
            code: job.code,
            title: job.title,
            status: job.status,
            sceneCount: job.sceneCount,
            autoMerge: job.autoMerge,
            pollUrl: `/api/v1/muse/jobs/${job.id}`
          }))
        };
      },
      (result) => result.jobs[0]?.jobId
    );
  });

  // Lấy tiến độ job
  app.get('/jobs/:jobId', async (req, reply) => {
    const { jobId } = req.params as { jobId: string };
    return withGatewayLog(
      req,
      reply,
      { endpoint: '/api/v1/muse/jobs/:jobId', summary: 'Kiểm tra tiến độ job', jobIds: [jobId] },
      async () => {
        const job = await getJob(jobId, null);
        if (!job) throw notFound('Không tìm thấy job.');
        return {
          ok: true,
          job: {
            ...job,
            absoluteVideoUrl: gatewayAbsoluteUrl(job.videoUrl),
            scenes: job.scenes.map((scene) => ({
              ...scene,
              absoluteVideoUrl: gatewayAbsoluteUrl(scene.videoUrl)
            }))
          }
        };
      },
      () => jobId
    );
  });

  // Trạng thái kho tài khoản & proxy (public theo Gateway Key)
  app.get('/accounts/status', async (req, reply) => {
    return withGatewayLog(
      req,
      reply,
      { endpoint: '/api/v1/muse/accounts/status', summary: 'Xem trạng thái kho tài khoản & proxy' },
      async () => {
        const [accounts, proxies] = await Promise.all([accountSummary(null), proxyStats()]);
        return {
          ok: true,
          accounts,
          proxies,
          strategy: 'account-pool',
          serverTime: new Date().toISOString()
        };
      }
    );
  });
}
