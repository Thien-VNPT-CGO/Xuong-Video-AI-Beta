import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { UPLOADS_DIR } from '../config.js';
import { resolveLicense } from '../lib/auth.js';
import { badRequest } from '../lib/http.js';
import { randomHex } from '../lib/crypto.js';

const ALLOWED_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);

export async function uploadRoutes(app: FastifyInstance) {
  app.post('/', async (req) => {
    req.license = await resolveLicense(req);
    const file = await req.file({ limits: { fileSize: 20 * 1024 * 1024 } });
    if (!file) throw badRequest('Không có tệp nào được tải lên.');

    if (!file.mimetype.startsWith('image/')) {
      throw badRequest('Chỉ chấp nhận tệp ảnh (PNG, JPG, WEBP...).');
    }

    const ext = path.extname(file.filename || '').toLowerCase() || '.png';
    if (!ALLOWED_EXT.has(ext)) throw badRequest('Định dạng ảnh không được hỗ trợ.');

    const fileName = `up-${Date.now()}-${randomHex(4).toLowerCase()}${ext}`;
    const dest = path.join(UPLOADS_DIR, fileName);
    await pipeline(file.file, fs.createWriteStream(dest));

    return { url: `/uploads/${fileName}`, fileName, size: fs.statSync(dest).size };
  });
}
