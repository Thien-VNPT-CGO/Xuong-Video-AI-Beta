import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { CopilotClip } from '@prisma/client';
import { MEDIA_DIR, config } from '../../config.js';
import { prisma } from '../../db.js';
import { randomHex } from '../../lib/crypto.js';
import { AppError, badRequest, forbidden, notFound } from '../../lib/http.js';
import { realtime } from '../../lib/realtime.js';
import {
  convertToMp4,
  deleteMedia,
  mediaPathFromUrl,
  probeVideo,
  stitchVideoFiles
} from '../batch/ffmpeg.js';

const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.avi']);

export interface CopilotClipView {
  id: string;
  title: string;
  url: string;
  absoluteUrl: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number | null;
  height: number | null;
  source: string;
  createdAt: string;
}

export interface CopilotStatus {
  browser: {
    running: boolean;
    pid: number | null;
    browserName: string;
    browserPath: string;
    profileDir: string;
    url: string;
  };
  downloadDir: string;
  downloadDirExists: boolean;
  watching: boolean;
}

// ── Trạng thái runtime ──
let browserPid: number | null = null;
let watcher: fs.FSWatcher | null = null;
let scanTimer: NodeJS.Timeout | null = null;
let scanRunning = false;
const seenFiles = new Set<string>();

function isPidRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function browserName(): string {
  const base = path.basename(config.copilotBrowserPath || '').toLowerCase();
  if (!base) return 'Chưa tìm thấy trình duyệt';
  if (base.includes('chrome')) return 'Google Chrome';
  if (base.includes('edge') || base.includes('msedge')) return 'Microsoft Edge';
  return path.basename(config.copilotBrowserPath);
}

export function copilotStatus(): CopilotStatus {
  const running = Boolean(browserPid && isPidRunning(browserPid));
  if (!running) browserPid = null;
  return {
    browser: {
      running,
      pid: browserPid,
      browserName: browserName(),
      browserPath: config.copilotBrowserPath,
      profileDir: config.copilotProfileDir,
      url: config.copilotUrl
    },
    downloadDir: config.copilotDownloadDir,
    downloadDirExists: fs.existsSync(config.copilotDownloadDir),
    watching: Boolean(watcher)
  };
}

/** Mở cửa sổ Chrome/Edge hiển thị với profile riêng cho Muse. Không headless. */
export async function launchBrowser(customUrl?: string): Promise<CopilotStatus> {
  if (!config.copilotBrowserPath || !fs.existsSync(config.copilotBrowserPath)) {
    throw new AppError(
      503,
      'Không tìm thấy Chrome hoặc Edge trên máy này. Cài Chrome rồi đặt COPILOT_BROWSER_PATH trong server/.env nếu cần.',
      'COPILOT_BROWSER_NOT_FOUND'
    );
  }
  if (browserPid && isPidRunning(browserPid)) return copilotStatus();

  fs.mkdirSync(config.copilotProfileDir, { recursive: true });
  const url = customUrl && /^https?:\/\//i.test(customUrl) ? customUrl : config.copilotUrl;

  const child = spawn(
    config.copilotBrowserPath,
    [
      `--user-data-dir=${config.copilotProfileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--new-window',
      url
    ],
    { detached: true, stdio: 'ignore', windowsHide: false }
  );
  child.unref();
  browserPid = child.pid ?? null;
  child.on('error', (error) => {
    console.warn('[copilot] không mở được trình duyệt:', error.message);
    browserPid = null;
  });

  realtime.broadcast('copilot:browser', { running: Boolean(browserPid), pid: browserPid });
  return copilotStatus();
}

export async function closeBrowser(): Promise<CopilotStatus> {
  if (!browserPid) return copilotStatus();
  const pid = browserPid;
  await new Promise<void>((resolve) => {
    const killer =
      process.platform === 'win32'
        ? spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
        : spawn('kill', ['-TERM', String(pid)], { stdio: 'ignore' });
    killer.on('exit', () => resolve());
    killer.on('error', () => resolve());
  });
  browserPid = null;
  realtime.broadcast('copilot:browser', { running: false, pid: null });
  return copilotStatus();
}

// ── Theo dõi thư mục tải xuống ──

async function listVideoFiles(dir: string): Promise<string[]> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: Array<{ file: string; mtime: number }> = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!VIDEO_EXT.has(path.extname(entry.name).toLowerCase())) continue;
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    try {
      const stat = await fs.promises.stat(full);
      files.push({ file: full, mtime: stat.mtimeMs });
    } catch {
      /* bỏ qua tệp đang bị khóa */
    }
  }
  return files.sort((a, b) => b.mtime - a.mtime).map((item) => item.file);
}

async function waitForStable(filePath: string): Promise<void> {
  let lastSize = -1;
  let stable = 0;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const stat = await fs.promises.stat(filePath).catch(() => null);
    if (!stat) throw new Error('Tệp vừa biến mất khỏi thư mục tải xuống.');
    if (stat.size === lastSize && stat.size > 0) {
      stable += 1;
      if (stable >= 2) return;
    } else {
      stable = 0;
      lastSize = stat.size;
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  throw new Error('Tệp tải về chưa hoàn tất (dung lượng vẫn thay đổi).');
}

async function scanDownloads() {
  if (scanRunning) return;
  scanRunning = true;
  try {
    const files = await listVideoFiles(config.copilotDownloadDir);
    const pending = files.filter((file) => !seenFiles.has(file));
    for (const file of pending.slice(0, 4)) {
      seenFiles.add(file);
      try {
        await waitForStable(file);
        const licenseKeyId = await resolveActiveLicenseId();
        const clip = await importVideoFile(file, { licenseKeyId, source: 'DOWNLOAD' });
        realtime.broadcast('copilot:clip_imported', { clipId: clip.id, title: clip.title });
      } catch (error) {
        console.warn('[copilot] bỏ qua tệp tải về:', path.basename(file), (error as Error).message);
      }
    }
    if (pending.length > 4) scheduleScan();
  } finally {
    scanRunning = false;
  }
}

function scheduleScan() {
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = setTimeout(() => {
    void scanDownloads();
  }, 2500);
}

export async function startDownloadWatch(): Promise<CopilotStatus> {
  if (watcher) return copilotStatus();
  if (!fs.existsSync(config.copilotDownloadDir)) {
    throw badRequest(`Thư mục tải xuống không tồn tại: ${config.copilotDownloadDir}`);
  }

  // Đánh dấu toàn bộ video cũ để không nhập lại khi vừa bật theo dõi.
  const existing = await listVideoFiles(config.copilotDownloadDir);
  for (const file of existing) seenFiles.add(file);

  watcher = fs.watch(config.copilotDownloadDir, { persistent: false }, () => scheduleScan());
  watcher.on('error', (error) => {
    console.warn('[copilot] watch error:', error.message);
    stopDownloadWatch();
  });

  realtime.broadcast('copilot:watch', { watching: true, downloadDir: config.copilotDownloadDir });
  return copilotStatus();
}

export function stopDownloadWatch(): CopilotStatus {
  if (scanTimer) {
    clearTimeout(scanTimer);
    scanTimer = null;
  }
  if (watcher) {
    watcher.close();
    watcher = null;
  }
  realtime.broadcast('copilot:watch', { watching: false });
  return copilotStatus();
}

// ── Nhập clip ──

function clipView(row: CopilotClip): CopilotClipView {
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    absoluteUrl: /^https?:\/\//i.test(row.url) ? row.url : `${config.publicBaseUrl}${row.url}`,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes,
    durationSeconds: row.durationSeconds,
    width: row.width,
    height: row.height,
    source: row.source,
    createdAt: row.createdAt.toISOString()
  };
}

async function resolveActiveLicenseId(): Promise<string | null> {
  const active = await prisma.licenseKey.findFirst({
    where: { status: 'ACTIVE' },
    orderBy: { lastHeartbeatAt: 'desc' }
  });
  return active?.id ?? null;
}

export async function importVideoFile(
  srcPath: string,
  options: { licenseKeyId?: string | null; source?: string; title?: string } = {}
): Promise<CopilotClipView> {
  const resolved = path.resolve(srcPath);
  const ext = path.extname(resolved).toLowerCase();
  if (!VIDEO_EXT.has(ext)) {
    throw badRequest('Chỉ nhập được tệp video: MP4, MOV, WEBM, MKV, M4V, AVI.');
  }
  const stat = await fs.promises.stat(resolved).catch(() => null);
  if (!stat || !stat.isFile()) throw notFound('Không tìm thấy tệp video.');
  if (stat.size < 1024) throw badRequest('Tệp video quá nhỏ hoặc chưa tải xong.');

  const existing = await prisma.copilotClip.findFirst({ where: { sourcePath: resolved } });
  if (existing) return clipView(existing);

  const fileName = `copilot-${Date.now()}-${randomHex(3).toLowerCase()}.mp4`;
  const destPath = path.join(MEDIA_DIR, fileName);

  if (ext === '.mp4') {
    const probe = await probeVideo(resolved);
    const browserFriendly = !probe.codec || ['h264', 'vp9', 'av1'].includes(probe.codec);
    if (browserFriendly) {
      await fs.promises.copyFile(resolved, destPath);
    } else {
      await convertToMp4(resolved, destPath, probe);
    }
  } else {
    await convertToMp4(resolved, destPath);
  }

  const probe = await probeVideo(destPath);
  const destStat = await fs.promises.stat(destPath);
  const title =
    (options.title ?? path.basename(resolved, path.extname(resolved))).trim().slice(0, 140) ||
    `Clip ${new Date().toLocaleString('vi-VN')}`;

  const row = await prisma.copilotClip.create({
    data: {
      licenseKeyId: options.licenseKeyId ?? null,
      title,
      fileName,
      url: `/media/${fileName}`,
      sizeBytes: destStat.size,
      durationSeconds: probe.durationSeconds,
      width: probe.width || null,
      height: probe.height || null,
      source: options.source ?? 'IMPORT',
      sourcePath: resolved
    }
  });
  realtime.broadcast('copilot:clips', { id: row.id });
  return clipView(row);
}

export async function importLatestDownload(licenseKeyId?: string | null): Promise<CopilotClipView> {
  const files = await listVideoFiles(config.copilotDownloadDir);
  const latest = files[0];
  if (!latest) {
    throw notFound(
      `Chưa có video nào trong thư mục tải xuống: ${config.copilotDownloadDir}`,
      'COPILOT_NO_DOWNLOAD'
    );
  }
  return importVideoFile(latest, { licenseKeyId, source: 'DOWNLOAD' });
}

export async function listCopilotClips(licenseKeyId?: string | null): Promise<CopilotClipView[]> {
  const rows = await prisma.copilotClip.findMany({
    where: licenseKeyId
      ? { OR: [{ licenseKeyId }, { licenseKeyId: null }] }
      : {},
    orderBy: { createdAt: 'desc' },
    take: 100
  });
  return rows.map(clipView);
}

export async function deleteCopilotClip(id: string, licenseKeyId?: string | null) {
  const row = await prisma.copilotClip.findUnique({ where: { id } });
  if (!row) throw notFound('Không tìm thấy clip.');
  if (row.licenseKeyId && licenseKeyId && row.licenseKeyId !== licenseKeyId) {
    throw forbidden('Clip không thuộc License Key hiện tại.');
  }
  deleteMedia([row.url]);
  await prisma.copilotClip.delete({ where: { id } });
  realtime.broadcast('copilot:clips', { deleted: id });
  return { ok: true };
}

export async function stitchCopilotClips(
  clipIds: string[],
  licenseKeyId?: string | null
): Promise<CopilotClipView> {
  const ids = Array.isArray(clipIds) ? [...new Set(clipIds.filter(Boolean))] : [];
  if (ids.length < 1) throw badRequest('Chọn ít nhất 1 clip để ghép.');
  if (ids.length > 30) throw badRequest('Tối đa 30 clip mỗi lần ghép.');

  const rows = await prisma.copilotClip.findMany({ where: { id: { in: ids } } });
  if (rows.length !== ids.length) throw notFound('Có clip không tồn tại hoặc đã bị xóa.');
  for (const row of rows) {
    if (row.licenseKeyId && licenseKeyId && row.licenseKeyId !== licenseKeyId) {
      throw forbidden('Clip không thuộc License Key hiện tại.');
    }
  }

  const byId = new Map(rows.map((row) => [row.id, row]));
  const paths = ids
    .map((id) => mediaPathFromUrl(byId.get(id)?.url ?? null))
    .filter((value): value is string => Boolean(value));

  if (paths.length !== ids.length) {
    throw badRequest('Có clip không nằm trong kho media của tool. Hãy nhập lại clip đó.');
  }

  const result = await stitchVideoFiles(paths, 'COPILOT');
  const row = await prisma.copilotClip.create({
    data: {
      licenseKeyId: licenseKeyId ?? null,
      title: `Đã ghép ${rows.length} clip · ${new Date().toLocaleString('vi-VN')}`,
      fileName: result.fileName,
      url: result.url,
      sizeBytes: fs.statSync(path.join(MEDIA_DIR, result.fileName)).size,
      durationSeconds: result.durationSeconds,
      width: result.width,
      height: result.height,
      source: 'STITCH'
    }
  });
  realtime.broadcast('copilot:clips', { id: row.id, stitched: true });
  return clipView(row);
}

/** Bật theo dõi thư mục tải xuống khi server khởi động (nếu có). */
export async function initCopilot(): Promise<void> {
  if (!config.copilotWatchEnabled) return;
  try {
    await startDownloadWatch();
  } catch (error) {
    console.warn('[copilot] không bật được theo dõi tải xuống:', (error as Error).message);
  }
}
