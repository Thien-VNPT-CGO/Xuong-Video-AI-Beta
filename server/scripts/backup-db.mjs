#!/usr/bin/env node
/**
 * Sao lưu database production an toàn khi server đang chạy (SQLite VACUUM INTO).
 * Kèm .env.production và .secrets.json để có thể khôi phục đầy đủ.
 * Cách dùng: node scripts/backup-db.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..');
const repoRoot = path.resolve(serverRoot, '..');
const envFile = path.join(serverRoot, '.env.production');

if (!fs.existsSync(envFile)) {
  console.error('⛔ Chưa có server/.env.production.');
  process.exit(1);
}

const parsed = dotenv.parse(fs.readFileSync(envFile));
const rawUrl = (parsed.DATABASE_URL || '').replace(/^file:/, '');
if (!rawUrl) {
  console.error('⛔ Thiếu DATABASE_URL trong .env.production.');
  process.exit(1);
}
const dbPath = path.isAbsolute(rawUrl) ? rawUrl : path.resolve(serverRoot, 'prisma', rawUrl);
if (!fs.existsSync(dbPath)) {
  console.error('⛔ Không thấy database:', dbPath);
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.join(repoRoot, 'backups', stamp);
fs.mkdirSync(outDir, { recursive: true });
const outDb = path.join(outDir, path.basename(dbPath));

process.env.DATABASE_URL = parsed.DATABASE_URL;
const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();

try {
  await prisma.$executeRawUnsafe(`VACUUM INTO '${outDb.replace(/'/g, "''")}'`);
} finally {
  await prisma.$disconnect();
}

for (const name of ['.env.production', '.secrets.json']) {
  const src = path.join(serverRoot, name);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(outDir, name));
}

// Giữ 30 ngày gần nhất
const backupsRoot = path.join(repoRoot, 'backups');
const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
for (const entry of fs.readdirSync(backupsRoot)) {
  const full = path.join(backupsRoot, entry);
  if (!fs.statSync(full).isDirectory()) continue;
  if (fs.statSync(full).mtimeMs < cutoff) {
    fs.rmSync(full, { recursive: true, force: true });
    console.log('🧹 Xoá bản sao lưu cũ:', entry);
  }
}

console.log('✅ Đã sao lưu:', outDir);
