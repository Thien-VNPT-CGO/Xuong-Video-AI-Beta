import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import { ZodError } from 'zod';
import { CLIENT_DIST, MEDIA_DIR, UPLOADS_DIR, config } from './config.js';
import { prisma } from './db.js';
import { AppError } from './lib/http.js';
import { realtime } from './lib/realtime.js';
import { licenseRoutes } from './modules/license/license.routes.js';
import { proxyRoutes } from './modules/proxy/proxy.routes.js';
import { museRoutes } from './modules/muse/muse.routes.js';
import { gatewayRoutes } from './modules/muse/gateway.routes.js';
import { scriptRoutes, tokenRoutes } from './modules/scripts/scripts.routes.js';
import { batchRoutes } from './modules/batch/batch.routes.js';
import { statusRoutes } from './modules/status.routes.js';
import { uploadRoutes } from './modules/uploads.routes.js';
import { copilotRoutes } from './modules/copilot/copilot.routes.js';
import { initCopilot } from './modules/copilot/copilot.service.js';
import { startSchedulers, stopSchedulers } from './jobs/scheduler.js';
import { hasFfmpeg } from './modules/batch/ffmpeg.js';

const APP_VERSION = (() => {
  try {
    const pkgPath = new URL('../package.json', import.meta.url);
    return (JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

const app = Fastify({
  logger: {
    level: config.nodeEnv === 'development' ? 'info' : 'warn',
    transport: undefined
  },
  trustProxy: config.trustProxy,
  bodyLimit: 30 * 1024 * 1024
});

// ── Error handling ──
// Phải đăng ký TRƯỚC các route/plugin để mọi context con kế thừa handler này.
app.setErrorHandler((error, req, reply) => {
  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => `${issue.path.join('.') || 'payload'}: ${issue.message}`)
      .join(' · ');
    req.log.warn({ issues: error.issues }, 'validation error');
    return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message } });
  }

  const statusCode =
    error instanceof AppError
      ? error.statusCode
      : typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

  const prismaCode = (error as { code?: string }).code;
  if (prismaCode === 'P2002') {
    return reply.code(409).send({ error: { code: 'DUPLICATE', message: 'Dữ liệu đã tồn tại.' } });
  }
  if (prismaCode === 'P2025') {
    return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy dữ liệu.' } });
  }

  if (statusCode >= 500) req.log.error(error);

  return reply.code(statusCode).send({
    error: {
      code: (error as { code?: string }).code ?? 'INTERNAL_ERROR',
      message:
        statusCode >= 500 && config.isProd
          ? 'Lỗi máy chủ. Vui lòng thử lại.'
          : (error as Error).message || 'Đã xảy ra lỗi.'
    }
  });
});

await app.register(cors, {
  origin: config.corsOrigins.length ? config.corsOrigins : config.isProd ? false : true
});
await app.register(websocket);
await app.register(multipart, {
  limits: { fileSize: config.maxUploadBytes, files: 1 }
});

// Header bảo mật cơ bản cho mọi response (kể cả file tĩnh)
app.addHook('onSend', async (_req, reply, payload) => {
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'DENY');
  reply.header('Referrer-Policy', 'no-referrer');
  reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config.isProd) {
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return payload;
});

// Phục vụ ảnh upload & video render
await app.register(fastifyStatic, {
  root: UPLOADS_DIR,
  prefix: '/uploads/',
  decorateReply: false,
  maxAge: '1d'
});
await app.register(fastifyStatic, {
  root: MEDIA_DIR,
  prefix: '/media/',
  decorateReply: false,
  maxAge: '1h'
});

// ── WebSocket realtime ──
app.get('/ws', { websocket: true }, (socket) => {
  realtime.add(socket as never);
  try {
    socket.send(
      JSON.stringify({ type: 'ws:connected', payload: { at: new Date().toISOString() }, at: new Date().toISOString() })
    );
  } catch {
    /* ignore */
  }
  socket.on('close', () => realtime.remove(socket as never));
  socket.on('error', () => realtime.remove(socket as never));
});

// ── Routes ──
app.get('/api/health', async () => ({
  ok: true,
  name: 'Mr. Thiên - Xưởng Video AI',
  version: APP_VERSION,
  museScriptConfigured: Boolean(config.museScriptEndpoint),
  museVideoConfigured: Boolean(config.museVideoEndpoint),
  copilotBrowserFound: Boolean(config.copilotBrowserPath),
  licenseMode: config.licenseServerUrl ? 'CLIENT' : 'AUTHORITY',
  desktopMode: config.desktopMode,
  wsClients: realtime.clientCount,
  serverTime: new Date().toISOString()
}));

await app.register(licenseRoutes, { prefix: '/api/v1/license' });
await app.register(proxyRoutes, { prefix: '/api/v1/proxies' });
await app.register(museRoutes, { prefix: '/api/v1/muse' });
await app.register(gatewayRoutes, { prefix: '/api/v1/muse' });
await app.register(scriptRoutes, { prefix: '/api/v1/scripts' });
await app.register(tokenRoutes, { prefix: '/api/v1/tokens' });
await app.register(batchRoutes, { prefix: '/api/v1/batch' });
await app.register(copilotRoutes, { prefix: '/api/v1/copilot' });
await app.register(statusRoutes, { prefix: '/api/v1/status' });
await app.register(uploadRoutes, { prefix: '/api/v1/uploads' });

// ── Frontend build (production) ──
const hasClientBuild = fs.existsSync(path.join(CLIENT_DIST, 'index.html'));
if (hasClientBuild) {
  // index.html không cache để nhận hash asset mới; asset có hash cache dài hạn.
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return payload;
    const url = req.raw.url ?? '';
    if (url.startsWith('/assets/')) {
      reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (url === '/' || url.endsWith('.html')) {
      reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
    return payload;
  });

  await app.register(fastifyStatic, {
    root: CLIENT_DIST,
    prefix: '/',
    wildcard: true,
    decorateReply: false,
    maxAge: '1h'
  });
}

app.setNotFoundHandler((req, reply) => {
  if (req.raw.url?.startsWith('/api/')) {
    return reply.code(404).send({
      error: { code: 'NOT_FOUND', message: `Không có endpoint ${req.method} ${req.raw.url}` }
    });
  }
  if (hasClientBuild && req.method === 'GET' && !req.raw.url?.startsWith('/ws')) {
    return reply
      .type('text/html')
      .header('Cache-Control', 'no-cache, no-store, must-revalidate')
      .send(fs.readFileSync(path.join(CLIENT_DIST, 'index.html')));
  }
  return reply
    .type('text/plain')
    .send('Mr. Thiên - Xưởng Video AI API đang chạy. Frontend chưa build (chạy npm run dev:web).');
});

async function bootstrap() {
  // Tạo cấu hình xoay mặc định nếu database còn trống.
  await prisma.proxyRotationConfig.upsert({
    where: { id: 'singleton' },
    update: {},
    create: { id: 'singleton' }
  });

  startSchedulers();
  const ffmpegOk = await hasFfmpeg();
  if (!ffmpegOk) {
    app.log.error('⚠️  Không tìm thấy FFmpeg — không thể ghép video. Cài FFmpeg và thêm vào PATH.');
  }
  await initCopilot();
}

try {
  await bootstrap();
  await app.listen({ port: config.port, host: config.host });
  console.log('');
  console.log('  🔥 Mr. Thiên - Xưởng Video AI');
  console.log(`  ➜ API Server : http://localhost:${config.port}/api/health`);
  console.log(`  ➜ WebSocket  : ws://localhost:${config.port}/ws`);
  if (config.isProd) {
    console.log(`  ➜ Môi trường : PRODUCTION · ${config.publicBaseUrl}`);
    console.log('  ➜ Admin code : ******** (đọc từ ADMIN_SECRET)');
  } else {
    console.log(`  ➜ Admin code : ${config.adminSecret}`);
    console.log(`  ➜ Môi trường : development · ${config.publicBaseUrl}`);
  }
  console.log(`  ➜ Muse kịch bản : ${config.museScriptEndpoint ? 'đã cấu hình' : 'CHƯA cấu hình MUSE_SCRIPT_ENDPOINT'}`);
  console.log(`  ➜ Muse video   : ${config.museVideoEndpoint ? 'đã cấu hình' : 'CHƯA cấu hình MUSE_VIDEO_ENDPOINT'}`);
  console.log(
    `  ➜ Copilot      : ${config.copilotBrowserPath ? 'sẵn sàng (trình duyệt hiển thị)' : 'CHƯA tìm thấy Chrome/Edge'} · tải về: ${config.copilotDownloadDir}`
  );
  console.log('');
} catch (error) {
  console.error('❌ Không khởi động được server:', error);
  process.exit(1);
}

async function shutdown(signal: string) {
  console.log(`\n[server] Nhận tín hiệu ${signal}, đang tắt...`);
  stopSchedulers();
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
