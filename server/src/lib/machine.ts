import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const PLACEHOLDERS = new Set([
  '',
  'to be filled by o.e.m.',
  'default string',
  'none',
  'unknown',
  'system serial number',
  '00000000',
  'ffffffff-ffff-ffff-ffff-ffffffffffff'
]);

function clean(value: string | undefined | null): string {
  const text = String(value ?? '').trim();
  return PLACEHOLDERS.has(text.toLowerCase()) ? '' : text;
}

function windowsHardwareSignals(): string[] {
  const script = [
    "$ErrorActionPreference='SilentlyContinue';",
    "(Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty ProcessorId);",
    "(Get-CimInstance Win32_BaseBoard | Select-Object -First 1 -ExpandProperty SerialNumber);",
    "(Get-CimInstance Win32_ComputerSystemProduct | Select-Object -First 1 -ExpandProperty UUID)"
  ].join(' ');

  const output = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { encoding: 'utf8', timeout: 20_000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
  );

  return output
    .split(/\r?\n/)
    .map((line) => clean(line))
    .filter(Boolean);
}

function macSignals(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((item): item is os.NetworkInterfaceInfo => Boolean(item))
    .filter((item) => !item.internal && item.mac && item.mac !== '00:00:00:00:00:00')
    .map((item) => item.mac.toLowerCase())
    .sort();
}

function fallbackSignals(): string[] {
  return [os.hostname(), os.arch(), os.platform(), ...macSignals()].map((item) => String(item).trim()).filter(Boolean);
}

function formatHwid(hex: string): string {
  const groups = hex.toUpperCase().slice(0, 24).match(/.{1,4}/g) ?? [];
  return `HWID-${groups.join('-')}`;
}

let cached: string | null = null;

/**
 * HWID phần cứng dùng cho app desktop: ổn định khi xóa cache trình duyệt,
 * đổi profile Chrome hay cập nhật app.
 */
export function hardwareHwid(): string {
  if (cached) return cached;

  let signals: string[] = [];
  if (process.platform === 'win32') {
    try {
      signals = windowsHardwareSignals();
    } catch {
      signals = [];
    }
  }
  if (!signals.length) signals = macSignals();
  if (!signals.length) signals = fallbackSignals();

  const digest = crypto.createHash('sha256').update(`mrthien|${signals.join('|')}`).digest('hex');
  cached = formatHwid(digest);
  return cached;
}
