import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { DATA_DIR, config } from '../../config.js';
import { resolveLicense } from '../../lib/auth.js';
import { randomHex } from '../../lib/crypto.js';
import { badRequest, forbidden } from '../../lib/http.js';
import { composePrompts, type CopilotPromptRequest } from './prompts.js';
import {
  closeBrowser,
  copilotStatus,
  deleteCopilotClip,
  importLatestDownload,
  importVideoFile,
  launchBrowser,
  listCopilotClips,
  startDownloadWatch,
  stitchCopilotClips,
  stopDownloadWatch
} from './copilot.service.js';

const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.avi']);

/**
 * Chỉ cho phép nhập tệp nằm trong thư mục tải xuống đã cấu hình.
 * Tránh việc người dùng từ xa đọc tệp tuỳ ý trên máy chủ.
 */
async function assertInsideDownloadDir(targetPath: string): Promise<void> {
  const resolveReal = async (value: string) => {
    try {
      return await fs.promises.realpath(value);
    } catch {
      return path.resolve(value);
    }
  };
  const [root, target] = await Promise.all([
    resolveReal(config.copilotDownloadDir),
    resolveReal(targetPath)
  ]);
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw forbidden(
      `Chỉ nhập được video nằm trong thư mục tải xuống: ${config.copilotDownloadDir}`,
      'COPILOT_IMPORT_OUTSIDE_DOWNLOADS'
    );
  }
}

export async function copilotRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    req.license = await resolveLicense(req);
  });

  app.get('/status', async (req) => ({
    ...copilotStatus(),
    clips: (await listCopilotClips(req.license!.id)).length
  }));

  app.post('/launch', async (req) => {
    const body = (req.body ?? {}) as { url?: string };
    return launchBrowser(body.url);
  });

  app.post('/close', async () => closeBrowser());

  app.post('/watch/start', async () => startDownloadWatch());
  app.post('/watch/stop', async () => stopDownloadWatch());

  app.get('/clips', async (req) => ({ items: await listCopilotClips(req.license!.id) }));

  app.post('/clips/import', async (req) => {
    const body = (req.body ?? {}) as { path?: string; latest?: boolean; title?: string };
    if (body.latest) return importLatestDownload(req.license!.id);
    if (!body.path?.trim()) throw badRequest('Nhập đường dẫn tệp video hoặc bật "lấy video mới nhất".');
    await assertInsideDownloadDir(body.path.trim());
    return importVideoFile(body.path.trim(), {
      licenseKeyId: req.license!.id,
      source: 'IMPORT',
      title: body.title
    });
  });

  app.post('/clips/upload', async (req) => {
    const file = await req.file({ limits: { fileSize: 2 * 1024 * 1024 * 1024 } });
    if (!file) throw badRequest('Không có tệp video nào được tải lên.');

    const ext = path.extname(file.filename || '').toLowerCase() || '.mp4';
    if (!VIDEO_EXT.has(ext)) {
      throw badRequest('Chỉ tải lên được video MP4, MOV, WEBM, MKV, M4V, AVI.');
    }

    const tempPath = path.join(DATA_DIR, `copilot-upload-${Date.now()}-${randomHex(3)}${ext}`);
    await pipeline(file.file, fs.createWriteStream(tempPath));
    try {
      return await importVideoFile(tempPath, {
        licenseKeyId: req.license!.id,
        source: 'UPLOAD',
        title: path.basename(file.filename || 'Video', ext)
      });
    } finally {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        /* ignore */
      }
    }
  });

  app.post('/clips/stitch', async (req) => {
    const body = (req.body ?? {}) as { clipIds?: string[] };
    return stitchCopilotClips(body.clipIds ?? [], req.license!.id);
  });

  app.delete('/clips/:id', async (req) => {
    const { id } = req.params as { id: string };
    return deleteCopilotClip(id, req.license!.id);
  });

  app.post('/prompts', async (req) => composePrompts((req.body ?? {}) as CopilotPromptRequest));
}
