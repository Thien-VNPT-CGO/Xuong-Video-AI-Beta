#!/usr/bin/env node
/**
 * Sinh file server/.env.production với secret ngẫu nhiên an toàn.
 * Cách dùng: npm run env:prod -w server   (hoặc npm run env:prod ở thư mục gốc)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..');
const target = path.join(serverRoot, '.env.production');
const force = process.argv.includes('--force');

if (fs.existsSync(target) && !force) {
  console.error('⛔ server/.env.production đã tồn tại. Dùng --force để ghi đè (mất cấu hình cũ).');
  process.exit(1);
}

const jwt = crypto.randomBytes(48).toString('hex');
const master = crypto.randomBytes(32).toString('hex');
const admin = crypto.randomBytes(18).toString('base64url');

const content = `NODE_ENV=production
PORT=8787
HOST=127.0.0.1
DATABASE_URL="file:./prod.db"
JWT_SECRET=${jwt}
MASTER_ENCRYPTION_KEY=${master}
ADMIN_SECRET=${admin}
PUBLIC_BASE_URL=https://video.tenmien-cua-ban.com
CORS_ORIGINS=
TRUST_PROXY=true
MUSE_SCRIPT_ENDPOINT=
MUSE_SCRIPT_API_KEY=
MUSE_SCRIPT_MODEL=muse-ai
MUSE_SCRIPT_TIMEOUT_MS=90000
MUSE_LOGIN_ENDPOINT=
MUSE_OTP_REQUEST_ENDPOINT=
MUSE_OTP_VERIFY_ENDPOINT=
MUSE_LOGIN_API_KEY=
MUSE_SESSION_TTL_MINUTES=720
MUSE_VIDEO_ENDPOINT=
MUSE_VIDEO_STATUS_ENDPOINT=
MUSE_VIDEO_API_KEY=
MUSE_VIDEO_MODEL=muse-video
MUSE_VIDEO_TIMEOUT_MS=120000
MUSE_VIDEO_POLL_INTERVAL_MS=4000
MUSE_VIDEO_MAX_WAIT_MS=900000
FFMPEG_PATH=ffmpeg
FFPROBE_PATH=ffprobe
`;

fs.writeFileSync(target, content, { mode: 0o600 });
console.log('✅ Đã tạo server/.env.production');
console.log('');
console.log('   Mã Admin (lưu nơi an toàn):', admin);
console.log('');
console.log('   Việc cần làm tiếp:');
console.log('   1. Sửa PUBLIC_BASE_URL thành domain thật.');
console.log('   2. Điền các MUSE_*_ENDPOINT theo tài liệu Muse.');
console.log('   3. Tạo DB production: npm run db:push:prod');
console.log('   4. Build & chạy: npm run build && npm run start:prod');
