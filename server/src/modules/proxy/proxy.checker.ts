import { ProxyAgent, request as undiciRequest } from 'undici';
import { decryptSecret } from '../../lib/crypto.js';
import type { ProxyNode } from '@prisma/client';
import type { ProxyProtocolId } from './proxy.parser.js';

export interface HealthCheckResult {
  ok: boolean;
  pingMs: number | null;
  exitIp: string | null;
  status: 'LIVE' | 'SLOW' | 'DEAD';
  error?: string;
}

async function fetchGeo(ip: string): Promise<string | null> {
  try {
    const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode`, {
      signal: AbortSignal.timeout(4000)
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: string; countryCode?: string };
    return data.status === 'success' && data.countryCode ? data.countryCode : null;
  } catch {
    return null;
  }
}

async function realCheck(node: ProxyNode, maxPingMs: number): Promise<HealthCheckResult> {
  const protocol = node.protocol as ProxyProtocolId;
  const username = decryptSecret(node.usernameEncrypted);
  const password = decryptSecret(node.passwordEncrypted);
  const auth = username
    ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`
    : '';
  const scheme = protocol === 'SOCKS5' ? 'socks5' : 'http';
  const proxyUrl = `${scheme}://${auth}${node.host}:${node.port}`;
  const started = Date.now();

  try {
    if (protocol === 'SOCKS5') {
      // SOCKS5 kiểm tra qua fetch của Node với agent
      const { SocksProxyAgent } = await import('socks-proxy-agent');
      const { request: httpsRequest } = await import('node:https');
      const agent = new SocksProxyAgent(proxyUrl, { timeout: 8000 });
      const body = await new Promise<string>((resolve, reject) => {
        const req = httpsRequest(
          'https://api.ipify.org?format=json',
          { agent, timeout: 8000 },
          (res) => {
            let data = '';
            res.on('data', (chunk) => (data += chunk));
            res.on('end', () => resolve(data));
          }
        );
        req.on('timeout', () => {
          req.destroy(new Error('Timeout'));
        });
        req.on('error', reject);
        req.end();
      });
      const pingMs = Date.now() - started;
      let exitIp: string | null = null;
      try {
        exitIp = (JSON.parse(body) as { ip?: string }).ip ?? null;
      } catch {
        exitIp = null;
      }
      return {
        ok: true,
        pingMs,
        exitIp,
        status: pingMs > maxPingMs ? 'SLOW' : 'LIVE'
      };
    }

    const dispatcher = new ProxyAgent(proxyUrl);
    const res = await undiciRequest('https://api.ipify.org?format=json', {
      dispatcher,
      headersTimeout: 8000,
      bodyTimeout: 8000
    });
    const pingMs = Date.now() - started;
    const text = await res.body.text();
    await dispatcher.close();
    let exitIp: string | null = null;
    try {
      exitIp = (JSON.parse(text) as { ip?: string }).ip ?? null;
    } catch {
      exitIp = null;
    }
    if (res.statusCode >= 400) {
      return { ok: false, pingMs, exitIp, status: 'DEAD', error: `HTTP ${res.statusCode}` };
    }
    return { ok: true, pingMs, exitIp, status: pingMs > maxPingMs ? 'SLOW' : 'LIVE' };
  } catch (error) {
    return {
      ok: false,
      pingMs: null,
      exitIp: null,
      status: 'DEAD',
      error: error instanceof Error ? error.message : 'Không kết nối được proxy'
    };
  }
}

/** Kiểm tra proxy thật qua api.ipify.org — không có chế độ mô phỏng. */
export async function checkProxy(
  node: ProxyNode,
  options: { maxPingMs?: number } = {}
): Promise<HealthCheckResult> {
  return realCheck(node, options.maxPingMs ?? 1500);
}

export async function detectRegion(exitIp: string | null, fallback: string): Promise<string> {
  if (!exitIp) return fallback;
  const geo = await fetchGeo(exitIp);
  return geo ?? fallback;
}
