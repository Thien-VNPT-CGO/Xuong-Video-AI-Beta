import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  CalendarPlus,
  Check,
  Copy,
  Download,
  Infinity as InfinityIcon,
  KeyRound,
  Loader2,
  Lock,
  MonitorSmartphone,
  QrCode,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Search,
  Settings2,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users,
  Wallet,
  Zap
} from 'lucide-react';
import { apiAdmin } from '../lib/api';
import {
  copyText,
  downloadText,
  formatDateTime,
  formatNumber,
  formatVnd,
  maskKey,
  PLAN_LABEL,
  timeAgo
} from '../lib/format';
import { useApiData } from '../lib/hooks';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { useAuth } from '../context/AuthContext';
import type { AdminStats, LicenseView, PlanId } from '../types';
import { PLANS } from '../types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Spinner,
  StatCard,
  StatusPill,
  Tabs
} from '../components/ui';

const KEY_STATUS: Record<string, { label: string; tone: string }> = {
  UNUSED: { label: 'Chưa dùng', tone: 'gray' },
  ACTIVE: { label: 'Đang hoạt động', tone: 'green' },
  EXPIRED: { label: 'Hết hạn', tone: 'amber' },
  REVOKED: { label: 'Đã thu hồi', tone: 'red' }
};

const STATUS_OPTIONS = [
  { id: '', label: 'Tất cả trạng thái' },
  { id: 'UNUSED', label: 'Chưa dùng' },
  { id: 'ACTIVE', label: 'Đang hoạt động' },
  { id: 'EXPIRED', label: 'Hết hạn' },
  { id: 'REVOKED', label: 'Đã thu hồi' }
];

interface KeysResponse {
  total: number;
  page: number;
  pageSize: number;
  items: LicenseView[];
}

export function AdminPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { adminLabel } = useAuth();
  const [tab, setTab] = useState('keys');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [status, setStatus] = useState('');
  const [planType, setPlanType] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const stats = useApiData<AdminStats>('/license/admin/stats', { admin: true, pollMs: 15000, enabled: true });
  const settings = useApiData<{
    settings: Record<string, string>;
    rotation: Record<string, unknown> | null;
    adminSecret: string;
  }>('/license/admin/settings', { admin: true });

  const query = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (status) params.set('status', status);
    if (planType) params.set('planType', planType);
    if (search.trim()) params.set('search', search.trim());
    return params.toString();
  }, [page, pageSize, status, planType, search]);

  const keys = useApiData<KeysResponse>(`/license/admin/keys?${query}`, { admin: true });

  const [generateOpen, setGenerateOpen] = useState(false);
  const [genPlan, setGenPlan] = useState<PlanId>('LIFETIME');
  const [genQuantity, setGenQuantity] = useState(1);
  const [genNote, setGenNote] = useState('');
  const [generated, setGenerated] = useState<LicenseView[]>([]);
  const [generating, setGenerating] = useState(false);

  const [extendKey, setExtendKey] = useState<LicenseView | null>(null);
  const [extendDays, setExtendDays] = useState(30);
  const [noteKey, setNoteKey] = useState<LicenseView | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const twofa = useApiData<{ enabled: boolean; pending: boolean; recoveryCodesRemaining: number }>(
    '/license/admin/2fa/status',
    { admin: true }
  );
  const [twofaSetup, setTwofaSetup] = useState<{ secret: string; otpauthUrl: string; qrDataUrl: string } | null>(null);
  const [twofaCode, setTwofaCode] = useState('');
  const [twofaBusy, setTwofaBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState('');

  useEffect(() => {
    setPage(1);
  }, [status, planType, search]);

  const totalPages = Math.max(1, Math.ceil((keys.data?.total ?? 0) / pageSize));

  const refresh = () => {
    keys.refresh();
    stats.refresh();
  };

  const startTwoFactor = async () => {
    setTwofaBusy(true);
    try {
      const res = await apiAdmin<{ secret: string; otpauthUrl: string; qrDataUrl: string }>(
        '/license/admin/2fa/setup',
        { method: 'POST' }
      );
      setTwofaCode('');
      setTwofaSetup(res);
    } catch (error) {
      toast.error('Không tạo được mã QR 2FA', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setTwofaBusy(false);
    }
  };

  const enableTwoFactor = async () => {
    if (!/^\d{6}$/.test(twofaCode.trim())) {
      toast.error('Mã 2FA không hợp lệ', 'Nhập đủ 6 chữ số từ ứng dụng Authenticator.');
      return;
    }
    setTwofaBusy(true);
    try {
      const res = await apiAdmin<{ enabled: boolean; recoveryCodes: string[] }>(
        '/license/admin/2fa/enable',
        { method: 'POST', body: { code: twofaCode.trim() } }
      );
      setTwofaSetup(null);
      setTwofaCode('');
      setRecoveryCodes(res.recoveryCodes);
      twofa.refresh();
      toast.success('Đã bật xác thực 2FA', 'Lưu ngay 8 mã khôi phục bên dưới để phòng mất điện thoại.');
    } catch (error) {
      toast.error('Không bật được 2FA', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setTwofaBusy(false);
    }
  };

  const disableTwoFactor = async () => {
    if (!disableCode.trim()) {
      toast.error('Thiếu mã xác thực', 'Nhập mã 2FA hoặc mã khôi phục để tắt 2FA.');
      return;
    }
    setTwofaBusy(true);
    try {
      await apiAdmin('/license/admin/2fa/disable', { method: 'POST', body: { code: disableCode.trim() } });
      setDisableOpen(false);
      setDisableCode('');
      twofa.refresh();
      toast.success('Đã tắt xác thực 2FA', 'Đăng nhập Admin giờ chỉ cần mã quản trị.');
    } catch (error) {
      toast.error('Không tắt được 2FA', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setTwofaBusy(false);
    }
  };

  const generate = async () => {
    setGenerating(true);
    try {
      const res = await apiAdmin<{ items: LicenseView[] }>('/license/admin/keys/generate', {
        method: 'POST',
        body: { planType: genPlan, quantity: genQuantity, note: genNote || undefined }
      });
      setGenerated(res.items);
      setGenerateOpen(false);
      setGenNote('');
      toast.success(
        `Đã tạo ${res.items.length} Key ${PLAN_LABEL[genPlan]}`,
        'Sao chép hoặc tải xuống danh sách bên dưới để giao cho khách.'
      );
      refresh();
    } catch (error) {
      toast.error('Không tạo được Key', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setGenerating(false);
    }
  };

  const doKeyAction = async (key: LicenseView, action: string, fn: () => Promise<unknown>, message: string) => {
    setBusy(`${key.id}-${action}`);
    try {
      await fn();
      toast.success(message, key.keyCode);
      refresh();
    } catch (error) {
      toast.error('Thao tác thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const resetHwid = async (key: LicenseView) => {
    const ok = await confirm({
      title: 'Reset HWID cho Key này?',
      message: `Key ${key.keyCode} sẽ được gỡ khỏi máy "${key.boundHwid ?? '—'}" và có thể kích hoạt trên máy mới. Số lần reset còn lại: ${key.maxResets - key.resetCount}.`,
      confirmLabel: 'Reset HWID'
    });
    if (!ok) return;
    await doKeyAction(key, 'reset', () => apiAdmin(`/license/admin/keys/${key.id}/reset-hwid`, { method: 'POST' }), 'Đã reset HWID');
  };

  const revoke = async (key: LicenseView) => {
    const action = key.status === 'REVOKED' ? 'UNREVOKE' : 'REVOKE';
    const ok = await confirm({
      title: action === 'REVOKE' ? 'Thu hồi Key này?' : 'Mở khóa Key này?',
      message:
        action === 'REVOKE'
          ? 'Khách đang dùng key sẽ bị đăng xuất ở lần heartbeat tiếp theo.'
          : 'Key sẽ hoạt động lại theo hạn sử dụng hiện tại.',
      danger: action === 'REVOKE',
      confirmLabel: action === 'REVOKE' ? 'Thu hồi' : 'Mở khóa'
    });
    if (!ok) return;
    await doKeyAction(
      key,
      'revoke',
      () => apiAdmin(`/license/admin/keys/${key.id}`, { method: 'PATCH', body: { action } }),
      action === 'REVOKE' ? 'Đã thu hồi Key' : 'Đã mở khóa Key'
    );
  };

  const extend = async () => {
    if (!extendKey) return;
    setBusy(`${extendKey.id}-extend`);
    try {
      await apiAdmin(`/license/admin/keys/${extendKey.id}`, {
        method: 'PATCH',
        body: { action: 'EXTEND', days: extendDays }
      });
      toast.success(`Đã gia hạn ${extendDays} ngày`, extendKey.keyCode);
      setExtendKey(null);
      refresh();
    } catch (error) {
      toast.error('Gia hạn thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const saveNote = async () => {
    if (!noteKey) return;
    setBusy(`${noteKey.id}-note`);
    try {
      await apiAdmin(`/license/admin/keys/${noteKey.id}`, {
        method: 'PATCH',
        body: { action: 'NOTE', note: noteDraft }
      });
      toast.success('Đã lưu ghi chú', noteKey.keyCode);
      setNoteKey(null);
      refresh();
    } catch (error) {
      toast.error('Lưu ghi chú thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const removeKey = async (key: LicenseView) => {
    const ok = await confirm({
      title: 'Xóa Key vĩnh viễn?',
      message: `Key ${key.keyCode} sẽ bị xóa khỏi hệ thống. Hành động này không thể hoàn tác.`,
      danger: true,
      confirmLabel: 'Xóa Key'
    });
    if (!ok) return;
    await doKeyAction(key, 'delete', () => apiAdmin(`/license/admin/keys/${key.id}`, { method: 'DELETE' }), 'Đã xóa Key');
  };

  const exportGenerated = () => {
    const content = generated
      .map((k) => `${k.keyCode}\t${PLAN_LABEL[k.planType]}\t${k.priceLabel}\t${k.note ?? ''}`)
      .join('\n');
    downloadText(`keys-mr-thien-${new Date().toISOString().slice(0, 10)}.txt`, `KEY\tGÓI\tGIÁ\tGHI CHÚ\n${content}`);
    toast.success('Đã tải danh sách Key');
  };

  const copyAllGenerated = async () => {
    await copyText(generated.map((k) => k.keyCode).join('\n'));
    toast.success(`Đã copy ${generated.length} Key`);
  };

  const keyRows = keys.data?.items ?? [];

  return (
    <div className="admin-page">
      <PageHeader
        title="Quản Trị Admin"
        description={`Xin chào ${adminLabel ?? 'Admin'} — phát hành Key, quản lý HWID và theo dõi toàn bộ hệ thống xưởng video.`}
        eyebrow={
          <Badge tone="violet" dot>
            ADMIN PANEL
          </Badge>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={() => refresh()}>
              Làm mới
            </Button>
            <Button size="sm" icon={<KeyRound size={15} />} onClick={() => setGenerateOpen(true)} className="btn-gradient">
              Phát hành Key
            </Button>
          </>
        }
      />

      <div className="stat-grid stat-grid-5">
        <StatCard
          label="Tổng Key"
          value={stats.data?.keys ?? 0}
          hint={`${stats.data?.activeKeys ?? 0} đang hoạt động`}
          icon={KeyRound}
          tone="orange"
          loading={stats.loading && !stats.data}
        />
        <StatCard
          label="Doanh thu ước tính"
          value={formatVnd(stats.data?.estimatedRevenueVnd)}
          hint="Tính trên Key đã kích hoạt"
          icon={Wallet}
          tone="green"
        />
        <StatCard label="Tài khoản Muse" value={stats.data?.accounts ?? 0} icon={Users} tone="blue" />
        <StatCard
          label="Job đã render"
          value={stats.data?.completedJobs ?? 0}
          hint={`${stats.data?.jobs ?? 0} tổng job`}
          icon={Zap}
          tone="violet"
        />
        <StatCard
          label="Token AI"
          value={formatNumber(stats.data?.totalTokens ?? 0)}
          hint={`Chi phí ${(stats.data?.totalCostUsd ?? 0).toFixed(4)}$`}
          icon={BadgeCheck}
          tone="amber"
        />
      </div>

      <div className="admin-system-strip">
        <div className="system-item">
          <ShieldCheck size={15} />
          <span>Mã Admin</span>
          <code>{settings.data?.adminSecret ? maskKey(settings.data.adminSecret) : '••••••'}</code>
        </div>
        <div className="system-item">
          <MonitorSmartphone size={15} />
          <span>Gateway Keys</span>
          <b>{stats.data?.gateways ?? 0}</b>
        </div>
        <div className="system-item">
          <Badge tone="green" dot>
            LIVE MODE
          </Badge>
        </div>
      </div>

      <Card bodyClassName="admin-card-body">
        <div className="admin-tabs-row">
          <Tabs
            tabs={[
              { id: 'keys', label: 'Kho License Key', badge: stats.data?.keys ?? 0 },
              { id: 'settings', label: 'Cấu hình hệ thống' }
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>

        {tab === 'keys' && (
          <>
            <div className="admin-filters">
              <select
                className="select select-sm"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <select
                className="select select-sm"
                value={planType}
                onChange={(e) => setPlanType(e.target.value)}
              >
                <option value="">Tất cả gói</option>
                {PLANS.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                  </option>
                ))}
              </select>
              <div className="search-box">
                <Search size={15} />
                <input
                  className="search-input"
                  placeholder="Tìm key code, HWID, ghi chú..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            {keys.loading && !keys.data ? (
              <div className="loading-block">
                <Spinner label="Đang tải danh sách Key..." />
              </div>
            ) : keyRows.length === 0 ? (
              <EmptyState
                icon={KeyRound}
                title="Chưa có Key nào"
                description="Phát hành Key theo từng gói để giao cho khách. Mỗi Key khóa cứng 1 máy qua HWID."
                action={
                  <Button size="sm" icon={<KeyRound size={14} />} onClick={() => setGenerateOpen(true)}>
                    Phát hành Key đầu tiên
                  </Button>
                }
              />
            ) : (
              <>
                <div className="key-table">
                  <div className="key-table-row key-table-head">
                    <span>Key</span>
                    <span>Gói</span>
                    <span>Trạng thái</span>
                    <span>HWID</span>
                    <span>Hạn dùng</span>
                    <span>Reset</span>
                    <span />
                  </div>
                  {keyRows.map((key) => (
                    <div key={key.id} className="key-table-row">
                      <span className="key-cell-code">
                        <code>{key.keyCode}</code>
                        <button
                          className="icon-btn"
                          title="Copy key"
                          onClick={async () => {
                            await copyText(key.keyCode);
                            toast.success('Đã copy Key', key.keyCode);
                          }}
                        >
                          <Copy size={13} />
                        </button>
                      </span>
                      <span>
                        <Badge tone={key.planType === 'LIFETIME' ? 'orange' : 'blue'}>
                          {key.isLifetime ? '∞ ' : ''}
                          {PLAN_LABEL[key.planType]}
                        </Badge>
                        <span className="key-price">{formatVnd(key.priceVnd)}</span>
                      </span>
                      <span>
                        <StatusPill status={key.status} map={KEY_STATUS} />
                      </span>
                      <span className="key-cell-hwid">
                        {key.boundHwid ? <code title={key.boundHwid}>{key.boundHwid.slice(0, 16)}…</code> : <span className="muted">Chưa gán máy</span>}
                      </span>
                      <span className="key-cell-expiry">
                        {key.isLifetime ? (
                          <span className="lifetime-cell">
                            <InfinityIcon size={13} /> Vĩnh viễn
                          </span>
                        ) : (
                          <>
                            <span>{key.expiresAt ? formatDateTime(key.expiresAt) : '—'}</span>
                            <span className="muted">{key.expiresAt ? timeAgo(key.expiresAt) : 'chưa kích hoạt'}</span>
                          </>
                        )}
                      </span>
                      <span className="key-cell-reset">
                        {key.resetCount}/{key.maxResets}
                      </span>
                      <span className="key-cell-actions">
                        <button
                          className="icon-btn"
                          title="Reset HWID"
                          disabled={!key.boundHwid || busy === `${key.id}-reset`}
                          onClick={() => void resetHwid(key)}
                        >
                          {busy === `${key.id}-reset` ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />}
                        </button>
                        <button
                          className="icon-btn"
                          title="Gia hạn"
                          disabled={busy === `${key.id}-extend`}
                          onClick={() => {
                            setExtendKey(key);
                            setExtendDays(30);
                          }}
                        >
                          <CalendarPlus size={14} />
                        </button>
                        <button
                          className={`icon-btn ${key.status === 'REVOKED' ? '' : 'danger'}`}
                          title={key.status === 'REVOKED' ? 'Mở khóa' : 'Thu hồi key'}
                          disabled={busy === `${key.id}-revoke`}
                          onClick={() => void revoke(key)}
                        >
                          {busy === `${key.id}-revoke` ? (
                            <Loader2 size={14} className="spin" />
                          ) : key.status === 'REVOKED' ? (
                            <ShieldCheck size={14} />
                          ) : (
                            <ShieldOff size={14} />
                          )}
                        </button>
                        <button
                          className="icon-btn"
                          title="Ghi chú"
                          onClick={() => {
                            setNoteKey(key);
                            setNoteDraft(key.note ?? '');
                          }}
                        >
                          <Settings2 size={14} />
                        </button>
                        <button className="icon-btn danger" title="Xóa Key" onClick={() => void removeKey(key)}>
                          <Trash2 size={14} />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pagination">
                  <span>
                    Trang {page}/{totalPages} · {formatNumber(keys.data?.total ?? 0)} Key
                  </span>
                  <div className="pagination-actions">
                    <Button size="xs" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                      Trước
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Sau
                    </Button>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {tab === 'settings' && (
          <div className="settings-grid">
            <div className="settings-block">
              <h3>
                <Lock size={16} /> Bảo mật & Key mặc định
              </h3>
              <div className="settings-row">
                <span>Mã Admin (ADMIN_SECRET)</span>
                <code>•••••••• (ẩn để bảo mật)</code>
              </div>
              <div className="settings-row">
                <span>Môi trường</span>
                <Badge tone="green" dot>
                  Chạy thật · Muse AI
                </Badge>
              </div>
              <p className="muted-note">
                <AlertTriangle size={13} /> Thay đổi các giá trị này trong file <code>server/.env</code> rồi khởi động
                lại server.
              </p>
            </div>

            <div className="settings-block">
              <h3>
                <Smartphone size={16} /> Xác thực 2 lớp (2FA)
              </h3>
              <div className="settings-row">
                <span>Trạng thái</span>
                {twofa.data?.enabled ? (
                  <Badge tone="green" dot>
                    Đang bật
                  </Badge>
                ) : (
                  <Badge tone="orange" dot>
                    Chưa bật
                  </Badge>
                )}
                {twofa.data?.enabled && (
                  <span className="muted-note" style={{ margin: 0 }}>
                    Còn {twofa.data.recoveryCodesRemaining}/8 mã khôi phục
                  </span>
                )}
              </div>
              <p className="muted-note">
                <ShieldCheck size={13} /> Khi bật, mỗi lần đăng nhập Admin cần thêm mã 6 số từ Google
                Authenticator / Authy.
              </p>
              <div className="settings-actions">
                {twofa.data?.enabled ? (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<ShieldOff size={14} />}
                    onClick={() => {
                      setDisableCode('');
                      setDisableOpen(true);
                    }}
                  >
                    Tắt 2FA
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<QrCode size={14} />}
                    loading={twofaBusy && !twofaSetup}
                    onClick={startTwoFactor}
                  >
                    Bật 2FA
                  </Button>
                )}
              </div>
            </div>

            <div className="settings-block">
              <h3>
                <Check size={16} /> Ghi chú vận hành
              </h3>
              <ul className="settings-list">
                <li>1 Key = 1 máy (HWID). Reset HWID tối đa 2 lần/năm cho gói VIP.</li>
                <li>Key hết hạn sẽ tự khóa ở lần heartbeat kế tiếp (60 giây).</li>
                <li>Proxy xoay 24/7 và health-check chạy nền, không cần mở trình duyệt.</li>
                <li>Dữ liệu lưu tại SQLite <code>server/prisma/dev.db</code>, video tại <code>server/media</code>.</li>
              </ul>
            </div>
          </div>
        )}
      </Card>

      {/* Modal bật 2FA */}
      <Modal
        open={Boolean(twofaSetup)}
        onClose={() => {
          setTwofaSetup(null);
          setTwofaCode('');
        }}
        title="Bật xác thực 2 lớp"
        subtitle="Quét mã QR bằng Google Authenticator, Authy hoặc Microsoft Authenticator."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setTwofaSetup(null);
                setTwofaCode('');
              }}
            >
              Hủy
            </Button>
            <Button loading={twofaBusy} icon={<ShieldCheck size={15} />} onClick={enableTwoFactor}>
              Xác nhận & Bật 2FA
            </Button>
          </>
        }
      >
        {twofaSetup && (
          <div className="twofa-setup">
            <div className="twofa-qr">
              <img src={twofaSetup.qrDataUrl} alt="Mã QR xác thực 2 lớp" width={220} height={220} />
            </div>
            <div className="twofa-steps">
              <ol>
                <li>Mở ứng dụng Authenticator trên điện thoại.</li>
                <li>Chọn “Thêm tài khoản” → quét mã QR bên cạnh.</li>
                <li>Nhập mã 6 số ứng dụng hiển thị vào ô dưới đây.</li>
              </ol>
              <div className="twofa-secret">
                <span>Khóa nhập tay</span>
                <code>{twofaSetup.secret}</code>
                <Button
                  size="xs"
                  variant="ghost"
                  icon={<Copy size={12} />}
                  onClick={async () => {
                    await copyText(twofaSetup.secret);
                    toast.success('Đã copy khóa 2FA');
                  }}
                >
                  Copy
                </Button>
              </div>
              <Field label="Mã xác thực 6 số" hint="Mã đổi mỗi 30 giây.">
                <input
                  className="input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="123456"
                  autoComplete="one-time-code"
                  value={twofaCode}
                  onChange={(e) => setTwofaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </Field>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal mã khôi phục */}
      <Modal
        open={recoveryCodes.length > 0}
        onClose={() => setRecoveryCodes([])}
        title="Mã khôi phục 2FA"
        subtitle="Chỉ hiển thị một lần. Lưu vào nơi an toàn — mỗi mã dùng được 1 lần nếu mất điện thoại."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRecoveryCodes([])}>
              Tôi đã lưu xong
            </Button>
            <Button
              variant="outline"
              icon={<Copy size={14} />}
              onClick={async () => {
                await copyText(recoveryCodes.join('\n'));
                toast.success('Đã copy mã khôi phục');
              }}
            >
              Copy tất cả
            </Button>
            <Button
              icon={<Download size={14} />}
              onClick={() =>
                downloadText(
                  `mrthien-2fa-recovery-${new Date().toISOString().slice(0, 10)}.txt`,
                  ['Mr. Thiên - Xưởng Video AI · Mã khôi phục 2FA Admin', '', ...recoveryCodes].join('\n')
                )
              }
            >
              Tải file TXT
            </Button>
          </>
        }
      >
        <div className="recovery-grid">
          {recoveryCodes.map((code) => (
            <code key={code}>{code}</code>
          ))}
        </div>
      </Modal>

      {/* Modal tắt 2FA */}
      <Modal
        open={disableOpen}
        onClose={() => {
          setDisableOpen(false);
          setDisableCode('');
        }}
        title="Tắt xác thực 2 lớp"
        subtitle="Nhập mã 2FA hiện tại hoặc một mã khôi phục để xác nhận."
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setDisableOpen(false);
                setDisableCode('');
              }}
            >
              Hủy
            </Button>
            <Button variant="danger" loading={twofaBusy} icon={<ShieldOff size={15} />} onClick={disableTwoFactor}>
              Tắt 2FA
            </Button>
          </>
        }
      >
        <Field label="Mã 2FA hoặc mã khôi phục" hint="Ví dụ: 123456 hoặc ABCD-EFGH.">
          <input
            className="input"
            type="text"
            autoComplete="one-time-code"
            value={disableCode}
            autoFocus
            onChange={(e) => setDisableCode(e.target.value)}
          />
        </Field>
      </Modal>

      {/* Modal phát hành key */}
      <Modal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Phát hành License Key"
        subtitle="Key được tạo theo gói, mỗi key khóa cứng 1 máy khi kích hoạt."
        footer={
          <>
            <Button variant="ghost" onClick={() => setGenerateOpen(false)}>
              Hủy
            </Button>
            <Button loading={generating} onClick={generate} icon={<KeyRound size={15} />}>
              Tạo {genQuantity} Key
            </Button>
          </>
        }
      >
        <div className="plan-picker">
          {PLANS.map((plan) => (
            <button
              key={plan.id}
              className={`plan-pick ${genPlan === plan.id ? 'active' : ''}`}
              onClick={() => setGenPlan(plan.id)}
            >
              <span className="plan-pick-name">{plan.name}</span>
              <span className="plan-pick-price">{plan.priceLabel}</span>
              <span className="plan-pick-meta">{plan.quotaLabel}</span>
            </button>
          ))}
        </div>
        <div className="grid-2" style={{ marginTop: 14 }}>
          <Field label="Số lượng" hint="Tối đa 200 key / lần">
            <input
              className="input"
              type="number"
              min={1}
              max={200}
              value={genQuantity}
              onChange={(e) => setGenQuantity(Math.min(200, Math.max(1, Number(e.target.value))))}
            />
          </Field>
          <Field label="Ghi chú" hint="VD: Lô khách TikTok tháng 12">
            <input className="input" value={genNote} onChange={(e) => setGenNote(e.target.value)} />
          </Field>
        </div>
      </Modal>

      {/* Modal kết quả key đã tạo */}
      <Modal
        open={generated.length > 0}
        onClose={() => setGenerated([])}
        title={`Đã tạo ${generated.length} Key`}
        subtitle="Danh sách hiển thị một lần. Hãy copy hoặc tải xuống ngay."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setGenerated([])}>
              Đóng
            </Button>
            <Button variant="outline" icon={<Copy size={14} />} onClick={copyAllGenerated}>
              Copy tất cả
            </Button>
            <Button icon={<Download size={14} />} onClick={exportGenerated}>
              Tải file TXT
            </Button>
          </>
        }
      >
        <div className="generated-list">
          {generated.map((key) => (
            <div key={key.id} className="generated-row">
              <code>{key.keyCode}</code>
              <Badge tone={key.isLifetime ? 'orange' : 'blue'}>{PLAN_LABEL[key.planType]}</Badge>
              <span>{formatVnd(key.priceVnd)}</span>
              <CopyButtonInline value={key.keyCode} />
            </div>
          ))}
        </div>
      </Modal>

      {/* Modal gia hạn */}
      <Modal
        open={Boolean(extendKey)}
        onClose={() => setExtendKey(null)}
        title="Gia hạn Key"
        subtitle={extendKey?.keyCode}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setExtendKey(null)}>
              Hủy
            </Button>
            <Button loading={busy === `${extendKey?.id}-extend`} onClick={extend} icon={<CalendarPlus size={15} />}>
              Gia hạn
            </Button>
          </>
        }
      >
        <Field label="Số ngày cộng thêm">
          <div className="quick-days">
            {[7, 15, 30, 90, 365].map((days) => (
              <button
                key={days}
                className={`pill ${extendDays === days ? 'active' : ''}`}
                onClick={() => setExtendDays(days)}
              >
                {days} ngày
              </button>
            ))}
          </div>
          <input
            className="input"
            type="number"
            min={1}
            max={3650}
            value={extendDays}
            onChange={(e) => setExtendDays(Math.max(1, Number(e.target.value)))}
          />
        </Field>
        {extendKey && (
          <p className="muted-note" style={{ marginTop: 10 }}>
            Hạn hiện tại: {extendKey.isLifetime ? 'Vĩnh viễn' : formatDateTime(extendKey.expiresAt)}
          </p>
        )}
      </Modal>

      {/* Modal ghi chú */}
      <Modal
        open={Boolean(noteKey)}
        onClose={() => setNoteKey(null)}
        title="Ghi chú Key"
        subtitle={noteKey?.keyCode}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNoteKey(null)}>
              Hủy
            </Button>
            <Button loading={busy === `${noteKey?.id}-note`} onClick={saveNote}>
              Lưu ghi chú
            </Button>
          </>
        }
      >
        <Field label="Nội dung ghi chú">
          <textarea className="textarea" rows={4} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
        </Field>
      </Modal>
    </div>
  );
}

function CopyButtonInline({ value }: { value: string }) {
  const toast = useToast();
  return (
    <button
      className="icon-btn"
      title="Copy key"
      onClick={async () => {
        await copyText(value);
        toast.success('Đã copy Key', value);
      }}
    >
      <Copy size={13} />
    </button>
  );
}
