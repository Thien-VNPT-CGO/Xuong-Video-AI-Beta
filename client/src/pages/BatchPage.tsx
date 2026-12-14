import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  CirclePause,
  CirclePlay,
  Clapperboard,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  Film,
  ListVideo,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  XCircle,
  Zap
} from 'lucide-react';
import { api } from '../lib/api';
import {
  copyText,
  formatDateTime,
  formatDurationCell,
  JOB_STATUS,
  timeAgo
} from '../lib/format';
import { useApiData, useTicker } from '../lib/hooks';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import type { BatchJobView, BatchSummary, MuseScriptStatus } from '../types';
import { MuseApiUnavailable } from '../components/MuseApiUnavailable';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  ProgressBar,
  StatCard,
  StatusPill,
  Tabs
} from '../components/ui';

const FILTERS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'QUEUED', label: 'Đang chờ' },
  { id: 'RUNNING', label: 'Đang dựng' },
  { id: 'STITCHING', label: 'Đang ghép' },
  { id: 'COMPLETED', label: 'Hoàn thành' },
  { id: 'FAILED', label: 'Lỗi' },
  { id: 'PAUSED', label: 'Tạm dừng' }
];

export function BatchPage({ onOpenStudio, onOpenCopilot }: { onOpenStudio: () => void; onOpenCopilot: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { lastEvent } = useRealtime();
  const now = useTicker(true);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [retryAllBusy, setRetryAllBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const { data, loading, refresh } = useApiData<{ items: BatchJobView[]; summary: BatchSummary }>(
    '/batch?limit=200',
    { pollMs: 4000, deps: `batch-${version}` }
  );

  const muse = useApiData<MuseScriptStatus>('/scripts/muse-status', { pollMs: 30000 });

  useEffect(() => {
    if (!lastEvent) return;
    const type = lastEvent.type;
    if (type.startsWith('batch:')) {
      setVersion((v) => v + 1);
    }
  }, [lastEvent]);

  const items = data?.items ?? [];
  const summary = data?.summary ?? { total: 0, running: 0, queued: 0, completed: 0, failed: 0, paused: 0 };

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return items.filter((job) => {
      if (filter === 'ALL') return true;
      if (filter === 'RUNNING') return job.status === 'RUNNING' || job.status === 'STITCHING';
      return job.status === filter;
    }).filter((job) => {
      if (!keyword) return true;
      return (
        job.code.toLowerCase().includes(keyword) ||
        job.title.toLowerCase().includes(keyword) ||
        (job.accountLabel ?? '').toLowerCase().includes(keyword)
      );
    });
  }, [items, filter, search]);

  const act = async (job: BatchJobView, action: 'pause' | 'resume' | 'retry' | 'cancel') => {
    setBusy(`${job.id}-${action}`);
    try {
      await api(`/batch/${job.id}/${action}`, { method: 'POST' });
      const labels: Record<string, string> = {
        pause: 'Đã tạm dừng job',
        resume: 'Đã tiếp tục job',
        retry: 'Đã đưa job vào hàng đợi lại',
        cancel: 'Đã hủy job'
      };
      toast.success(labels[action], job.code);
      refresh();
    } catch (error) {
      toast.error('Không thực hiện được', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (job: BatchJobView) => {
    const ok = await confirm({
      title: `Xóa job ${job.code}?`,
      message: 'Job và toàn bộ cảnh đã render sẽ bị xóa khỏi danh sách. Video đã ghép vẫn lưu trên ổ đĩa máy chủ.',
      danger: true,
      confirmLabel: 'Xóa job'
    });
    if (!ok) return;
    setBusy(`${job.id}-delete`);
    try {
      await api(`/batch/${job.id}`, { method: 'DELETE' });
      toast.success('Đã xóa job', job.code);
      refresh();
    } catch (error) {
      toast.error('Không xóa được job', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const retryAllFailed = async () => {
    const failed = items.filter((job) => job.status === 'FAILED');
    if (!failed.length) {
      toast.info('Không có job lỗi', 'Hiện tất cả job đang chạy ổn định.');
      return;
    }
    setRetryAllBusy(true);
    try {
      for (const job of failed) {
        await api(`/batch/${job.id}/retry`, { method: 'POST' });
      }
      toast.success('Đã đưa toàn bộ job lỗi về hàng đợi', `${failed.length} job`);
      refresh();
    } catch (error) {
      toast.error('Không retry được toàn bộ', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setRetryAllBusy(false);
    }
  };

  if (!muse.data && muse.loading) {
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

  if (!muse.data?.configured) {
    return (
      <MuseApiUnavailable
        feature="batch"
        onOpenCopilot={onOpenCopilot}
        onRefresh={muse.refresh}
        checking={muse.loading}
      />
    );
  }

  return (
    <div className="batch-page">
      <PageHeader
        title="Bảng Chạy Hàng Loạt"
        description="Mỗi job được điều phối tới một tài khoản Muse kèm proxy riêng. Video nhiều cảnh sẽ tự ghép bằng FFmpeg."
        eyebrow={<Badge tone="orange" dot>REALTIME STUDIO</Badge>}
        actions={
          <>
            <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={refresh}>
              Làm mới
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<RotateCcw size={14} />}
              loading={retryAllBusy}
              onClick={retryAllFailed}
            >
              Retry job lỗi
            </Button>
            <Button size="sm" icon={<Sparkles size={15} />} onClick={onOpenStudio} className="btn-gradient">
              Tạo kịch bản mới
            </Button>
          </>
        }
      />

      <div className="stat-grid stat-grid-5">
        <StatCard label="Tổng job" value={summary.total} icon={ListVideo} tone="orange" loading={loading && !data} />
        <StatCard
          label="Đang xử lý"
          value={summary.running + summary.queued}
          hint={`${summary.running} đang dựng · ${summary.queued} chờ`}
          icon={Zap}
          tone="blue"
        />
        <StatCard label="Hoàn thành" value={summary.completed} icon={Clapperboard} tone="green" />
        <StatCard label="Lỗi" value={summary.failed} icon={AlertCircle} tone="red" />
        <StatCard label="Tạm dừng" value={summary.paused} icon={CirclePause} tone="amber" />
      </div>

      <Card className="batch-list-card" bodyClassName="batch-list-body">
        <div className="batch-toolbar">
          <Tabs tabs={FILTERS} value={filter} onChange={setFilter} />
          <div className="search-box">
            <Search size={15} />
            <input
              className="search-input"
              placeholder="Tìm theo mã job, tiêu đề, tài khoản..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={ListVideo}
            title={items.length === 0 ? 'Chưa có job nào' : 'Không có job phù hợp'}
            description={
              items.length === 0
                ? 'Vào Xưởng Kịch Bản AI, tạo kịch bản rồi bấm “Đẩy sang bảng & Chạy” để bắt đầu render hàng loạt.'
                : 'Thử đổi bộ lọc hoặc từ khóa tìm kiếm.'
            }
            action={
              <Button size="sm" icon={<Sparkles size={14} />} onClick={onOpenStudio}>
                Mở Xưởng Kịch Bản
              </Button>
            }
          />
        ) : (
          <div className="job-list">
            {filtered.map((job) => {
              const isOpen = Boolean(expanded[job.id]);
              const videoUrl = job.stitchedVideoUrl ?? job.videoUrl;
              const isActive = job.status === 'RUNNING' || job.status === 'STITCHING' || job.status === 'QUEUED';
              const liveProgress =
                job.status === 'RUNNING' && job.startedAt
                  ? Math.min(99, job.progress)
                  : job.progress;

              return (
                <div key={job.id} className={`job-row ${isOpen ? 'job-row-open' : ''}`}>
                  <div className="job-main">
                    <button
                      className="job-expand"
                      onClick={() => setExpanded((prev) => ({ ...prev, [job.id]: !prev[job.id] }))}
                      aria-label={isOpen ? 'Thu gọn' : 'Mở rộng'}
                    >
                      {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </button>

                    <div className="job-thumb">
                      {videoUrl ? (
                        <video src={videoUrl} muted preload="metadata" />
                      ) : (
                        <Film size={20} />
                      )}
                    </div>

                    <div className="job-info">
                      <div className="job-info-top">
                        <span className="job-code">{job.code}</span>
                        <StatusPill status={job.status} map={JOB_STATUS} />
                        {job.autoMerge && <Badge tone="violet">AUTO MERGE</Badge>}
                        {job.mode === 'PHOTO_SET' && <Badge tone="blue">BỘ ẢNH</Badge>}
                      </div>
                      <div className="job-title">{job.title}</div>
                      <div className="job-meta">
                        <span>
                          <Clapperboard size={12} /> {job.completedScenes}/{job.sceneCount} cảnh
                        </span>
                        <span>
                          <Film size={12} /> {job.aspectRatio} · {job.resolution}
                        </span>
                        <span>
                          <Clock3 size={12} /> {job.autoMerge ? `Ghép ${job.duration}s` : `${job.duration}s/cảnh`}
                        </span>
                        {job.accountLabel && <span className="job-account">👤 {job.accountLabel}</span>}
                        {job.proxyLabel && <span className="job-proxy">🌐 {job.proxyLabel}</span>}
                      </div>
                      {job.error && (
                        <div className="job-error">
                          <AlertCircle size={13} /> {job.error.slice(0, 160)}
                          {job.error.length > 160 ? '…' : ''}
                        </div>
                      )}
                    </div>

                    <div className="job-progress">
                      <ProgressBar
                        value={liveProgress}
                        tone={job.status === 'FAILED' ? 'red' : job.status === 'COMPLETED' ? 'green' : 'gradient'}
                        showLabel
                      />
                      <span className="job-time">
                        {isActive ? 'Đang xử lý…' : job.completedAt ? timeAgo(job.completedAt) : timeAgo(job.updatedAt)}
                      </span>
                    </div>

                    <div className="job-actions">
                      {videoUrl && (
                        <>
                          <a className="icon-btn" href={videoUrl} target="_blank" rel="noreferrer" title="Xem video">
                            <Play size={15} />
                          </a>
                          <a className="icon-btn" href={videoUrl} download title="Tải video">
                            <Download size={15} />
                          </a>
                        </>
                      )}
                      {job.status === 'RUNNING' || job.status === 'QUEUED' || job.status === 'STITCHING' ? (
                        <button
                          className="icon-btn"
                          title="Tạm dừng"
                          disabled={busy === `${job.id}-pause`}
                          onClick={() => void act(job, 'pause')}
                        >
                          {busy === `${job.id}-pause` ? <Loader2 size={15} className="spin" /> : <CirclePause size={15} />}
                        </button>
                      ) : null}
                      {job.status === 'PAUSED' && (
                        <button
                          className="icon-btn"
                          title="Tiếp tục"
                          disabled={busy === `${job.id}-resume`}
                          onClick={() => void act(job, 'resume')}
                        >
                          {busy === `${job.id}-resume` ? <Loader2 size={15} className="spin" /> : <CirclePlay size={15} />}
                        </button>
                      )}
                      {job.status === 'FAILED' || job.status === 'CANCELLED' ? (
                        <button
                          className="icon-btn"
                          title="Chạy lại"
                          disabled={busy === `${job.id}-retry`}
                          onClick={() => void act(job, 'retry')}
                        >
                          {busy === `${job.id}-retry` ? <Loader2 size={15} className="spin" /> : <RotateCcw size={15} />}
                        </button>
                      ) : null}
                      {job.status !== 'COMPLETED' && job.status !== 'FAILED' && job.status !== 'CANCELLED' && (
                        <button
                          className="icon-btn"
                          title="Hủy job"
                          disabled={busy === `${job.id}-cancel`}
                          onClick={() => void act(job, 'cancel')}
                        >
                          {busy === `${job.id}-cancel` ? <Loader2 size={15} className="spin" /> : <XCircle size={15} />}
                        </button>
                      )}
                      <button
                        className="icon-btn danger"
                        title="Xóa job"
                        disabled={busy === `${job.id}-delete`}
                        onClick={() => void remove(job)}
                      >
                        {busy === `${job.id}-delete` ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="job-detail">
                      <div className="job-detail-grid">
                        <div>
                          <span className="detail-label">Tài khoản Muse</span>
                          <span className="detail-value">{job.accountLabel ?? 'Chưa gán'}</span>
                        </div>
                        <div>
                          <span className="detail-label">Proxy IP</span>
                          <span className="detail-value">{job.proxyLabel ?? 'Chưa gán'}</span>
                        </div>
                        <div>
                          <span className="detail-label">Bắt đầu</span>
                          <span className="detail-value">{formatDateTime(job.startedAt)}</span>
                        </div>
                        <div>
                          <span className="detail-label">Hoàn thành</span>
                          <span className="detail-value">{formatDateTime(job.completedAt)}</span>
                        </div>
                      </div>

                      <div className="scene-timeline">
                        {job.scenes.map((scene) => (
                          <div key={scene.index} className={`scene-item scene-${scene.status.toLowerCase()}`}>
                            <div className="scene-item-head">
                              <span className="scene-item-index">{String(scene.index + 1).padStart(2, '0')}</span>
                              <span className="scene-item-title">{scene.title}</span>
                              <Badge
                                tone={
                                  scene.status === 'COMPLETED'
                                    ? 'green'
                                    : scene.status === 'FAILED'
                                      ? 'red'
                                      : scene.status === 'RENDERING'
                                        ? 'orange'
                                        : 'gray'
                                }
                                dot
                              >
                                {scene.status === 'COMPLETED'
                                  ? 'Xong'
                                  : scene.status === 'FAILED'
                                    ? 'Lỗi'
                                    : scene.status === 'RENDERING'
                                      ? 'Đang dựng'
                                      : 'Chờ'}
                              </Badge>
                            </div>
                            <p className="scene-item-desc">{scene.description || scene.prompt}</p>
                            <div className="scene-item-meta">
                              <span>{formatDurationCell(scene.duration ?? job.duration)}</span>
                              {scene.videoUrl && (
                                <a href={scene.videoUrl} target="_blank" rel="noreferrer" className="link-inline">
                                  <ExternalLink size={11} /> Xem cảnh
                                </a>
                              )}
                              {scene.error && <span className="scene-error">{scene.error.slice(0, 90)}</span>}
                            </div>
                          </div>
                        ))}
                      </div>

                      {videoUrl && (
                        <div className="job-detail-footer">
                          <span className="detail-label">URL video {job.autoMerge ? 'đã ghép' : ''}</span>
                          <div className="url-copy-row">
                            <code>{videoUrl}</code>
                            <Button
                              size="xs"
                              variant="ghost"
                              icon={<Copy size={12} />}
                              onClick={async () => {
                                await copyText(videoUrl);
                                toast.success('Đã copy URL video');
                              }}
                            >
                              Copy
                            </Button>
                          </div>
                        </div>
                      )}

                      <div className="job-detail-timing">
                        <span>Cập nhật {timeAgo(job.updatedAt)}</span>
                        <span>
                          Giờ máy chủ {new Date(now).toLocaleTimeString('vi-VN')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="batch-footer-note">
        <Badge tone="green" dot>
          MUSE AI
        </Badge>
        <span>
          Video được tạo trực tiếp bởi Muse AI qua tài khoản trong Pool và proxy đã gán. Pipeline tự tải clip về, ghép
          thành video hoàn chỉnh và cập nhật realtime.
        </span>
      </div>
    </div>
  );
}
