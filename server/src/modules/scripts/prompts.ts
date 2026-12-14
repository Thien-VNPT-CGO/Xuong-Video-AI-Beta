import type { ScenePayload } from '../batch/batch.service.js';

export interface ScriptProduct {
  name: string;
  imageUrl?: string | null;
  note?: string;
}

export interface ScriptInput {
  mode: 'VIDEO' | 'PHOTO_SET';
  topic: string;
  style: string;
  characterDescription?: string;
  sceneCount: number;
  aspectRatio: string;
  duration: number;
  resolution: string;
  products: ScriptProduct[];
  characterImageUrl?: string | null;
}

export interface ScriptStream {
  id: string;
  index: number;
  title: string;
  productName: string;
  productImageUrl: string | null;
  characterImageUrl: string | null;
  characterDescription: string;
  scenes: ScenePayload[];
}

/**
 * Prompt hệ thống gửi cho Muse AI. Không sinh kịch bản tại máy chủ:
 * toàn bộ nội dung do Muse trả về.
 */
export function buildScriptPrompt(input: ScriptInput) {
  const productsText = input.products.length
    ? input.products
        .map(
          (p, i) =>
            `${i + 1}. ${p.name}${p.note ? ` — ghi chú: ${p.note}` : ''}${
              p.imageUrl ? ' (đã có ảnh tham chiếu)' : ''
            }`
        )
        .join('\n')
    : '1. Sản phẩm chủ lực (dựa trên chủ đề)';

  const system = `Bạn là Senior Creative Director & Prompt Engineer cho các chiến dịch video ngắn và bộ ảnh thương mại tại Việt Nam.
Bạn hiểu rõ ngôn ngữ hình ảnh điện ảnh, quảng cáo TikTok/Reels, TVC và lookbook.
Nhiệm vụ: viết kịch bản phân cảnh chi tiết, giữ nhất quán nhân vật, sản phẩm và tông màu thương hiệu.
LUÔN trả về DUY NHẤT một JSON hợp lệ, không markdown, không giải thích ngoài JSON.`;

  const user = `Hãy tạo kịch bản ${input.mode === 'PHOTO_SET' ? 'BỘ ẢNH' : 'VIDEO'} cho ${input.products.length || 1} sản phẩm dưới đây.

THÔNG TIN DỰ ÁN
- Chủ đề / ý tưởng: ${input.topic || 'Tự do sáng tạo theo sản phẩm'}
- Chế độ: ${input.mode === 'PHOTO_SET' ? 'PHOTO_SET (bộ ảnh)' : 'VIDEO'}
- Phong cách: ${input.style}
- Tỷ lệ khung hình: ${input.aspectRatio}
- Thời lượng mỗi cảnh: ${input.duration}s
- Độ phân giải: ${input.resolution}
- Số cảnh mỗi luồng: ${input.sceneCount}
- Nhân vật mẫu: ${input.characterDescription || 'Người Việt trẻ, phong cách hiện đại, biểu cảm tự nhiên'}
- Sản phẩm:
${productsText}

YÊU CẦU
1. Trả về JSON đúng cấu trúc:
{
  "streams": [
    {
      "title": "Tên luồng ngắn gọn bằng tiếng Việt",
      "productName": "Tên sản phẩm",
      "scenes": [
        {
          "title": "Mốc thời gian + tên cảnh (VD: Hook 0–3s · Gây tò mò)",
          "description": "Mô tả tiếng Việt 2–4 câu: hành động, bối cảnh, góc máy, cảm xúc",
          "dialogue": "Lời thoại tiếng Việt tự nhiên, ngắn gọn (rỗng nếu PHOTO_SET)",
          "prompt": "Prompt tiếng Anh 35–70 từ, mô tả chi tiết chủ thể, sản phẩm, bối cảnh, góc máy, ống kính, ánh sáng, chuyển động, mood, tỷ lệ khung hình, độ phân giải",
          "duration": ${input.duration}
        }
      ]
    }
  ]
}
2. Tạo đúng ${input.products.length || 1} luồng, mỗi luồng đúng ${input.sceneCount} cảnh.
3. Mỗi prompt tiếng Anh phải là câu lệnh tạo video/ảnh hoàn chỉnh, không có text/watermark, giữ nhất quán khuôn mặt, trang phục và tông màu.
4. Nếu PHOTO_SET: prompt mô tả ảnh tĩnh (editorial photograph), dialogue để "".
5. Nếu VIDEO: prompt mô tả chuyển động camera và hành động rõ ràng; cảnh cuối nên có CTA.
6. Văn phong tiếng Việt tự nhiên, giàu hình ảnh, đúng ngữ cảnh thương mại Việt Nam, không sáo rỗng.`;

  return { system, user };
}
