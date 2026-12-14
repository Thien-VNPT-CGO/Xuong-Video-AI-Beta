import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Khởi tạo dữ liệu vận hành tối thiểu.
 *
 * KHÔNG tạo key, proxy, tài khoản Muse hay gateway key mẫu:
 * mọi dữ liệu nghiệp vụ phải do Admin nhập thật trong bảng điều khiển.
 */
async function main() {
  console.log('🌱 Khởi tạo cấu hình hệ thống...');

  await prisma.proxyRotationConfig.upsert({
    where: { id: 'singleton' },
    update: {},
    create: {
      id: 'singleton',
      enabled247: true,
      rotateIntervalMinutes: 15,
      rotateAfterJobs: 5,
      maxPingMs: 1500,
      allowedRegions: 'US,SG,UK,JP,DE',
      autoRetry: true,
      concurrency: 2,
      loadBalanceStrategy: 'ROUND_ROBIN'
    }
  });

  await prisma.appSetting.upsert({
    where: { key: 'system.banner' },
    update: {},
    create: { key: 'system.banner', value: 'Hệ thống đang chạy ổn định 24/7' }
  });

  console.log('✅ Đã tạo cấu hình mặc định. Chưa có license key / proxy / tài khoản Muse nào.');
  console.log('   Đăng nhập trang Quản Trị để tạo License Key, thêm Proxy và tài khoản Muse thật.');
}

main()
  .catch((error) => {
    console.error('❌ Khởi tạo lỗi:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
