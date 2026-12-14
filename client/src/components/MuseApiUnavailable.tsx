import { BadgeCheck, Clapperboard, ClipboardPaste, Film, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { Badge, Button, Card } from './ui';

interface Props {
  feature: 'studio' | 'batch';
  onOpenCopilot: () => void;
  onRefresh: () => void;
  checking?: boolean;
}

const STEPS = [
  {
    icon: ClipboardPaste,
    title: 'Soạn prompt trong Copilot',
    body: 'Nhập chủ đề và sản phẩm. Tool soạn prompt từng cảnh bằng tiếng Anh để bạn dán vào Muse.'
  },
  {
    icon: Clapperboard,
    title: 'Tạo video trong Muse',
    body: 'Đăng nhập Muse thủ công trong cửa sổ hiển thị, dán prompt và bấm tạo clip như bình thường.'
  },
  {
    icon: Film,
    title: 'Nhập clip & ghép phim',
    body: 'Clip tải về được đưa vào kho, xem trước, ghép bằng FFmpeg và tải bản hoàn chỉnh.'
  }
];

/**
 * Màn hình thay thế khi Muse chưa có API công khai.
 * Không sinh kịch bản giả, không gọi AI khác — chỉ hướng dẫn đúng luồng Copilot.
 */
export function MuseApiUnavailable({ feature, onOpenCopilot, onRefresh, checking = false }: Props) {
  const isBatch = feature === 'batch';

  return (
    <div className="muse-api-page">
      <Card className="muse-api-hero" bodyClassName="muse-api-hero-body">
        <div className="muse-api-hero-main">
          <span className="muse-api-mark">
            <Sparkles size={24} />
          </span>
          <div>
            <Badge tone="amber" dot>
              MUSE CHƯA MỞ API CÔNG KHAI
            </Badge>
            <h2>{isBatch ? 'Dựng video hàng loạt cần Muse API' : 'Tạo kịch bản tự động cần Muse API'}</h2>
            <p>
              Muse hiện không cung cấp API cho bên thứ ba. Xưởng Video AI <b>không thay bằng AI khác</b> và{' '}
              <b>không tạo kịch bản giả</b>, nên mô-đun này tạm thời chưa chạy tự động.
              {isBatch
                ? ' Bạn vẫn ghép và xuất video hoàn chỉnh bằng Muse Copilot.'
                : ' Toàn bộ quy trình thật được thực hiện trong Muse Copilot.'}
            </p>
            <div className="muse-api-actions">
              <Button size="md" icon={<Sparkles size={16} />} onClick={onOpenCopilot} className="btn-gradient">
                Mở Muse Copilot
              </Button>
              <Button
                variant="outline"
                size="md"
                icon={<RefreshCw size={15} />}
                loading={checking}
                onClick={onRefresh}
              >
                Kiểm tra lại kết nối
              </Button>
            </div>
          </div>
        </div>

        <div className="muse-api-note">
          <ShieldCheck size={16} />
          <div>
            <strong>Không dùng đường tắt</strong>
            <span>
              Không dùng AI ngoài, không sinh dữ liệu mẫu. Khi Muse mở API, admin chỉ cần cấu hình endpoint —
              màn hình này tự trở lại công cụ đầy đủ.
            </span>
          </div>
        </div>
      </Card>

      <div className="muse-api-grid">
        {STEPS.map((step, index) => (
          <div key={step.title} className="muse-api-step">
            <div className="muse-api-step-head">
              <span className="muse-api-step-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="muse-api-step-icon">
                <step.icon size={17} />
              </span>
            </div>
            <strong>{step.title}</strong>
            <p>{step.body}</p>
          </div>
        ))}
      </div>

      <div className="muse-api-foot">
        <BadgeCheck size={15} />
        <span>
          Luồng khuyến nghị: <b>Muse Copilot → tạo clip trong Muse → nhập clip → ghép → tải video</b>.
          {isBatch
            ? ' Chạy hàng loạt tự động sẽ bật lại ngay khi Muse có API chính thức.'
            : ' Studio tự động sẽ bật lại ngay khi Muse có API chính thức.'}
        </span>
      </div>
    </div>
  );
}
