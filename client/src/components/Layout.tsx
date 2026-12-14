import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BadgeCheck,
  Clapperboard,
  Clock3,
  Copy,
  KeyRound,
  ListVideo,
  LogOut,
  Menu,
  MonitorPlay,
  Network,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useApiData, useTicker } from '../lib/hooks';
import { copyText, formatCountdown, formatNumber, formatUptime, formatUsd, maskKey } from '../lib/format';
import { shortHwid } from '../lib/hwid';
import type { Overview } from '../types';
import { Badge, Button, Spinner } from './ui';
import { useToast } from '../context/ToastContext';

export type PageKey = 'studio' | 'copilot' | 'batch' | 'accounts' | 'proxies' | 'admin';

const PAGE_META: Record<PageKey, { title: string; subtitle: string }> = {
  studio: { title: 'Xưởng Kịch Bản AI', subtitle: 'Sáng tạo kịch bản video & bộ ảnh đa sản phẩm' },
  copilot: { title: 'Muse Copilot', subtitle: 'Mở Muse, dán prompt, nhận video tải về và xem ngay trong tool' },
  batch: { title: 'Bảng Chạy Hàng Loạt', subtitle: 'Theo dõi tiến độ render & tự ghép video' },
  accounts: { title: 'Tài Khoản Muse & API Gateway', subtitle: 'Quản lý kho tài khoản và cổng API sản xuất' },
  proxies: { title: 'Quản Lý Proxy 24/7', subtitle: 'Bể proxy xoay vòng, health-check và failover' },
  admin: { title: 'Quản Trị Admin', subtitle: 'Phát hành Key, HWID và cấu hình hệ thống' }
};

const NAV: Array<{ id: PageKey; label: string; short: string; icon: typeof Clapperboard }> = [
  { id: 'studio', label: 'Xưởng Kịch Bản AI', short: 'Kịch bản', icon: Clapperboard },
  { id: 'copilot', label: 'Muse Copilot', short: 'Copilot', icon: MonitorPlay },
  { id: 'batch', label: 'Bảng Chạy Hàng Loạt', short: 'Hàng loạt', icon: ListVideo },
  { id: 'accounts', label: 'Tài Khoản Muse & API Gateway', short: 'Tài khoản', icon: Users },
  { id: 'proxies', label: 'Quản Lý Proxy 24/7', short: 'Proxy', icon: Network },
  { id: 'admin', label: 'Quản Trị Admin', short: 'Admin', icon: ShieldCheck }
];

export function AppShell({
  page,
  onNavigate,
  children
}: {
  page: PageKey;
  onNavigate: (page: PageKey) => void;
  children: React.ReactNode;
}) {
  const { license, hwid, hasLicense, isAdmin, adminLabel, sessionStartedAt, logout, logoutAdmin } = useAuth();
  const { connected, lastEvent } = useRealtime();
  const toast = useToast();
  const now = useTicker(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { data: overview, refresh } = useApiData<Overview>(
    hasLicense ? '/status/overview' : null,
    { pollMs: 8000 }
  );
  const lastRefresh = useRef(0);

  useEffect(() => {
    if (!lastEvent) return;
    const nowMs = Date.now();
    if (nowMs - lastRefresh.current < 1200) return;
    lastRefresh.current = nowMs;
    refresh();
  }, [lastEvent, refresh]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [page]);

  const remainingSeconds = useMemo(() => {
    if (!license) return null;
    if (license.isLifetime || !license.expiresAt) return null;
    return Math.max(0, Math.floor((new Date(license.expiresAt).getTime() - now) / 1000));
  }, [license, now]);

  const sessionSeconds = Math.floor((now - sessionStartedAt) / 1000);

  const navItems = NAV.filter((item) => item.id !== 'admin' || isAdmin).filter(
    (item) => hasLicense || item.id === 'admin'
  );
  const meta = PAGE_META[page];

  const badgeFor = (id: PageKey): string | number | null => {
    if (!overview) return null;
    if (id === 'batch') return overview.batch.running + overview.batch.queued || null;
    if (id === 'accounts') return overview.accounts.online || null;
    if (id === 'proxies') return overview.proxies.live || null;
    return null;
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-logo">
            <img src="/brand-logo.png" alt="" />
          </div>
          <div className="brand-text">
            <strong>Mr. Thiên</strong>
            <span>Xưởng Video AI</span>
          </div>
          <button className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Đóng menu">
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-section-label">STUDIO</div>
        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const badge = hasLicense ? badgeFor(item.id) : null;
            return (
              <button
                key={item.id}
                className={`nav-item ${page === item.id ? 'active' : ''}`}
                onClick={() => onNavigate(item.id)}
                title={item.label}
              >
                <span className="nav-icon">
                  <Icon size={19} />
                </span>
                <span className="nav-label">{item.label}</span>
                {badge !== null && <span className="nav-badge">{badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-section-label">HỆ THỐNG</div>
        <div className="sidebar-status">
          <div className="system-row">
            <span className={`system-dot ${connected ? 'on' : 'off'}`} />
            <span>{connected ? 'Realtime đang kết nối' : 'Đang kết nối lại...'}</span>
          </div>
          <div className="system-row">
            <Network size={14} />
            <span>{overview ? `${overview.proxies.live} proxy live` : 'Chưa có dữ liệu'}</span>
          </div>
          <div className="system-row">
            <Users size={14} />
            <span>{overview ? `${overview.accounts.online}/${overview.accounts.total} tài khoản online` : '—'}</span>
          </div>
        </div>

        <div className="sidebar-footer">
          {hasLicense && license ? (
            <div className="license-mini">
              <div className="license-mini-top">
                <Badge tone={license.isLifetime ? 'orange' : 'green'} dot>
                  {license.isLifetime ? 'VĨNH VIỄN' : license.planShortName}
                </Badge>
                <button
                  className="mini-copy"
                  title="Copy License Key"
                  onClick={async () => {
                    await copyText(license.keyCode);
                    toast.success('Đã copy License Key');
                  }}
                >
                  <Copy size={13} />
                </button>
              </div>
              <div className="license-mini-key">{maskKey(license.keyCode)}</div>
              <div className="license-mini-hwid">{shortHwid(hwid)}</div>
              <Button
                size="xs"
                variant="dark"
                full
                icon={<LogOut size={13} />}
                onClick={() => {
                  logout();
                  toast.info('Đã đăng xuất');
                }}
              >
                Đăng xuất
              </Button>
            </div>
          ) : (
            <div className="license-mini">
              <Badge tone="violet" dot>
                ADMIN MODE
              </Badge>
              <div className="license-mini-key">{adminLabel ?? 'Quản trị viên'}</div>
              <Button
                size="xs"
                variant="dark"
                full
                icon={<LogOut size={13} />}
                onClick={() => {
                  logoutAdmin();
                  toast.info('Đã thoát Admin');
                }}
              >
                Thoát Admin
              </Button>
            </div>
          )}
        </div>
      </aside>

      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Mở menu">
              <Menu size={20} />
            </button>
            <div className="topbar-title">
              <span>{meta.title}</span>
              <small>{meta.subtitle}</small>
            </div>
          </div>

          <div className="topbar-widgets">
            {hasLicense && license && (
              <div className="widget license-widget">
                <div className="widget-label">
                  <BadgeCheck size={13} /> GÓI {license.isLifetime ? 'VIP' : license.planShortName.toUpperCase()}
                </div>
                <div className="widget-main">
                  {license.isLifetime ? (
                    <span className="lifetime-text">∞ VĨNH VIỄN</span>
                  ) : (
                    <span className="countdown-text">{formatCountdown(remainingSeconds).text}</span>
                  )}
                </div>
                <div className="widget-sub">
                  <Clock3 size={12} /> Phiên {formatUptime(sessionSeconds)} · Tổng {formatUptime(license.totalActiveSeconds)}
                </div>
              </div>
            )}

            {hasLicense && (
              <div className="widget token-widget">
                <div className="widget-label">
                  <Sparkles size={13} /> TOKEN PHIÊN
                </div>
                <div className="token-row">
                  <span>
                    IN <b>{formatNumber(overview?.tokens.inputTokens)}</b>
                  </span>
                  <span>
                    OUT <b>{formatNumber(overview?.tokens.outputTokens)}</b>
                  </span>
                  <span>
                    TỔNG <b>{formatNumber(overview?.tokens.totalTokens)}</b>
                  </span>
                </div>
                <div className="widget-sub">
                  Chi phí ước tính <b className="cost">{formatUsd(overview?.tokens.estimatedCostUsd)}</b>
                </div>
              </div>
            )}

            <div className="widget signal-widget">
              <div className="signal-row">
                <span className={`signal ${overview && overview.proxies.live > 0 ? 'green' : 'red'}`}>
                  <Wifi size={13} /> {overview?.proxies.live ?? 0} Proxy Live
                </span>
                <span className={`signal ${overview && overview.accounts.online > 0 ? 'green' : 'amber'}`}>
                  <Users size={13} /> {overview?.accounts.online ?? 0} Muse Online
                </span>
              </div>
              <div className="widget-sub">
                <Activity size={12} /> Hàng đợi: {overview?.batch.queued ?? 0} · Đang chạy: {overview?.batch.running ?? 0}
              </div>
            </div>

            <div className={`widget hwid-widget ${hwid ? '' : 'loading'}`}>
              <div className="widget-label">
                <KeyRound size={13} /> MÃ MÁY (HWID)
              </div>
              <button
                className="hwid-copy"
                title="Copy mã máy"
                onClick={async () => {
                  if (!hwid) return;
                  await copyText(hwid);
                  toast.success('Đã copy mã máy (HWID)', hwid);
                }}
              >
                {hwid ? shortHwid(hwid) : <Spinner size={13} />}
                <Copy size={12} />
              </button>
            </div>
          </div>
        </header>

        <main className="page-content">
          <div className="page-transition" key={page}>
            {children}
          </div>
        </main>

        <footer className="app-footer">
          <span>
            © 2027 <b>Mr. Thiên - Xưởng Video AI</b> · Studio v1.0
          </span>
          <span className="footer-right">
            <Badge tone="green" dot>
              PROXY THẬT
            </Badge>
            <span className={`footer-ws ${connected ? 'on' : ''}`}>
              {connected ? <Wifi size={12} /> : <WifiOff size={12} />} Realtime
            </span>
          </span>
        </footer>
      </div>
    </div>
  );
}

export { PAGE_META };
