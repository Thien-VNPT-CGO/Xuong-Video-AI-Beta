import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { config, MEDIA_DIR } from '../../config.js';
import { randomHex } from '../../lib/crypto.js';

const execFileAsync = promisify(execFile);

export async function hasFfmpeg(): Promise<boolean> {
  try {
    await execFileAsync(config.ffmpegPath, ['-version'], { timeout: 8000 });
    return true;
  } catch {
    return false;
  }
}

function even(n: number): number {
  return n % 2 === 0 ? n : n - 1;
}

export function dimensionsFor(aspectRatio: string, resolution: string): { width: number; height: number } {
  const res = resolution.includes('4K') ? '4k' : resolution.includes('1440') ? '1440' : '1080';
  const longEdge = res === '4k' ? 2560 : res === '1440' ? 1920 : 1280;
  let width = 720;
  let height = 1280;
  switch (aspectRatio) {
    case '16:9':
      width = longEdge === 1280 ? 1920 : longEdge;
      height = longEdge === 1280 ? 1080 : Math.round(longEdge * 0.5625);
      break;
    case '4:3':
      width = longEdge;
      height = Math.round(longEdge * 0.75);
      break;
    case '3:4':
      height = longEdge;
      width = Math.round(longEdge * 0.75);
      break;
    case '1:1':
      width = longEdge === 1280 ? 1080 : Math.round(longEdge * 0.75);
      height = width;
      break;
    case '9:16':
    default:
      height = longEdge;
      width = Math.round(longEdge * 0.5625);
      break;
  }
  return { width: even(Math.min(width, 3840)), height: even(Math.min(height, 2560)) };
}

/**
 * Ghép các clip Muse đã tải về thành một video hoàn chỉnh.
 * Chỉ xử lý video thật do Muse trả về — không tạo clip mô phỏng.
 */
export async function stitchClips(
  clipFileNames: string[],
  jobCode: string
): Promise<{ fileName: string; url: string }> {
  if (!clipFileNames.length) throw new Error('Không có clip nào để ghép.');
  const fileName = `${jobCode}-final-${randomHex(3)}.mp4`;
  const outPath = path.join(MEDIA_DIR, fileName);
  const listPath = path.join(MEDIA_DIR, `${jobCode}-${randomHex(3)}-concat.txt`);

  const listContent = clipFileNames
    .map((name) => `file '${path.join(MEDIA_DIR, name).replace(/\\/g, '/').replace(/'/g, "'\\''")}'`)
    .join('\n');
  fs.writeFileSync(listPath, listContent, 'utf8');

  try {
    await execFileAsync(
      config.ffmpegPath,
      [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', listPath,
        '-c', 'copy',
        '-movflags', '+faststart',
        outPath
      ],
      { timeout: 300_000, windowsHide: true, maxBuffer: 1024 * 1024 * 8 }
    );
    await assertFile(outPath);
  } finally {
    try {
      fs.unlinkSync(listPath);
    } catch {
      /* ignore */
    }
  }

  return { fileName, url: `/media/${fileName}` };
}

async function assertFile(filePath: string) {
  const stat = await fs.promises.stat(filePath).catch(() => null);
  if (!stat || stat.size < 1024) {
    throw new Error('FFmpeg không tạo được tệp video hợp lệ.');
  }
}

export function mediaPathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!url.startsWith('/media/')) return null;
  const fileName = path.basename(url);
  return path.join(MEDIA_DIR, fileName);
}

export function deleteMedia(urls: string[]) {
  for (const url of urls) {
    const p = mediaPathFromUrl(url);
    if (p) {
      try {
        fs.unlinkSync(p);
      } catch {
        /* ignore */
      }
    }
  }
}

// ── Muse Copilot: nhập video người dùng tải về, chuẩn hóa và ghép ──

export interface VideoProbe {
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
  codec: string;
}

export async function probeVideo(filePath: string): Promise<VideoProbe> {
  const { stdout } = await execFileAsync(
    config.ffprobePath,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { timeout: 90_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }
  );
  const data = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      duration?: string;
    }>;
  };
  const streams = data.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === 'video');
  const duration = Number(data.format?.duration ?? video?.duration ?? 0);
  return {
    durationSeconds: Number.isFinite(duration) ? Math.max(0, duration) : 0,
    width: Number(video?.width) || 0,
    height: Number(video?.height) || 0,
    hasAudio: streams.some((stream) => stream.codec_type === 'audio'),
    codec: String(video?.codec_name ?? '')
  };
}

/** Chuyển mọi định dạng video về MP4 H.264/AAC để trình duyệt phát được. */
export async function convertToMp4(srcPath: string, destPath: string, probe?: VideoProbe): Promise<VideoProbe> {
  const info = probe ?? (await probeVideo(srcPath));
  const args = ['-y', '-i', srcPath];
  if (!info.hasAudio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
  args.push(
    '-vf',
    'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,fps=30',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p'
  );
  if (info.hasAudio) args.push('-map', '0:v:0', '-map', '0:a:0');
  else args.push('-map', '0:v:0', '-map', '1:a:0', '-shortest');
  args.push('-c:a', 'aac', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', destPath);

  await execFileAsync(config.ffmpegPath, args, {
    timeout: 30 * 60_000,
    windowsHide: true,
    maxBuffer: 1024 * 1024 * 8
  });
  await assertFile(destPath);
  return probeVideo(destPath);
}

/**
 * Ghép nhiều clip thật (do người dùng tải từ Muse) thành một video hoàn chỉnh.
 * Mỗi clip được chuẩn hóa cùng kích thước/FPS/audio trước khi concat.
 */
export async function stitchVideoFiles(
  srcPaths: string[],
  code: string
): Promise<{ fileName: string; url: string; durationSeconds: number; width: number; height: number }> {
  if (!srcPaths.length) throw new Error('Chưa chọn clip nào để ghép.');

  const probes = await Promise.all(srcPaths.map((src) => probeVideo(src)));
  const reference = probes.find((probe) => probe.width > 0 && probe.height > 0);
  let width = reference ? even(reference.width) : 1080;
  let height = reference ? even(reference.height) : 1920;
  const longEdge = Math.max(width, height);
  if (longEdge > 2560) {
    const ratio = 2560 / longEdge;
    width = even(Math.round(width * ratio));
    height = even(Math.round(height * ratio));
  }

  const tempFiles: string[] = [];
  const normalized: string[] = [];
  try {
    for (const [index, src] of srcPaths.entries()) {
      const tempName = `copilot-norm-${randomHex(4)}-${index}.mp4`;
      const tempPath = path.join(MEDIA_DIR, tempName);
      tempFiles.push(tempPath);
      await normalizeClip(src, tempPath, { width, height }, probes[index]);
      normalized.push(tempPath);
    }

    const baseName = `${code}-${randomHex(3)}.mp4`;
    const outPath = path.join(MEDIA_DIR, baseName);
    const listPath = path.join(MEDIA_DIR, `copilot-concat-${randomHex(4)}.txt`);
    const listContent = normalized
      .map((name) => `file '${name.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`)
      .join('\n');
    fs.writeFileSync(listPath, listContent, 'utf8');
    try {
      await execFileAsync(
        config.ffmpegPath,
        ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', outPath],
        { timeout: 30 * 60_000, windowsHide: true, maxBuffer: 1024 * 1024 * 8 }
      );
      await assertFile(outPath);
    } finally {
      try {
        fs.unlinkSync(listPath);
      } catch {
        /* ignore */
      }
    }

    const finalProbe = await probeVideo(outPath);
    return {
      fileName: baseName,
      url: `/media/${baseName}`,
      durationSeconds: finalProbe.durationSeconds,
      width: finalProbe.width || width,
      height: finalProbe.height || height
    };
  } finally {
    for (const temp of tempFiles) {
      try {
        fs.unlinkSync(temp);
      } catch {
        /* ignore */
      }
    }
  }
}

async function normalizeClip(
  srcPath: string,
  destPath: string,
  target: { width: number; height: number },
  probe: VideoProbe
) {
  const filter = `scale=${target.width}:${target.height}:force_original_aspect_ratio=decrease,pad=${target.width}:${target.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30`;
  const args = ['-y', '-i', srcPath];
  if (!probe.hasAudio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
  args.push('-vf', filter, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p');
  if (probe.hasAudio) args.push('-map', '0:v:0', '-map', '0:a:0');
  else args.push('-map', '0:v:0', '-map', '1:a:0', '-shortest');
  args.push('-c:a', 'aac', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', destPath);

  await execFileAsync(config.ffmpegPath, args, {
    timeout: 30 * 60_000,
    windowsHide: true,
    maxBuffer: 1024 * 1024 * 8
  });
  await assertFile(destPath);
}
