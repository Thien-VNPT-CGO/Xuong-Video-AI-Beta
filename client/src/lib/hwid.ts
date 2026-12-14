import { HWID_KEY } from './api';

function canvasFingerprint(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 260;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '16px "Arial"';
    ctx.fillStyle = '#FF6A00';
    ctx.fillRect(0, 0, 260, 60);
    ctx.fillStyle = '#1A0F08';
    ctx.fillText('Mr.Thien-XuongVideoAI-2027', 4, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText('HWID fingerprint', 4, 32);
    return canvas.toDataURL();
  } catch {
    return 'canvas-error';
  }
}

function hardwareSignals(): string {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const signals = [
    navigator.userAgent,
    navigator.language,
    navigator.languages?.join(','),
    navigator.platform,
    String(navigator.hardwareConcurrency ?? ''),
    String(nav.deviceMemory ?? ''),
    `${screen.width}x${screen.height}x${screen.colorDepth}`,
    String(screen.availWidth ?? ''),
    String(screen.availHeight ?? ''),
    String(window.devicePixelRatio),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    String(new Date().getTimezoneOffset()),
    canvasFingerprint()
  ];
  return signals.join('|');
}

export async function getMachineId(): Promise<string> {
  // App desktop: server trả HWID phần cứng để khóa máy chính xác.
  try {
    const res = await fetch('/api/v1/license/machine', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { hwid?: string | null };
      if (data?.hwid) {
        localStorage.setItem(HWID_KEY, data.hwid);
        return data.hwid;
      }
    }
  } catch {
    /* offline hoặc bản web: dùng fingerprint bên dưới */
  }

  const stored = localStorage.getItem(HWID_KEY);
  if (stored) return stored;

  let raw = hardwareSignals();
  let hex = '';
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // Fallback hash đơn giản nếu Web Crypto không khả dụng
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < raw.length; i += 1) {
      h1 = (h1 ^ raw.charCodeAt(i)) * 16777619;
      h2 = (h2 + raw.charCodeAt(i) * 31) >>> 0;
    }
    hex = (h1 >>> 0).toString(16).padStart(8, '0').repeat(4) + (h2 >>> 0).toString(16).padStart(8, '0').repeat(4);
    raw = raw.slice(0, 10);
  }

  const groups = hex.toUpperCase().slice(0, 24).match(/.{1,4}/g) ?? [];
  const id = `HWID-${groups.join('-')}`;
  localStorage.setItem(HWID_KEY, id);
  return id;
}

export function shortHwid(hwid: string | null | undefined): string {
  if (!hwid) return '—';
  return hwid.length > 18 ? `${hwid.slice(0, 12)}…${hwid.slice(-4)}` : hwid;
}
