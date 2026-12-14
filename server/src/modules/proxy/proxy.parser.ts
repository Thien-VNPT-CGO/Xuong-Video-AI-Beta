export type ProxyProtocolId = 'HTTP' | 'HTTPS' | 'SOCKS5';

export interface ParsedProxy {
  protocol: ProxyProtocolId;
  host: string;
  port: number;
  username?: string;
  password?: string;
  regionCode?: string;
  label?: string;
  raw: string;
}

const REGION_ALIASES: Record<string, string> = {
  US: 'US',
  USA: 'US',
  'HOA KY': 'US',
  'HOA-KY': 'US',
  UK: 'UK',
  GB: 'UK',
  ENGLAND: 'UK',
  SG: 'SG',
  SINGAPORE: 'SG',
  JP: 'JP',
  JAPAN: 'JP',
  DE: 'DE',
  GERMANY: 'DE',
  VN: 'VN',
  VIETNAM: 'VN',
  CA: 'CA',
  AU: 'AU',
  FR: 'FR',
  NL: 'NL',
  TH: 'TH',
  ID: 'ID',
  PH: 'PH',
  IN: 'IN',
  KR: 'KR',
  HK: 'HK',
  TW: 'TW'
};

export function normalizeRegion(input: string | undefined, fallback = 'US'): string {
  if (!input) return fallback;
  const key = input.trim().toUpperCase().replace(/\s+/g, ' ');
  return REGION_ALIASES[key] ?? (key.length === 2 ? key : fallback);
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Hỗ trợ các định dạng:
 *  ip:port
 *  ip:port:user:pass
 *  user:pass@ip:port
 *  http://ip:port
 *  http://user:pass@ip:port
 *  socks5://user:pass@ip:port
 *  Kèm hậu tố vùng:  ip:port | US   hoặc   ip:port:user:pass | SG
 *  Kèm nhãn sau dấu # :  ip:port # Proxy US 1
 */
export function parseProxyLine(line: string, defaultRegion = 'US'): ParsedProxy | null {
  let raw = line.trim();
  if (!raw || raw.startsWith('//') || raw.startsWith(';')) return null;

  // Tách nhãn sau #
  let label: string | undefined;
  const hashIndex = raw.indexOf('#');
  if (hashIndex >= 0) {
    label = raw.slice(hashIndex + 1).trim() || undefined;
    raw = raw.slice(0, hashIndex).trim();
  }

  // Tách vùng sau |
  let region: string | undefined;
  const pipeIndex = raw.lastIndexOf('|');
  if (pipeIndex >= 0) {
    region = normalizeRegion(raw.slice(pipeIndex + 1), defaultRegion);
    raw = raw.slice(0, pipeIndex).trim();
  }

  if (!raw) return null;

  // Dạng URL có protocol
  const protocolMatch = raw.match(/^(https?|socks5|socks4):\/\//i);
  let protocol: ProxyProtocolId = 'HTTP';
  if (protocolMatch) {
    const scheme = protocolMatch[1].toLowerCase();
    if (scheme === 'socks5') protocol = 'SOCKS5';
    else if (scheme === 'https') protocol = 'HTTPS';
    else if (scheme === 'socks4') return null;
    try {
      const url = new URL(raw);
      const port = Number(url.port || (protocol === 'SOCKS5' ? 1080 : 8080));
      if (!url.hostname || !Number.isFinite(port)) return null;
      return {
        protocol,
        host: url.hostname,
        port,
        username: url.username ? safeDecode(url.username) : undefined,
        password: url.password ? safeDecode(url.password) : undefined,
        regionCode: region ? normalizeRegion(region, defaultRegion) : undefined,
        label,
        raw: line.trim()
      };
    } catch {
      return null;
    }
  }

  // Dạng user:pass@host:port
  const atIndex = raw.lastIndexOf('@');
  let authPart: string | undefined;
  if (atIndex >= 0) {
    authPart = raw.slice(0, atIndex);
    raw = raw.slice(atIndex + 1);
  }

  const parts = raw.split(':').map((p) => p.trim());
  let host: string;
  let port: number;
  let username: string | undefined;
  let password: string | undefined;

  if (authPart) {
    const authParts = authPart.split(':');
    username = safeDecode(authParts[0]);
    password = authParts.length > 1 ? safeDecode(authParts.slice(1).join(':')) : undefined;
    if (parts.length < 2) return null;
    host = parts[0];
    port = Number(parts[1]);
  } else if (parts.length >= 4) {
    // host:port:user:pass
    host = parts[0];
    port = Number(parts[1]);
    username = safeDecode(parts[2]);
    password = safeDecode(parts.slice(3).join(':'));
  } else if (parts.length === 2 || parts.length === 3) {
    host = parts[0];
    port = Number(parts[1]);
    if (parts.length === 3) username = safeDecode(parts[2]);
  } else {
    return null;
  }

  if (!host || !Number.isFinite(port) || port < 1 || port > 65535) return null;
  if (!/^[a-zA-Z0-9.\-_]+$/.test(host)) return null;

  return {
    protocol,
    host,
    port,
    username,
    password,
    regionCode: region ? normalizeRegion(region, defaultRegion) : undefined,
    label,
    raw: line.trim()
  };
}

export function parseProxyBulk(
  text: string,
  defaultRegion = 'US'
): { items: ParsedProxy[]; invalid: string[] } {
  const items: ParsedProxy[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith(';')) continue;
    const parsed = parseProxyLine(trimmed, defaultRegion);
    if (!parsed) {
      invalid.push(trimmed);
      continue;
    }
    const dedupeKey = `${parsed.host}:${parsed.port}:${parsed.username ?? ''}`.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    items.push(parsed);
  }

  return { items, invalid };
}

export function proxyAddress(host: string, port: number, protocol: string): string {
  const scheme = protocol === 'SOCKS5' ? 'socks5' : protocol === 'HTTPS' ? 'https' : 'http';
  return `${scheme}://${host}:${port}`;
}
