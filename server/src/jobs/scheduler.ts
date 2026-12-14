import cron from 'node-cron';
import { syncQueueConcurrency, resetDailyCounters, recoverStuckState } from '../modules/batch/batch.service.js';
import { healthCheckAll, rotationTick } from '../modules/proxy/proxy.service.js';
import { realtime } from '../lib/realtime.js';

let cooldownTimer: NodeJS.Timeout | null = null;
let rotationTimer: NodeJS.Timeout | null = null;
let healthTimer: NodeJS.Timeout | null = null;
let dailyTask: cron.ScheduledTask | null = null;
let healthTick = 0;

export function startSchedulers() {
  void syncQueueConcurrency();
  void recoverStuckState();

  // Dọn cooldown & trạng thái treo mỗi 10s
  cooldownTimer = setInterval(() => {
    void recoverStuckState().catch((error) => console.error('[scheduler] recover', error));
  }, 10_000);

  // Engine xoay proxy 24/7 — kiểm tra mỗi 30s
  rotationTimer = setInterval(() => {
    void rotationTick().catch((error) => console.error('[scheduler] rotation', error));
  }, 30_000);

  // Health-check toàn bộ proxy mỗi 5 phút
  healthTimer = setInterval(() => {
    healthTick += 1;
    void healthCheckAll({ silent: true }).catch((error) => console.error('[scheduler] health', error));
    realtime.broadcast('system:heartbeat', { tick: healthTick });
  }, 5 * 60_000);

  // Reset hạn mức ngày lúc 00:00
  dailyTask = cron.schedule('0 0 * * *', () => {
    void resetDailyCounters()
      .then(() => realtime.broadcast('account:daily_reset', {}))
      .catch((error) => console.error('[scheduler] daily reset', error));
  });

  console.log('⏱️  Scheduler 24/7 đã khởi động (cooldown 10s · rotation 30s · health-check 5m).');
}

export function stopSchedulers() {
  if (cooldownTimer) clearInterval(cooldownTimer);
  if (rotationTimer) clearInterval(rotationTimer);
  if (healthTimer) clearInterval(healthTimer);
  if (dailyTask) dailyTask.stop();
}
