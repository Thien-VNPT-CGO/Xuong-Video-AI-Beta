export function formatVnd(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${new Intl.NumberFormat('vi-VN').format(value)}đ`;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return '0';
  return new Intl.NumberFormat('vi-VN').format(value);
}

export function formatUsd(value: number | null | undefined): string {
  if (!value) return '$0.0000';
  return `$${value.toFixed(4)}`;
}

export function formatCompact(value: number | null | undefined): string {
  if (!value) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '—';
  const diff = Date.now() - new Date(value).getTime();
  if (diff < 0) return 'vừa xong';
  const sec = Math.floor(diff / 1000);
  if (sec < 10) return 'vừa xong';
  if (sec < 60) return `${sec} giây trước`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} phút trước`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} giờ trước`;
  const day = Math.floor(hour / 24);
  return `${day} ngày trước`;
}

export function formatCountdown(totalSeconds: number | null): { days: number; hours: number; minutes: number; seconds: number; text: string } {
  const s = Math.max(0, Math.floor(totalSeconds ?? 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { days, hours, minutes, seconds, text: `${days} : ${pad(hours)} : ${pad(minutes)} : ${pad(seconds)}` };
}

export function formatUptime(totalSeconds: number | null): string {
  const s = Math.max(0, Math.floor(totalSeconds ?? 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${s % 60}s`;
}

export function formatDurationCell(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function elapsedSince(startMs: number, baseSeconds = 0): number {
  return Math.max(0, baseSeconds + Math.floor((Date.now() - startMs) / 1000));
}

export function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 14) return key;
  return `${key.slice(0, 10)}••••${key.slice(-4)}`;
}

export function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
  return Promise.resolve();
}

export function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const REGIONS: Array<{ code: string; name: string; flag: string }> = [
  { code: 'US', name: 'Hoa Kỳ', flag: '🇺🇸' },
  { code: 'UK', name: 'Anh', flag: '🇬🇧' },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
  { code: 'JP', name: 'Nhật Bản', flag: '🇯🇵' },
  { code: 'DE', name: 'Đức', flag: '🇩🇪' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'AU', name: 'Úc', flag: '🇦🇺' },
  { code: 'FR', name: 'Pháp', flag: '🇫🇷' },
  { code: 'NL', name: 'Hà Lan', flag: '🇳🇱' },
  { code: 'TH', name: 'Thái Lan', flag: '🇹🇭' },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩' },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭' },
  { code: 'IN', name: 'Ấn Độ', flag: '🇮🇳' },
  { code: 'KR', name: 'Hàn Quốc', flag: '🇰🇷' },
  { code: 'HK', name: 'Hồng Kông', flag: '🇭🇰' },
  { code: 'TW', name: 'Đài Loan', flag: '🇹🇼' },
  { code: 'VN', name: 'Việt Nam', flag: '🇻🇳' }
];

export function regionLabel(code: string): string {
  const found = REGIONS.find((r) => r.code === code);
  return found ? `${found.flag} ${code}` : code;
}

export function regionName(code: string): string {
  return REGIONS.find((r) => r.code === code)?.name ?? code;
}

export const STYLES = [
  'Tự động',
  'Sang trọng / Luxury',
  'Năng lượng / Viral TikTok',
  'Tối giản / Minimal',
  'Cinematic / Điện ảnh',
  'Tươi sáng / Beauty',
  'Công nghệ / Tech',
  'Đời thường / Lifestyle'
];

export const ACCOUNT_STATUS: Record<string, { label: string; tone: string }> = {
  ONLINE: { label: 'Online · Sẵn sàng', tone: 'green' },
  BUSY: { label: 'Đang dựng video', tone: 'orange' },
  ROTATING_PROXY: { label: 'Đang xoay Proxy', tone: 'blue' },
  COOLDOWN: { label: 'Tạm nghỉ (Cooldown)', tone: 'amber' },
  ERROR: { label: 'Lỗi vùng / Hết phiên', tone: 'red' },
  OFFLINE: { label: 'Ngoài Pool', tone: 'gray' }
};

export const JOB_STATUS: Record<string, { label: string; tone: string }> = {
  QUEUED: { label: 'Đang chờ', tone: 'gray' },
  RUNNING: { label: 'Đang dựng', tone: 'orange' },
  PAUSED: { label: 'Tạm dừng', tone: 'amber' },
  STITCHING: { label: 'Đang ghép video', tone: 'blue' },
  COMPLETED: { label: 'Hoàn thành', tone: 'green' },
  FAILED: { label: 'Lỗi', tone: 'red' },
  CANCELLED: { label: 'Đã hủy', tone: 'gray' }
};

export const PROXY_STATUS: Record<string, { label: string; tone: string }> = {
  LIVE: { label: 'Live', tone: 'green' },
  SLOW: { label: 'Chậm', tone: 'amber' },
  DEAD: { label: 'Die', tone: 'red' },
  QUARANTINED: { label: 'Cách ly', tone: 'gray' }
};

export const PLAN_LABEL: Record<string, string> = {
  TRIAL_3D: 'Trial 3 ngày',
  MONTH_1: 'Gói 1 tháng',
  MONTH_3: 'Gói 3 tháng',
  YEAR_1: 'Gói 1 năm',
  LIFETIME: 'Vĩnh viễn VIP'
};
