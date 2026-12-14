#!/usr/bin/env node
/**
 * Xóa toàn bộ cấu hình 2FA của Admin khi mất điện thoại và mất mã khôi phục.
 * Chạy trên chính máy chủ (cần quyền truy cập file database):
 *
 *   npm run 2fa:reset -w server                 # với server/.env
 *   node --env-file=.env.production scripts/reset-admin-2fa.mjs   # production
 */
import { PrismaClient } from '@prisma/client';

const KEYS = [
  'admin_totp_enabled',
  'admin_totp_secret',
  'admin_totp_pending',
  'admin_totp_recovery',
  'admin_totp_last_counter'
];

const prisma = new PrismaClient();

try {
  const result = await prisma.appSetting.deleteMany({ where: { key: { in: KEYS } } });
  console.log(`✅ Đã xóa ${result.count} bản ghi 2FA. Đăng nhập Admin giờ chỉ cần mã quản trị.`);
} finally {
  await prisma.$disconnect();
}
