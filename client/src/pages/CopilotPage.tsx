import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  FolderSync,
  Info,
  Link2,
  MonitorPlay,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  Upload,
  Wand2,
  X
} from 'lucide-react';
import { api } from '../lib/api';
import { copyText, STYLES, timeAgo } from '../lib/format';
import { useApiData } from '../lib/hooks';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import type { CopilotClip, CopilotPromptResult, CopilotPromptScene, CopilotStatus } from '../types';
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Segmented,
  Switch
} from '../components/ui';

const SCENE_COUNTS = [2, 3, 5, 8, 10];
const DURATIONS = [5, 8, 10, 15, 20, 30, 45, 60];
const RATIOS = ['9:16', '16:9', '4:3', '3:4', '1:1'];

interface ComposerForm {
  topic: string;
  productName: string;
  mode: 'VIDEO' | 'PHOTO_SET';
  sceneCount: number;
  style: string;
  aspectRatio: string;
  duration: number;
  extraNotes: string;
}

const DEFAULT_FORM: ComposerForm = {
  topic: '',
  productName: '',
  mode: 'VIDEO',
  sceneCount: 3,
  style: STYLES[0],
  aspectRatio: '9:16',
  duration: 20,
  extraNotes: ''
};

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function CopilotPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { lastEvent } = useRealtime();
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  const status = useApiData<CopilotStatus>('/copilot/status', { pollMs: 8000, deps: `st-${version}` });
  const clips = useApiData<{ items: CopilotClip[] }>('/copilot/clips', { pollMs: 12000, deps: `cl-${version}` });

  const [form, setForm] = useState<ComposerForm>(DEFAULT_FORM);
  const [promptResult, setPromptResult] = useState<CopilotPromptResult | null>(null);
  const [promptScenes, setPromptScenes] = useState<CopilotPromptScene[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [stitchResult, setStitchResult] = useState<CopilotClip | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importPath, setImportPath] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.type.startsWith('copilot:')) setVersion((v) => v + 1);
  }, [lastEvent]);

  const browser = status.data?.browser;
  const items = clips.data?.items ?? [];

  const refreshAll = () => {
    status.refresh();
    clips.refresh();
    setVersion((v) => v + 1);
  };

  const openBrowser = async () => {
    setBusy('launch');
    try {
      await api<CopilotStatus>('/copilot/launch', { method: 'POST', body: {} });
      toast.success('Đã mở Muse', 'Đăng nhập thủ công trong cửa sổ vừa mở. Tool không lưu mật khẩu Muse.');
      refreshAll();
    } catch (error) {
      toast.error('Không mở được trình duyệt', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const closeBrowser = async () => {
    const ok = await confirm({
      title: 'Đóng cửa sổ Muse?',
      message: 'Chỉ đóng cửa sổ Chrome/Edge do tool mở. Video đã tải vẫn được giữ trong kho clip.',
      confirmLabel: 'Đóng trình duyệt'
    });
    if (!ok) return;
    setBusy('close');
    try {
      await api('/copilot/close', { method: 'POST', body: {} });
      toast.info('Đã đóng cửa sổ Muse');
      refreshAll();
    } catch (error) {
      toast.error('Không đóng được trình duyệt', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const toggleWatch = async (next: boolean) => {
    setBusy('watch');
    try {
      await api(next ? '/copilot/watch/start' : '/copilot/watch/stop', { method: 'POST', body: {} });
      toast.success(next ? 'Đã bật theo dõi tải xuống' : 'Đã tắt theo dõi tải xuống');
      refreshAll();
    } catch (error) {
      toast.error('Không đổi được chế độ theo dõi', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const importLatest = async () => {
    setBusy('latest');
    try {
      const clip = await api<CopilotClip>('/copilot/clips/import', { method: 'POST', body: { latest: true } });
      toast.success('Đã nhập video mới nhất', clip.title);
      refreshAll();
    } catch (error) {
      toast.error('Không nhập được video', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const importByPath = async () => {
    if (!importPath.trim()) return;
    setBusy('import');
    try {
      const clip = await api<CopilotClip>('/copilot/clips/import', {
        method: 'POST',
        body: { path: importPath.trim() }
      });
      toast.success('Đã nhập clip', clip.title);
      setImportOpen(false);
      setImportPath('');
      refreshAll();
    } catch (error) {
      toast.error('Nhập clip thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const uploadFile = async (file: File) => {
    setBusy('upload');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const clip = await api<CopilotClip>('/copilot/clips/upload', { formData: fd });
      toast.success('Đã nhận video', clip.title);
      refreshAll();
    } catch (error) {
      toast.error('Tải video lên thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const compose = async () => {
    if (!form.topic.trim()) {
      toast.warning('Thiếu chủ đề', 'Nhập chủ đề hoặc tên sản phẩm để soạn prompt.');
      return;
    }
    setBusy('compose');
    try {
      const res = await api<CopilotPromptResult>('/copilot/prompts', {
        method: 'POST',
        body: {
          topic: form.topic,
          productName: form.productName || form.topic,
          mode: form.mode,
          sceneCount: form.sceneCount,
          style: form.style,
          aspectRatio: form.aspectRatio,
          duration: form.duration,
          extraNotes: form.extraNotes
        }
      });
      setPromptResult(res);
      setPromptScenes(res.scenes);
      toast.success('Đã soạn prompt', `${res.scenes.length} cảnh · chỉnh sửa rồi dán vào Muse.`);
    } catch (error) {
      toast.error('Soạn prompt thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const updateScene = (index: number, patch: Partial<CopilotPromptScene>) => {
    setPromptScenes((prev) => prev.map((scene, i) => (i === index ? { ...scene, ...patch } : scene)));
  };

  const copyAndOpen = async (text?: string) => {
    if (text) {
      await copyText(text);
      toast.success('Đã copy prompt', 'Dán vào ô tạo video của Muse.');
    }
    try {
      await api('/copilot/launch', { method: 'POST', body: {} });
      status.refresh();
    } catch (error) {
      toast.error('Không mở được Muse', error instanceof Error ? error.message : 'Lỗi không xác định');
    }
  };

  const copyAll = async () => {
    if (!promptScenes.length) return;
    const text = promptScenes
      .map((scene, index) => `CẢNH ${index + 1} · ${scene.title}\n${scene.prompt}`)
      .join('\n\n');
    await copyText(text);
    toast.success('Đã copy toàn bộ prompt', `${promptScenes.length} cảnh`);
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const removeClip = async (clip: CopilotClip) => {
    const ok = await confirm({
      title: 'Xóa clip này?',
      message: 'Tệp video sẽ bị xóa khỏi kho media của tool. Không ảnh hưởng video gốc trên Muse.',
      danger: true,
      confirmLabel: 'Xóa clip'
    });
    if (!ok) return;
    try {
      await api(`/copilot/clips/${clip.id}`, { method: 'DELETE' });
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(clip.id);
        return next;
      });
      toast.success('Đã xóa clip');
      refreshAll();
    } catch (error) {
      toast.error('Không xóa được clip', error instanceof Error ? error.message : 'Lỗi không xác định');
    }
  };

  const stitch = async () => {
    if (!selected.size) {
      toast.warning('Chưa chọn clip', 'Tick ít nhất 1 clip để ghép.');
      return;
    }
    setBusy('stitch');
    try {
      const clip = await api<CopilotClip>('/copilot/clips/stitch', {
        method: 'POST',
        body: { clipIds: [...selected] }
      });
      setStitchResult(clip);
      setSelected(new Set());
      toast.success('Ghép video xong', `${Math.round(clip.durationSeconds)} giây · sẵn sàng tải về.`);
      refreshAll();
    } catch (error) {
      toast.error('Ghép video thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const patchForm = (patch: Partial<ComposerForm>) => setForm((prev) => ({ ...prev, ...patch }));

  return (
    <div className="copilot-page">
      <PageHeader
        title="Muse Copilot"
        description="Bạn đăng nhập và bấm tạo trong Muse; tool soạn prompt, nhận video tải về, xem trước và ghép thành phim hoàn chỉnh."
        eyebrow={
          <Badge tone="orange" dot>
            COPILOT THỦ CÔNG · KHÔNG ẨN TRÌNH DUYỆT
          </Badge>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={refreshAll}>
              Làm mới
            </Button>
            {browser?.running ? (
              <Button variant="outline" size="sm" icon={<X size={14} />} loading={busy === 'close'} onClick={closeBrowser}>
                Đóng Muse
              </Button>
            ) : (
              <Button size="sm" className="btn-gradient" icon={<MonitorPlay size={15} />} loading={busy === 'launch'} onClick={openBrowser}>
                Mở Muse
              </Button>
            )}
          </>
        }
      />

      <div className="copilot-notice">
        <ShieldCheck size={17} />
        <div>
          <strong>Nguyên tắc vận hành</strong>
          <p>
            Tool không tự đăng nhập, không chạy ẩn, không điều khiển Muse thay bạn. Bạn đăng nhập và bấm tạo video trong
            cửa sổ hiển thị; tool chỉ chuẩn bị prompt, theo dõi thư mục tải xuống, nhập video và ghép bằng FFmpeg.
            Không dùng proxy để đổi vùng tài khoản Muse.
          </p>
          <p className="notice-sub">
            Cửa sổ Muse mở trên <b>máy đang chạy server</b>. Nếu bạn truy cập tool qua domain từ máy khác, hãy cài và chạy
            tool trên chính máy đó để thấy cửa sổ Muse. Máy chạy server cần phiên Windows đang mở khóa để trình duyệt hiển thị.
          </p>
        </div>
      </div>

      <div className="copilot-top-grid">
        <Card
          title="Trình duyệt Muse"
          subtitle="Chrome/Edge với profile riêng, cửa sổ hiển thị"
          icon={<MonitorPlay size={17} />}
          actions={
            <Badge tone={browser?.running ? 'green' : 'gray'} dot>
              {browser?.running ? 'ĐANG MỞ' : 'ĐANG TẮT'}
            </Badge>
          }
        >
          <div className="copilot-browser">
            <div className="browser-row">
              <span className="browser-name">{browser?.browserName ?? 'Đang kiểm tra...'}</span>
              {browser?.pid ? <span className="browser-pid">PID {browser.pid}</span> : null}
            </div>
            <div className="browser-path" title={browser?.browserPath}>
              {browser?.browserPath || 'Chưa tìm thấy Chrome/Edge'}
            </div>
            <div className="browser-meta">
              <span>
                <FolderOpen size={13} /> Profile: {browser?.profileDir ?? '—'}
              </span>
              <span>
                <Link2 size={13} /> {browser?.url ?? 'https://muse.ai/'}
              </span>
            </div>
            <div className="browser-actions">
              <Button size="sm" icon={<ExternalLink size={14} />} loading={busy === 'launch'} onClick={openBrowser}>
                {browser?.running ? 'Mở thêm cửa sổ' : 'Mở Muse'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<X size={14} />}
                loading={busy === 'close'}
                disabled={!browser?.running}
                onClick={closeBrowser}
              >
                Đóng
              </Button>
            </div>
            <p className="copilot-hint">
              <Info size={13} /> Lần đầu mở, hãy đăng nhập Muse trong cửa sổ này. Phiên đăng nhập được giữ trong profile
              riêng của tool.
            </p>
          </div>
        </Card>

        <Card
          title="Nhận video tải về"
          subtitle="Tự nhập file mới hoặc tải video lên thủ công"
          icon={<FolderSync size={17} />}
          actions={
            <Badge tone={status.data?.watching ? 'green' : 'amber'} dot>
              {status.data?.watching ? 'ĐANG THEO DÕI' : 'TẠM TẮT'}
            </Badge>
          }
        >
          <div className="copilot-watch">
            <Switch
              checked={Boolean(status.data?.watching)}
              onChange={(next) => void toggleWatch(next)}
              label="Tự động nhận video mới"
              hint="Bật: mọi video tải về thư mục bên dưới sẽ được đưa vào kho clip."
              disabled={busy === 'watch'}
            />
            <div className="watch-path">
              <FolderOpen size={14} />
              <code title={status.data?.downloadDir}>{status.data?.downloadDir ?? '—'}</code>
              <button
                className="icon-btn"
                title="Copy đường dẫn"
                onClick={async () => {
                  if (status.data?.downloadDir) {
                    await copyText(status.data.downloadDir);
                    toast.success('Đã copy đường dẫn');
                  }
                }}
              >
                <Copy size={13} />
              </button>
            </div>
            {status.data && !status.data.downloadDirExists && (
              <p className="copilot-hint warn">
                <AlertTriangle size={13} /> Thư mục tải xuống chưa tồn tại. Tạo thư mục hoặc đổi COPILOT_DOWNLOAD_DIR
                trong server/.env.
              </p>
            )}
            <div className="watch-actions">
              <Button size="sm" variant="outline" icon={<Download size={14} />} loading={busy === 'latest'} onClick={importLatest}>
                Nhập video mới nhất
              </Button>
              <Button size="sm" icon={<Upload size={14} />} loading={busy === 'upload'} onClick={() => fileRef.current?.click()}>
                Tải video lên
              </Button>
              <Button size="sm" variant="ghost" icon={<FolderOpen size={14} />} onClick={() => setImportOpen(true)}>
                Nhập theo đường dẫn
              </Button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="video/*"
              className="hidden-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void uploadFile(file);
                event.target.value = '';
              }}
            />
          </div>
        </Card>
      </div>

      <Card
        title="Soạn prompt cho Muse"
        subtitle="Khung prompt ghép từ mô tả của bạn — không phải AI, bạn chỉnh sửa trước khi dán"
        icon={<Wand2 size={17} />}
        actions={
          <Button size="sm" className="btn-gradient" icon={<Wand2 size={14} />} loading={busy === 'compose'} onClick={compose}>
            Soạn prompt
          </Button>
        }
      >
        <div className="composer-form">
          <div className="grid-2">
            <Field label="Chủ đề / chiến dịch" required>
              <input
                className="input"
                placeholder="VD: TVC son kem 20s cho TikTok"
                value={form.topic}
                onChange={(e) => patchForm({ topic: e.target.value })}
              />
            </Field>
            <Field label="Tên sản phẩm">
              <input
                className="input"
                placeholder="VD: Son Kem Velvet Đỏ"
                value={form.productName}
                onChange={(e) => patchForm({ productName: e.target.value })}
              />
            </Field>
          </div>

          <div className="composer-row">
            <Field label="Loại nội dung">
              <Segmented
                options={[
                  { value: 'VIDEO', label: 'Video' },
                  { value: 'PHOTO_SET', label: 'Bộ ảnh' }
                ]}
                value={form.mode}
                onChange={(value) => patchForm({ mode: value as ComposerForm['mode'] })}
                size="sm"
              />
            </Field>
            <Field label="Số cảnh">
              <select
                className="select select-sm"
                value={form.sceneCount}
                onChange={(e) => patchForm({ sceneCount: Number(e.target.value) })}
              >
                {SCENE_COUNTS.map((count) => (
                  <option key={count} value={count}>
                    {count} cảnh
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tỷ lệ">
              <select
                className="select select-sm"
                value={form.aspectRatio}
                onChange={(e) => patchForm({ aspectRatio: e.target.value })}
              >
                {RATIOS.map((ratio) => (
                  <option key={ratio} value={ratio}>
                    {ratio}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Thời lượng">
              <select
                className="select select-sm"
                value={form.duration}
                onChange={(e) => patchForm({ duration: Number(e.target.value) })}
              >
                {DURATIONS.map((duration) => (
                  <option key={duration} value={duration}>
                    {duration} giây
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Phong cách">
              <select className="select select-sm" value={form.style} onChange={(e) => patchForm({ style: e.target.value })}>
                {STYLES.map((style) => (
                  <option key={style} value={style}>
                    {style}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Ghi chú thêm (ánh sáng, bối cảnh, người mẫu...)">
            <input
              className="input"
              placeholder="VD: ánh sáng vàng ấm, hậu cảnh phòng ngủ Hàn Quốc"
              value={form.extraNotes}
              onChange={(e) => patchForm({ extraNotes: e.target.value })}
            />
          </Field>
        </div>

        {promptScenes.length > 0 ? (
          <>
            <Divider label={`Prompt ${promptScenes.length} cảnh · dán lần lượt vào Muse`} />
            {promptResult?.note && <p className="copilot-template-note">{promptResult.note}</p>}
            <div className="prompt-list">
              {promptScenes.map((scene, index) => (
                <div className="prompt-item" key={scene.index}>
                  <div className="prompt-head">
                    <span className="prompt-index">{index + 1}</span>
                    <input
                      className="input input-sm prompt-title"
                      value={scene.title}
                      onChange={(e) => updateScene(index, { title: e.target.value })}
                    />
                    <span className="prompt-duration">{scene.duration}s</span>
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<Copy size={13} />}
                      onClick={async () => {
                        await copyText(scene.prompt);
                        toast.success('Đã copy prompt', `Cảnh ${index + 1}`);
                      }}
                    >
                      Copy
                    </Button>
                    <Button size="xs" variant="outline" icon={<MonitorPlay size={13} />} onClick={() => void copyAndOpen(scene.prompt)}>
                      Copy & mở Muse
                    </Button>
                  </div>
                  <textarea
                    className="textarea prompt-textarea"
                    rows={4}
                    value={scene.prompt}
                    onChange={(e) => updateScene(index, { prompt: e.target.value })}
                  />
                  <textarea
                    className="textarea prompt-desc"
                    rows={2}
                    placeholder="Mô tả tiếng Việt / lời thoại (không bắt buộc)"
                    value={scene.description}
                    onChange={(e) => updateScene(index, { description: e.target.value })}
                  />
                </div>
              ))}
            </div>
            <div className="prompt-footer">
              <Button size="sm" variant="ghost" icon={<Copy size={14} />} onClick={copyAll}>
                Copy tất cả prompt
              </Button>
              <Button size="sm" variant="outline" icon={<Clapperboard size={14} />} onClick={() => void copyAndOpen()}>
                Mở Muse để tạo video
              </Button>
            </div>
          </>
        ) : (
          <EmptyState
            icon={Wand2}
            title="Chưa có prompt nào"
            description="Nhập chủ đề, số cảnh và bấm “Soạn prompt”. Tool ghép khung prompt tiếng Anh để bạn chỉnh sửa và dán vào Muse."
          />
        )}
      </Card>

      <Card
        title="Kho clip đã nhận"
        subtitle={`${items.length} clip · tick để chọn và ghép thành video hoàn chỉnh`}
        icon={<Play size={17} />}
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              icon={selected.size === items.length && items.length > 0 ? <CheckSquare size={14} /> : <Square size={14} />}
              onClick={() =>
                setSelected((prev) => (prev.size === items.length ? new Set() : new Set(items.map((clip) => clip.id))))
              }
              disabled={!items.length}
            >
              {selected.size === items.length && items.length > 0 ? 'Bỏ chọn' : 'Chọn tất cả'}
            </Button>
            <Button
              size="sm"
              className="btn-gradient"
              icon={<Clapperboard size={14} />}
              loading={busy === 'stitch'}
              onClick={stitch}
              disabled={!selected.size}
            >
              Ghép {selected.size || ''} clip
            </Button>
          </>
        }
      >
        {stitchResult && (
          <div className="stitch-result">
            <div className="stitch-result-head">
              <strong>
                <Play size={14} /> Video vừa ghép
              </strong>
              <a className="btn btn-outline btn-sm" href={stitchResult.url} download={stitchResult.fileName}>
                <Download size={14} /> Tải về
              </a>
            </div>
            <video className="stitch-video" src={stitchResult.url} controls preload="metadata" playsInline />
            <div className="stitch-meta">
              {Math.round(stitchResult.durationSeconds)}s · {stitchResult.width ?? '?'}×{stitchResult.height ?? '?'} ·{' '}
              {formatSize(stitchResult.sizeBytes)}
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <EmptyState
            icon={Clapperboard}
            title="Chưa có clip nào"
            description="Mở Muse, tạo video, tải về thư mục Downloads. Tool sẽ tự nhận clip và hiển thị tại đây để xem trước."
            action={
              <Button size="sm" icon={<MonitorPlay size={14} />} loading={busy === 'launch'} onClick={openBrowser}>
                Mở Muse
              </Button>
            }
          />
        ) : (
          <div className="clip-grid">
            {items.map((clip) => {
              const isSelected = selected.has(clip.id);
              return (
                <div key={clip.id} className={`clip-card ${isSelected ? 'clip-selected' : ''}`}>
                  <button
                    className="clip-select"
                    onClick={() => toggleSelect(clip.id)}
                    title={isSelected ? 'Bỏ chọn' : 'Chọn clip'}
                  >
                    {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                  </button>
                  <video className="clip-video" src={clip.url} controls preload="metadata" playsInline />
                  <div className="clip-info">
                    <strong title={clip.title}>{clip.title}</strong>
                    <span>
                      {Math.round(clip.durationSeconds)}s · {clip.width ?? '?'}×{clip.height ?? '?'} · {formatSize(clip.sizeBytes)}
                    </span>
                    <span>
                      {clip.source === 'STITCH' ? 'Video đã ghép' : clip.source === 'UPLOAD' ? 'Tải lên' : 'Tải từ Muse'} ·{' '}
                      {timeAgo(clip.createdAt)}
                    </span>
                  </div>
                  <div className="clip-actions">
                    <a className="btn btn-ghost btn-xs" href={clip.url} download={clip.fileName}>
                      <Download size={12} /> Tải
                    </a>
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<Copy size={12} />}
                      onClick={async () => {
                        await copyText(clip.absoluteUrl);
                        toast.success('Đã copy link video');
                      }}
                    >
                      Link
                    </Button>
                    <Button size="xs" variant="ghost" icon={<X size={12} />} onClick={() => void removeClip(clip)}>
                      Xóa
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {items.length > 0 && (
          <p className="copilot-hint" style={{ marginTop: 12 }}>
            <Info size={13} /> Clip gốc vẫn nằm trong máy bạn. Xóa trong tool chỉ xóa bản sao trong kho media.
          </p>
        )}
      </Card>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Nhập video theo đường dẫn"
        subtitle="Dán đường dẫn tuyệt đối tới tệp video trên máy"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setImportOpen(false)}>
              Hủy
            </Button>
            <Button loading={busy === 'import'} disabled={!importPath.trim()} onClick={importByPath} icon={<FolderOpen size={14} />}>
              Nhập clip
            </Button>
          </>
        }
      >
        <Field label="Đường dẫn tệp video" required>
          <input
            className="input"
            placeholder="C:\\Users\\Windows\\Downloads\\muse-video.mp4"
            value={importPath}
            onChange={(e) => setImportPath(e.target.value)}
          />
        </Field>
        <p className="muted-note" style={{ marginTop: 10 }}>
          Chỉ nhập được tệp nằm trong thư mục tải xuống ở trên. Tệp ở nơi khác hãy dùng nút “Tải video lên”.
          Hỗ trợ MP4, MOV, WEBM, MKV, M4V, AVI; định dạng khác MP4 sẽ được FFmpeg chuyển sang MP4 để xem trong tool.
        </p>
      </Modal>
    </div>
  );
}
