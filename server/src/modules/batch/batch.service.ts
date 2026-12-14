import type { BatchJob, MuseAccount, ProxyNode } from '@prisma/client';
import path from 'node:path';
import PQueue from 'p-queue';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { randomHex } from '../../lib/crypto.js';
import { AppError, badRequest, notFound, sleep } from '../../lib/http.js';
import { realtime } from '../../lib/realtime.js';
import { deleteMedia, stitchClips } from './ffmpeg.js';
import { museVideoConfigured, renderSceneViaMuse } from '../muse/muse.video.js';
import { failoverAccountProxy, getRotationConfig } from '../proxy/proxy.service.js';

export interface ScenePayload {
  title?: string;
  description?: string;
  dialogue?: string;
  prompt?: string;
  duration?: number;
}

export interface StreamPayload {
  title?: string;
  productName?: string;
  mode?: string;
  characterImageUrl?: string | null;
  productImageUrl?: string | null;
  characterDescription?: string;
  scenes: ScenePayload[];
  aspectRatio?: string;
  duration?: number;
  resolution?: string;
  autoMerge?: boolean;
}

interface StoredScene {
  index: number;
  title: string;
  description: string;
  dialogue: string;
  prompt: string;
  status: 'PENDING' | 'RENDERING' | 'RETRYING' | 'COMPLETED' | 'FAILED';
  progress: number;
  duration: number;
  videoUrl: string | null;
  error: string | null;
}

interface StoredStream {
  title: string;
  productName?: string;
  characterImageUrl?: string | null;
  productImageUrl?: string | null;
  characterDescription?: string;
  attempts: number;
}

class StopSignal extends Error {
  status: 'PAUSED' | 'CANCELLED';
  constructor(status: 'PAUSED' | 'CANCELLED') {
    super(status);
    this.status = status;
  }
}

const queue = new PQueue({ concurrency: 2 });
const queuedIds = new Set<string>();
const busyAccounts = new Set<string>();
let roundRobinCursor = 0;

export const ASPECT_RATIOS = ['9:16', '16:9', '4:3', '3:4', '1:1'];
export const RESOLUTIONS = ['1080p', '1440p', '4K Ultra'];

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function absoluteUrl(url: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${config.publicBaseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

export interface BatchJobView {
  id: string;
  code: string;
  licenseKeyId: string | null;
  title: string;
  mode: string;
  aspectRatio: string;
  duration: number;
  resolution: string;
  sceneCount: number;
  autoMerge: boolean;
  status: string;
  progress: number;
  completedScenes: number;
  accountId: string | null;
  accountLabel: string | null;
  proxyLabel: string | null;
  scenes: StoredScene[];
  characterImageUrl: string | null;
  productImageUrl: string | null;
  characterDescription: string | null;
  stitchedVideoUrl: string | null;
  videoUrl: string | null;
  absoluteVideoUrl: string | null;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function jobView(job: BatchJob): BatchJobView {
  const scenes = parseJson<StoredScene[]>(job.scenesJson, []);
  const stream = parseJson<StoredStream | null>(job.streamJson, null);
  const finalUrl = job.stitchedVideoUrl ?? scenes.find((s) => s.videoUrl)?.videoUrl ?? null;
  return {
    id: job.id,
    code: job.code,
    licenseKeyId: job.licenseKeyId,
    title: job.title,
    mode: job.mode,
    aspectRatio: job.aspectRatio,
    duration: job.duration,
    resolution: job.resolution,
    sceneCount: job.sceneCount,
    autoMerge: job.autoMerge,
    status: job.status,
    progress: job.progress,
    completedScenes: job.completedScenes,
    accountId: job.accountId,
    accountLabel: job.accountLabel,
    proxyLabel: job.proxyLabel,
    scenes,
    characterImageUrl: stream?.characterImageUrl ?? null,
    productImageUrl: stream?.productImageUrl ?? null,
    characterDescription: stream?.characterDescription ?? null,
    stitchedVideoUrl: job.stitchedVideoUrl,
    videoUrl: finalUrl,
    absoluteVideoUrl: absoluteUrl(finalUrl),
    error: job.error,
    startedAt: job.startedAt?.toISOString() ?? null,
    completedAt: job.completedAt?.toISOString() ?? null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString()
  };
}

export async function syncQueueConcurrency() {
  const cfg = await getRotationConfig();
  queue.concurrency = Math.min(5, Math.max(1, cfg.concurrency));
}

export async function createJobs(input: {
  streams: StreamPayload[];
  licenseKeyId?: string | null;
  autoStart?: boolean;
}): Promise<BatchJobView[]> {
  const streams = Array.isArray(input.streams) ? input.streams : [];
  if (!streams.length) throw badRequest('Không có luồng kịch bản nào để chạy.');
  if (streams.length > 60) throw badRequest('Tối đa 60 luồng mỗi lần.');
  if (!museVideoConfigured()) {
    throw new AppError(
      503,
      'Chưa cấu hình MUSE_VIDEO_ENDPOINT. Batch chỉ tạo video bằng Muse AI thật — thêm endpoint tạo video của Muse vào server/.env.',
      'MUSE_VIDEO_NOT_CONFIGURED'
    );
  }

  const cfg = await getRotationConfig();
  const created: BatchJob[] = [];
  const now = new Date();

  for (const [streamIndex, stream] of streams.entries()) {
    const scenesInput = (stream.scenes ?? []).filter((s) => (s.prompt ?? '').trim().length > 0);
    if (!scenesInput.length) throw badRequest(`Luồng #${streamIndex + 1} không có cảnh nào có prompt.`);

    const aspectRatio = ASPECT_RATIOS.includes(stream.aspectRatio ?? '') ? stream.aspectRatio! : '9:16';
    const resolution = RESOLUTIONS.includes(stream.resolution ?? '') ? stream.resolution! : '1080p';
    const duration = Math.max(3, Math.min(60, Math.round(Number(stream.duration) || 5)));
    const autoMerge = stream.autoMerge ?? duration >= 20;
    const perSceneDuration = autoMerge
      ? Math.max(3, Math.min(15, Math.ceil(duration / scenesInput.length)))
      : Math.max(3, Math.min(15, duration));

    const scenes: StoredScene[] = scenesInput.map((scene, index) => ({
      index,
      title: scene.title?.trim() || `Cảnh ${index + 1}`,
      description: scene.description?.trim() || '',
      dialogue: scene.dialogue?.trim() || '',
      prompt: scene.prompt?.trim() || '',
      status: 'PENDING',
      progress: 0,
      duration: Math.max(3, Math.min(20, Math.round(Number(scene.duration) || perSceneDuration))),
      videoUrl: null,
      error: null
    }));

    const streamMeta: StoredStream = {
      title: stream.title || `Luồng ${streamIndex + 1}`,
      productName: stream.productName,
      characterImageUrl: stream.characterImageUrl ?? null,
      productImageUrl: stream.productImageUrl ?? null,
      characterDescription: stream.characterDescription,
      attempts: 0
    };

    const code = `RUN-${now.getTime().toString(36).toUpperCase().slice(-6)}-${randomHex(2)}`;
    const job = await prisma.batchJob.create({
      data: {
        code,
        licenseKeyId: input.licenseKeyId ?? null,
        title: stream.title || `Luồng ${streamIndex + 1}`,
        mode: stream.mode || 'VIDEO',
        aspectRatio,
        duration,
        resolution,
        sceneCount: scenes.length,
        autoMerge,
        status: 'QUEUED',
        progress: 0,
        completedScenes: 0,
        scenesJson: JSON.stringify(scenes),
        streamJson: JSON.stringify(streamMeta)
      }
    });
    created.push(job);
  }

  await syncQueueConcurrency();
  const views = created.map(jobView);
  for (const view of views) {
    broadcastJob(view);
    await enqueueJob(view.id);
  }
  return views;
}

function broadcastJob(view: BatchJobView) {
  realtime.broadcast('batch:progress', {
    id: view.id,
    code: view.code,
    title: view.title,
    status: view.status,
    progress: view.progress,
    completedScenes: view.completedScenes,
    sceneCount: view.sceneCount,
    accountLabel: view.accountLabel,
    proxyLabel: view.proxyLabel,
    autoMerge: view.autoMerge,
    scenes: view.scenes.map((s) => ({ index: s.index, status: s.status, progress: s.progress })),
    videoUrl: view.videoUrl,
    error: view.error
  });
}

export async function enqueueJob(jobId: string) {
  if (queuedIds.has(jobId)) return;
  queuedIds.add(jobId);
  const job = await prisma.batchJob.findUnique({ where: { id: jobId } });
  if (job && (job.status === 'PAUSED' || job.status === 'CANCELLED')) {
    queuedIds.delete(jobId);
    return;
  }
  void queue
    .add(async () => {
      try {
        await executeJob(jobId);
      } catch (error) {
        console.error('[batch] worker error', error);
      } finally {
        queuedIds.delete(jobId);
      }
    })
    .catch(() => {
      queuedIds.delete(jobId);
    });
}

async function assertRunnable(jobId: string) {
  const job = await prisma.batchJob.findUnique({ where: { id: jobId }, select: { status: true } });
  if (!job) throw new StopSignal('CANCELLED');
  if (job.status === 'PAUSED') throw new StopSignal('PAUSED');
  if (job.status === 'CANCELLED') throw new StopSignal('CANCELLED');
}

async function persistScenes(
  jobId: string,
  scenes: StoredScene[],
  patch: Record<string, unknown> = {}
) {
  const completedScenes = scenes.filter((s) => s.status === 'COMPLETED').length;
  const job = await prisma.batchJob.update({
    where: { id: jobId },
    data: { scenesJson: JSON.stringify(scenes), completedScenes, ...patch }
  });
  broadcastJob(jobView(job));
  return job;
}

async function executeJob(jobId: string) {
  await syncQueueConcurrency();
  let job = await prisma.batchJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  if (!['QUEUED', 'RUNNING'].includes(job.status)) return;

  const scenes = parseJson<StoredScene[]>(job.scenesJson, []);
  if (!scenes.length) {
    await prisma.batchJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', error: 'Job không có cảnh nào.' }
    });
    return;
  }

  try {
    await assertRunnable(job.id);
  } catch (error) {
    if (error instanceof StopSignal) return;
    throw error;
  }

  const picked = await pickAccount();
  if (!picked) {
    const failed = await prisma.batchJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        error:
          'Không có tài khoản Muse ONLINE sẵn sàng (cần tài khoản trong Pool + Proxy LIVE). Kiểm tra trang Tài Khoản Muse & Proxy.'
      }
    });
    broadcastJob(jobView(failed));
    return;
  }

  const { account, proxy } = picked;
  busyAccounts.add(account.id);

  await prisma.museAccount.update({
    where: { id: account.id },
    data: { status: 'BUSY', lastActiveAt: new Date() }
  });
  realtime.broadcast('account:status_update', { id: account.id, status: 'BUSY' });

  job = await prisma.batchJob.update({
    where: { id: job.id },
    data: {
      status: 'RUNNING',
      accountId: account.id,
      accountLabel: account.label,
      proxyLabel: `${proxy.label ?? `${proxy.host}:${proxy.port}`} · ${proxy.regionCode}`,
      startedAt: job.startedAt ?? new Date(),
      error: null
    }
  });
  broadcastJob(jobView(job));

  let currentSceneIndex = -1;
  let success = false;

  try {
    for (let i = 0; i < scenes.length; i += 1) {
      currentSceneIndex = i;
      await assertRunnable(job.id);
      if (scenes[i].status === 'COMPLETED') continue;

      scenes[i].status = 'RENDERING';
      scenes[i].progress = 0;
      scenes[i].error = null;
      await persistScenes(job.id, scenes, { progress: overallProgress(scenes, job.autoMerge) });

      let rendered: { url: string } | null = null;
      let attempt = 0;

      while (!rendered) {
        attempt += 1;
        try {
          const clip = await renderSceneViaMuse({
            account,
            proxy,
            jobCode: job.code,
            sceneIndex: i,
            prompt: scenes[i].prompt,
            title: scenes[i].title,
            description: scenes[i].description,
            dialogue: scenes[i].dialogue,
            durationSeconds: scenes[i].duration,
            aspectRatio: job.aspectRatio,
            resolution: job.resolution,
            onProgress: async (progress, note) => {
              await assertRunnable(job.id);
              scenes[i].progress = Math.max(scenes[i].progress, Math.min(99, Math.round(progress)));
              if (note) scenes[i].error = null;
              await persistScenes(job.id, scenes, { progress: overallProgress(scenes, job.autoMerge) });
            }
          });
          rendered = { url: clip.url };
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          const cfg = await getRotationConfig();
          const retriable = !(error instanceof AppError) || error.code !== 'MUSE_VIDEO_NOT_CONFIGURED';
          if (attempt >= 2 || !cfg.autoRetry || !retriable) throw error;
          scenes[i].status = 'RETRYING';
          scenes[i].progress = 5;
          scenes[i].error = error instanceof Error ? error.message : 'Lỗi render';
          await persistScenes(job.id, scenes);
          await failoverAccountProxy(account.id, `Retry cảnh ${i + 1}: ${scenes[i].error}`);
          await sleep(700);
          scenes[i].status = 'RENDERING';
        }
      }

      scenes[i].status = 'COMPLETED';
      scenes[i].progress = 100;
      scenes[i].videoUrl = rendered.url;
      scenes[i].error = null;
      await persistScenes(job.id, scenes, { progress: overallProgress(scenes, job.autoMerge) });
    }

    await assertRunnable(job.id);

    let finalUrl: string | null = scenes.find((s) => s.videoUrl)?.videoUrl ?? null;

    if (job.autoMerge) {
      const updated = await prisma.batchJob.update({
        where: { id: job.id },
        data: { status: 'STITCHING', progress: 94 }
      });
      broadcastJob(jobView(updated));
      await assertRunnable(job.id);

      const fileNames = scenes
        .map((s) => s.videoUrl)
        .filter((url): url is string => Boolean(url))
        .map((url) => path.basename(url));
      const stitched = await stitchClips(fileNames, job.code);
      finalUrl = stitched.url;
    }

    const completed = await prisma.batchJob.update({
      where: { id: job.id },
      data: {
        status: 'COMPLETED',
        progress: 100,
        completedScenes: scenes.length,
        stitchedVideoUrl: finalUrl,
        completedAt: new Date(),
        error: null
      }
    });
    success = true;
    broadcastJob(jobView(completed));

    await prisma.museAccount.update({
      where: { id: account.id },
      data: {
        jobsCompletedTotal: { increment: 1 },
        jobsCompletedToday: { increment: 1 },
        lastActiveAt: new Date(),
        lastError: null
      }
    });

    const newTotal = account.jobsCompletedTotal + 1;
    const rate = ((account.successRate * (newTotal - 1)) + 100) / newTotal;
    await prisma.museAccount.update({ where: { id: account.id }, data: { successRate: rate } });

    await prisma.proxyNode.update({
      where: { id: proxy.id },
      data: { rotationCount: { increment: 1 }, lastRotatedAt: new Date() }
    });

    // Tự động xoay proxy sau N tác vụ
    const cfg = await getRotationConfig();
    if ((newTotal % Math.max(1, cfg.rotateAfterJobs)) === 0) {
      void (async () => {
        const { rotateAccountProxy } = await import('../proxy/proxy.service.js');
        try {
          await rotateAccountProxy(account.id, {
            type: 'JOBS',
            reason: `Đã hoàn thành ${cfg.rotateAfterJobs} tác vụ`
          });
        } catch (error) {
          console.warn('[proxy] rotate after jobs failed:', error);
        }
      })();
    }
  } catch (error) {
    if (error instanceof StopSignal) {
      if (currentSceneIndex >= 0 && scenes[currentSceneIndex]) {
        const scene = scenes[currentSceneIndex];
        if (scene.status === 'RENDERING' || scene.status === 'RETRYING') {
          scene.status = 'PENDING';
          scene.progress = 0;
          scene.error = null;
          await persistScenes(job.id, scenes);
        }
      }
      return;
    }

    const message = error instanceof Error ? error.message : 'Lỗi không xác định khi render video';
    const fresh = await prisma.batchJob.findUnique({ where: { id: job.id } });
    const streamMeta = parseJson<StoredStream | null>(fresh?.streamJson, null);
    const cfg = await getRotationConfig();

    if (fresh && cfg.autoRetry && (streamMeta?.attempts ?? 0) < 1) {
      const retryScenes = parseJson<StoredScene[]>(fresh.scenesJson, scenes).map((scene) => ({
        ...scene,
        status: scene.status === 'COMPLETED' ? scene.status : 'PENDING',
        progress: scene.status === 'COMPLETED' ? 100 : 0,
        error: null
      }));
      const retried = await prisma.batchJob.update({
        where: { id: fresh.id },
        data: {
          status: 'QUEUED',
          error: `Tự động thử lại: ${message}`,
          accountId: null,
          accountLabel: null,
          proxyLabel: null,
          scenesJson: JSON.stringify(retryScenes),
          streamJson: JSON.stringify({ ...(streamMeta ?? { title: fresh.title, attempts: 0 }), attempts: 1 })
        }
      });
      broadcastJob(jobView(retried));
      void enqueueJob(retried.id);
    } else {
      const failed = await prisma.batchJob.update({
        where: { id: job.id },
        data: { status: 'FAILED', error: message, completedAt: new Date() }
      });
      if (failed) broadcastJob(jobView(failed));
      const newTotal = account.jobsCompletedTotal + 1;
      const rate = ((account.successRate * (newTotal - 1)) + 0) / newTotal;
      await prisma.museAccount.update({
        where: { id: account.id },
        data: {
          successRate: rate,
          lastError: message,
          jobsCompletedToday: { increment: 1 }
        }
      });
    }
  } finally {
    busyAccounts.delete(account.id);
    await releaseAccount(account.id, success);
  }
}

function overallProgress(scenes: StoredScene[], autoMerge: boolean): number {
  const completed = scenes.filter((s) => s.status === 'COMPLETED').length;
  const active = scenes.find((s) => s.status === 'RENDERING' || s.status === 'RETRYING');
  const fraction = (completed + (active ? active.progress / 100 : 0)) / Math.max(1, scenes.length);
  return Math.min(autoMerge ? 90 : 98, Math.floor(fraction * (autoMerge ? 90 : 98)));
}

async function releaseAccount(accountId: string, success: boolean) {
  try {
    const cfg = await getRotationConfig();
    const cooldown = randomInt(cfg.cooldownMinSeconds, cfg.cooldownMaxSeconds);
    const account = await prisma.museAccount.findUnique({ where: { id: accountId } });
    if (!account) return;
    if (account.status === 'ERROR') return;
    if (cooldown <= 0) {
      await prisma.museAccount.update({
        where: { id: accountId },
        data: { status: 'ONLINE', cooldownUntil: null, lastActiveAt: new Date() }
      });
    } else {
      await prisma.museAccount.update({
        where: { id: accountId },
        data: {
          status: 'COOLDOWN',
          cooldownUntil: new Date(Date.now() + cooldown * 1000),
          lastActiveAt: new Date()
        }
      });
    }
    realtime.broadcast('account:status_update', {
      id: accountId,
      status: cooldown > 0 ? 'COOLDOWN' : 'ONLINE',
      success
    });
  } catch (error) {
    console.warn('[batch] release account failed', error);
  }
}

async function pickAccount(): Promise<{ account: MuseAccount; proxy: ProxyNode } | null> {
  const cfg = await getRotationConfig();
  const accounts = await prisma.museAccount.findMany({
    where: { inPool: true, status: 'ONLINE', proxy: { isNot: null } },
    include: { proxy: true },
    orderBy: { createdAt: 'asc' }
  });

  const eligible = accounts.filter((account) => {
    const proxy = account.proxy;
    if (!proxy) return false;
    if (!['LIVE', 'SLOW'].includes(proxy.status)) return false;
    if (proxy.pingMs && proxy.pingMs > cfg.maxPingMs) return false;
    if (account.jobsCompletedToday >= account.dailyLimit) return false;
    if (busyAccounts.has(account.id)) return false;
    return true;
  });

  if (!eligible.length) return null;

  let chosen: (typeof eligible)[number];
  switch (cfg.loadBalanceStrategy) {
    case 'LEAST_LOADED':
      chosen = [...eligible].sort(
        (a, b) => a.jobsCompletedToday - b.jobsCompletedToday || b.successRate - a.successRate
      )[0];
      break;
    case 'STICKY_REGION': {
      const grouped = new Map<string, typeof eligible>();
      for (const acc of eligible) {
        const region = acc.proxy!.regionCode;
        grouped.set(region, [...(grouped.get(region) ?? []), acc]);
      }
      const sortedRegions = [...grouped.entries()].sort((a, b) => a[1].length - b[1].length);
      chosen = sortedRegions[0][1][0];
      break;
    }
    case 'ROUND_ROBIN':
    default:
      roundRobinCursor = (roundRobinCursor + 1) % eligible.length;
      chosen = eligible[roundRobinCursor];
      break;
  }

  return { account: chosen, proxy: chosen.proxy! };
}

// ── Job control ──

export async function listJobs(options: {
  licenseKeyId?: string | null;
  status?: string;
  limit?: number;
}): Promise<BatchJobView[]> {
  const where: Record<string, unknown> = {};
  if (options.licenseKeyId) where.licenseKeyId = options.licenseKeyId;
  if (options.status && options.status !== 'ALL') where.status = options.status;
  const rows = await prisma.batchJob.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: Math.min(200, options.limit ?? 100)
  });
  return rows.map(jobView);
}

export async function getJob(jobId: string, licenseKeyId?: string | null): Promise<BatchJobView> {
  const job = await prisma.batchJob.findUnique({ where: { id: jobId } });
  if (!job) throw notFound('Không tìm thấy job.', 'JOB_NOT_FOUND');
  if (licenseKeyId && job.licenseKeyId && job.licenseKeyId !== licenseKeyId) {
    throw new AppError(403, 'Job không thuộc License Key hiện tại.', 'JOB_FORBIDDEN');
  }
  return jobView(job);
}

export async function batchSummary(licenseKeyId?: string | null) {
  const where = licenseKeyId ? { licenseKeyId } : {};
  const [total, running, queued, completed, failed, paused] = await Promise.all([
    prisma.batchJob.count({ where }),
    prisma.batchJob.count({ where: { ...where, status: { in: ['RUNNING', 'STITCHING'] } } }),
    prisma.batchJob.count({ where: { ...where, status: 'QUEUED' } }),
    prisma.batchJob.count({ where: { ...where, status: 'COMPLETED' } }),
    prisma.batchJob.count({ where: { ...where, status: 'FAILED' } }),
    prisma.batchJob.count({ where: { ...where, status: 'PAUSED' } })
  ]);
  return { total, running, queued, completed, failed, paused };
}

export async function pauseJob(jobId: string, licenseKeyId?: string | null) {
  const job = await getJob(jobId, licenseKeyId);
  if (!['QUEUED', 'RUNNING', 'STITCHING'].includes(job.status)) {
    throw badRequest('Chỉ có thể tạm dừng job đang chờ hoặc đang chạy.');
  }
  const updated = await prisma.batchJob.update({
    where: { id: jobId },
    data: { status: 'PAUSED' }
  });
  broadcastJob(jobView(updated));
  return jobView(updated);
}

export async function resumeJob(jobId: string, licenseKeyId?: string | null) {
  const job = await getJob(jobId, licenseKeyId);
  if (job.status !== 'PAUSED' && job.status !== 'FAILED') {
    throw badRequest('Chỉ có thể tiếp tục job đang tạm dừng hoặc bị lỗi.');
  }
  const scenes = job.scenes.map((scene) =>
    scene.status === 'COMPLETED'
      ? scene
      : { ...scene, status: 'PENDING' as const, progress: 0, error: null }
  );
  const updated = await prisma.batchJob.update({
    where: { id: jobId },
    data: {
      status: 'QUEUED',
      scenesJson: JSON.stringify(scenes),
      error: null,
      accountId: null,
      accountLabel: null,
      proxyLabel: null
    }
  });
  broadcastJob(jobView(updated));
  await enqueueJob(updated.id);
  return jobView(updated);
}

export async function retryJob(jobId: string, licenseKeyId?: string | null) {
  const job = await getJob(jobId, licenseKeyId);
  const scenes = job.scenes.map((scene) => ({
    ...scene,
    status: 'PENDING' as const,
    progress: 0,
    videoUrl: null,
    error: null
  }));
  const stream = parseJson<StoredStream | null>(
    (await prisma.batchJob.findUnique({ where: { id: jobId } }))?.streamJson,
    null
  );
  const updated = await prisma.batchJob.update({
    where: { id: jobId },
    data: {
      status: 'QUEUED',
      progress: 0,
      completedScenes: 0,
      error: null,
      stitchedVideoUrl: null,
      accountId: null,
      accountLabel: null,
      proxyLabel: null,
      scenesJson: JSON.stringify(scenes),
      streamJson: JSON.stringify({ ...(stream ?? { title: job.title, attempts: 0 }), attempts: 0 })
    }
  });
  broadcastJob(jobView(updated));
  await enqueueJob(updated.id);
  return jobView(updated);
}

export async function cancelJob(jobId: string, licenseKeyId?: string | null) {
  const job = await getJob(jobId, licenseKeyId);
  const updated = await prisma.batchJob.update({
    where: { id: jobId },
    data: { status: 'CANCELLED', completedAt: new Date() }
  });
  broadcastJob(jobView(updated));
  return jobView(updated);
}

export async function deleteJob(jobId: string, licenseKeyId?: string | null) {
  const job = await getJob(jobId, licenseKeyId);
  await prisma.batchJob.update({ where: { id: jobId }, data: { status: 'CANCELLED' } });
  const urls = job.scenes.map((s) => s.videoUrl).filter((u): u is string => Boolean(u));
  if (job.stitchedVideoUrl) urls.push(job.stitchedVideoUrl);
  deleteMedia(urls);
  await prisma.batchJob.delete({ where: { id: jobId } });
  realtime.broadcast('batch:deleted', { id: jobId });
  return { ok: true };
}

export async function recoverStuckState() {
  const now = new Date();
  const accounts = await prisma.museAccount.findMany({
    where: { status: { in: ['BUSY', 'COOLDOWN', 'ROTATING_PROXY'] } }
  });
  for (const account of accounts) {
    if (busyAccounts.has(account.id)) continue;
    if (account.status === 'COOLDOWN' && account.cooldownUntil && account.cooldownUntil > now) continue;
    const running = await prisma.batchJob.count({
      where: { accountId: account.id, status: { in: ['RUNNING', 'STITCHING'] } }
    });
    if (running > 0) continue;
    await prisma.museAccount.update({
      where: { id: account.id },
      data: { status: 'ONLINE', cooldownUntil: null }
    });
  }

  // Job mồ côi (server restart) → đưa lại hàng đợi
  const orphans = await prisma.batchJob.findMany({
    where: { status: { in: ['RUNNING', 'QUEUED'] } }
  });
  for (const job of orphans) {
    if (queuedIds.has(job.id)) continue;
    if (job.status === 'RUNNING') {
      const updated = await prisma.batchJob.update({
        where: { id: job.id },
        data: { status: 'QUEUED', accountId: null, accountLabel: null, proxyLabel: null }
      });
      broadcastJob(jobView(updated));
    }
    await enqueueJob(job.id);
  }
}

export async function resetDailyCounters() {
  await prisma.museAccount.updateMany({ data: { jobsCompletedToday: 0 } });
}
