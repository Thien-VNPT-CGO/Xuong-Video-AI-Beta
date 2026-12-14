export type PlanId = 'TRIAL_3D' | 'MONTH_1' | 'MONTH_3' | 'YEAR_1' | 'LIFETIME';

export interface LicenseView {
  id: string;
  keyCode: string;
  planType: PlanId;
  planName: string;
  planShortName: string;
  priceVnd: number;
  priceLabel: string;
  status: 'UNUSED' | 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  isLifetime: boolean;
  boundHwid: string | null;
  activatedAt: string | null;
  expiresAt: string | null;
  remainingSeconds: number | null;
  totalActiveSeconds: number;
  resetCount: number;
  maxResets: number;
  note: string | null;
  lastHeartbeatAt: string | null;
  createdAt: string;
  /** Chỉ có trong danh sách Admin */
  proxyQuota?: number | null;
  proxyCount?: number;
  effectiveProxyQuota?: number;
}

export interface PlanProxyQuota {
  plan: PlanId;
  name: string;
  quota: number;
  isDefault: boolean;
}

export interface ProxyBrief {
  id: string;
  label: string | null;
  host: string;
  port: number;
  protocol: string;
  regionCode: string;
  status: string;
  pingMs: number | null;
}

export interface KeyProxyResponse {
  quota: number;
  quotaOverride: number | null;
  planQuota: number;
  assigned: ProxyBrief[];
  available: ProxyBrief[];
}

export interface ScenePayload {
  title?: string;
  description?: string;
  dialogue?: string;
  prompt: string;
  duration?: number;
}

export interface ScriptScene {
  title: string;
  description: string;
  dialogue: string;
  prompt: string;
  duration?: number;
}

export interface ScriptStream {
  id: string;
  index: number;
  title: string;
  productName: string;
  productImageUrl: string | null;
  characterImageUrl: string | null;
  characterDescription: string;
  scenes: ScriptScene[];
}

export interface ScriptGenerateResponse {
  runId: string;
  source: 'MUSE';
  provider: string;
  providerLabel: string;
  model: string;
  museAccount: {
    id: string;
    label: string;
    proxyLabel: string | null;
    regionCode: string | null;
  };
  mode: 'VIDEO' | 'PHOTO_SET';
  settings: {
    sceneCount: number;
    aspectRatio: string;
    duration: number;
    resolution: string;
    autoMerge: boolean;
    style: string;
  };
  streams: ScriptStream[];
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    costUsd: number;
  };
  createdAt: string;
}

export interface ProxyView {
  id: string;
  label: string | null;
  protocol: 'HTTP' | 'HTTPS' | 'SOCKS5';
  host: string;
  port: number;
  regionCode: string;
  status: 'LIVE' | 'SLOW' | 'DEAD' | 'QUARANTINED';
  pingMs: number | null;
  exitIp: string | null;
  rotationCount: number;
  failCount: number;
  hasAuth: boolean;
  username: string | null;
  password: string | null;
  assignedAccountId: string | null;
  assignedAccountLabel: string | null;
  source: 'LOCAL' | 'ADMIN';
  remoteId: string | null;
  assignedKeyId: string | null;
  assignedKeyCode: string | null;
  lastCheckedAt: string | null;
  lastRotatedAt: string | null;
  createdAt: string;
}

export interface ProxyStats {
  total: number;
  live: number;
  slow: number;
  dead: number;
  quarantined: number;
  assigned: number;
  spare: number;
  rotationEnabled: boolean;
  lastRotationAt: string | null;
}

export interface RotationConfig {
  enabled247: boolean;
  rotateIntervalMinutes: number;
  rotateAfterJobs: number;
  maxPingMs: number;
  allowedRegions: string[];
  autoRetry: boolean;
  concurrency: number;
  loadBalanceStrategy: 'ROUND_ROBIN' | 'LEAST_LOADED' | 'STICKY_REGION';
  cooldownMinSeconds: number;
  cooldownMaxSeconds: number;
  nextRotationAt: string | null;
  lastRotationAt: string | null;
  updatedAt: string;
}

export interface ProxyLog {
  id: string;
  proxyId: string | null;
  proxyLabel: string | null;
  accountId: string | null;
  accountLabel: string | null;
  type: string;
  message: string;
  createdAt: string;
}

export interface AccountProxy {
  id: string;
  label: string | null;
  host: string;
  port: number;
  protocol: string;
  regionCode: string;
  status: string;
  pingMs: number | null;
  exitIp: string | null;
}

export interface AccountView {
  id: string;
  label: string;
  email: string;
  status: string;
  cooldownUntil: string | null;
  jobsCompletedTotal: number;
  jobsCompletedToday: number;
  dailyLimit: number;
  successRate: number;
  lastActiveAt: string | null;
  lastError: string | null;
  inPool: boolean;
  note: string | null;
  source: 'LOCAL' | 'ADMIN';
  hasCredentials: boolean;
  authMode: 'PASSWORD' | 'OTP' | 'SESSION';
  hasPassword: boolean;
  sessionStatus: 'ACTIVE' | 'EXPIRED' | 'NONE';
  lastLoginAt: string | null;
  sessionExpiresAt: string | null;
  otpPending: boolean;
  otpExpiresAt: string | null;
  createdAt: string;
  proxy: AccountProxy | null;
}

export interface AccountSummary {
  total: number;
  online: number;
  busy: number;
  cooldown: number;
  error: number;
  offline: number;
  inPool: number;
  liveProxies: number;
  limit: number | null;
  available: number | null;
  planType: string | null;
}

export interface GatewayKeyView {
  id: string;
  name: string;
  keyPrefix: string;
  key: string;
  isActive: boolean;
  rateLimitPerMinute: number;
  totalRequests: number;
  createdAt: string;
}

export interface GatewayLog {
  id: string;
  endpoint: string;
  method: string;
  statusCode: number;
  latencyMs: number;
  jobId: string | null;
  summary: string | null;
  ip: string | null;
  createdAt: string;
}

export interface GatewayOverview {
  strategy: string;
  concurrency: number;
  autoRetry: boolean;
  keys: number;
  totalLogs: number;
  totalRequests: number;
  baseUrl: string;
  proxies: ProxyStats;
}

export interface BatchScene extends ScriptScene {
  index: number;
  status: 'PENDING' | 'RENDERING' | 'RETRYING' | 'COMPLETED' | 'FAILED';
  progress: number;
  videoUrl: string | null;
  error: string | null;
}

export interface BatchJobView {
  id: string;
  code: string;
  licenseKeyId: string | null;
  title: string;
  mode: string;
  aspectRatio: string;
  duration: number;
  resolution: string;
  sceneCount: number;
  autoMerge: boolean;
  status: 'QUEUED' | 'RUNNING' | 'PAUSED' | 'STITCHING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  progress: number;
  completedScenes: number;
  accountId: string | null;
  accountLabel: string | null;
  proxyLabel: string | null;
  scenes: BatchScene[];
  characterImageUrl: string | null;
  productImageUrl: string | null;
  characterDescription: string | null;
  stitchedVideoUrl: string | null;
  videoUrl: string | null;
  absoluteVideoUrl: string | null;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BatchSummary {
  total: number;
  running: number;
  queued: number;
  completed: number;
  failed: number;
  paused: number;
}

export interface TokenSummary {
  cumulative: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    requests: number;
  };
  byProvider: Array<{ provider: string; totalTokens: number; costUsd: number }>;
  logs: Array<{
    id: string;
    provider: string;
    model: string;
    kind: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    meta: string | null;
    createdAt: string;
  }>;
}

export interface Overview {
  accounts: AccountSummary;
  proxies: ProxyStats;
  batch: BatchSummary;
  tokens: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  gateways: number;
  runningJobs: Array<{ id: string; code: string; progress: number; status: string }>;
  serverTime: string;
}

export interface CopilotClip {
  id: string;
  title: string;
  url: string;
  absoluteUrl: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number | null;
  height: number | null;
  source: string;
  createdAt: string;
}

export interface CopilotStatus {
  browser: {
    running: boolean;
    pid: number | null;
    browserName: string;
    browserPath: string;
    profileDir: string;
    url: string;
  };
  downloadDir: string;
  downloadDirExists: boolean;
  watching: boolean;
  clips?: number;
}

export interface CopilotPromptScene {
  index: number;
  title: string;
  description: string;
  dialogue: string;
  prompt: string;
  duration: number;
}

export interface CopilotPromptResult {
  template: true;
  note: string;
  settings: {
    mode: 'VIDEO' | 'PHOTO_SET';
    sceneCount: number;
    aspectRatio: string;
    duration: number;
    style: string;
  };
  scenes: CopilotPromptScene[];
}

export interface MuseScriptStatus {
  provider: 'muse';
  label: string;
  model: string;
  configured: boolean;
  strategy: string;
  ready: boolean;
  accounts: {
    total: number;
    inPool: number;
    online: number;
  };
  account: {
    id: string;
    label: string;
    proxyLabel: string | null;
    regionCode: string | null;
  } | null;
  message: string;
}

export interface AdminStats {
  keys: number;
  activeKeys: number;
  revokedKeys: number;
  accounts: number;
  proxies: number;
  liveProxies: number;
  jobs: number;
  completedJobs: number;
  gateways: number;
  totalTokens: number;
  totalCostUsd: number;
  estimatedRevenueVnd: number;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  shortName: string;
  priceLabel: string;
  priceVnd: number;
  durationLabel: string;
  quotaLabel: string;
  highlight?: boolean;
  perks: string[];
  role: string;
}

export const PLANS: PlanDefinition[] = [
  {
    id: 'TRIAL_3D',
    name: 'Trải Nghiệm (Trial)',
    shortName: 'Trial 3 ngày',
    priceLabel: 'Miễn phí',
    priceVnd: 0,
    durationLabel: '3 ngày',
    quotaLabel: '1 máy · 1 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 1 proxy riêng', 'Bạn tự thêm tài khoản Muse', 'Gắn proxy admin vào từng tài khoản'],
    role: 'Liên hệ admin Zalo: 0941 615 312'
  },
  {
    id: 'MONTH_1',
    name: 'Gói Khởi Động (Starter)',
    shortName: '1 tháng',
    priceLabel: '390.000đ',
    priceVnd: 390000,
    durationLabel: '1 tháng',
    quotaLabel: '1 máy · 5 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 5 proxy', 'Bạn tự thêm tài khoản Muse', 'Gắn proxy admin vào từng tài khoản'],
    role: 'Khách mới muốn trải nghiệm ngắn hạn'
  },
  {
    id: 'MONTH_3',
    name: 'Gói Tăng Tốc (Pro)',
    shortName: '3 tháng',
    priceLabel: '990.000đ',
    priceVnd: 990000,
    durationLabel: '3 tháng',
    quotaLabel: '1 máy · 15 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 15 proxy', 'Bạn tự thêm tài khoản Muse', 'Mở chuyển đổi API hàng loạt'],
    role: 'Cá nhân xây hệ thống kênh Affiliate / TikTok'
  },
  {
    id: 'YEAR_1',
    name: 'Gói Xưởng Phim (Studio)',
    shortName: '1 năm',
    priceLabel: '2.190.000đ',
    priceVnd: 2190000,
    durationLabel: '1 năm',
    quotaLabel: '1 máy · 30 proxy admin cấp',
    perks: ['1 máy cố định (HWID)', 'Admin cấp 30 proxy', 'Bạn tự thêm tài khoản Muse', 'Full API nội bộ + chạy hàng loạt đa luồng'],
    role: 'Gói mỏ neo làm nổi bật gói Vĩnh Viễn'
  },
  {
    id: 'LIFETIME',
    name: 'Gói Vĩnh Viễn (VIP Lifetime)',
    shortName: 'Vĩnh viễn',
    priceLabel: '3.000.000đ',
    priceVnd: 3000000,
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
];
