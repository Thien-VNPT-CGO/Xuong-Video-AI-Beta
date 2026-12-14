#!/usr/bin/env node
/**
 * Đồng bộ schema Prisma cho database production (server/.env.production → DATABASE_URL).
 * Cách dùng: npm run db:push:prod -w server
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..');
const envFile = path.join(serverRoot, '.env.production');

if (!fs.existsSync(envFile)) {
  console.error('⛔ Chưa có server/.env.production. Chạy: npm run env:prod -w server');
  process.exit(1);
}

const parsed = dotenv.parse(fs.readFileSync(envFile));
if (!parsed.DATABASE_URL) {
  console.error('⛔ .env.production thiếu DATABASE_URL.');
  process.exit(1);
}

console.log('📦 Đồng bộ schema cho:', parsed.DATABASE_URL);
const result = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['prisma', 'db', 'push', '--schema', 'prisma/schema.prisma', '--skip-generate'],
  {
    cwd: serverRoot,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: parsed.DATABASE_URL },
    shell: process.platform === 'win32'
  }
);

if (result.status !== 0) process.exit(result.status ?? 1);
console.log('✅ Database production đã sẵn sàng.');
