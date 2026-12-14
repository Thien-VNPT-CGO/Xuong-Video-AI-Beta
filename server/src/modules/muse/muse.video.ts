import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { MuseAccount, ProxyNode } from '@prisma/client';
import { config, MEDIA_DIR } from '../../config.js';
import { AppError, sleep } from '../../lib/http.js';
import { randomHex } from '../../lib/crypto.js';
import { ensureMuseSession } from './muse.auth.js';
import { agentFor, errorMessageFrom, museRequest, type MuseAgent } from './muse.http.js';

/**
 * Adapter Muse Video API thật.
 *
 * Hợp đồng mặc định (có thể chỉnh theo tài liệu Muse khi có):
 *  POST   MUSE_VIDEO_ENDPOINT
 *         body: { model, prompt, title, description, dialogue, duration,
 *                 aspect_ratio, resolution, account }
 *         response: { jobId } | { videoUrl } | các biến thể tương đương
 *  GET    MUSE_VIDEO_STATUS_ENDPOINT  (chứa {jobId} hoặc tự thêm ?jobId=...)
 *         response: { status, videoUrl?, progress?, error? }
 *
 * Thiếu cấu hình hoặc lỗi Muse → ném lỗi rõ ràng, không tạo video giả.
 */

export function museVideoConfigured(): boolean {
  return Boolean(config.museVideoEndpoint);
}

function pickString(json: unknown, keys: string[]): string | null {
  if (!json || typeof json !== 'object') return null;
  for (const key of keys) {
    const value = key.split('.').reduce<unknown>((acc, part) => {
      if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[part];
      return undefined;
    }, json);
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function extractVideoUrl(json: unknown): string | null {
  const direct = pickString(json, [
    'videoUrl',
    'video_url',
    'outputUrl',
    'output_url',
    'url',
    'output.url',
    'output.videoUrl',
    'data.videoUrl',
    'data.video_url',
    'data.url',
    'data.output.url',
    'result.videoUrl',
    'result.url',
    'task.videoUrl',
    'videos.0.url',
    'data.0.url'
  ]);
  return direct;
}

function extractJobId(json: unknown): string | null {
  return pickString(json, ['jobId', 'job_id', 'taskId', 'task_id', 'id', 'data.jobId', 'data.job_id', 'data.id', 'result.id']);
}

function extractStatus(json: unknown): string {
  return (pickString(json, ['status', 'state', 'data.status', 'data.state', 'result.status', 'job.status']) ?? '').toLowerCase();
}

function statusProgress(json: unknown): number | null {
  const raw = pickString(json, ['progress', 'percent', 'percentage', 'data.progress']);
  const n = raw ? Number(raw.replace('%', '')) : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
}

function failureMessage(json: unknown, fallback: string): string {
  return (
    pickString(json, ['error.message', 'error', 'failReason', 'failureReason', 'message', 'data.error.message', 'data.error']) ??
    fallback
  );
}

function statusUrl(jobId: string): string {
  if (config.museVideoStatusEndpoint.includes('{jobId}')) {
    return config.museVideoStatusEndpoint.replace(/\{jobId\}/g, encodeURIComponent(jobId));
  }
  const glue = config.museVideoStatusEndpoint.includes('?') ? '&' : '?';
  return `${config.museVideoStatusEndpoint}${glue}jobId=${encodeURIComponent(jobId)}`;
}

async function authToken(account: MuseAccount): Promise<string> {
  if (config.museVideoApiKey) return config.museVideoApiKey;
  return ensureMuseSession(account);
}

function downloadHeaders(_url: string): Record<string, string> {
  return { 'user-agent': 'MrThien-XuongVideoAI/1.0' };
}

async function downloadFile(
  url: string,
  destPath: string,
  proxy: ProxyNode | null,
  redirects = 0
): Promise<void> {
  if (redirects > 3) throw new Error('Quá nhiều lần chuyển hướng khi tải video Muse.');
  const target = new URL(url);
  const lib = target.protocol === 'https:' ? https : http;
  const agent: MuseAgent = agentFor(url, proxy, config.museVideoTimeoutMs);

  await new Promise<void>((resolve, reject) => {
    const request = lib.get(
      target,
      {
        agent,
        headers: downloadHeaders(url),
        timeout: config.museVideoTimeoutMs
      },
      (response) => {
        const code = response.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(code) && response.headers.location) {
          response.resume();
          const next = new URL(response.headers.location, url).toString();
          downloadFile(next, destPath, proxy, redirects + 1).then(resolve, reject);
          return;
        }
        if (code >= 400) {
          response.resume();
          reject(new Error(`Tải video từ Muse lỗi HTTP ${code}.`));
          return;
        }
        const out = fs.createWriteStream(destPath);
        pipeline(response, out).then(() => resolve(), reject);
      }
    );
    request.on('timeout', () => request.destroy(new Error('Timeout khi tải video Muse.')));
    request.on('error', reject);
  });
}

async function assertVideoFile(filePath: string) {
  const stat = await fs.promises.stat(filePath).catch(() => null);
  if (!stat || stat.size < 1024) {
    await fs.promises.unlink(filePath).catch(() => undefined);
    throw new Error('Video Muse tải về không hợp lệ (dung lượng quá nhỏ).');
  }
}

export interface MuseVideoInput {
  account: MuseAccount;
  proxy: ProxyNode | null;
  jobCode: string;
  sceneIndex: number;
  prompt: string;
  title: string;
  description: string;
  dialogue: string;
  durationSeconds: number;
  aspectRatio: string;
  resolution: string;
  onProgress?: (progress: number, note?: string) => Promise<void> | void;
}

export async function renderSceneViaMuse(input: MuseVideoInput): Promise<{ fileName: string; url: string }> {
  if (!museVideoConfigured()) {
    throw new AppError(
      503,
      'Chưa cấu hình MUSE_VIDEO_ENDPOINT. Hệ thống không tạo video mô phỏng — thêm endpoint tạo video Muse thật vào server/.env.',
      'MUSE_VIDEO_NOT_CONFIGURED'
    );
  }
  if (!input.prompt.trim()) {
    throw new AppError(400, 'Cảnh không có prompt để gửi Muse Video API.', 'MUSE_VIDEO_EMPTY_PROMPT');
  }

  const token = await authToken(input.account);
  const headers = {
    authorization: `Bearer ${token}`,
    'x-muse-account': input.account.email
  };

  await input.onProgress?.(8, 'Gửi yêu cầu tạo video tới Muse');

  let response;
  try {
    response = await museRequest(config.museVideoEndpoint, {
      method: 'POST',
      body: {
        model: config.museVideoModel,
        prompt: input.prompt,
        title: input.title,
        description: input.description,
        dialogue: input.dialogue,
        duration: input.durationSeconds,
        aspect_ratio: input.aspectRatio,
        resolution: input.resolution,
        account: input.account.email
      },
      headers,
      proxy: input.proxy,
      timeoutMs: config.museVideoTimeoutMs
    });
  } catch (error) {
    throw new AppError(
      502,
      `Không kết nối được Muse Video API qua proxy: ${error instanceof Error ? error.message : 'lỗi mạng'}`,
      'MUSE_VIDEO_NETWORK'
    );
  }

  if (response.status < 200 || response.status >= 300) {
    throw new AppError(
      502,
      `Muse Video API [${response.status}]: ${errorMessageFrom(response)}`,
      'MUSE_VIDEO_FAILED'
    );
  }

  let videoUrl = extractVideoUrl(response.json);
  const jobId = extractJobId(response.json);

  if (!videoUrl && jobId) {
    if (!config.museVideoStatusEndpoint) {
      throw new AppError(
        502,
        'Muse trả về jobId nhưng chưa cấu hình MUSE_VIDEO_STATUS_ENDPOINT để theo dõi tiến trình.',
        'MUSE_VIDEO_STATUS_NOT_CONFIGURED'
      );
    }

    const startedAt = Date.now();
    let status = extractStatus(response.json);
    let lastError = '';

    while (!videoUrl) {
      if (Date.now() - startedAt > config.museVideoMaxWaitMs) {
        throw new AppError(
          504,
          `Muse Video quá thời gian chờ (${Math.round(config.museVideoMaxWaitMs / 60_000)} phút) cho job ${jobId}.`,
          'MUSE_VIDEO_TIMEOUT'
        );
      }
      await sleep(config.museVideoPollIntervalMs);

      let poll;
      try {
        poll = await museRequest(statusUrl(jobId), {
          method: 'GET',
          headers,
          proxy: input.proxy,
          timeoutMs: config.museVideoTimeoutMs
        });
      } catch (error) {
        lastError = error instanceof Error ? error.message : 'lỗi mạng';
        await input.onProgress?.(30, `Mất kết nối Muse, đang thử lại: ${lastError}`);
        continue;
      }

      if (poll.status < 200 || poll.status >= 300) {
        lastError = errorMessageFrom(poll);
        await input.onProgress?.(30, `Muse trả lỗi ${poll.status}, đang thử lại`);
        continue;
      }

      status = extractStatus(poll.json) || status;
      videoUrl = extractVideoUrl(poll.json);
      const pct = statusProgress(poll.json);
      await input.onProgress?.(pct !== null ? 10 + Math.round(pct * 0.7) : 55, `Muse đang render (${status || 'processing'})`);

      if (!videoUrl && ['failed', 'error', 'cancelled', 'canceled', 'rejected'].includes(status)) {
        throw new AppError(
          502,
          `Muse Video báo lỗi: ${failureMessage(poll.json, lastError || 'không có chi tiết')}`,
          'MUSE_VIDEO_FAILED'
        );
      }
    }
  }

  if (!videoUrl) {
    throw new AppError(
      502,
      'Muse Video API không trả về videoUrl hoặc jobId. Kiểm tra lại định dạng response của Muse.',
      'MUSE_VIDEO_NO_OUTPUT'
    );
  }

  await input.onProgress?.(85, 'Tải video từ Muse');

  const fileName = `${input.jobCode}-scene-${String(input.sceneIndex + 1).padStart(2, '0')}-${randomHex(3)}.mp4`;
  const outPath = path.join(MEDIA_DIR, fileName);

  try {
    await downloadFile(videoUrl, outPath, input.proxy);
    await assertVideoFile(outPath);
  } catch (error) {
    await fs.promises.unlink(outPath).catch(() => undefined);
    throw new AppError(
      502,
      `Không tải được video Muse: ${error instanceof Error ? error.message : 'lỗi không xác định'}`,
      'MUSE_VIDEO_DOWNLOAD'
    );
  }

  await input.onProgress?.(100, 'Đã tải video Muse');
  return { fileName, url: `/media/${fileName}` };
}
