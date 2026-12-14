import http from 'node:http';
import https from 'node:https';
import type { ProxyNode } from '@prisma/client';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { config } from '../../config.js';
import { decryptSecret } from '../../lib/crypto.js';

/**
 * HTTP client dùng chung cho mọi lời gọi Muse AI.
 * Tất cả request đều đi qua proxy đã gán cho tài khoản Muse (nếu có).
 */

export function proxyUrlFor(proxy: ProxyNode): string {
  const username = decryptSecret(proxy.usernameEncrypted);
  const password = decryptSecret(proxy.passwordEncrypted);
  const auth = username ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@` : '';
  const scheme = proxy.protocol === 'SOCKS5' ? 'socks5' : proxy.protocol === 'HTTPS' ? 'https' : 'http';
  return `${scheme}://${auth}${proxy.host}:${proxy.port}`;
}

export type MuseAgent = HttpProxyAgent<string> | HttpsProxyAgent<string> | SocksProxyAgent | undefined;

export function agentFor(endpoint: string, proxy: ProxyNode | null, timeoutMs = config.museScriptTimeoutMs): MuseAgent {
  if (!proxy) return undefined;
  const proxyUrl = proxyUrlFor(proxy);
  if (proxy.protocol === 'SOCKS5') return new SocksProxyAgent(proxyUrl, { timeout: timeoutMs });
  if (proxy.protocol === 'HTTPS') return new HttpsProxyAgent(proxyUrl, { timeout: timeoutMs });
  return endpoint.startsWith('https:')
    ? new HttpsProxyAgent(proxyUrl, { timeout: timeoutMs })
    : new HttpProxyAgent(proxyUrl, { timeout: timeoutMs });
}

export interface MuseHttpResponse {
  status: number;
  text: string;
  json: unknown;
}

export function museRequest(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
    proxy?: ProxyNode | null;
    timeoutMs?: number;
  } = {}
): Promise<MuseHttpResponse> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const lib = target.protocol === 'https:' ? https : http;
    const timeoutMs = options.timeoutMs ?? config.museScriptTimeoutMs;
    const body = options.body === undefined ? '' : JSON.stringify(options.body);
    const headers: Record<string, string> = {
      accept: 'application/json',
      'user-agent': 'MrThien-XuongVideoAI/1.0',
      ...options.headers
    };
    if (body) {
      headers['content-type'] = headers['content-type'] ?? 'application/json';
      headers['content-length'] = Buffer.byteLength(body).toString();
    }
    const request = lib.request(
      target,
      {
        method: options.method ?? (body ? 'POST' : 'GET'),
        agent: agentFor(url, options.proxy ?? null, timeoutMs),
        timeout: timeoutMs,
        headers
      },
      (response) => {
        let data = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          data += chunk;
        });
        response.on('end', () => {
          let json: unknown = null;
          try {
            json = data ? JSON.parse(data) : null;
          } catch {
            json = null;
          }
          resolve({ status: response.statusCode ?? 0, text: data, json });
        });
      }
    );
    request.on('timeout', () => request.destroy(new Error('Muse API timeout')));
    request.on('error', reject);
    if (body) request.write(body);
    request.end();
  });
}

export function errorMessageFrom(response: MuseHttpResponse): string {
  const json = response.json as Record<string, any> | null;
  return (
    json?.error?.message ||
    json?.message ||
    json?.error ||
    response.text.slice(0, 300) ||
    `HTTP ${response.status}`
  );
}
