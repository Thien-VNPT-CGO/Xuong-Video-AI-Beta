import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  Gauge,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Send,
  Server,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  Zap
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import {
  ACCOUNT_STATUS,
  copyText,
  formatDateTime,
  formatCompact,
  formatNumber,
  regionLabel,
  timeAgo
} from '../lib/format';
import { useApiData } from '../lib/hooks';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { useAuth } from '../context/AuthContext';
import type {
  AccountSummary,
  AccountView,
  GatewayKeyView,
  GatewayLog,
  GatewayOverview,
  ProxyView,
  BatchJobView
} from '../types';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  ProgressBar,
  Spinner,
  StatCard,
  StatusPill,
  Switch,
  Tabs
} from '../components/ui';

type TabId = 'accounts' | 'gateway' | 'playground' | 'logs';

const TABS = [
  { id: 'accounts', label: 'Kho tài khoản' },
  { id: 'gateway', label: 'API Gateway' },
  { id: 'playground', label: 'Playground' },
  { id: 'logs', label: 'Nhật ký Gateway' }
];

interface AccountDraft {
  label: string;
  email: string;
  authMode: 'PASSWORD' | 'OTP';
  password: string;
  note: string;
  dailyLimit: number;
}

const EMPTY_DRAFT: AccountDraft = {
  label: '',
  email: '',
  authMode: 'PASSWORD',
  password: '',
  note: '',
  dailyLimit: 100
};

const AUTH_MODE_LABEL: Record<string, string> = {
  PASSWORD: 'Mật khẩu',
  OTP: 'OTP email',
  SESSION: 'Session'
};

interface OtpChallenge {
  ok: boolean;
  email: string;
  expiresAt: string;
  message: string;
}

interface PlaygroundState {
  jobId: string | null;
  job: BatchJobView | null;
  loading: boolean;
  error: string | null;
  raw: string;
}

interface MuseCapabilities {
  loginConfigured: boolean;
  otpConfigured: boolean;
  videoConfigured: boolean;
  scriptConfigured: boolean;
  copilotUrl: string;
}

export function AccountsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { license } = useAuth();
  const [tab, setTab] = useState<TabId>('accounts');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const accounts = useApiData<{ items: AccountView[] }>('/muse/accounts', { pollMs: 6000 });
  const summary = useApiData<AccountSummary>('/muse/accounts/summary', { pollMs: 6000 });
  const capabilities = useApiData<MuseCapabilities>('/muse/capabilities');
  const gatewayOverview = useApiData<GatewayOverview>('/muse/gateway-overview', { pollMs: 8000 });
  const gatewayKeys = useApiData<{ items: GatewayKeyView[] }>('/muse/gateway-keys');
  const gatewayLogs = useApiData<{ items: GatewayLog[] }>('/muse/gateway-logs?limit=80', { pollMs: 8000 });
  const proxies = useApiData<{ items: ProxyView[] }>('/proxies');

  const [addOpen, setAddOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editAccount, setEditAccount] = useState<AccountView | null>(null);
  const [draft, setDraft] = useState<AccountDraft>(EMPTY_DRAFT);
  const [bulkText, setBulkText] = useState('');
  const [bulkLimit, setBulkLimit] = useState(100);
  const [saving, setSaving] = useState(false);

  // Đăng nhập Muse (mật khẩu / OTP)
  const [authAccount, setAuthAccount] = useState<AccountView | null>(null);
  const [authTab, setAuthTab] = useState<'PASSWORD' | 'OTP'>('PASSWORD');
  const [authPassword, setAuthPassword] = useState('');
  const [otpChallenge, setOtpChallenge] = useState<OtpChallenge | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [keyRate, setKeyRate] = useState(120);
  const [createdKey, setCreatedKey] = useState<string | null>(null);

  const [selectedKey, setSelectedKey] = useState('');
  const [playTitle, setPlayTitle] = useState('TVC Son Kem Lì 20s');
  const [playPrompt, setPlayPrompt] = useState(
    'cinematic close-up of a Vietnamese woman applying red velvet lipstick, luxury beauty commercial, warm studio lighting, 9:16'
  );
  const [playScenes, setPlayScenes] = useState(
    'Hook: cinematic close-up revealing the red lipstick tube, warm studio light\nTexture: macro shot of smooth lipstick texture on lips, luxury beauty commercial\nCTA: woman smiling holding lipstick toward camera, orange gradient background'
  );
  const [playDuration, setPlayDuration] = useState(20);
  const [playAspect, setPlayAspect] = useState('9:16');
  const [playResolution, setPlayResolution] = useState('1080p');
  const [playState, setPlayState] = useState<PlaygroundState>({ jobId: null, job: null, loading: false, error: null, raw: '' });
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const items = gatewayKeys.data?.items ?? [];
    if (!selectedKey && items.length) {
      setSelectedKey(items.find((k) => k.isActive)?.key ?? items[0].key);
    }
  }, [gatewayKeys.data, selectedKey]);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const accountItems = accounts.data?.items ?? [];
  const filteredAccounts = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return accountItems;
    return accountItems.filter(
      (acc) =>
        acc.label.toLowerCase().includes(keyword) ||
        acc.email.toLowerCase().includes(keyword) ||
        (acc.proxy?.label ?? '').toLowerCase().includes(keyword) ||
        (acc.proxy?.regionCode ?? '').toLowerCase().includes(keyword)
    );
  }, [accountItems, search]);

  const availableProxies = (proxies.data?.items ?? []).filter((p) => !p.assignedAccountId && (p.status === 'LIVE' || p.status === 'SLOW'));
  const adminProxyCount = (proxies.data?.items ?? []).filter((p) => p.source === 'ADMIN').length;
  const isLifetimePlan = license?.planType === 'LIFETIME';
  const hasAdminAccount = accountItems.some((acc) => acc.source === 'ADMIN');

  const refreshAll = () => {
    accounts.refresh();
    summary.refresh();
    gatewayOverview.refresh();
    gatewayKeys.refresh();
    gatewayLogs.refresh();
    proxies.refresh();
  };

  const doAction = async (id: string, action: string, fn: () => Promise<unknown>, successMessage: string) => {
    setBusy(`${id}-${action}`);
    try {
      await fn();
      toast.success(successMessage);
      refreshAll();
    } catch (error) {
      toast.error('Thao tác thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const openAdd = () => {
    setDraft(EMPTY_DRAFT);
    setAddOpen(true);
  };

  const openAuth = (account: AccountView) => {
    setAuthAccount(account);
    setAuthTab(account.authMode === 'OTP' ? 'OTP' : 'PASSWORD');
    setAuthPassword('');
    setOtpChallenge(null);
    setOtpCode('');
    if (account.authMode === 'OTP' && capabilities.data?.otpConfigured) void requestOtpFor(account);
  };

  const manualLogin = Boolean(capabilities.data && !capabilities.data.loginConfigured);

  const openMuseManualLogin = async () => {
    setAuthBusy(true);
    try {
      await api('/copilot/launch', { method: 'POST', body: {} });
      toast.success(
        'Đã mở Muse trong trình duyệt',
        'Đăng nhập Muse trong cửa sổ Chrome vừa mở, sau đó sang trang Copilot để tạo prompt và tải clip.'
      );
    } catch (error) {
      toast.error('Không mở được trình duyệt Muse', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setAuthBusy(false);
    }
  };

  const goCopilotPage = () => {
    setAuthAccount(null);
    window.location.hash = '#/copilot';
  };

  const authErrorMessage = (error: unknown): string => {
    if (error instanceof ApiError && (error.code === 'MUSE_LOGIN_NOT_CONFIGURED' || error.code === 'MUSE_OTP_NOT_CONFIGURED')) {
      return 'Muse không có API đăng nhập công khai. Dùng nút "Mở Muse để đăng nhập" rồi làm việc qua trang Copilot.';
    }
    return error instanceof Error ? error.message : 'Lỗi không xác định';
  };

  const requestOtpFor = async (account: AccountView) => {
    setAuthBusy(true);
    try {
      const challenge = await api<OtpChallenge>(`/muse/accounts/${account.id}/otp/request`, { method: 'POST' });
      setOtpChallenge(challenge);
      toast.success('Đã gửi mã OTP', challenge.message);
      refreshAll();
    } catch (error) {
      toast.error('Không gửi được OTP', authErrorMessage(error));
    } finally {
      setAuthBusy(false);
    }
  };

  const submitPasswordLogin = async () => {
    if (!authAccount) return;
    setAuthBusy(true);
    try {
      await api(`/muse/accounts/${authAccount.id}/login`, {
        method: 'POST',
        body: { password: authPassword.trim() || undefined }
      });
      toast.success('Đăng nhập Muse thành công', `${authAccount.label} đã sẵn sàng nhận job.`);
      setAuthAccount(null);
      refreshAll();
    } catch (error) {
      toast.error('Đăng nhập thất bại', authErrorMessage(error));
    } finally {
      setAuthBusy(false);
    }
  };

  const submitOtpVerify = async () => {
    if (!authAccount) return;
    if (!/^\d{4,8}$/.test(otpCode.replace(/\s+/g, ''))) {
      toast.warning('Mã OTP chưa đúng', 'Nhập 4–8 chữ số từ email Muse.');
      return;
    }
    setAuthBusy(true);
    try {
      await api(`/muse/accounts/${authAccount.id}/otp/verify`, {
        method: 'POST',
        body: { code: otpCode }
      });
      toast.success('Xác thực OTP thành công', `${authAccount.label} đã online và vào pool.`);
      setAuthAccount(null);
      setOtpChallenge(null);
      refreshAll();
    } catch (error) {
      toast.error('Xác thực OTP thất bại', authErrorMessage(error));
    } finally {
      setAuthBusy(false);
    }
  };

  const logoutAccount = async (account: AccountView) => {
    const ok = await confirm({
      title: `Đăng xuất ${account.label}?`,
      message: 'Phiên Muse sẽ bị xóa. Tài khoản tạm rời pool cho tới khi đăng nhập lại.',
      danger: true,
      confirmLabel: 'Đăng xuất'
    });
    if (!ok) return;
    await doAction(account.id, 'logout', () => api(`/muse/accounts/${account.id}/logout`, { method: 'POST' }), 'Đã đăng xuất Muse');
  };

  const submitAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.email.trim()) {
      toast.warning('Thiếu email', 'Email / ID tài khoản Muse là bắt buộc.');
      return;
    }
    if (draft.authMode === 'PASSWORD' && !draft.password.trim()) {
      toast.warning('Thiếu mật khẩu', 'Nhập mật khẩu Muse hoặc chọn đăng nhập bằng OTP email.');
      return;
    }
    setSaving(true);
    try {
      const created = await api<AccountView>('/muse/accounts', {
        method: 'POST',
        body: {
          label: draft.label,
          email: draft.email,
          authMode: draft.authMode,
          password: draft.authMode === 'PASSWORD' ? draft.password : undefined,
          note: draft.note,
          dailyLimit: draft.dailyLimit
        }
      });
      setAddOpen(false);
      refreshAll();
      if (created.authMode === 'OTP' || created.sessionStatus !== 'ACTIVE') {
        toast.info('Đã thêm tài khoản Muse', 'Cần đăng nhập để tài khoản vào pool và nhận job.');
        openAuth(created);
      } else {
        toast.success('Đã thêm & đăng nhập Muse', `${created.label} đã online và sẵn sàng nhận job.`);
      }
    } catch (error) {
      toast.error('Không thêm được tài khoản', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setSaving(false);
    }
  };

  const submitBulk = async () => {
    if (!bulkText.trim()) {
      toast.warning('Danh sách trống', 'Dán danh sách email hoặc JSON tài khoản Muse.');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ created: number; skipped: number; errors: string[] }>('/muse/accounts/bulk', {
        method: 'POST',
        body: { text: bulkText, dailyLimit: bulkLimit }
      });
      toast.success(
        `Đã nhập ${res.created} tài khoản`,
        res.skipped ? `Bỏ qua ${res.skipped} mục trùng/lỗi.` : 'Tất cả tài khoản đã vào kho.'
      );
      setBulkOpen(false);
      setBulkText('');
      refreshAll();
    } catch (error) {
      toast.error('Nhập hàng loạt thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setSaving(false);
    }
  };

  const submitEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editAccount) return;
    setSaving(true);
    try {
      await api(`/muse/accounts/${editAccount.id}`, {
        method: 'PATCH',
        body: {
          label: draft.label,
          note: draft.note,
          dailyLimit: draft.dailyLimit,
          authMode: draft.authMode,
          password: draft.password.trim() || undefined
        }
      });
      toast.success('Đã cập nhật tài khoản', editAccount.label);
      setEditAccount(null);
      refreshAll();
    } catch (error) {
      toast.error('Cập nhật thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setSaving(false);
    }
  };

  const removeAccount = async (account: AccountView) => {
    const ok = await confirm({
      title: `Xóa tài khoản ${account.label}?`,
      message: 'Tài khoản sẽ bị gỡ khỏi pool. Proxy đang gán sẽ được giải phóng.',
      danger: true,
      confirmLabel: 'Xóa tài khoản'
    });
    if (!ok) return;
    await doAction(account.id, 'delete', () => api(`/muse/accounts/${account.id}`, { method: 'DELETE' }), 'Đã xóa tài khoản');
  };

  const createKey = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await api<GatewayKeyView>('/muse/gateway-keys', {
        method: 'POST',
        body: { name: keyName || `Gateway Key ${new Date().toLocaleDateString('vi-VN')}`, rateLimitPerMinute: keyRate }
      });
      setCreatedKey(res.key);
      setKeyModalOpen(false);
      setKeyName('');
      toast.success('Đã tạo Gateway Key', 'Sao chép key và lưu lại an toàn — key chỉ hiển thị đầy đủ tại đây.');
      refreshAll();
    } catch (error) {
      toast.error('Không tạo được Gateway Key', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setSaving(false);
    }
  };

  const regenerateKey = async (key: GatewayKeyView) => {
    const ok = await confirm({
      title: 'Tạo lại Gateway Key?',
      message: `Key cũ của "${key.name}" sẽ ngừng hoạt động ngay lập tức. Các hệ thống đang dùng key cũ phải cập nhật key mới.`,
      danger: true,
      confirmLabel: 'Tạo key mới'
    });
    if (!ok) return;
    setBusy(`${key.id}-regen`);
    try {
      const res = await api<GatewayKeyView>(`/muse/gateway-keys/${key.id}/regenerate`, { method: 'POST' });
      setCreatedKey(res.key);
      toast.success('Đã tạo Gateway Key mới', res.name);
      refreshAll();
    } catch (error) {
      toast.error('Không tạo lại được key', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const runPlayground = async () => {
    if (!selectedKey) {
      toast.warning('Chưa có Gateway Key', 'Tạo Gateway Key trước khi test Playground.');
      return;
    }
    const scenes = playScenes
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [title, ...rest] = line.split(':');
        if (rest.length) return { title: title.trim(), prompt: rest.join(':').trim() };
        return { title: `Cảnh ${line.slice(0, 16)}`, prompt: line };
      });

    const payload = {
      title: playTitle,
      prompt: playPrompt,
      scenes: scenes.length ? scenes : [{ prompt: playPrompt }],
      duration: playDuration,
      aspectRatio: playAspect,
      resolution: playResolution,
      autoMerge: playDuration >= 20
    };

    setPlayState((prev) => ({ ...prev, loading: true, error: null, raw: '' }));
    try {
      const res = await api<{ ok: boolean; count: number; jobs: Array<{ jobId: string; code: string }> }>(
        '/muse/video/create',
        { method: 'POST', body: payload, token: selectedKey }
      );
      const first = res.jobs[0];
      setPlayState((prev) => ({
        ...prev,
        jobId: first.jobId,
        loading: false,
        raw: JSON.stringify(res, null, 2)
      }));
      toast.success('Gateway đã nhận job', `${res.count} job · mã ${first.code}`);

      if (pollRef.current) clearInterval(pollRef.current);
      let attempts = 0;
      pollRef.current = setInterval(async () => {
        attempts += 1;
        try {
          const jobRes = await api<{ job: BatchJobView }>(`/muse/jobs/${first.jobId}`, { token: selectedKey });
          setPlayState((prev) => ({ ...prev, job: jobRes.job }));
          if (jobRes.job.status === 'COMPLETED' || jobRes.job.status === 'FAILED' || attempts > 60) {
            if (pollRef.current) clearInterval(pollRef.current);
          }
        } catch {
          if (pollRef.current) clearInterval(pollRef.current);
        }
      }, 2000);
    } catch (error) {
      setPlayState((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Lỗi không xác định'
      }));
      toast.error('Playground thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    }
  };

  const summaryData = summary.data;
  const overview = gatewayOverview.data;
  const keys = gatewayKeys.data?.items ?? [];
  const logs = gatewayLogs.data?.items ?? [];

  return (
    <div className="accounts-page">
      <PageHeader
        title="Tài Khoản Muse & API Gateway"
        description="Gộp kho tài khoản Muse thành một API sản xuất duy nhất. Playground gọi đúng endpoint công khai như hệ thống bên ngoài."
        eyebrow={<Badge tone="green" dot>ACCOUNT POOL</Badge>}
        actions={
          <>
            <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={refreshAll}>
              Làm mới
            </Button>
            <Button variant="outline" size="sm" icon={<Layers size={14} />} onClick={() => setBulkOpen(true)}>
              Nhập hàng loạt
            </Button>
            <Button size="sm" icon={<UserPlus size={15} />} onClick={openAdd} className="btn-gradient">
              Thêm tài khoản
            </Button>
          </>
        }
      />

      <div className="stat-grid stat-grid-4">
        <StatCard
          label="Tài khoản online"
          value={`${summaryData?.online ?? 0}/${summaryData?.total ?? 0}`}
          hint={`${summaryData?.inPool ?? 0} trong pool`}
          icon={Users}
          tone="green"
        />
        <StatCard
          label="Đang dựng / Cooldown"
          value={`${summaryData?.busy ?? 0} / ${summaryData?.cooldown ?? 0}`}
          hint={`${summaryData?.error ?? 0} lỗi · ${summaryData?.offline ?? 0} ngoài pool`}
          icon={Activity}
          tone="orange"
        />
        <StatCard
          label="Proxy live"
          value={summaryData?.liveProxies ?? 0}
          hint="Dùng để gán cho tài khoản"
          icon={Wifi}
          tone="blue"
        />
        <StatCard
          label="API Requests"
          value={formatCompact(overview?.totalRequests ?? 0)}
          hint={`${keys.length} Gateway Key`}
          icon={Server}
          tone="violet"
        />
      </div>

      <Card bodyClassName="accounts-card-body">
        <div className="accounts-tabs-row">
          <Tabs
            tabs={TABS.map((t) =>
              t.id === 'accounts'
                ? { ...t, badge: accountItems.length }
                : t.id === 'gateway'
                  ? { ...t, badge: keys.length }
                  : t.id === 'logs'
                    ? { ...t, badge: logs.length }
                    : t
            )}
            value={tab}
            onChange={(id) => setTab(id as TabId)}
          />
          {tab === 'accounts' && (
            <div className="search-box">
              <Search size={15} />
              <input
                className="search-input"
                placeholder="Tìm tài khoản, email, proxy..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
        </div>

        {tab === 'accounts' && (
          <>
            {license && (
              <div className="account-policy-bar">
                <ShieldCheck size={15} />
                <span>
                  {isLifetimePlan ? (
                    <>
                      Gói <b>Vĩnh Viễn</b>: tài khoản Muse và proxy do <b>Admin quản lý & bảo hành vĩnh viễn</b>. Bạn chỉ
                      cần đăng nhập Muse để dùng; tài khoản Admin cấp không thể sửa hoặc xóa. Nếu chưa có thông tin
                      đăng nhập, liên hệ Admin để được hỗ trợ.
                    </>
                  ) : (
                    <>
                      Gói <b>{license.planShortName}</b>: Admin đã cấp <b>{adminProxyCount}</b> proxy cho gói của bạn. Hãy
                      tự thêm tài khoản Muse, sau đó gắn proxy Admin vào từng tài khoản bằng nút “Đổi proxy”.
                    </>
                  )}
                </span>
              </div>
            )}
            {accounts.loading && !accounts.data ? (
              <div className="loading-block">
                <Spinner label="Đang tải kho tài khoản..." />
              </div>
            ) : filteredAccounts.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Chưa có tài khoản Muse"
                description="Thêm tài khoản Muse bằng email + mật khẩu hoặc OTP email để hệ thống tự phân bổ proxy và điều phối render."
                action={
                  <div className="inline-actions">
                    <Button size="sm" icon={<UserPlus size={14} />} onClick={openAdd}>
                      Thêm tài khoản
                    </Button>
                    <Button size="sm" variant="outline" icon={<Layers size={14} />} onClick={() => setBulkOpen(true)}>
                      Nhập hàng loạt
                    </Button>
                  </div>
                }
              />
            ) : (
              <div className="account-grid">
                {filteredAccounts.map((account) => {
                  const proxy = account.proxy;
                  const status = ACCOUNT_STATUS[account.status] ?? { label: account.status, tone: 'gray' };
                  const usage = Math.min(100, Math.round((account.jobsCompletedToday / Math.max(1, account.dailyLimit)) * 100));
                  return (
                    <article key={account.id} className={`account-card ${account.inPool ? '' : 'account-card-off'}`}>
                      <div className="account-card-head">
                        <div className="account-identity">
                          <div className={`account-avatar ${account.status === 'ONLINE' ? 'on' : ''}`}>
                            {account.label.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="account-label-row">
                              <span className="account-label">{account.label}</span>
                              {account.source === 'ADMIN' && <Badge tone="orange">Admin</Badge>}
                              <StatusPill status={account.status} map={ACCOUNT_STATUS} />
                            </div>
                            <span className="account-email">{account.email}</span>
                          </div>
                        </div>
                        <Switch
                          checked={account.inPool}
                          onChange={(next) =>
                            void doAction(
                              account.id,
                              'pool',
                              () => api(`/muse/accounts/${account.id}/toggle-pool`, { method: 'POST', body: { inPool: next } }),
                              next ? 'Đã đưa vào pool' : 'Đã tạm gỡ khỏi pool'
                            )
                          }
                        />
                      </div>

                      <div className="account-auth-row">
                        <span className={`auth-chip auth-${account.authMode.toLowerCase()}`}>
                          {account.authMode === 'OTP' ? (
                            <Mail size={11} />
                          ) : account.authMode === 'PASSWORD' ? (
                            <Lock size={11} />
                          ) : (
                            <KeyRound size={11} />
                          )}
                          {AUTH_MODE_LABEL[account.authMode] ?? account.authMode}
                        </span>
                        <span className={`session-state ${account.sessionStatus.toLowerCase()}`}>
                          <span className="session-dot" />
                          {account.sessionStatus === 'ACTIVE'
                            ? 'Phiên hoạt động'
                            : account.sessionStatus === 'EXPIRED'
                              ? 'Phiên hết hạn'
                              : 'Chưa đăng nhập'}
                        </span>
                        {account.lastLoginAt && <span className="auth-last-login">{timeAgo(account.lastLoginAt)}</span>}
                      </div>

                      <div className="account-proxy-box">
                        {proxy ? (
                          <>
                            <div className="proxy-line">
                              <span className="proxy-dot" data-status={proxy.status} />
                              <span className="proxy-label">{proxy.label ?? `${proxy.host}:${proxy.port}`}</span>
                              <Badge tone={proxy.status === 'LIVE' ? 'green' : proxy.status === 'SLOW' ? 'amber' : 'red'}>
                                {proxy.status}
                              </Badge>
                            </div>
                            <div className="proxy-sub">
                              <span>{regionLabel(proxy.regionCode)}</span>
                              <span>{proxy.pingMs !== null ? `${proxy.pingMs}ms` : '—'}</span>
                              {proxy.exitIp && <code>{proxy.exitIp}</code>}
                            </div>
                          </>
                        ) : (
                          <div className="proxy-line proxy-empty">
                            <WifiOff size={14} /> Chưa gán proxy — cần proxy để vào pool an toàn.
                          </div>
                        )}
                      </div>

                      <div className="account-metrics">
                        <div>
                          <span className="metric-label">Hôm nay</span>
                          <span className="metric-value">
                            {account.jobsCompletedToday}/{account.dailyLimit}
                          </span>
                        </div>
                        <div>
                          <span className="metric-label">Tổng job</span>
                          <span className="metric-value">{formatNumber(account.jobsCompletedTotal)}</span>
                        </div>
                        <div>
                          <span className="metric-label">Tỉ lệ thành công</span>
                          <span className="metric-value">{account.successRate.toFixed(1)}%</span>
                        </div>
                      </div>

                      <div className="account-usage">
                        <ProgressBar value={usage} tone={usage > 85 ? 'amber' : 'gradient'} height={5} />
                      </div>

                      {account.lastError && (
                        <div className="account-error">
                          <AlertCircle size={12} /> {account.lastError.slice(0, 100)}
                        </div>
                      )}

                      <div className="account-card-foot">
                        <span className="account-activity">
                          {account.lastActiveAt ? `Hoạt động ${timeAgo(account.lastActiveAt)}` : 'Chưa hoạt động'}
                        </span>
                        <div className="account-actions">
                          <button className="icon-btn" title="Đăng nhập Muse" onClick={() => openAuth(account)}>
                            <LogIn size={14} />
                          </button>
                          {account.sessionStatus === 'ACTIVE' && (
                            <button
                              className="icon-btn"
                              title="Đăng xuất Muse"
                              disabled={busy === `${account.id}-logout`}
                              onClick={() => void logoutAccount(account)}
                            >
                              {busy === `${account.id}-logout` ? <Loader2 size={14} className="spin" /> : <LogOut size={14} />}
                            </button>
                          )}
                          <button
                            className="icon-btn"
                            title="Kiểm tra tài khoản"
                            disabled={busy === `${account.id}-check`}
                            onClick={() =>
                              void doAction(
                                account.id,
                                'check',
                                () => api(`/muse/accounts/${account.id}/check`, { method: 'POST' }),
                                `Đã kiểm tra ${account.label}`
                              )
                            }
                          >
                            {busy === `${account.id}-check` ? <Loader2 size={14} className="spin" /> : <Gauge size={14} />}
                          </button>
                          <button
                            className="icon-btn"
                            title="Đổi proxy"
                            disabled={busy === `${account.id}-rotate`}
                            onClick={() =>
                              void doAction(
                                account.id,
                                'rotate',
                                () => api(`/muse/accounts/${account.id}/rotate-proxy`, { method: 'POST' }),
                                `Đã đổi proxy cho ${account.label}`
                              )
                            }
                          >
                            {busy === `${account.id}-rotate` ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />}
                          </button>
                          {account.source !== 'ADMIN' && (
                            <>
                              <button
                                className="icon-btn"
                                title="Sửa tài khoản"
                                onClick={() => {
                                  setEditAccount(account);
                                  setDraft({
                                    label: account.label,
                                    email: account.email,
                                    authMode: account.authMode === 'OTP' ? 'OTP' : 'PASSWORD',
                                    password: '',
                                    note: account.note ?? '',
                                    dailyLimit: account.dailyLimit
                                  });
                                }}
                              >
                                <ShieldCheck size={14} />
                              </button>
                              <button
                                className="icon-btn danger"
                                title="Xóa tài khoản"
                                onClick={() => void removeAccount(account)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {availableProxies.length > 0 && (
              <div className="account-hint-bar">
                <Wifi size={14} />
                <span>
                  Có <b>{availableProxies.length}</b> proxy sẵn sàng. Gán proxy trong trang Proxy hoặc bấm “Đổi proxy” trên
                  tài khoản.
                </span>
              </div>
            )}
          </>
        )}

        {tab === 'gateway' && (
          <div className="gateway-panel">
            <div className="gateway-top">
              <div className="gateway-info-card">
                <div className="gateway-info-head">
                  <Server size={18} />
                  <div>
                    <strong>API Gateway nội bộ</strong>
                    <span>Gộp toàn bộ tài khoản Muse thành một endpoint sản xuất</span>
                  </div>
                </div>
                <div className="endpoint-list">
                  <div className="endpoint-row">
                    <Badge tone="orange">POST</Badge>
                    <code>/api/v1/muse/video/create</code>
                    <span>Tạo 1 hoặc nhiều video</span>
                  </div>
                  <div className="endpoint-row">
                    <Badge tone="orange">POST</Badge>
                    <code>/api/v1/muse/video/batch</code>
                    <span>Chạy batch đa luồng</span>
                  </div>
                  <div className="endpoint-row">
                    <Badge tone="green">GET</Badge>
                    <code>/api/v1/muse/jobs/:jobId</code>
                    <span>Theo dõi tiến độ job</span>
                  </div>
                  <div className="endpoint-row">
                    <Badge tone="green">GET</Badge>
                    <code>/api/v1/muse/accounts/status</code>
                    <span>Trạng thái kho tài khoản & proxy</span>
                  </div>
                </div>
                <div className="gateway-config">
                  <div>
                    <span className="detail-label">Chiến lược cân bằng</span>
                    <span className="detail-value">{overview?.strategy ?? 'ROUND_ROBIN'}</span>
                  </div>
                  <div>
                    <span className="detail-label">Song song</span>
                    <span className="detail-value">{overview?.concurrency ?? '—'} job</span>
                  </div>
                  <div>
                    <span className="detail-label">Auto retry</span>
                    <span className="detail-value">{overview?.autoRetry ? 'Bật' : 'Tắt'}</span>
                  </div>
                  <div>
                    <span className="detail-label">Tổng request</span>
                    <span className="detail-value">{formatNumber(overview?.totalRequests ?? 0)}</span>
                  </div>
                </div>
              </div>

              <div className="gateway-keys-card">
                <div className="gateway-keys-head">
                  <div>
                    <strong>Gateway Keys</strong>
                    <span>Xác thực bằng header Authorization: Bearer</span>
                  </div>
                  <Button size="sm" icon={<Plus size={14} />} onClick={() => setKeyModalOpen(true)}>
                    Tạo key
                  </Button>
                </div>

                {keys.length === 0 ? (
                  <EmptyState
                    icon={KeyRound}
                    title="Chưa có Gateway Key"
                    description="Tạo key để hệ thống ngoài gọi API tạo video hàng loạt."
                    action={
                      <Button size="sm" icon={<Plus size={14} />} onClick={() => setKeyModalOpen(true)}>
                        Tạo Gateway Key đầu tiên
                      </Button>
                    }
                  />
                ) : (
                  <div className="key-list">
                    {keys.map((key) => (
                      <div key={key.id} className={`key-row ${key.isActive ? '' : 'key-row-off'}`}>
                        <div className="key-row-main">
                          <div className="key-row-title">
                            <span>{key.name}</span>
                            <Badge tone={key.isActive ? 'green' : 'gray'} dot>
                              {key.isActive ? 'Hoạt động' : 'Đã khóa'}
                            </Badge>
                          </div>
                          <div className="key-row-value">
                            <code>{key.key}</code>
                            <CopyButton value={key.key} label="" size="xs" variant="ghost" />
                          </div>
                          <div className="key-row-meta">
                            <span>{formatNumber(key.totalRequests)} request</span>
                            <span>· {key.rateLimitPerMinute}/phút</span>
                            <span>· {formatDateTime(key.createdAt)}</span>
                          </div>
                        </div>
                        <div className="key-row-actions">
                          <Switch
                            checked={key.isActive}
                            onChange={(next) =>
                              void doAction(
                                key.id,
                                'toggle',
                                () => api(`/muse/gateway-keys/${key.id}`, { method: 'PATCH', body: { isActive: next } }),
                                next ? 'Đã bật Gateway Key' : 'Đã khóa Gateway Key'
                              )
                            }
                          />
                          <button
                            className="icon-btn"
                            title="Tạo lại key"
                            disabled={busy === `${key.id}-regen`}
                            onClick={() => void regenerateKey(key)}
                          >
                            {busy === `${key.id}-regen` ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />}
                          </button>
                          <button
                            className="icon-btn danger"
                            title="Xóa key"
                            onClick={async () => {
                              const ok = await confirm({
                                title: `Xóa Gateway Key "${key.name}"?`,
                                message: 'Hệ thống dùng key này sẽ mất quyền gọi API ngay lập tức.',
                                danger: true,
                                confirmLabel: 'Xóa key'
                              });
                              if (!ok) return;
                              await doAction(
                                key.id,
                                'delete',
                                () => api(`/muse/gateway-keys/${key.id}`, { method: 'DELETE' }),
                                'Đã xóa Gateway Key'
                              );
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {createdKey && (
              <div className="created-key-banner">
                <CheckCircle2 size={18} />
                <div>
                  <strong>Key mới đã tạo — lưu lại ngay</strong>
                  <code>{createdKey}</code>
                </div>
                <CopyButton value={createdKey} label="Copy key" size="sm" variant="secondary" />
                <button className="icon-btn" onClick={() => setCreatedKey(null)} title="Đóng">
                  <Trash2 size={14} />
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'playground' && (
          <div className="playground-grid">
            <div className="playground-form">
              <Field label="Gateway Key" hint="Key được gửi qua header Authorization của request thật">
                <select className="select" value={selectedKey} onChange={(e) => setSelectedKey(e.target.value)}>
                  {keys.length === 0 && <option value="">Chưa có Gateway Key</option>}
                  {keys.map((key) => (
                    <option key={key.id} value={key.key}>
                      {key.name} · {key.keyPrefix}…
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tiêu đề job">
                <input className="input" value={playTitle} onChange={(e) => setPlayTitle(e.target.value)} />
              </Field>
              <Field label="Prompt chính (English)">
                <textarea className="textarea" rows={3} value={playPrompt} onChange={(e) => setPlayPrompt(e.target.value)} />
              </Field>
              <Field label="Danh sách cảnh" hint="Mỗi dòng: Tiêu đề: prompt. Nhiều dòng = nhiều cảnh.">
                <textarea className="textarea" rows={4} value={playScenes} onChange={(e) => setPlayScenes(e.target.value)} />
              </Field>
              <div className="grid-3">
                <Field label="Thời lượng (s)">
                  <input
                    className="input"
                    type="number"
                    min={3}
                    max={60}
                    value={playDuration}
                    onChange={(e) => setPlayDuration(Number(e.target.value))}
                  />
                </Field>
                <Field label="Tỷ lệ">
                  <select className="select" value={playAspect} onChange={(e) => setPlayAspect(e.target.value)}>
                    {['9:16', '16:9', '4:3', '3:4', '1:1'].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Độ phân giải">
                  <select className="select" value={playResolution} onChange={(e) => setPlayResolution(e.target.value)}>
                    {['1080p', '1440p', '4K Ultra'].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Button
                full
                loading={playState.loading}
                icon={<Send size={16} />}
                onClick={runPlayground}
                className="btn-gradient"
              >
                Gửi request tới Gateway
              </Button>
              {playState.error && <div className="form-error">{playState.error}</div>}
              {playDuration >= 20 && (
                <p className="muted-note">
                  <Zap size={12} /> Thời lượng ≥ 20s sẽ bật auto merge: render từng cảnh rồi ghép bằng FFmpeg.
                </p>
              )}
            </div>

            <div className="playground-result">
              {!playState.jobId && !playState.raw ? (
                <EmptyState
                  icon={Rocket}
                  title="Kết quả request"
                  description="Bấm “Gửi request tới Gateway” để xem response công khai, mã job và tiến độ render realtime."
                />
              ) : (
                <>
                  <div className="playground-status">
                    <div>
                      <span className="detail-label">Job ID</span>
                      <code>{playState.jobId}</code>
                    </div>
                    {playState.job && (
                      <>
                        <StatusPill status={playState.job.status} map={{
                          QUEUED: { label: 'Đang chờ', tone: 'gray' },
                          RUNNING: { label: 'Đang dựng', tone: 'orange' },
                          STITCHING: { label: 'Đang ghép', tone: 'blue' },
                          COMPLETED: { label: 'Hoàn thành', tone: 'green' },
                          FAILED: { label: 'Lỗi', tone: 'red' },
                          PAUSED: { label: 'Tạm dừng', tone: 'amber' },
                          CANCELLED: { label: 'Đã hủy', tone: 'gray' }
                        }} />
                        <span className="detail-value">{playState.job.code}</span>
                      </>
                    )}
                  </div>

                  {playState.job && (
                    <>
                      <ProgressBar value={playState.job.progress} tone="gradient" showLabel />
                      <div className="playground-meta">
                        <span>{playState.job.completedScenes}/{playState.job.sceneCount} cảnh</span>
                        <span>· {playState.job.aspectRatio}</span>
                        <span>· {playState.job.resolution}</span>
                        <span>· {playState.job.accountLabel ?? 'chưa gán tài khoản'}</span>
                      </div>
                      {playState.job.absoluteVideoUrl && (
                        <video className="playground-video" src={playState.job.absoluteVideoUrl} controls />
                      )}
                      {playState.job.error && <div className="form-error">{playState.job.error.slice(0, 300)}</div>}
                    </>
                  )}

                  <div className="raw-response">
                    <div className="raw-response-head">
                      <span>Response JSON</span>
                      <CopyButton value={playState.raw} label="" size="xs" variant="ghost" />
                    </div>
                    <pre>{playState.raw}</pre>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'logs' && (
          <div className="logs-panel">
            {logs.length === 0 ? (
              <EmptyState
                icon={Database}
                title="Chưa có request nào"
                description="Mọi request qua API Gateway sẽ được ghi lại tại đây kèm thời gian phản hồi và mã trạng thái."
              />
            ) : (
              <div className="log-table">
                <div className="log-row log-head">
                  <span>Thời gian</span>
                  <span>Endpoint</span>
                  <span>Trạng thái</span>
                  <span>Độ trễ</span>
                  <span>Tóm tắt</span>
                </div>
                {logs.map((log) => (
                  <div key={log.id} className="log-row">
                    <span className="log-time">{formatDateTime(log.createdAt)}</span>
                    <span className="log-endpoint">
                      <Badge tone={log.method === 'POST' ? 'orange' : 'green'}>{log.method}</Badge>
                      <code>{log.endpoint.replace('/api/v1/muse', '')}</code>
                    </span>
                    <span>
                      <Badge tone={log.statusCode < 400 ? 'green' : 'red'}>{log.statusCode}</Badge>
                    </span>
                    <span className="log-latency">{log.latencyMs}ms</span>
                    <span className="log-summary">{log.summary ?? '—'}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="logs-foot">
              <span>
                <Activity size={13} /> {logs.length} request gần nhất · IP nguồn được lưu phía máy chủ
              </span>
              <Button size="xs" variant="ghost" icon={<RefreshCw size={12} />} onClick={() => gatewayLogs.refresh()}>
                Làm mới
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Modal thêm tài khoản */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Thêm tài khoản Muse"
        subtitle="Đăng nhập bằng mật khẩu hoặc OTP email. Tài khoản được gán proxy và vào pool ngay sau khi xác thực."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Hủy
            </Button>
            <Button loading={saving} onClick={submitAdd} icon={<UserPlus size={15} />}>
              Thêm vào pool
            </Button>
          </>
        }
      >
        <form onSubmit={submitAdd} className="form-stack">
          <div className="grid-2">
            <Field label="Tên hiển thị" hint="Bỏ trống sẽ lấy theo email">
              <input
                className="input"
                placeholder="Muse · Beauty Channel"
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
            </Field>
            <Field label="Email / ID tài khoản" required>
              <input
                className="input"
                placeholder="muse.account@gmail.com"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Cách đăng nhập" hint="Muse hỗ trợ đăng nhập bằng mật khẩu hoặc OTP gửi về email">
            <div className="auth-mode-grid">
              <button
                type="button"
                className={`auth-mode-option ${draft.authMode === 'PASSWORD' ? 'active' : ''}`}
                onClick={() => setDraft({ ...draft, authMode: 'PASSWORD' })}
              >
                <Lock size={16} />
                <span>
                  <strong>Email + mật khẩu</strong>
                  <small>Đăng nhập trực tiếp, tự động lấy session Muse.</small>
                </span>
              </button>
              <button
                type="button"
                className={`auth-mode-option ${draft.authMode === 'OTP' ? 'active' : ''}`}
                onClick={() => setDraft({ ...draft, authMode: 'OTP' })}
              >
                <Mail size={16} />
                <span>
                  <strong>OTP qua email</strong>
                  <small>Muse gửi mã về mail, nhập mã để vào pool.</small>
                </span>
              </button>
            </div>
          </Field>
          {draft.authMode === 'PASSWORD' ? (
            <Field label="Mật khẩu Muse" required hint="Được mã hóa AES-256-GCM khi lưu">
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={draft.password}
                onChange={(e) => setDraft({ ...draft, password: e.target.value })}
              />
            </Field>
          ) : (
            <div className="auth-note">
              <Mail size={14} />
              <span>
                Thêm tài khoản xong hệ thống sẽ gửi mã OTP thật tới email Muse và mở hộp thoại xác thực ngay. Mã OTP
                không hiển thị trong ứng dụng.
              </span>
            </div>
          )}
          <div className="grid-2">
            <Field label="Giới hạn job/ngày">
              <input
                className="input"
                type="number"
                min={1}
                max={1000}
                value={draft.dailyLimit}
                onChange={(e) => setDraft({ ...draft, dailyLimit: Number(e.target.value) })}
              />
            </Field>
            <Field label="Ghi chú">
              <input
                className="input"
                placeholder="VD: tài khoản chuyên beauty"
                value={draft.note}
                onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Modal nhập hàng loạt */}
      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Nhập tài khoản hàng loạt"
        subtitle="Mỗi dòng một tài khoản, hoặc dán JSON array."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setBulkOpen(false)}>
              Hủy
            </Button>
            <Button loading={saving} onClick={submitBulk} icon={<Layers size={15} />}>
              Nhập danh sách
            </Button>
          </>
        }
      >
        <div className="bulk-help">
          <strong>Định dạng hỗ trợ</strong>
          <code>email | mật khẩu | ghi chú</code>
          <code>email | OTP</code>
          <code>email:mật-khẩu</code>
          <code>[{'{'}"email":"...","password":"..."{'}'}]</code>
        </div>
        <Field label="Danh sách tài khoản" required>
          <textarea
            className="textarea mono-textarea"
            rows={10}
            placeholder={`muse1@gmail.com | matkhau1 | Kênh beauty\nmuse2@gmail.com | matkhau2\nmuse3@gmail.com | OTP\nmuse4@gmail.com:matkhau4`}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
          />
        </Field>
        <Field label="Giới hạn job/ngày mặc định">
          <input
            className="input"
            type="number"
            min={1}
            max={1000}
            value={bulkLimit}
            onChange={(e) => setBulkLimit(Number(e.target.value))}
          />
        </Field>
      </Modal>

      {/* Modal đăng nhập Muse */}
      <Modal
        open={Boolean(authAccount)}
        onClose={() => setAuthAccount(null)}
        title={`Đăng nhập ${authAccount?.label ?? 'Muse'}`}
        subtitle={
          manualLogin
            ? 'Muse AI · đăng nhập thủ công trong trình duyệt Copilot'
            : 'Muse AI · phiên đăng nhập được mã hóa AES-256-GCM và dùng cho mọi job'
        }
        size="sm"
        footer={
          <>
            {authAccount?.sessionStatus === 'ACTIVE' && (
              <Button
                variant="ghost"
                icon={<LogOut size={15} />}
                onClick={() => {
                  const account = authAccount;
                  setAuthAccount(null);
                  if (account) void logoutAccount(account);
                }}
              >
                Đăng xuất
              </Button>
            )}
            <Button variant="ghost" onClick={() => setAuthAccount(null)}>
              Đóng
            </Button>
            {!manualLogin &&
              (authTab === 'PASSWORD' ? (
                <Button loading={authBusy} onClick={() => void submitPasswordLogin()} icon={<LogIn size={15} />}>
                  Đăng nhập
                </Button>
              ) : (
                <Button
                  loading={authBusy}
                  disabled={!otpChallenge}
                  onClick={() => void submitOtpVerify()}
                  icon={<ShieldCheck size={15} />}
                >
                  Xác thực OTP
                </Button>
              ))}
          </>
        }
      >
        {authAccount && (
          <div className="form-stack">
            <div className="auth-account-box">
              <div className="account-avatar on">{authAccount.label.slice(0, 2).toUpperCase()}</div>
              <div>
                <strong>{authAccount.label}</strong>
                <span>{authAccount.email}</span>
                <small>
                  {authAccount.proxy
                    ? `Proxy ${authAccount.proxy.label ?? `${authAccount.proxy.host}:${authAccount.proxy.port}`} · ${regionLabel(authAccount.proxy.regionCode)}`
                    : 'Chưa gán proxy — vẫn có thể đăng nhập, nên gán proxy trước khi chạy job.'}
                </small>
              </div>
            </div>

            {manualLogin ? (
              <div className="muse-manual-panel">
                <div className="muse-manual-head">
                  <Globe size={18} />
                  <div>
                    <strong>Muse không có API đăng nhập công khai</strong>
                    <p>
                      Muse không cung cấp endpoint đăng nhập cho bên thứ ba, nên tool không thể gửi email/mật khẩu
                      thay bạn. Cách chuẩn là đăng nhập Muse trực tiếp trong cửa sổ trình duyệt hiển thị, sau đó làm
                      việc bằng trang <b>Muse Copilot</b>.
                    </p>
                  </div>
                </div>
                <ol className="muse-manual-steps">
                  <li>Bấm <b>Mở Muse để đăng nhập</b> — cửa sổ Chrome/Edge mở trên máy chạy tool.</li>
                  <li>Tự đăng nhập Muse trong cửa sổ đó (email/mật khẩu hoặc OTP).</li>
                  <li>Sang trang <b>Copilot</b> để tạo prompt, gửi cho Muse, tải clip về và ghép video.</li>
                </ol>
                {authAccount.source === 'ADMIN' && (
                  <div className="auth-note">
                    <ShieldCheck size={14} />
                    <span>
                      Tài khoản này do <b>Admin cấp</b> và mật khẩu được ẩn. Nếu chưa có thông tin đăng nhập Muse,
                      liên hệ Admin (<b>Zalo 0941 615 312</b>) để được hỗ trợ.
                    </span>
                  </div>
                )}
                <div className="muse-manual-actions">
                  <Button loading={authBusy} icon={<Globe size={15} />} onClick={() => void openMuseManualLogin()}>
                    Mở Muse để đăng nhập
                  </Button>
                  <Button variant="outline" icon={<ExternalLink size={14} />} onClick={goCopilotPage}>
                    Sang trang Copilot
                  </Button>
                </div>
                <p className="muse-manual-foot">
                  Nếu bạn có endpoint Muse riêng, đặt <code>MUSE_LOGIN_ENDPOINT</code> trong{' '}
                  <code>server/.env.production</code> rồi khởi động lại server để dùng đăng nhập tự động.
                </p>
              </div>
            ) : (
              <>
                <div className="auth-tabs">
                  <button
                    type="button"
                    className={authTab === 'PASSWORD' ? 'active' : ''}
                    onClick={() => setAuthTab('PASSWORD')}
                  >
                    <Lock size={14} /> Email + mật khẩu
                  </button>
              <button
                type="button"
                className={authTab === 'OTP' ? 'active' : ''}
                onClick={() => {
                  setAuthTab('OTP');
                  if (!otpChallenge) void requestOtpFor(authAccount);
                }}
              >
                <Mail size={14} /> OTP email
              </button>
            </div>

            {authTab === 'PASSWORD' ? (
              <>
                <Field
                  label="Mật khẩu Muse"
                  required={!authAccount.hasPassword}
                  hint={authAccount.hasPassword ? 'Để trống để dùng mật khẩu đã lưu.' : 'Tài khoản chưa lưu mật khẩu.'}
                >
                  <input
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void submitPasswordLogin();
                    }}
                  />
                </Field>
                <div className="auth-note">
                  <ShieldCheck size={14} />
                  <span>
                    Hệ thống đăng nhập qua proxy đã gán, lấy session Muse và lưu mã hóa. Mật khẩu không bao giờ hiển thị
                    lại trong UI.
                  </span>
                </div>
              </>
            ) : (
              <>
                {otpChallenge ? (
                  <>
                    <div className="otp-meta">
                      <span>
                        <Mail size={13} /> Đã gửi tới <b>{otpChallenge.email}</b>
                      </span>
                      <span>
                        <Clock size={13} /> Hiệu lực đến {formatDateTime(otpChallenge.expiresAt)}
                      </span>
                    </div>
                    <Field label="Mã OTP" hint="Nhập 4–8 chữ số trong email Muse">
                      <input
                        className="input otp-input"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}
                        placeholder="••••••"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/[^\d]/g, ''))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void submitOtpVerify();
                        }}
                      />
                    </Field>
                    <button
                      type="button"
                      className="link-btn"
                      disabled={authBusy}
                      onClick={() => void requestOtpFor(authAccount)}
                    >
                      <RefreshCw size={13} className={authBusy ? 'spin' : ''} /> Gửi lại mã OTP
                    </button>
                  </>
                ) : (
                  <div className="otp-empty">
                    <Mail size={22} />
                    <p>Muse sẽ gửi mã OTP về email tài khoản. Bấm nút bên dưới để nhận mã.</p>
                    <Button
                      size="sm"
                      loading={authBusy}
                      icon={<Send size={14} />}
                      onClick={() => void requestOtpFor(authAccount)}
                    >
                      Gửi mã OTP
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}

            <div className={`session-hint ${authAccount.sessionStatus.toLowerCase()}`}>
              <span className="session-dot" />
              {authAccount.sessionStatus === 'ACTIVE'
                ? `Phiên hiện tại còn hiệu lực${authAccount.sessionExpiresAt ? ` đến ${formatDateTime(authAccount.sessionExpiresAt)}` : ''}.`
                : authAccount.sessionStatus === 'EXPIRED'
                  ? 'Phiên đã hết hạn — đăng nhập lại để tài khoản online.'
                  : 'Chưa có phiên đăng nhập — tài khoản sẽ offline cho tới khi đăng nhập.'}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal sửa tài khoản */}
      <Modal
        open={Boolean(editAccount)}
        onClose={() => setEditAccount(null)}
        title={`Sửa tài khoản ${editAccount?.label ?? ''}`}
        subtitle="Chỉ cập nhật thông tin, không ảnh hưởng tới job đang chạy."
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditAccount(null)}>
              Hủy
            </Button>
            <Button loading={saving} onClick={submitEdit} icon={<ShieldCheck size={15} />}>
              Lưu thay đổi
            </Button>
          </>
        }
      >
        <form onSubmit={submitEdit} className="form-stack">
          <div className="grid-2">
            <Field label="Tên hiển thị">
              <input className="input" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
            </Field>
            <Field label="Email / ID">
              <input className="input" value={draft.email} disabled />
            </Field>
          </div>
          <Field label="Cách đăng nhập">
            <div className="auth-mode-grid compact">
              <button
                type="button"
                className={`auth-mode-option ${draft.authMode === 'PASSWORD' ? 'active' : ''}`}
                onClick={() => setDraft({ ...draft, authMode: 'PASSWORD' })}
              >
                <Lock size={15} />
                <span>
                  <strong>Mật khẩu</strong>
                </span>
              </button>
              <button
                type="button"
                className={`auth-mode-option ${draft.authMode === 'OTP' ? 'active' : ''}`}
                onClick={() => setDraft({ ...draft, authMode: 'OTP' })}
              >
                <Mail size={15} />
                <span>
                  <strong>OTP email</strong>
                </span>
              </button>
            </div>
          </Field>
          {draft.authMode === 'PASSWORD' ? (
            <Field label="Mật khẩu mới" hint="Để trống nếu không đổi. Đổi mật khẩu sẽ tự đăng nhập lại.">
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={draft.password}
                onChange={(e) => setDraft({ ...draft, password: e.target.value })}
              />
            </Field>
          ) : (
            <div className="auth-note">
              <Mail size={14} />
              <span>Tài khoản dùng OTP email. Bấm biểu tượng đăng nhập trên thẻ tài khoản để gửi mã mới.</span>
            </div>
          )}
          <div className="grid-2">
            <Field label="Giới hạn job/ngày">
              <input
                className="input"
                type="number"
                min={1}
                max={1000}
                value={draft.dailyLimit}
                onChange={(e) => setDraft({ ...draft, dailyLimit: Number(e.target.value) })}
              />
            </Field>
            <Field label="Ghi chú">
              <input className="input" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Modal tạo Gateway Key */}
      <Modal
        open={keyModalOpen}
        onClose={() => setKeyModalOpen(false)}
        title="Tạo Gateway Key"
        subtitle="Key mới có quyền gọi toàn bộ endpoint /api/v1/muse/*"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setKeyModalOpen(false)}>
              Hủy
            </Button>
            <Button loading={saving} onClick={createKey} icon={<KeyRound size={15} />}>
              Tạo key
            </Button>
          </>
        }
      >
        <form onSubmit={createKey} className="form-stack">
          <Field label="Tên key">
            <input
              className="input"
              placeholder="VD: Hệ thống Affiliate TikTok"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
            />
          </Field>
          <Field label="Giới hạn request / phút">
            <input
              className="input"
              type="number"
              min={1}
              max={10000}
              value={keyRate}
              onChange={(e) => setKeyRate(Number(e.target.value))}
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
