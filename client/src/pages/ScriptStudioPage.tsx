import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clapperboard,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  ListVideo,
  Loader2,
  MonitorPlay,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  Trash2,
  UploadCloud,
  UserRound,
  Wand2,
  X,
  Zap
} from 'lucide-react';
import { api, uploadImage } from '../lib/api';
import { copyText, downloadText, formatNumber, formatUsd, STYLES } from '../lib/format';
import { useLocalStorage } from '../lib/hooks';
import { useToast } from '../context/ToastContext';
import type { MuseScriptStatus, ScriptGenerateResponse, ScriptStream } from '../types';
import { Badge, Button, Card, CopyButton, EmptyState, Field, Modal, Segmented } from '../components/ui';
import { MuseApiUnavailable } from '../components/MuseApiUnavailable';

interface ProductDraft {
  id: string;
  name: string;
  note: string;
  imageUrl: string | null;
}

const SCENE_COUNTS = [2, 3, 5, 8, 10];
const ASPECTS = ['9:16', '16:9', '4:3', '3:4', '1:1'];
const SINGLE_DURATIONS = [5, 8, 10, 15];
const MERGE_DURATIONS = [20, 30, 40, 50, 60];
const RESOLUTIONS = ['1080p', '1440p', '4K Ultra'];
const TOPIC_SUGGESTIONS = ['Review sản phẩm', 'Viral TikTok / Reels', 'TVC sang trọng', 'Storytelling thương hiệu', 'Lookbook thời trang'];

function newProduct(index: number): ProductDraft {
  return { id: `p-${Date.now()}-${index}`, name: '', note: '', imageUrl: null };
}

function escapeCsv(value: string): string {
  return `"${(value ?? '').replace(/"/g, '""')}"`;
}

export function ScriptStudioPage({
  onOpenBatch,
  onOpenCopilot
}: {
  onOpenBatch: () => void;
  onOpenCopilot: () => void;
}) {
  const toast = useToast();
  const [museStatus, setMuseStatus] = useState<MuseScriptStatus | null>(null);
  const [museError, setMuseError] = useState(false);
  const [checkingMuse, setCheckingMuse] = useState(false);
  const [mode, setMode] = useLocalStorage<'VIDEO' | 'PHOTO_SET'>('mt_studio_mode', 'VIDEO');
  const [topic, setTopic] = useLocalStorage('mt_studio_topic', '');
  const [style, setStyle] = useLocalStorage('mt_studio_style', 'Tự động');
  const [characterImage, setCharacterImage] = useLocalStorage<string | null>('mt_studio_character_image', null);
  const [characterDescription, setCharacterDescription] = useLocalStorage('mt_studio_character_desc', '');
  const [products, setProducts] = useLocalStorage<ProductDraft[]>('mt_studio_products', [newProduct(0)]);
  const [sceneCount, setSceneCount] = useLocalStorage('mt_studio_scene_count', 5);
  const [aspectRatio, setAspectRatio] = useLocalStorage('mt_studio_aspect', '9:16');
  const [duration, setDuration] = useLocalStorage('mt_studio_duration', 8);
  const [resolution, setResolution] = useLocalStorage('mt_studio_resolution', '1080p');
  const [streams, setStreams] = useLocalStorage<ScriptStream[]>('mt_studio_streams', []);
  const [resultMeta, setResultMeta] = useLocalStorage<ScriptGenerateResponse | null>('mt_studio_result', null);
  const [activeStream, setActiveStream] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [rewriting, setRewriting] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const rewriteSnapshot = useRef<string>('');

  const refreshMuseStatus = async (notify = false) => {
    setCheckingMuse(true);
    try {
      const res = await api<MuseScriptStatus>('/scripts/muse-status');
      setMuseStatus(res);
      setMuseError(false);
      if (notify) {
        if (res.ready) {
          toast.success(
            'Muse AI sẵn sàng',
            `${res.accounts.online} tài khoản online · ${res.account?.label ?? 'chưa chọn được tài khoản'}`
          );
        } else {
          toast.warning(
            'Muse AI chưa sẵn sàng',
            `Cần ít nhất 1 tài khoản Muse ONLINE trong pool (hiện có ${res.accounts.online}).`
          );
        }
      }
    } catch (error) {
      setMuseError(true);
      if (notify) {
        toast.error('Không kiểm tra được Muse AI', error instanceof Error ? error.message : 'Lỗi không xác định');
      }
    } finally {
      setCheckingMuse(false);
    }
  };

  useEffect(() => {
    void refreshMuseStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const autoMerge = duration >= 20;
  const streamCount = useMemo(
    () => Math.max(1, products.filter((p) => p.name.trim() || p.imageUrl).length),
    [products]
  );
  const currentStream = streams[activeStream] ?? streams[0] ?? null;

  const handleUpload = async (file: File, kind: 'character' | string) => {
    setUploading(kind);
    try {
      const res = await uploadImage(file);
      if (kind === 'character') setCharacterImage(res.url);
      else {
        setProducts((prev) => prev.map((p) => (p.id === kind ? { ...p, imageUrl: res.url } : p)));
      }
      toast.success('Đã tải ảnh lên', file.name);
    } catch (error) {
      toast.error('Tải ảnh thất bại', error instanceof Error ? error.message : 'Vui lòng thử lại.');
    } finally {
      setUploading(null);
    }
  };

  const handleGenerate = async () => {
    if (!topic.trim()) {
      toast.warning('Thiếu chủ đề', 'Hãy nhập chủ đề hoặc ý tưởng kịch bản trước khi tạo.');
      return;
    }
    const effectiveProducts = products
      .filter((p) => p.name.trim() || p.imageUrl)
      .map((p) => ({ name: p.name.trim() || 'Sản phẩm chủ lực', note: p.note.trim() || undefined, imageUrl: p.imageUrl }));
    if (!effectiveProducts.length) {
      effectiveProducts.push({ name: 'Sản phẩm chủ lực', note: undefined, imageUrl: null });
    }

    setGenerating(true);
    try {
      const res = await api<ScriptGenerateResponse>('/scripts/generate', {
        method: 'POST',
        body: {
          mode,
          topic,
          style,
          characterImage,
          characterDescription,
          products: effectiveProducts,
          sceneCount,
          aspectRatio,
          duration,
          resolution,
          autoMerge
        }
      });
      setStreams(res.streams);
      setResultMeta(res);
      setActiveStream(0);
      toast.success(
        'Muse AI đã viết xong kịch bản',
        `${res.streams.length} luồng · ${res.streams[0]?.scenes.length ?? 0} cảnh · tài khoản ${res.museAccount.label}`
      );
    } catch (error) {
      toast.error('Tạo kịch bản thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setGenerating(false);
    }
  };

  const updateScene = (streamIndex: number, sceneIndex: number, field: 'title' | 'description' | 'dialogue' | 'prompt', value: string) => {
    setStreams((prev) =>
      prev.map((stream, si) =>
        si !== streamIndex
          ? stream
          : {
              ...stream,
              scenes: stream.scenes.map((scene, sci) => (sci === sceneIndex ? { ...scene, [field]: value } : scene))
            }
      )
    );
  };

  const addScene = (streamIndex: number) => {
    setStreams((prev) =>
      prev.map((stream, si) => {
        if (si !== streamIndex) return stream;
        const last = stream.scenes[stream.scenes.length - 1];
        return {
          ...stream,
          scenes: [
            ...stream.scenes,
            {
              title: `Cảnh ${stream.scenes.length + 1} · Mở rộng`,
              description: last?.description ?? '',
              dialogue: '',
              prompt: last?.prompt ?? '',
              duration: autoMerge ? Math.max(3, Math.ceil(duration / (stream.scenes.length + 1))) : duration
            }
          ]
        };
      })
    );
    toast.success('Đã thêm cảnh mới');
  };

  const removeScene = (streamIndex: number, sceneIndex: number) => {
    setStreams((prev) =>
      prev.map((stream, si) =>
        si !== streamIndex || stream.scenes.length <= 1
          ? stream
          : { ...stream, scenes: stream.scenes.filter((_, sci) => sci !== sceneIndex) }
      )
    );
  };

  const rewriteScene = async (streamIndex: number, sceneIndex: number) => {
    const stream = streams[streamIndex];
    const scene = stream?.scenes[sceneIndex];
    if (!stream || !scene) return;
    const key = `${streamIndex}-${sceneIndex}`;
    setRewriting(key);
    rewriteSnapshot.current = scene.prompt;
    try {
      const res = await api<{ scene: typeof scene; source: string; warning?: string; usage: { totalTokens: number } }>(
        '/scripts/rewrite-scene',
        {
          method: 'POST',
          body: {
            scene,
            context: { mode, topic, style, aspectRatio, resolution }
          }
        }
      );
      updateScene(streamIndex, sceneIndex, 'description', res.scene.description);
      updateScene(streamIndex, sceneIndex, 'dialogue', res.scene.dialogue);
      updateScene(streamIndex, sceneIndex, 'prompt', res.scene.prompt);
      toast.success(
        'Đã viết lại cảnh bằng Muse AI',
        `${formatNumber(res.usage.totalTokens)} token · Muse API`
      );
    } catch (error) {
      toast.error('Viết lại cảnh thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setRewriting(null);
    }
  };

  const exportStreams = (format: 'json' | 'csv' | 'txt') => {
    if (!streams.length) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      downloadText(`kịch-bản-mr-thien-${stamp}.json`, JSON.stringify({ settings: resultMeta?.settings, streams }, null, 2), 'application/json');
    } else if (format === 'csv') {
      const header = 'Luồng,Sản phẩm,Cảnh,Tiêu đề,Mô tả,Lời thoại,Prompt,Duration\n';
      const rows = streams.flatMap((stream) =>
        stream.scenes.map(
          (scene, index) =>
            [
              escapeCsv(stream.title),
              escapeCsv(stream.productName),
              index + 1,
              escapeCsv(scene.title),
              escapeCsv(scene.description),
              escapeCsv(scene.dialogue),
              escapeCsv(scene.prompt),
              scene.duration ?? duration
            ].join(',')
        )
      );
      downloadText(`kịch-bản-mr-thien-${stamp}.csv`, '\uFEFF' + header + rows.join('\n'), 'text/csv;charset=utf-8');
    } else {
      const lines = streams.map((stream) => {
        const scenes = stream.scenes
          .map(
            (scene, index) =>
              `  ${index + 1}. ${scene.title}\n     Mô tả: ${scene.description}\n     Thoại: ${scene.dialogue || '—'}\n     Prompt: ${scene.prompt}`
          )
          .join('\n');
        return `=== ${stream.title} ===\nSản phẩm: ${stream.productName}\n\n${scenes}`;
      });
      downloadText(`kịch-bản-mr-thien-${stamp}.txt`, lines.join('\n\n'), 'text/plain;charset=utf-8');
    }
    setShowExport(false);
    toast.success('Đã xuất kịch bản', `Định dạng ${format.toUpperCase()}`);
  };

  const pushToBatch = async () => {
    if (!streams.length) return;
    setPushing(true);
    try {
      const payload = streams.map((stream) => ({
        title: stream.title,
        productName: stream.productName,
        characterImageUrl: stream.characterImageUrl ?? characterImage,
        productImageUrl: stream.productImageUrl,
        characterDescription: stream.characterDescription,
        scenes: stream.scenes.map((scene) => ({
          title: scene.title,
          description: scene.description,
          dialogue: scene.dialogue,
          prompt: scene.prompt,
          duration: autoMerge ? Math.max(3, Math.ceil(duration / Math.max(1, stream.scenes.length))) : duration
        })),
        aspectRatio,
        duration,
        resolution,
        autoMerge,
        mode
      }));
      const res = await api<{ count: number }>('/batch/start', { method: 'POST', body: { streams: payload } });
      toast.success('Đã đẩy sang bảng chạy hàng loạt', `${res.count} job đang được điều phối tới tài khoản Muse + Proxy.`);
      onOpenBatch();
    } catch (error) {
      toast.error('Không thể chạy hàng loạt', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setPushing(false);
    }
  };

  const uploadsBusy = uploading !== null;

  if (!museStatus && !museError) {
    return (
      <div className="muse-api-page">
        <Card className="muse-api-hero" bodyClassName="muse-api-hero-body">
          <div className="muse-api-hero-main">
            <span className="muse-api-mark">
              <Loader2 size={24} className="spin" />
            </span>
            <div>
              <h2>Đang kiểm tra Muse AI…</h2>
              <p>Xưởng Video AI đang đọc cấu hình Muse từ máy chủ.</p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  if (!museStatus?.configured) {
    return (
      <MuseApiUnavailable
        feature="studio"
        onOpenCopilot={onOpenCopilot}
        onRefresh={() => void refreshMuseStatus(true)}
        checking={checkingMuse}
      />
    );
  }

  return (
    <div className="studio-page">
      <div className="studio-layout">
        <div className="studio-form-col">
          <Card
            title="Muse AI · Nguồn kịch bản duy nhất"
            subtitle="Kịch bản và video đều xử lý qua Muse AI, không dùng bất kỳ AI bên ngoài"
            icon={<Sparkles size={17} />}
          >
            <div className="muse-source">
              <div className="muse-source-icon">
                <Sparkles size={20} />
              </div>
              <div className="muse-source-main">
                <strong>{museStatus?.label ?? 'Muse AI'}</strong>
                <p>{museStatus?.message ?? 'Đang kiểm tra kết nối Muse AI...'}</p>
                <div className="muse-source-meta">
                  <span>
                    {museStatus?.accounts.online ?? 0}/{museStatus?.accounts.inPool ?? 0} tài khoản online
                  </span>
                  <span>· {museStatus?.strategy ?? 'ROUND_ROBIN'}</span>
                  {museStatus?.account && (
                    <span>
                      · {museStatus.account.label}
                      {museStatus.account.regionCode ? ` (${museStatus.account.regionCode})` : ''}
                    </span>
                  )}
                </div>
              </div>
              <div className="muse-source-status">
                <Badge tone={museStatus?.ready ? 'green' : 'amber'} dot>
                  {museStatus?.configured ? 'MUSE API' : 'CHƯA CẤU HÌNH'}
                </Badge>
              </div>
            </div>
            <div className="muse-source-foot">
              <span className="muted-note">
                Kịch bản dùng chính tài khoản Muse trong pool, đi qua proxy đã gán. Không lưu API Key của bất kỳ
                nhà cung cấp AI nào.
              </span>
              <Button
                size="sm"
                variant="secondary"
                icon={<Zap size={14} />}
                loading={checkingMuse}
                onClick={() => void refreshMuseStatus(true)}
              >
                Kiểm tra Muse AI
              </Button>
            </div>
            {museStatus && !museStatus.ready && (
              <div className="warning-banner">
                <Sparkles size={15} /> Chưa có tài khoản Muse ONLINE trong pool. Vào mục Tài khoản Muse để thêm và bật
                tài khoản trước khi tạo kịch bản.
              </div>
            )}
          </Card>

          <Card title="Ý tưởng & nội dung" icon={<Clapperboard size={17} />}>
            <Segmented
              options={[
                { value: 'VIDEO', label: 'Video', icon: <MonitorPlay size={15} /> },
                { value: 'PHOTO_SET', label: 'Bộ ảnh', icon: <ImageIcon size={15} /> }
              ]}
              value={mode}
              onChange={(value) => setMode(value)}
            />

            <Field label="Chủ đề / ý tưởng lớn" required>
              <textarea
                className="textarea"
                rows={4}
                placeholder="VD: Review son kem lì cho mùa lễ hội, tông đỏ đô sang trọng, nhân vật nữ 24 tuổi phong cách thanh lịch..."
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </Field>
            <div className="chip-row">
              {TOPIC_SUGGESTIONS.map((item) => (
                <button key={item} type="button" className="chip" onClick={() => setTopic(item)}>
                  {item}
                </button>
              ))}
            </div>

            <Field label="Phong cách hình ảnh">
              <select className="select" value={style} onChange={(e) => setStyle(e.target.value)}>
                {STYLES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </Field>
          </Card>

          <Card
            title="Ảnh tham chiếu"
            subtitle="Giữ nhất quán nhân vật & sản phẩm xuyên suốt các cảnh"
            icon={<ImagePlus size={17} />}
          >
            <div className="character-row">
              <label className={`upload-tile character-tile ${characterImage ? 'has-image' : ''}`}>
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUpload(file, 'character');
                    e.target.value = '';
                  }}
                />
                {uploading === 'character' ? (
                  <Loader2 size={22} className="spin" />
                ) : characterImage ? (
                  <>
                    <img src={characterImage} alt="Nhân vật mẫu" />
                    <span className="upload-replace">Đổi ảnh</span>
                  </>
                ) : (
                  <>
                    <UserRound size={22} />
                    <span>Nhân vật mẫu</span>
                  </>
                )}
              </label>
              <div className="character-desc">
                <Field label="Mô tả đặc điểm nhận diện" hint="VD: nữ 24 tuổi, tóc dài đen, gương mặt trái xoan, phong cách thanh lịch">
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder="Mô tả nhân vật để AI giữ nhất quán..."
                    value={characterDescription}
                    onChange={(e) => setCharacterDescription(e.target.value)}
                  />
                </Field>
                {characterImage && (
                  <button className="link-danger" type="button" onClick={() => setCharacterImage(null)}>
                    <X size={12} /> Xóa ảnh nhân vật
                  </button>
                )}
              </div>
            </div>

            <div className="products-head">
              <div>
                <span className="field-label">Sản phẩm ({products.length})</span>
                <span className="field-hint">Mỗi sản phẩm = 1 luồng kịch bản độc lập</span>
              </div>
              <Badge tone="orange" dot>
                {streamCount} LUỒNG SẼ TẠO
              </Badge>
            </div>

            <div className="product-list">
              {products.map((product, index) => (
                <div key={product.id} className="product-row">
                  <label className={`upload-tile product-thumb ${product.imageUrl ? 'has-image' : ''}`}>
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUpload(file, product.id);
                        e.target.value = '';
                      }}
                    />
                    {uploading === product.id ? (
                      <Loader2 size={18} className="spin" />
                    ) : product.imageUrl ? (
                      <img src={product.imageUrl} alt={product.name || `Sản phẩm ${index + 1}`} />
                    ) : (
                      <ImagePlus size={18} />
                    )}
                  </label>
                  <div className="product-fields">
                    <input
                      className="input"
                      placeholder={`Tên sản phẩm ${index + 1}`}
                      value={product.name}
                      onChange={(e) =>
                        setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, name: e.target.value } : p)))
                      }
                    />
                    <input
                      className="input input-sm"
                      placeholder="Ghi chú (màu sắc, chất liệu, điểm nổi bật...)"
                      value={product.note}
                      onChange={(e) =>
                        setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, note: e.target.value } : p)))
                      }
                    />
                  </div>
                  <button
                    className="icon-btn danger"
                    title="Xóa sản phẩm"
                    onClick={() => setProducts((prev) => (prev.length <= 1 ? prev : prev.filter((p) => p.id !== product.id)))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>

            <Button
              variant="ghost"
              size="sm"
              icon={<Plus size={14} />}
              onClick={() => setProducts((prev) => [...prev, newProduct(prev.length)])}
            >
              Thêm sản phẩm
            </Button>
            <p className="muted-note">
              <UploadCloud size={13} /> Ảnh sản phẩm dùng làm tham chiếu khi dựng video; tên & ghi chú sẽ được đưa vào prompt.
            </p>
          </Card>

          <Card title="Thông số video" icon={<Layers size={17} />}>
            <div className="spec-block">
              <span className="field-label">Số cảnh</span>
              <div className="pill-row">
                {SCENE_COUNTS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    className={`pill ${sceneCount === count ? 'active' : ''}`}
                    onClick={() => setSceneCount(count)}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <div className="spec-block">
              <span className="field-label">Tỷ lệ khung hình</span>
              <div className="pill-row">
                {ASPECTS.map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    className={`pill pill-ratio ${aspectRatio === ratio ? 'active' : ''}`}
                    onClick={() => setAspectRatio(ratio)}
                  >
                    <span className={`ratio-box ratio-${ratio.replace(':', '-')}`} />
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div className="spec-block">
              <span className="field-label">Thời lượng</span>
              <div className="duration-groups">
                <div className="duration-group">
                  <span className="duration-label">Đơn</span>
                  <div className="pill-row">
                    {SINGLE_DURATIONS.map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={`pill ${duration === value ? 'active' : ''}`}
                        onClick={() => setDuration(value)}
                      >
                        {value}s
                      </button>
                    ))}
                  </div>
                </div>
                <div className="duration-group">
                  <span className="duration-label">
                    Tự ghép <span className="tiny-badge">AUTO MERGE</span>
                  </span>
                  <div className="pill-row">
                    {MERGE_DURATIONS.map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={`pill ${duration === value ? 'active' : ''}`}
                        onClick={() => setDuration(value)}
                      >
                        {value}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {autoMerge && (
                <div className="merge-hint">
                  <RefreshCw size={13} /> Tự động chia thời lượng cho từng cảnh và ghép nối bằng FFmpeg sau khi render.
                </div>
              )}
            </div>

            <div className="spec-block">
              <span className="field-label">Độ phân giải</span>
              <div className="pill-row">
                {RESOLUTIONS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`pill ${resolution === value ? 'active' : ''}`}
                    onClick={() => setResolution(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>

            <Button
              size="lg"
              full
              loading={generating}
              disabled={uploadsBusy}
              icon={<Wand2 size={18} />}
              onClick={handleGenerate}
              className="cta-glow"
            >
              {generating ? 'Muse AI đang viết kịch bản...' : `Tạo kịch bản ${mode === 'VIDEO' ? 'Video' : 'Bộ ảnh'} bằng Muse AI`}
            </Button>
            {uploadsBusy && <p className="muted-note center">Đang tải ảnh, vui lòng đợi...</p>}
          </Card>
        </div>

        <div className="studio-result-col">
          {streams.length === 0 ? (
            <Card className="result-card" bodyClassName="result-empty">
              <EmptyState
                icon={Sparkles}
                title="Chưa có kịch bản nào"
                description="Nhập chủ đề, chọn sản phẩm và bấm “Tạo kịch bản bằng Muse AI”. Hệ thống sẽ sinh N luồng kịch bản độc lập cho N sản phẩm, kèm prompt tiếng Anh chuẩn điện ảnh."
              />
              <div className="empty-steps">
                <div className="empty-step">
                  <span>1</span>
                  <div>
                    <strong>Nhập ý tưởng</strong>
                    <p>Chủ đề, phong cách, số cảnh, tỷ lệ, thời lượng.</p>
                  </div>
                </div>
                <div className="empty-step">
                  <span>2</span>
                  <div>
                    <strong>Thêm sản phẩm</strong>
                    <p>Mỗi sản phẩm tạo ra một luồng kịch bản riêng.</p>
                  </div>
                </div>
                <div className="empty-step">
                  <span>3</span>
                  <div>
                    <strong>Đẩy sang chạy hàng loạt</strong>
                    <p>Tự động dựng video & ghép cảnh qua Muse API Gateway.</p>
                  </div>
                </div>
              </div>
            </Card>
          ) : (
            <>
              <div className="result-toolbar">
                <div className="result-info">
                  <Badge tone="green" dot>
                    MUSE AI
                  </Badge>
                  <span className="result-toolbar-title">
                    {streams.length} luồng · {streams[0]?.scenes.length ?? 0} cảnh · {aspectRatio} ·{' '}
                    {autoMerge ? `${duration}s tự ghép` : `${duration}s`} · {resolution}
                  </span>
                  {resultMeta && (
                    <span className="result-tokens">
                      <Sparkles size={12} /> {formatNumber(resultMeta.usage.totalTokens)} token ·{' '}
                      {formatUsd(resultMeta.usage.costUsd)}
                    </span>
                  )}
                </div>
                <div className="result-actions">
                  <Button variant="outline" size="sm" icon={<Download size={14} />} onClick={() => setShowExport(true)}>
                    Xuất file
                  </Button>
                  <Button
                    size="sm"
                    icon={<Rocket size={15} />}
                    loading={pushing}
                    onClick={pushToBatch}
                    className="btn-gradient"
                  >
                    Đẩy sang bảng & Chạy
                  </Button>
                </div>
              </div>

              <div className="stream-tabs">
                {streams.map((stream, index) => (
                  <button
                    key={stream.id}
                    className={`stream-tab ${activeStream === index ? 'active' : ''}`}
                    onClick={() => setActiveStream(index)}
                  >
                    <span className="stream-tab-thumb">
                      {stream.productImageUrl || stream.characterImageUrl ? (
                        <img src={stream.productImageUrl ?? stream.characterImageUrl ?? ''} alt="" />
                      ) : (
                        <ImageIcon size={15} />
                      )}
                    </span>
                    <span className="stream-tab-text">
                      <strong>Luồng {index + 1}</strong>
                      <span>{stream.productName}</span>
                    </span>
                  </button>
                ))}
              </div>

              {currentStream && (
                <Card className="stream-card" bodyClassName="stream-card-body">
                  <div className="stream-head">
                    <div className="stream-head-left">
                      {currentStream.productImageUrl && (
                        <button className="stream-thumb" onClick={() => setPreviewImage(currentStream.productImageUrl)}>
                          <img src={currentStream.productImageUrl} alt={currentStream.productName} />
                        </button>
                      )}
                      {currentStream.characterImageUrl && (
                        <button className="stream-thumb character" onClick={() => setPreviewImage(currentStream.characterImageUrl)}>
                          <img src={currentStream.characterImageUrl} alt="Nhân vật" />
                          <span className="thumb-tag">Nhân vật</span>
                        </button>
                      )}
                      <div>
                        <h3>{currentStream.title}</h3>
                        <p>
                          Sản phẩm: <b>{currentStream.productName}</b> · {currentStream.scenes.length} cảnh
                        </p>
                        {currentStream.characterDescription && (
                          <p className="stream-char-desc">
                            <UserRound size={12} /> {currentStream.characterDescription}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="stream-head-actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<FileJson size={14} />}
                        onClick={() =>
                          downloadText(
                            `kịch-bản-luồng-${activeStream + 1}.json`,
                            JSON.stringify(currentStream, null, 2),
                            'application/json'
                          )
                        }
                      >
                        JSON
                      </Button>
                      <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => addScene(activeStream)}>
                        Thêm cảnh
                      </Button>
                    </div>
                  </div>

                  <div className="scene-list">
                    {currentStream.scenes.map((scene, sceneIndex) => {
                      const rewritingThis = rewriting === `${activeStream}-${sceneIndex}`;
                      return (
                        <div key={sceneIndex} className="scene-card">
                          <div className="scene-head">
                            <div className="scene-index">{String(sceneIndex + 1).padStart(2, '0')}</div>
                            <input
                              className="scene-title-input"
                              value={scene.title}
                              onChange={(e) => updateScene(activeStream, sceneIndex, 'title', e.target.value)}
                            />
                            <div className="scene-head-actions">
                              <span className="scene-duration">{scene.duration ?? duration}s</span>
                              <button
                                className="icon-btn"
                                title="Viết lại cảnh bằng Muse AI"
                                onClick={() => void rewriteScene(activeStream, sceneIndex)}
                                disabled={rewritingThis}
                              >
                                {rewritingThis ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                              </button>
                              <button
                                className="icon-btn danger"
                                title="Xóa cảnh"
                                onClick={() => removeScene(activeStream, sceneIndex)}
                                disabled={currentStream.scenes.length <= 1}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>

                          <div className="scene-grid">
                            <div className="scene-field">
                              <span className="scene-label">Mô tả tiếng Việt</span>
                              <textarea
                                className="textarea scene-textarea"
                                rows={2}
                                value={scene.description}
                                onChange={(e) => updateScene(activeStream, sceneIndex, 'description', e.target.value)}
                              />
                            </div>
                            {mode === 'VIDEO' && (
                              <div className="scene-field">
                                <span className="scene-label">Lời thoại</span>
                                <textarea
                                  className="textarea scene-textarea"
                                  rows={2}
                                  value={scene.dialogue}
                                  onChange={(e) => updateScene(activeStream, sceneIndex, 'dialogue', e.target.value)}
                                />
                              </div>
                            )}
                          </div>

                          <div className="scene-prompt">
                            <div className="scene-prompt-head">
                              <span className="scene-label">
                                Video Prompt (English) <span className="en-tag">EN</span>
                              </span>
                              <div className="scene-prompt-actions">
                                <CopyButton value={scene.prompt} label="Copy prompt" size="xs" variant="ghost" />
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  icon={rewritingThis ? <Loader2 size={12} className="spin" /> : <Wand2 size={12} />}
                                  onClick={() => void rewriteScene(activeStream, sceneIndex)}
                                  disabled={rewritingThis}
                                >
                                  Viết lại AI
                                </Button>
                              </div>
                            </div>
                            <textarea
                              className="textarea prompt-textarea"
                              rows={3}
                              value={scene.prompt}
                              onChange={(e) => updateScene(activeStream, sceneIndex, 'prompt', e.target.value)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="stream-footer">
                    <span className="muted-note">
                      <BookOpen size={13} /> Chỉnh sửa trực tiếp mọi cảnh trước khi đẩy sang chạy hàng loạt.
                    </span>
                    <Button size="md" icon={<ArrowRight size={15} />} onClick={pushToBatch} loading={pushing}>
                      Chạy {currentStream.scenes.length} cảnh này
                    </Button>
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      </div>

      <Modal
        open={showExport}
        onClose={() => setShowExport(false)}
        title="Xuất kịch bản"
        subtitle="Chọn định dạng để tải về toàn bộ luồng & cảnh đã chỉnh sửa."
        size="sm"
      >
        <div className="export-grid">
          <button className="export-option" onClick={() => exportStreams('json')}>
            <FileJson size={22} />
            <strong>JSON</strong>
            <span>Đầy đủ cấu trúc, dùng để nhập lại hoặc tích hợp API</span>
          </button>
          <button className="export-option" onClick={() => exportStreams('csv')}>
            <FileSpreadsheet size={22} />
            <strong>CSV</strong>
            <span>Mở bằng Excel / Google Sheets để review</span>
          </button>
          <button className="export-option" onClick={() => exportStreams('txt')}>
            <FileText size={22} />
            <strong>TXT</strong>
            <span>Văn bản dễ đọc, gửi duyệt nội bộ</span>
          </button>
        </div>
      </Modal>

      <Modal open={Boolean(previewImage)} onClose={() => setPreviewImage(null)} title="Ảnh tham chiếu" size="lg">
        {previewImage && <img className="preview-image" src={previewImage} alt="Ảnh tham chiếu" />}
      </Modal>
    </div>
  );
}
