/**
 * Bộ soạn prompt cho Muse Copilot.
 *
 * Đây KHÔNG phải AI: tool chỉ ghép khung prompt tiếng Anh từ mô tả tiếng Việt
 * do người dùng nhập, để dán vào Muse. Nội dung sáng tạo cuối cùng do Muse tạo.
 */

export interface CopilotSceneInput {
  title?: string;
  description?: string;
  dialogue?: string;
  duration?: number;
}

export interface CopilotPromptRequest {
  topic?: string;
  productName?: string;
  mode?: 'VIDEO' | 'PHOTO_SET';
  sceneCount?: number;
  style?: string;
  aspectRatio?: string;
  duration?: number;
  extraNotes?: string;
  scenes?: CopilotSceneInput[];
}

export interface ComposedScene {
  index: number;
  title: string;
  description: string;
  dialogue: string;
  prompt: string;
  duration: number;
}

export interface ComposedPrompt {
  template: true;
  note: string;
  settings: {
    mode: 'VIDEO' | 'PHOTO_SET';
    sceneCount: number;
    aspectRatio: string;
    duration: number;
    style: string;
  };
  scenes: ComposedScene[];
}

const BEATS: Array<{ vi: string; en: string }> = [
  { vi: 'Mở đầu gây chú ý', en: 'attention-grabbing opening hook' },
  { vi: 'Vấn đề khách hàng gặp', en: 'customer problem and frustration' },
  { vi: 'Giải pháp với sản phẩm', en: 'product solution in use' },
  { vi: 'Bằng chứng / trải nghiệm thực tế', en: 'social proof and real experience' },
  { vi: 'Kêu gọi hành động', en: 'call to action and product hero shot' }
];

function pickBeats(count: number): Array<{ vi: string; en: string }> {
  if (count <= 1) return [BEATS[0]];
  if (count === 2) return [BEATS[0], BEATS[4]];
  if (count === 3) return [BEATS[0], BEATS[2], BEATS[4]];
  if (count === 4) return [BEATS[0], BEATS[1], BEATS[2], BEATS[4]];
  const beats: Array<{ vi: string; en: string }> = [];
  for (let i = 0; i < count; i += 1) {
    beats.push(BEATS[Math.min(i, BEATS.length - 1)]);
  }
  return beats;
}

function clean(value: unknown, max = 600): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function composePrompts(input: CopilotPromptRequest): ComposedPrompt {
  const mode = input.mode === 'PHOTO_SET' ? 'PHOTO_SET' : 'VIDEO';
  const sceneCount = Math.max(1, Math.min(10, Math.round(Number(input.sceneCount) || 3)));
  const duration = Math.max(5, Math.min(60, Math.round(Number(input.duration) || 20)));
  const aspectRatio = ['9:16', '16:9', '4:3', '3:4', '1:1'].includes(String(input.aspectRatio))
    ? String(input.aspectRatio)
    : '9:16';
  const style = clean(input.style, 80) || 'cinematic commercial';
  const topic = clean(input.topic, 200) || 'sản phẩm';
  const product = clean(input.productName, 120) || topic;
  const notes = clean(input.extraNotes, 300);
  const autoMerge = duration >= 20;
  const perScene = autoMerge
    ? Math.max(3, Math.min(15, Math.ceil(duration / sceneCount)))
    : Math.max(3, Math.min(15, duration));

  const provided = Array.isArray(input.scenes) ? input.scenes : [];
  const beats = pickBeats(sceneCount);

  const scenes: ComposedScene[] = [];
  for (let index = 0; index < sceneCount; index += 1) {
    const source = provided[index] ?? {};
    const beat = beats[index];
    const title = clean(source.title, 120) || `${beat.vi} · ${product}`;
    const description =
      clean(source.description, 500) ||
      `${beat.vi} cho ${product}: ${topic}`;
    const dialogue = clean(source.dialogue, 300);

    const promptParts = [
      mode === 'PHOTO_SET'
        ? 'Professional commercial product photography'
        : 'Cinematic commercial video shot',
      `style: ${style}`,
      `aspect ratio ${aspectRatio}`,
      `scene ${index + 1}/${sceneCount}`,
      `beat: ${beat.en}`,
      `description: ${description}`,
      `product: ${product}`,
      dialogue ? `on-screen character speaks Vietnamese: "${dialogue}"` : '',
      notes ? `extra direction: ${notes}` : '',
      'natural lighting, realistic textures, shallow depth of field, professional color grading, ultra detailed, 4K',
      'no text overlay, no caption, no watermark, no logo distortion'
    ].filter(Boolean);

    scenes.push({
      index,
      title,
      description,
      dialogue,
      prompt: `${promptParts.join('. ')}.`,
      duration: Math.max(3, Math.min(20, Math.round(Number(source.duration) || perScene)))
    });
  }

  return {
    template: true,
    note:
      'Khung prompt được ghép từ mô tả của bạn — không phải nội dung AI. Bạn chỉnh sửa tự do trước khi dán vào Muse; Muse AI mới là nơi tạo video/ảnh thật.',
    settings: { mode, sceneCount, aspectRatio, duration, style },
    scenes
  };
}
