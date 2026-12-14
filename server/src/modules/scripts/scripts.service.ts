import { z } from 'zod';
import type { LicenseKey } from '@prisma/client';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { AppError, badRequest } from '../../lib/http.js';
import {
  callMuseScript,
  extractJson,
  getMuseStatus,
  MUSE_LABEL,
  MUSE_MODEL,
  MUSE_PROVIDER,
  normalizeScenes,
  pickMuseAccount,
  type MuseSource,
  type MuseUsage
} from './muse.engine.js';
import {
  buildScriptPrompt,
  type ScriptInput,
  type ScriptProduct,
  type ScriptStream
} from './prompts.js';

const productSchema = z.object({
  name: z.string().min(1).max(200),
  imageUrl: z.string().max(2_000_000).optional().nullable(),
  note: z.string().max(500).optional()
});

// Muse AI là nguồn duy nhất. Các trường provider/model/apiKey cũ (nếu client cũ gửi lên)
// sẽ bị bỏ qua, không gọi bất kỳ nhà cung cấp AI nào khác.
const generateSchema = z.object({
  mode: z.enum(['VIDEO', 'PHOTO_SET']).default('VIDEO'),
  topic: z.string().min(1).max(4000),
  style: z.string().max(200).default('Tự động'),
  characterImage: z.string().max(2_000_000).optional().nullable(),
  characterDescription: z.string().max(2000).optional(),
  products: z.array(productSchema).max(30).default([]),
  sceneCount: z.number().int().min(2).max(10).default(3),
  aspectRatio: z.string().default('9:16'),
  duration: z.number().int().min(3).max(60).default(5),
  resolution: z.string().default('1080p'),
  autoMerge: z.boolean().optional()
});

type GenerateInput = z.infer<typeof generateSchema>;

function requireMuseScript(): void {
  if (!config.museScriptEndpoint) {
    throw new AppError(
      503,
      'Chưa cấu hình MUSE_SCRIPT_ENDPOINT. Hệ thống chỉ dùng Muse AI thật — thêm endpoint sinh kịch bản của Muse vào server/.env.',
      'MUSE_SCRIPT_NOT_CONFIGURED'
    );
  }
}

function normalizeAiStreams(parsed: unknown, input: ScriptInput): ScriptStream[] {
  const obj = parsed as Record<string, unknown>;
  const rawStreams = (obj?.streams ?? obj?.data ?? parsed) as unknown;
  const list = Array.isArray(rawStreams) ? rawStreams : [];
  const products = input.products.length ? input.products : [{ name: 'Sản phẩm chủ lực', imageUrl: null }];

  if (list.length < products.length) {
    throw new AppError(
      502,
      `Muse AI chỉ trả về ${list.length}/${products.length} luồng kịch bản. Yêu cầu lại hoặc kiểm tra prompt/endpoint.`,
      'MUSE_INCOMPLETE'
    );
  }

  return products.map((product, index) => {
    const raw = (list[index] ?? {}) as Record<string, unknown>;
    const scenes = normalizeScenes(raw.scenes, input.sceneCount);
    if (scenes.length < input.sceneCount) {
      throw new AppError(
        502,
        `Muse AI chỉ trả về ${scenes.length}/${input.sceneCount} cảnh cho "${product.name}". Hệ thống không tự bịa cảnh thay thế.`,
        'MUSE_INCOMPLETE'
      );
    }
    return {
      id: `stream-${index + 1}`,
      index,
      title: String(raw.title ?? `${product.name} · Kịch bản Muse AI`),
      productName: product.name,
      productImageUrl: product.imageUrl ?? null,
      characterImageUrl: input.characterImageUrl ?? null,
      characterDescription: input.characterDescription ?? '',
      scenes
    };
  });
}

export async function generateScripts(rawInput: unknown, licenseKey?: LicenseKey | null) {
  const data = generateSchema.parse(rawInput) as GenerateInput;
  const mode = data.mode;

  requireMuseScript();

  const products: ScriptProduct[] = data.products.map((p) => ({
    name: p.name,
    imageUrl: p.imageUrl ?? null,
    note: p.note
  }));

  const input: ScriptInput = {
    mode,
    topic: data.topic.trim(),
    style: data.style,
    characterDescription: data.characterDescription,
    sceneCount: data.sceneCount,
    aspectRatio: data.aspectRatio,
    duration: data.duration,
    resolution: data.resolution,
    products,
    characterImageUrl: data.characterImage ?? null
  };

  const pick = await pickMuseAccount();
  if (!pick) {
    throw new AppError(
      503,
      'Chưa có tài khoản Muse ONLINE trong pool. Hãy thêm tài khoản Muse thật (kèm proxy) trước khi tạo kịch bản.',
      'MUSE_NO_ACCOUNT'
    );
  }

  const source: MuseSource = 'MUSE';
  let streams: ScriptStream[] = [];
  let usage: MuseUsage;
  let accountLabel = pick.account.label;

  try {
    const { system, user } = buildScriptPrompt(input);
    const result = await callMuseScript({ system, user, maxTokens: 8000 });
    const parsed = extractJson(result.text);
    streams = normalizeAiStreams(parsed, input);
    usage = result.usage;
    accountLabel = result.account.account.label;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      `Muse API lỗi: ${error instanceof Error ? error.message : 'không xác định'}`,
      'MUSE_API_ERROR'
    );
  }

  if (!streams.length) throw badRequest('Không tạo được kịch bản nào.');

  const title = data.topic.trim().slice(0, 80) || 'Kịch bản không tên';

  const run = await prisma.scriptRun.create({
    data: {
      licenseKeyId: licenseKey?.id ?? null,
      title,
      provider: MUSE_PROVIDER,
      model: MUSE_MODEL,
      mode,
      topic: data.topic,
      style: data.style,
      sceneCount: data.sceneCount,
      aspectRatio: data.aspectRatio,
      duration: data.duration,
      resolution: data.resolution,
      autoMerge: data.autoMerge ?? data.duration >= 20,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      costUsd: usage.costUsd,
      streamsJson: JSON.stringify(streams)
    }
  });

  await prisma.tokenUsageLog.create({
    data: {
      licenseKeyId: licenseKey?.id ?? null,
      provider: MUSE_PROVIDER,
      model: MUSE_MODEL,
      kind: mode === 'PHOTO_SET' ? 'SCRIPT_PHOTO' : 'SCRIPT_VIDEO',
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      estimatedCostUsd: usage.costUsd,
      meta: JSON.stringify({
        runId: run.id,
        source,
        accountLabel,
        products: streams.length,
        scenes: data.sceneCount
      })
    }
  });

  return {
    runId: run.id,
    source,
    provider: MUSE_PROVIDER,
    providerLabel: MUSE_LABEL,
    model: MUSE_MODEL,
    museAccount: {
      id: pick.account.id,
      label: accountLabel,
      proxyLabel: pick.proxy?.label ?? null,
      regionCode: pick.proxy?.regionCode ?? null
    },
    mode,
    settings: {
      sceneCount: data.sceneCount,
      aspectRatio: data.aspectRatio,
      duration: data.duration,
      resolution: data.resolution,
      autoMerge: data.autoMerge ?? data.duration >= 20,
      style: data.style
    },
    streams,
    usage,
    createdAt: run.createdAt.toISOString()
  };
}

const rewriteSchema = z.object({
  scene: z.object({
    title: z.string().default(''),
    description: z.string().default(''),
    dialogue: z.string().default(''),
    prompt: z.string().min(5),
    duration: z.number().optional()
  }),
  context: z.object({
    mode: z.string().default('VIDEO'),
    topic: z.string().default(''),
    style: z.string().default('Tự động'),
    aspectRatio: z.string().default('9:16'),
    resolution: z.string().default('1080p')
  })
});

export async function rewriteScene(rawInput: unknown, licenseKey?: LicenseKey | null) {
  const data = rewriteSchema.parse(rawInput);

  requireMuseScript();

  let scene = data.scene as {
    title: string;
    description: string;
    dialogue: string;
    prompt: string;
    duration?: number;
  };
  const source: MuseSource = 'MUSE';
  let usage: MuseUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0 };

  const pick = await pickMuseAccount();
  if (!pick) {
    throw new AppError(
      503,
      'Chưa có tài khoản Muse ONLINE trong pool. Hãy thêm tài khoản Muse thật trước khi viết lại cảnh.',
      'MUSE_NO_ACCOUNT'
    );
  }

  try {
    const result = await callMuseScript({
      system:
        'Bạn là Prompt Engineer điện ảnh của Muse AI. Chỉ trả về JSON hợp lệ cho một cảnh: ' +
        '{"title","description","dialogue","prompt"}. Prompt tiếng Anh 35–70 từ, giữ nhất quán nhân vật/sản phẩm, không text/watermark.',
      user: `Viết lại cảnh sau theo hướng mới, hấp dẫn hơn nhưng giữ đúng chủ đề và sản phẩm.\nBối cảnh: mode=${data.context.mode}, chủ đề=${data.context.topic}, phong cách=${data.context.style}, tỷ lệ=${data.context.aspectRatio}, độ phân giải=${data.context.resolution}.\nJSON cảnh hiện tại: ${JSON.stringify(scene)}`,
      maxTokens: 1200
    });
    const parsed = extractJson(result.text) as Record<string, unknown>;
    if (!parsed.prompt) throw new Error('Muse AI không trả về prompt.');
    scene = {
      title: String(parsed.title ?? scene.title),
      description: String(parsed.description ?? scene.description),
      dialogue: String(parsed.dialogue ?? scene.dialogue),
      prompt: String(parsed.prompt),
      duration: scene.duration
    };
    usage = result.usage;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      `Muse API lỗi: ${error instanceof Error ? error.message : 'không xác định'}`,
      'MUSE_API_ERROR'
    );
  }

  await prisma.tokenUsageLog.create({
    data: {
      licenseKeyId: licenseKey?.id ?? null,
      provider: MUSE_PROVIDER,
      model: MUSE_MODEL,
      kind: 'REWRITE',
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      estimatedCostUsd: usage.costUsd,
      meta: JSON.stringify({ source, accountLabel: pick.account.label })
    }
  });

  return {
    scene,
    source,
    provider: MUSE_PROVIDER,
    providerLabel: MUSE_LABEL,
    model: MUSE_MODEL,
    usage
  };
}

export async function museStatus() {
  const status = await getMuseStatus();
  return {
    ...status,
    message: status.configured
      ? 'Muse API đã cấu hình — kịch bản được sinh trực tiếp qua Muse AI.'
      : 'Chưa cấu hình MUSE_SCRIPT_ENDPOINT — hệ thống không thể sinh kịch bản cho tới khi thêm endpoint Muse thật.'
  };
}

export async function tokenSummary(licenseKeyId: string) {
  const [agg, logs, byProvider] = await Promise.all([
    prisma.tokenUsageLog.aggregate({
      where: { licenseKeyId },
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, estimatedCostUsd: true },
      _count: true
    }),
    prisma.tokenUsageLog.findMany({
      where: { licenseKeyId },
      orderBy: { createdAt: 'desc' },
      take: 40
    }),
    prisma.tokenUsageLog.groupBy({
      by: ['provider'],
      where: { licenseKeyId },
      _sum: { totalTokens: true, estimatedCostUsd: true }
    })
  ]);

  return {
    cumulative: {
      inputTokens: agg._sum.inputTokens ?? 0,
      outputTokens: agg._sum.outputTokens ?? 0,
      totalTokens: agg._sum.totalTokens ?? 0,
      estimatedCostUsd: agg._sum.estimatedCostUsd ?? 0,
      requests: agg._count
    },
    byProvider: byProvider.map((row) => ({
      provider: row.provider,
      totalTokens: row._sum.totalTokens ?? 0,
      costUsd: row._sum.estimatedCostUsd ?? 0
    })),
    logs: logs.map((log) => ({
      id: log.id,
      provider: log.provider,
      model: log.model,
      kind: log.kind,
      inputTokens: log.inputTokens,
      outputTokens: log.outputTokens,
      totalTokens: log.totalTokens,
      estimatedCostUsd: log.estimatedCostUsd,
      meta: log.meta,
      createdAt: log.createdAt.toISOString()
    }))
  };
}

export async function resetTokens(licenseKeyId: string) {
  await prisma.tokenUsageLog.deleteMany({ where: { licenseKeyId } });
  return { ok: true };
}
