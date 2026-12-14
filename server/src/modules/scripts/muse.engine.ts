import type { MuseAccount, ProxyNode } from '@prisma/client';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { AppError } from '../../lib/http.js';
import { decryptSecret } from '../../lib/crypto.js';
import { getRotationConfig } from '../proxy/proxy.service.js';
import type { ScenePayload } from '../batch/batch.service.js';
import { ensureMuseSession, hasStoredPassword, isSessionActive, normalizeAuthMode } from '../muse/muse.auth.js';
import { museRequest, errorMessageFrom } from '../muse/muse.http.js';

/**
 * Muse AI là nguồn DUY NHẤT cho cả kịch bản và video.
 * Kịch bản được sinh bằng `MUSE_SCRIPT_ENDPOINT` qua tài khoản Muse trong pool + proxy.
 * Không có bất kỳ engine mô phỏng nào: thiếu cấu hình thì hệ thống báo lỗi rõ ràng.
 */
export const MUSE_PROVIDER = 'muse';
export const MUSE_MODEL = 'muse-ai';
export const MUSE_LABEL = 'Muse AI';

export type MuseSource = 'MUSE';

export interface MuseUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
}

export interface MuseAccountPick {
  account: MuseAccount;
  proxy: ProxyNode | null;
  credentials: string;
}

export interface MusePoolStatus {
  provider: typeof MUSE_PROVIDER;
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
}

export function estimateTokens(text: string): number {
  // Ước lượng ~4 ký tự/token, đủ tốt để hiển thị thống kê.
  return Math.max(1, Math.round(text.length / 4));
}

function buildUsage(
  inputTokens: number,
  outputTokens: number,
  totalTokens?: number
): MuseUsage {
  const input = Math.max(0, Math.round(inputTokens));
  const output = Math.max(0, Math.round(outputTokens));
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: Math.max(0, Math.round(totalTokens ?? input + output)),
    // Muse AI chạy trong gói tài khoản đã trả phí -> không phát sinh chi phí theo token.
    costUsd: 0
  };
}

let roundRobinCursor = -1;

export async function pickMuseAccount(): Promise<MuseAccountPick | null> {
  const cfg = await getRotationConfig();
  const rows = await prisma.museAccount.findMany({
    where: { inPool: true, status: 'ONLINE' },
    include: { proxy: true },
    orderBy: { createdAt: 'asc' }
  });

  const healthy = rows.filter((account) => {
    const proxy = account.proxy;
    if (proxy && !['LIVE', 'SLOW'].includes(proxy.status)) return false;
    if (proxy?.pingMs && proxy.pingMs > cfg.maxPingMs) return false;
    if (account.jobsCompletedToday >= account.dailyLimit) return false;
    // Tài khoản OTP phải có session còn hạn; tài khoản mật khẩu được tự đăng nhập lại.
    const mode = normalizeAuthMode(account.authMode);
    if (mode === 'OTP' && !isSessionActive(account)) return false;
    if (mode === 'PASSWORD' && !isSessionActive(account) && !hasStoredPassword(account)) return false;
    return true;
  });

  // Ưu tiên tài khoản đã gán proxy sạch; nếu chưa có proxy vẫn cho phép dùng tài khoản.
  const withProxy = healthy.filter((account) => account.proxy);
  const eligible = withProxy.length ? withProxy : healthy;
  if (!eligible.length) return null;

  let chosen: (typeof eligible)[number];
  switch (cfg.loadBalanceStrategy) {
    case 'LEAST_LOADED':
      chosen = [...eligible].sort(
        (a, b) => a.jobsCompletedToday - b.jobsCompletedToday || b.successRate - a.successRate
      )[0];
      break;
    case 'STICKY_REGION': {
      const grouped = new Map<string, typeof eligible>();
      for (const account of eligible) {
        const region = account.proxy?.regionCode ?? 'ANY';
        grouped.set(region, [...(grouped.get(region) ?? []), account]);
      }
      const sorted = [...grouped.entries()].sort((a, b) => a[1].length - b[1].length);
      chosen = sorted[0][1][0];
      break;
    }
    case 'ROUND_ROBIN':
    default:
      roundRobinCursor = (roundRobinCursor + 1) % eligible.length;
      chosen = eligible[roundRobinCursor];
      break;
  }

  return {
    account: chosen,
    proxy: chosen.proxy,
    credentials: decryptSecret(chosen.credentialsEncrypted) ?? ''
  };
}

export async function getMuseStatus(): Promise<MusePoolStatus> {
  const [cfg, total, inPool, online, pick] = await Promise.all([
    getRotationConfig(),
    prisma.museAccount.count(),
    prisma.museAccount.count({ where: { inPool: true } }),
    prisma.museAccount.count({ where: { inPool: true, status: 'ONLINE' } }),
    pickMuseAccount()
  ]);

  return {
    provider: MUSE_PROVIDER,
    label: MUSE_LABEL,
    model: config.museScriptModel,
    configured: Boolean(config.museScriptEndpoint),
    strategy: cfg.loadBalanceStrategy,
    ready: Boolean(pick),
    accounts: { total, inPool, online },
    account: pick
      ? {
          id: pick.account.id,
          label: pick.account.label,
          proxyLabel: pick.proxy?.label ?? null,
          regionCode: pick.proxy?.regionCode ?? null
        }
      : null
  };
}

function responseText(json: unknown, raw: string): string {
  if (raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
    if (json && typeof json === 'object') {
      const obj = json as Record<string, any>;
      if (Array.isArray(obj.streams) || Array.isArray(obj.data)) return JSON.stringify(obj);
      const direct =
        obj.text ??
        obj.content ??
        obj.result?.text ??
        obj.output_text ??
        obj.choices?.[0]?.message?.content;
      if (typeof direct === 'string') return direct;
      return JSON.stringify(obj);
    }
  }
  return raw;
}

/**
 * Gọi Muse API thật để sinh kịch bản.
 * Thiếu endpoint → báo lỗi cấu hình, không sinh dữ liệu thay thế.
 */
export async function callMuseScript(input: {
  system: string;
  user: string;
  maxTokens?: number;
}): Promise<{ text: string; usage: MuseUsage; account: MuseAccountPick }> {
  if (!config.museScriptEndpoint) {
    throw new AppError(
      503,
      'Chưa cấu hình MUSE_SCRIPT_ENDPOINT. Hệ thống chỉ dùng Muse AI thật, không sinh kịch bản mô phỏng.',
      'MUSE_SCRIPT_NOT_CONFIGURED'
    );
  }

  const pick = await pickMuseAccount();
  if (!pick) {
    throw new AppError(
      503,
      'Không có tài khoản Muse ONLINE trong pool. Hãy thêm/kích hoạt tài khoản Muse trước khi tạo kịch bản.',
      'MUSE_NO_ACCOUNT'
    );
  }

  const token = config.museScriptApiKey || (await ensureMuseSession(pick.account));
  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    'x-muse-account': pick.account.email
  };

  const payload = {
    model: config.museScriptModel,
    system: input.system,
    user: input.user,
    messages: [
      { role: 'system', content: input.system },
      { role: 'user', content: input.user }
    ],
    response_format: { type: 'json_object' },
    max_tokens: input.maxTokens ?? 8000
  };

  const response = await museRequest(config.museScriptEndpoint, {
    method: 'POST',
    body: payload,
    headers,
    proxy: pick.proxy
  });
  const { status, text: raw, json } = response;

  if (status < 200 || status >= 300) {
    throw new Error(`Muse API [${status}]: ${errorMessageFrom(response)}`);
  }

  const text = responseText(json, raw);
  if (!text.trim()) throw new Error('Muse API trả về nội dung rỗng.');

  const usageRaw =
    (json as any)?.usage ??
    (json as any)?.usageMetadata ??
    {};
  const inputTokens =
    usageRaw.prompt_tokens ??
    usageRaw.input_tokens ??
    usageRaw.promptTokenCount ??
    estimateTokens(input.system + input.user);
  const outputTokens =
    usageRaw.completion_tokens ??
    usageRaw.output_tokens ??
    usageRaw.candidatesTokenCount ??
    estimateTokens(text);
  const totalTokens =
    usageRaw.total_tokens ?? usageRaw.totalTokenCount ?? Number(inputTokens) + Number(outputTokens);

  return {
    text,
    usage: buildUsage(Number(inputTokens), Number(outputTokens), Number(totalTokens)),
    account: pick
  };
}

export function estimateMuseUsage(inputChars: number, outputChars: number): MuseUsage {
  const inputTokens = Math.max(1, estimateTokens('x'.repeat(Math.max(0, inputChars))));
  const outputTokens = Math.max(1, estimateTokens('x'.repeat(Math.max(0, outputChars))));
  return buildUsage(inputTokens, outputTokens);
}

export function extractJson(text: string): any {
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first < 0 || last < 0) throw new Error('Muse AI không trả về JSON hợp lệ.');
  const slice = cleaned.slice(first, last + 1);
  return JSON.parse(slice);
}

export function normalizeScenes(input: unknown, sceneCount: number): ScenePayload[] {
  const raw = Array.isArray(input) ? input : [];
  const scenes: ScenePayload[] = [];
  for (const item of raw.slice(0, sceneCount)) {
    const scene = item as Record<string, unknown>;
    const prompt = String(scene.prompt ?? scene.videoPrompt ?? scene.imagePrompt ?? '').trim();
    if (!prompt) continue;
    scenes.push({
      title: String(scene.title ?? scene.name ?? `Cảnh ${scenes.length + 1}`),
      description: String(scene.description ?? scene.moTa ?? ''),
      dialogue: String(scene.dialogue ?? scene.loiThoai ?? ''),
      prompt,
      duration: scene.duration ? Number(scene.duration) : undefined
    });
  }
  return scenes;
}
