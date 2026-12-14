import { randomHex } from './crypto.js';

export type PlanId = 'TRIAL_3D' | 'MONTH_1' | 'MONTH_3' | 'YEAR_1' | 'LIFETIME';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  shortName: string;
  prefix: string;
  priceVnd: number;
  priceLabel: string;
  durationDays: number | null;
  durationLabel: string;
  quotaLabel: string;
  highlight?: boolean;
  perks: string[];
  role: string;
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  TRIAL_3D: {
    id: 'TRIAL_3D',
    name: 'Trải Nghiệm (Trial)',
    shortName: 'Trial 3 ngày',
    prefix: 'TRIAL',
    priceVnd: 0,
    priceLabel: 'Miễn phí',
    durationDays: 3,
    durationLabel: '3 ngày',
    quotaLabel: '1 máy · 1 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 1 proxy riêng', 'Bạn tự thêm tài khoản Muse', 'Gắn proxy admin vào từng tài khoản'],
    role: 'Liên hệ admin Zalo: 0941 615 312'
  },
  MONTH_1: {
    id: 'MONTH_1',
    name: 'Gói Khởi Động (Starter)',
    shortName: '1 tháng',
    prefix: '1M',
    priceVnd: 390000,
    priceLabel: '390.000đ',
    durationDays: 30,
    durationLabel: '1 tháng',
    quotaLabel: '1 máy · 5 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 5 proxy', 'Bạn tự thêm tài khoản Muse', 'Gắn proxy admin vào từng tài khoản'],
    role: 'Khách mới muốn trải nghiệm ngắn hạn'
  },
  MONTH_3: {
    id: 'MONTH_3',
    name: 'Gói Tăng Tốc (Pro)',
    shortName: '3 tháng',
    prefix: '3M',
    priceVnd: 990000,
    priceLabel: '990.000đ',
    durationDays: 90,
    durationLabel: '3 tháng',
    quotaLabel: '1 máy · 15 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 15 proxy', 'Bạn tự thêm tài khoản Muse', 'Mở chuyển đổi API hàng loạt'],
    role: 'Cá nhân xây hệ thống kênh Affiliate / TikTok'
  },
  YEAR_1: {
    id: 'YEAR_1',
    name: 'Gói Xưởng Phim (Studio)',
    shortName: '1 năm',
    prefix: '1Y',
    priceVnd: 2190000,
    priceLabel: '2.190.000đ',
    durationDays: 365,
    durationLabel: '1 năm',
    quotaLabel: '1 máy · 30 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 30 proxy', 'Bạn tự thêm tài khoản Muse', 'Full API nội bộ + chạy hàng loạt'],
    role: 'Gói mỏ neo làm nổi bật gói Vĩnh Viễn'
  },
  LIFETIME: {
    id: 'LIFETIME',
    name: 'Gói Vĩnh Viễn (VIP Lifetime)',
    shortName: 'Vĩnh viễn',
    prefix: 'VIP',
    priceVnd: 3000000,
    priceLabel: '3.000.000đ',
    durationDays: null,
    durationLabel: 'Trọn đời',
    quotaLabel: 'Admin cấp tài khoản Muse + proxy · Bảo hành vĩnh viễn',
    highlight: true,
    perks: [
      'Full 100% tính năng không giới hạn',
      'Admin cấp sẵn tài khoản Muse + proxy',
      'Bạn chỉ việc sử dụng, không tự thiết lập',
      'Admin bảo hành tài khoản & proxy vĩnh viễn',
      'Cập nhật miễn phí phiên bản mới',
      'Hỗ trợ đổi máy (Reset HWID) 2 lần/năm'
    ],
    role: 'Gói chủ lực chốt sale'
  }
};

export const PLAN_LIST = Object.values(PLANS);
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && (PLAN_IDS as string[]).includes(value);
}

export function generateKeyCode(plan: PlanId): string {
  return `MRTHIEN-${PLANS[plan].prefix}-${randomHex(2)}-${randomHex(2)}`;
}

export function planFromKeyCode(keyCode: string): PlanId | null {
  const upper = keyCode.toUpperCase();
  for (const plan of PLAN_LIST) {
    if (upper.includes(`-${plan.prefix}-`)) return plan.id;
  }
  return null;
}

export function expiryFromPlan(plan: PlanId, from = new Date()): Date | null {
  const days = PLANS[plan].durationDays;
  if (days === null) return null;
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
}
