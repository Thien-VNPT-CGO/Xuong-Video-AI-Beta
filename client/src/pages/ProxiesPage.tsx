import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock3,
  Copy,
  Gauge,
  Globe2,
  Import,
  Layers,
  Link2,
  Loader2,
  Network,
  RefreshCw,
  RotateCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Wifi,
  WifiOff,
  Zap
} from 'lucide-react';
import { api } from '../lib/api';
import { copyText, formatDateTime, PROXY_STATUS, REGIONS, regionLabel, timeAgo } from '../lib/format';
import { useApiData, useTicker } from '../lib/hooks';
import { useRealtime } from '../context/RealtimeContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import type { AccountView, ProxyLog, ProxyStats, ProxyView, RotationConfig } from '../types';
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  StatCard,
  StatusPill,
  Switch
} from '../components/ui';

const STRATEGIES: Array<{ value: RotationConfig['loadBalanceStrategy']; label: string; hint: string }> = [
  { value: 'ROUND_ROBIN', label: 'Xoay vòng', hint: 'Chia đều job cho các tài khoản theo thứ tự' },
  { value: 'LEAST_LOADED', label: 'Ít tải nhất', hint: 'Ưu tiên tài khoản còn ít job hôm nay' },
  { value: 'STICKY_REGION', label: 'Bám vùng', hint: 'Giữ tài khoản ở proxy cùng vùng địa lý' }
];

const STATUS_FILTERS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'HEALTHY', label: 'Hoạt động' },
  { id: 'LIVE', label: 'Live' },
  { id: 'SLOW', label: 'Chậm' },
  { id: 'FAILED', label: 'Lỗi / Bị chặn' },
  { id: 'ASSIGNED', label: 'Đã gán' },
  { id: 'SPARE', label: 'Chưa gán' }
] as const;

type ProxyFilterId = (typeof STATUS_FILTERS)[number]['id'];

const FAILED_STATUSES = ['DEAD', 'QUARANTINED'];

function matchesFilter(proxy: ProxyView, filter: ProxyFilterId): boolean {
  switch (filter) {
    case 'ALL':
      return true;
    case 'HEALTHY':
      return proxy.status === 'LIVE' || proxy.status === 'SLOW';
    case 'FAILED':
      return FAILED_STATUSES.includes(proxy.status);
    case 'ASSIGNED':
      return Boolean(proxy.assignedAccountId);
    case 'SPARE':
      return !proxy.assignedAccountId;
    default:
      return proxy.status === filter;
  }
}

export function ProxiesPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { lastEvent } = useRealtime();
  const now = useTicker(true);
  const [version, setVersion] = useState(0);

  const proxies = useApiData<{ items: ProxyView[] }>('/proxies', { pollMs: 7000, deps: `p-${version}` });
  const stats = useApiData<ProxyStats>('/proxies/stats', { pollMs: 7000, deps: `s-${version}` });
  const config = useApiData<RotationConfig>('/proxies/config');
  const logs = useApiData<{ items: ProxyLog[] }>('/proxies/logs?limit=60', { pollMs: 9000, deps: `l-${version}` });
  const accounts = useApiData<{ items: AccountView[] }>('/muse/accounts');

  const [filter, setFilter] = useState<ProxyFilterId>('ALL');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [retryingFailed, setRetryingFailed] = useState(false);
  const [rotatingAll, setRotatingAll] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importRegion, setImportRegion] = useState('US');
  const [importProtocol, setImportProtocol] = useState('HTTP');
  const [assignProxy, setAssignProxy] = useState<ProxyView | null>(null);
  const [assignAccountId, setAssignAccountId] = useState('');
  const [configDraft, setConfigDraft] = useState<RotationConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    if (config.data) setConfigDraft(config.data);
  }, [config.data]);

  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.type.startsWith('proxy:')) setVersion((v) => v + 1);
  }, [lastEvent]);

  const items = proxies.data?.items ?? [];
  const accountItems = accounts.data?.items ?? [];
  const accountMap = useMemo(() => new Map(accountItems.map((a) => [a.id, a])), [accountItems]);

  const availableRegions = useMemo(() => {
    const set = new Set(items.map((p) => p.regionCode));
    return ['ALL', ...Array.from(set).sort()];
  }, [items]);

  const counts = useMemo(() => {
    const result: Record<ProxyFilterId, number> = {
      ALL: items.length,
      HEALTHY: 0,
      LIVE: 0,
      SLOW: 0,
      FAILED: 0,
      ASSIGNED: 0,
      SPARE: 0
    };
    for (const proxy of items) {
      if (proxy.status === 'LIVE') result.LIVE += 1;
      if (proxy.status === 'SLOW') result.SLOW += 1;
      if (proxy.status === 'LIVE' || proxy.status === 'SLOW') result.HEALTHY += 1;
      if (FAILED_STATUSES.includes(proxy.status)) result.FAILED += 1;
      if (proxy.assignedAccountId) result.ASSIGNED += 1;
      else result.SPARE += 1;
    }
    return result;
  }, [items]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    const rank: Record<string, number> = { LIVE: 0, SLOW: 1, DEAD: 2, QUARANTINED: 3 };
    return items
      .filter((proxy) => {
        if (!matchesFilter(proxy, filter)) return false;
        if (regionFilter !== 'ALL' && proxy.regionCode !== regionFilter) return false;
        if (!keyword) return true;
        return (
          (proxy.label ?? '').toLowerCase().includes(keyword) ||
          proxy.host.toLowerCase().includes(keyword) ||
          (proxy.assignedAccountLabel ?? '').toLowerCase().includes(keyword) ||
          proxy.regionCode.toLowerCase().includes(keyword)
        );
      })
      .sort((a, b) => {
        const byStatus = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
        if (byStatus !== 0) return byStatus;
        return (a.pingMs ?? Number.MAX_SAFE_INTEGER) - (b.pingMs ?? Number.MAX_SAFE_INTEGER);
      });
  }, [items, filter, regionFilter, search]);

  const proxyString = (proxy: ProxyView) =>
    proxy.hasAuth
      ? `${proxy.protocol.toLowerCase()}://${proxy.username}:${proxy.password}@${proxy.host}:${proxy.port}`
      : `${proxy.host}:${proxy.port}`;

  const refreshAll = () => {
    proxies.refresh();
    stats.refresh();
    logs.refresh();
    accounts.refresh();
  };

  const importProxies = async () => {
    if (!importText.trim()) {
      toast.warning('Danh sách trống', 'Dán proxy theo định dạng ip:port hoặc ip:port:user:pass.');
      return;
    }
    setBusy('import');
    try {
      const res = await api<{ imported: number; skipped: number; invalid: string[] }>('/proxies/import', {
        method: 'POST',
        body: { text: importText, region: importRegion, protocol: importProtocol }
      });
      toast.success(
        `Đã nhập ${res.imported} proxy`,
        `${res.skipped} bỏ qua · ${res.invalid.length} dòng không hợp lệ.`
      );
      setImportOpen(false);
      setImportText('');
      refreshAll();
    } catch (error) {
      toast.error('Nhập proxy thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const testOne = async (proxy: ProxyView) => {
    setBusy(`${proxy.id}-test`);
    try {
      const res = await api<{ proxy: ProxyView; health: { ok: boolean; pingMs: number | null; error?: string } }>(
        `/proxies/${proxy.id}/test`,
        { method: 'POST' }
      );
      if (res.health.ok) toast.success('Proxy hoạt động', `${proxy.label ?? proxy.host} · ${res.health.pingMs}ms`);
      else toast.warning('Proxy không phản hồi', res.health.error ?? 'Kiểm tra lại proxy hoặc khu vực.');
      refreshAll();
    } catch (error) {
      toast.error('Health check thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const checkAll = async () => {
    setCheckingAll(true);
    try {
      const res = await api<{ results: Array<{ id: string; status: string }>; stats: ProxyStats }>('/proxies/health-check', {
        method: 'POST'
      });
      toast.success('Đã health-check toàn bộ proxy', `${res.results.length} proxy · ${res.stats.live} live`);
      refreshAll();
    } catch (error) {
      toast.error('Health-check thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setCheckingAll(false);
    }
  };

  const retryFailed = async () => {
    setRetryingFailed(true);
    try {
      const res = await api<{ attempted: number; recovered: number }>('/proxies/retry-failed', {
        method: 'POST',
        body: {}
      });
      if (res.attempted === 0) {
        toast.info('Không có proxy lỗi', 'Toàn bộ proxy đang hoạt động.');
      } else if (res.recovered > 0) {
        toast.success(
          'Đã thử lại proxy lỗi',
          `${res.recovered}/${res.attempted} proxy hoạt động lại và được đưa lên đầu danh sách.`
        );
      } else {
        toast.warning('Proxy vẫn lỗi', `Đã thử ${res.attempted} proxy nhưng chưa có cái nào phản hồi.`);
      }
      refreshAll();
    } catch (error) {
      toast.error('Thử lại proxy thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setRetryingFailed(false);
    }
  };

  const rotateAll = async () => {
    const ok = await confirm({
      title: 'Xoay toàn bộ proxy?',
      message: 'Mỗi tài khoản Muse sẽ được đổi sang proxy sạch khác. Job đang chạy có thể bị ảnh hưởng nhẹ.',
      confirmLabel: 'Xoay ngay'
    });
    if (!ok) return;
    setRotatingAll(true);
    try {
      const res = await api<{ results: Array<{ ok: boolean }> }>('/proxies/rotate-all', {
        method: 'POST',
        body: { reason: 'Admin yêu cầu xoay toàn bộ' }
      });
      const success = res.results.filter((r) => r.ok).length;
      toast.success('Đã xoay proxy', `${success}/${res.results.length} tài khoản được gán proxy mới.`);
      refreshAll();
    } catch (error) {
      toast.error('Xoay proxy thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setRotatingAll(false);
    }
  };

  const rotateOne = async (proxy: ProxyView) => {
    setBusy(`${proxy.id}-rotate`);
    try {
      await api(`/proxies/${proxy.id}/rotate`, { method: 'POST' });
      toast.success('Đã xoay proxy', proxy.assignedAccountLabel ?? proxy.label ?? proxy.host);
      refreshAll();
    } catch (error) {
      toast.error('Không xoay được proxy', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const assign = async () => {
    if (!assignProxy || !assignAccountId) return;
    setBusy('assign');
    try {
      await api(`/proxies/${assignProxy.id}/assign`, {
        method: 'POST',
        body: { accountId: assignAccountId }
      });
      const acc = accountMap.get(assignAccountId);
      toast.success('Đã gán proxy', `${assignProxy.label ?? assignProxy.host} → ${acc?.label ?? 'tài khoản'}`);
      setAssignProxy(null);
      setAssignAccountId('');
      refreshAll();
    } catch (error) {
      toast.error('Gán proxy thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (proxy: ProxyView) => {
    const ok = await confirm({
      title: 'Xóa proxy này?',
      message: proxy.assignedAccountId
        ? 'Proxy đang gán cho tài khoản Muse. Tài khoản sẽ mất proxy cho đến khi được gán proxy khác.'
        : 'Proxy sẽ bị gỡ khỏi kho vĩnh viễn.',
      danger: true,
      confirmLabel: 'Xóa proxy'
    });
    if (!ok) return;
    setBusy(`${proxy.id}-delete`);
    try {
      await api(`/proxies/${proxy.id}`, { method: 'DELETE' });
      toast.success('Đã xóa proxy');
      refreshAll();
    } catch (error) {
      toast.error('Không xóa được proxy', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setBusy(null);
    }
  };

  const saveConfig = async () => {
    if (!configDraft) return;
    setSavingConfig(true);
    try {
      await api('/proxies/config', {
        method: 'PUT',
        body: {
          enabled247: configDraft.enabled247,
          rotateIntervalMinutes: configDraft.rotateIntervalMinutes,
          rotateAfterJobs: configDraft.rotateAfterJobs,
          maxPingMs: configDraft.maxPingMs,
          allowedRegions: configDraft.allowedRegions,
          autoRetry: configDraft.autoRetry,
          concurrency: configDraft.concurrency,
          loadBalanceStrategy: configDraft.loadBalanceStrategy,
          cooldownMinSeconds: configDraft.cooldownMinSeconds,
          cooldownMaxSeconds: configDraft.cooldownMaxSeconds
        }
      });
      toast.success('Đã lưu cấu hình xoay proxy');
      config.refresh();
      refreshAll();
    } catch (error) {
      toast.error('Lưu cấu hình thất bại', error instanceof Error ? error.message : 'Lỗi không xác định');
    } finally {
      setSavingConfig(false);
    }
  };

  const patchDraft = (patch: Partial<RotationConfig>) => {
    setConfigDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const toggleRegion = (code: string) => {
    if (!configDraft) return;
    const list = configDraft.allowedRegions.includes(code)
      ? configDraft.allowedRegions.filter((r) => r !== code)
      : [...configDraft.allowedRegions, code];
    patchDraft({ allowedRegions: list.length ? list : [code] });
  };

  const nextRotationSeconds = configDraft?.nextRotationAt
    ? Math.max(0, Math.floor((new Date(configDraft.nextRotationAt).getTime() - now) / 1000))
    : null;

  return (
    <div className="proxies-page">
      <PageHeader
        title="Quản Lý Proxy 24/7"
        description="Kho proxy xoay vòng, health-check định kỳ, failover tự động và gán proxy riêng cho từng tài khoản Muse."
        eyebrow={
          <Badge tone="green" dot>
            PROXY THẬT
          </Badge>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={refreshAll}>
              Làm mới
            </Button>
            <Button variant="outline" size="sm" icon={<Gauge size={14} />} loading={checkingAll} onClick={checkAll}>
              Health-check
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<AlertTriangle size={14} />}
              loading={retryingFailed}
              disabled={counts.FAILED === 0}
              onClick={retryFailed}
            >
              Thử lại lỗi ({counts.FAILED})
            </Button>
            <Button variant="outline" size="sm" icon={<RotateCw size={14} />} loading={rotatingAll} onClick={rotateAll}>
              Xoay toàn bộ
            </Button>
            <Button size="sm" icon={<Import size={15} />} onClick={() => setImportOpen(true)} className="btn-gradient">
              Nhập proxy
            </Button>
          </>
        }
      />

      <div className="stat-grid stat-grid-5">
        <StatCard label="Tổng proxy" value={stats.data?.total ?? 0} icon={Network} tone="orange" />
        <StatCard label="Live" value={stats.data?.live ?? 0} hint={`${stats.data?.slow ?? 0} chậm`} icon={Wifi} tone="green" />
        <StatCard label="Die / Cách ly" value={(stats.data?.dead ?? 0) + (stats.data?.quarantined ?? 0)} icon={WifiOff} tone="red" />
        <StatCard label="Đã gán" value={stats.data?.assigned ?? 0} hint={`${stats.data?.spare ?? 0} proxy trống`} icon={Link2} tone="blue" />
        <StatCard
          label="Chế độ 24/7"
          value={stats.data?.rotationEnabled ? 'BẬT' : 'TẮT'}
          hint={
            nextRotationSeconds !== null
              ? `Xoay sau ${Math.floor(nextRotationSeconds / 60)} phút`
              : 'Xoay theo số job'
          }
          icon={Clock3}
          tone={stats.data?.rotationEnabled ? 'green' : 'gray'}
        />
      </div>

      <div className="proxy-config-grid">
        <Card
          title="Cấu hình xoay & cân bằng"
          subtitle="Áp dụng ngay cho toàn bộ engine 24/7"
          icon={<SlidersHorizontal size={17} />}
          actions={
            <Button size="sm" loading={savingConfig} onClick={saveConfig} icon={<Check size={14} />} disabled={!configDraft}>
              Lưu cấu hình
            </Button>
          }
        >
          {configDraft ? (
            <div className="config-form">
              <div className="config-toggles">
                <Switch
                  checked={configDraft.enabled247}
                  onChange={(v) => patchDraft({ enabled247: v })}
                  label="Bật xoay proxy 24/7"
                  hint="Tự động xoay theo chu kỳ và số job"
                />
                <Switch
                  checked={configDraft.autoRetry}
                  onChange={(v) => patchDraft({ autoRetry: v })}
                  label="Tự retry khi lỗi"
                  hint="Failover sang proxy sạch nếu job gặp lỗi vùng"
                />
              </div>

              <div className="grid-4">
                <Field label="Chu kỳ xoay (phút)">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={1440}
                    value={configDraft.rotateIntervalMinutes}
                    onChange={(e) => patchDraft({ rotateIntervalMinutes: Number(e.target.value) })}
                  />
                </Field>
                <Field label="Xoay sau N job">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={200}
                    value={configDraft.rotateAfterJobs}
                    onChange={(e) => patchDraft({ rotateAfterJobs: Number(e.target.value) })}
                  />
                </Field>
                <Field label="Ngưỡng ping (ms)">
                  <input
                    className="input"
                    type="number"
                    min={100}
                    max={60000}
                    value={configDraft.maxPingMs}
                    onChange={(e) => patchDraft({ maxPingMs: Number(e.target.value) })}
                  />
                </Field>
                <Field label="Job song song">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={12}
                    value={configDraft.concurrency}
                    onChange={(e) => patchDraft({ concurrency: Number(e.target.value) })}
                  />
                </Field>
              </div>

              <div className="grid-2">
                <Field label="Cooldown tối thiểu (giây)">
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={600}
                    value={configDraft.cooldownMinSeconds}
                    onChange={(e) => patchDraft({ cooldownMinSeconds: Number(e.target.value) })}
                  />
                </Field>
                <Field label="Cooldown tối đa (giây)">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={1200}
                    value={configDraft.cooldownMaxSeconds}
                    onChange={(e) => patchDraft({ cooldownMaxSeconds: Number(e.target.value) })}
                  />
                </Field>
              </div>

              <Divider label="Chiến lược cân bằng tài khoản" />
              <div className="strategy-grid">
                {STRATEGIES.map((strategy) => (
                  <button
                    key={strategy.value}
                    className={`strategy-card ${configDraft.loadBalanceStrategy === strategy.value ? 'active' : ''}`}
                    onClick={() => patchDraft({ loadBalanceStrategy: strategy.value })}
                  >
                    <span className="strategy-name">{strategy.label}</span>
                    <span className="strategy-hint">{strategy.hint}</span>
                  </button>
                ))}
              </div>

              <Divider label="Vùng proxy được phép" />
              <div className="region-chip-row">
                {REGIONS.map((region) => (
                  <button
                    key={region.code}
                    className={`region-chip ${configDraft.allowedRegions.includes(region.code) ? 'active' : ''}`}
                    onClick={() => toggleRegion(region.code)}
                  >
                    {region.flag} {region.code}
                  </button>
                ))}
              </div>

              <div className="config-footer">
                <span className="muted-note">
                  <Clock3 size={13} /> Lần xoay gần nhất: {formatDateTime(configDraft.lastRotationAt)}
                </span>
                {nextRotationSeconds !== null && (
                  <span className="next-rotation">
                    <Zap size={13} /> Xoay tiếp theo sau {Math.floor(nextRotationSeconds / 60)}m{' '}
                    {nextRotationSeconds % 60}s
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="loading-block">
              <Loader2 size={18} className="spin" /> Đang tải cấu hình...
            </div>
          )}
        </Card>

        <Card
          title="Nhật ký xoay proxy"
          subtitle="Realtime theo từng sự kiện"
          icon={<Activity size={17} />}
          className="proxy-log-card"
          bodyClassName="proxy-log-body"
        >
          {logs.data?.items?.length ? (
            <div className="timeline">
              {logs.data.items.slice(0, 30).map((log) => (
                <div key={log.id} className={`timeline-item timeline-${log.type.toLowerCase()}`}>
                  <span className="timeline-dot" />
                  <div className="timeline-content">
                    <div className="timeline-top">
                      <span className="timeline-type">{log.type}</span>
                      <span className="timeline-time">{timeAgo(log.createdAt)}</span>
                    </div>
                    <p>{log.message}</p>
                    <div className="timeline-meta">
                      {log.proxyLabel && <span>Proxy: {log.proxyLabel}</span>}
                      {log.accountLabel && <span>Tài khoản: {log.accountLabel}</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={Activity} title="Chưa có hoạt động" description="Nhật ký xoay, gán và health-check proxy sẽ hiển thị tại đây." />
          )}
        </Card>
      </div>

      <Card bodyClassName="proxy-table-body">
        {counts.FAILED > 0 && (
          <div className="proxy-fail-note">
            <AlertTriangle size={15} />
            <span>
              <b>{counts.FAILED} proxy lỗi</b> đã được đưa xuống cuối danh sách và gom vào tab “Lỗi / Bị chặn”. Proxy
              hoạt động luôn đứng đầu; tài khoản đang dùng proxy chết sẽ được tự động failover sang proxy sạch.
            </span>
            <button className="proxy-fail-retry" onClick={() => void retryFailed()} disabled={retryingFailed}>
              {retryingFailed ? 'Đang thử...' : 'Thử lại ngay'}
            </button>
          </div>
        )}
        <div className="proxy-toolbar">
          <div className="filter-pills">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.id}
                className={`filter-pill ${filter === item.id ? 'active' : ''}`}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
                <span className="filter-count">{counts[item.id]}</span>
              </button>
            ))}
          </div>
          <div className="proxy-toolbar-right">
            <select className="select select-sm" value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)}>
              {availableRegions.map((code) => (
                <option key={code} value={code}>
                  {code === 'ALL' ? 'Tất cả vùng' : regionLabel(code)}
                </option>
              ))}
            </select>
            <div className="search-box">
              <Search size={15} />
              <input
                className="search-input"
                placeholder="Tìm proxy, IP, tài khoản..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Globe2}
            title={items.length === 0 ? 'Kho proxy đang trống' : 'Không có proxy phù hợp'}
            description="Nhập proxy hàng loạt theo định dạng ip:port, ip:port:user:pass hoặc URL http/socks5."
            action={
              <Button size="sm" icon={<Import size={14} />} onClick={() => setImportOpen(true)}>
                Nhập proxy
              </Button>
            }
          />
        ) : (
          <div className="proxy-table">
            <div className="proxy-row proxy-head">
              <span>Proxy</span>
              <span>Vùng</span>
              <span>Trạng thái</span>
              <span>Ping / Exit IP</span>
              <span>Gán cho</span>
              <span>Xoay</span>
              <span />
            </div>
            {filtered.map((proxy) => {
              const account = proxy.assignedAccountId ? accountMap.get(proxy.assignedAccountId) : null;
              return (
                <div key={proxy.id} className="proxy-row">
                  <span className="proxy-cell-main">
                    <span className={`proxy-status-dot status-${proxy.status.toLowerCase()}`} />
                    <span className="proxy-cell-text">
                      <strong>
                        {proxy.label ?? `${proxy.host}:${proxy.port}`}
                        {proxy.source === 'ADMIN' && (
                          <Badge tone="orange">Admin</Badge>
                        )}
                      </strong>
                      <span>
                        {proxy.protocol} · {proxy.host}:{proxy.port}
                        {proxy.hasAuth ? ' · có auth' : ''}
                      </span>
                    </span>
                    <button
                      className="icon-btn"
                      title="Copy chuỗi proxy"
                      onClick={async () => {
                        await copyText(proxyString(proxy));
                        toast.success('Đã copy proxy', proxyString(proxy));
                      }}
                    >
                      <Copy size={13} />
                    </button>
                  </span>
                  <span>
                    <Badge tone="blue">{regionLabel(proxy.regionCode)}</Badge>
                  </span>
                  <span>
                    <StatusPill status={proxy.status} map={PROXY_STATUS} />
                  </span>
                  <span className="proxy-cell-ping">
                    <strong>{proxy.pingMs !== null ? `${proxy.pingMs}ms` : '—'}</strong>
                    <span>{proxy.exitIp ?? 'chưa có IP'}</span>
                  </span>
                  <span className="proxy-cell-account">
                    {account ? (
                      <>
                        <span>{account.label}</span>
                        <span className={`mini-status ${account.status === 'ONLINE' ? 'on' : ''}`}>{account.status}</span>
                      </>
                    ) : (
                      <span className="muted">Chưa gán</span>
                    )}
                  </span>
                  <span className="proxy-cell-rotate">
                    <span>{proxy.rotationCount} lần</span>
                    <span>{proxy.lastRotatedAt ? timeAgo(proxy.lastRotatedAt) : '—'}</span>
                  </span>
                  <span className="proxy-cell-actions">
                    <button
                      className="icon-btn"
                      title="Test proxy"
                      disabled={busy === `${proxy.id}-test`}
                      onClick={() => void testOne(proxy)}
                    >
                      {busy === `${proxy.id}-test` ? <Loader2 size={14} className="spin" /> : <Gauge size={14} />}
                    </button>
                    {proxy.assignedAccountId ? (
                      <button
                        className="icon-btn"
                        title="Xoay proxy cho tài khoản"
                        disabled={busy === `${proxy.id}-rotate`}
                        onClick={() => void rotateOne(proxy)}
                      >
                        {busy === `${proxy.id}-rotate` ? <Loader2 size={14} className="spin" /> : <RotateCw size={14} />}
                      </button>
                    ) : null}
                    <button
                      className="icon-btn"
                      title="Gán cho tài khoản"
                      onClick={() => {
                        setAssignProxy(proxy);
                        setAssignAccountId(proxy.assignedAccountId ?? '');
                      }}
                    >
                      <Link2 size={14} />
                    </button>
                    {proxy.source !== 'ADMIN' && (
                      <button className="icon-btn danger" title="Xóa proxy" onClick={() => void remove(proxy)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Nhập proxy hàng loạt"
        subtitle="Hỗ trợ ip:port, ip:port:user:pass, http://user:pass@ip:port và socks5://ip:port"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setImportOpen(false)}>
              Hủy
            </Button>
            <Button loading={busy === 'import'} onClick={importProxies} icon={<Import size={15} />}>
              Nhập danh sách
            </Button>
          </>
        }
      >
        <div className="import-grid">
          <Field label="Vùng mặc định">
            <select className="select" value={importRegion} onChange={(e) => setImportRegion(e.target.value)}>
              {REGIONS.map((region) => (
                <option key={region.code} value={region.code}>
                  {region.flag} {region.name} ({region.code})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Giao thức mặc định">
            <select className="select" value={importProtocol} onChange={(e) => setImportProtocol(e.target.value)}>
              <option value="HTTP">HTTP</option>
              <option value="HTTPS">HTTPS</option>
              <option value="SOCKS5">SOCKS5</option>
            </select>
          </Field>
        </div>
        <Field label="Danh sách proxy" required>
          <textarea
            className="textarea mono-textarea"
            rows={10}
            placeholder={`103.152.219.14:3128\n45.76.181.10:8080:user:pass\nsocks5://98.188.47.150:1080\nhttp://user:pass@165.227.88.12:3128`}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
        </Field>
        <div className="import-note">
          <AlertTriangle size={14} />
          <span>
            Proxy trùng (cùng host:port) sẽ được bỏ qua. Health-check được gọi thật qua từng proxy để xác định LIVE /
            SLOW / DEAD ngay sau khi nhập.
          </span>
        </div>
      </Modal>

      <Modal
        open={Boolean(assignProxy)}
        onClose={() => setAssignProxy(null)}
        title="Gán proxy cho tài khoản Muse"
        subtitle={assignProxy ? `${assignProxy.label ?? assignProxy.host}:${assignProxy.port}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAssignProxy(null)}>
              Hủy
            </Button>
            <Button loading={busy === 'assign'} disabled={!assignAccountId} onClick={assign} icon={<Link2 size={15} />}>
              Gán proxy
            </Button>
          </>
        }
      >
        <Field label="Chọn tài khoản">
          <select className="select" value={assignAccountId} onChange={(e) => setAssignAccountId(e.target.value)}>
            <option value="">— Chọn tài khoản —</option>
            {accountItems.map((account) => (
              <option key={account.id} value={account.id}>
                {account.label} · {account.email}
              </option>
            ))}
          </select>
        </Field>
        <p className="muted-note" style={{ marginTop: 10 }}>
          <ShieldCheck size={13} /> Nếu tài khoản đang dùng proxy khác, proxy cũ sẽ được giải phóng về kho.
        </p>
      </Modal>
    </div>
  );
}
