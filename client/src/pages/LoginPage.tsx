import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Copy,
  Crown,
  Film,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  MonitorSmartphone,
  Network,
  ShieldCheck,
  Sparkles,
  Zap
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../lib/api';
import { copyText, formatVnd } from '../lib/format';
import { PLANS } from '../types';
import { Badge, Button, Field, Modal } from '../components/ui';

export function LoginPage() {
  const { activate, adminLogin, hwid } = useAuth();
  const toast = useToast();
  const [keyCode, setKeyCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminCode, setAdminCode] = useState('');
  const [adminTotp, setAdminTotp] = useState('');
  const [admin2faRequired, setAdmin2faRequired] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminAvailable, setAdminAvailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setAdminAvailable(data?.licenseMode !== 'CLIENT');
      })
      .catch(() => {
        if (!cancelled) setAdminAvailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleActivate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!keyCode.trim()) {
      setError('Vui lòng nhập License Key để kích hoạt.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const license = await activate(keyCode);
      toast.success(
        'Kích hoạt thành công!',
        `${license.isLifetime ? 'Gói Vĩnh Viễn VIP' : license.planName} · Máy đã được gắn chặt với Key.`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kích hoạt thất bại.';
      setError(message);
      toast.error('Không thể kích hoạt Key', message);
    } finally {
      setLoading(false);
    }
  };

  const closeAdmin = () => {
    setAdminOpen(false);
    setAdminCode('');
    setAdminTotp('');
    setAdmin2faRequired(false);
    setAdminError(null);
  };

  const handleAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adminCode.trim()) {
      setAdminError('Vui lòng nhập mã quản trị.');
      return;
    }
    if (admin2faRequired && !adminTotp.trim()) {
      setAdminError('Vui lòng nhập mã 2FA hoặc mã khôi phục.');
      return;
    }
    setAdminLoading(true);
    setAdminError(null);
    try {
      const result = await adminLogin(adminCode.trim(), admin2faRequired ? adminTotp.trim() : undefined);
      setAdminCode('');
      setAdminTotp('');
      setAdmin2faRequired(false);
      toast.success(
        'Đã đăng nhập Admin',
        result.twoFactorEnabled
          ? 'Xác thực 2FA thành công. Bạn có toàn quyền quản trị hệ thống.'
          : 'Bạn có toàn quyền phát hành Key & quản trị hệ thống.'
      );
      setAdminOpen(false);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ADMIN_2FA_REQUIRED') {
        setAdmin2faRequired(true);
        setAdminError(null);
        return;
      }
      const message = err instanceof Error ? err.message : 'Mã quản trị không đúng.';
      setAdminError(message);
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-glow login-glow-1" />
      <div className="login-glow login-glow-2" />

      <div className="login-shell">
        <section className="login-hero">
          <div className="login-brand">
            <div className="brand-logo brand-logo-lg">
              <img src="/brand-logo.png" alt="" />
            </div>
            <div>
              <strong>Mr. Thiên</strong>
              <span>Xưởng Video AI</span>
            </div>
          </div>

          <div className="hero-copy">
            <Badge tone="dark" dot>
              STUDIO SẢN XUẤT VIDEO HÀNG LOẠT
            </Badge>
            <h1>
              Biến mọi sản phẩm thành
              <span className="gradient-text"> video triệu view</span>
            </h1>
            <p>
              Xưởng kịch bản AI, kho tài khoản Muse, proxy xoay 24/7 và API Gateway — tất cả trong một
              studio vận hành khép kín.
            </p>
          </div>

          <div className="hero-features">
            <div className="hero-feature">
              <span className="hero-feature-icon">
                <Sparkles size={18} />
              </span>
              <div>
                <strong>Kịch bản AI đa luồng</strong>
                <p>1 sản phẩm = 1 luồng riêng, prompt điện ảnh chuẩn quốc tế.</p>
              </div>
            </div>
            <div className="hero-feature">
              <span className="hero-feature-icon">
                <Network size={18} />
              </span>
              <div>
                <strong>Proxy xoay 24/7</strong>
                <p>Tự động failover theo vùng, giữ tài khoản Muse luôn khỏe.</p>
              </div>
            </div>
            <div className="hero-feature">
              <span className="hero-feature-icon">
                <Layers size={18} />
              </span>
              <div>
                <strong>API Gateway thống nhất</strong>
                <p>Gộp mọi tài khoản Muse thành một API sản xuất hàng loạt.</p>
              </div>
            </div>
            <div className="hero-feature">
              <span className="hero-feature-icon">
                <Film size={18} />
              </span>
              <div>
                <strong>Tự ghép video 20–60s</strong>
                <p>Render từng cảnh, tự động ghép mượt bằng FFmpeg.</p>
              </div>
            </div>
          </div>

          <div className="hero-metrics">
            <div>
              <strong>10</strong>
              <span>Cảnh / luồng</span>
            </div>
            <div>
              <strong>4K</strong>
              <span>Độ phân giải</span>
            </div>
            <div>
              <strong>24/7</strong>
              <span>Vận hành</span>
            </div>
            <div>
              <strong>∞</strong>
              <span>Luồng song song</span>
            </div>
          </div>
        </section>

        <section className="login-panel">
          <div className="login-card">
            <div className="login-card-head">
              <span className="login-icon">
                <KeyRound size={22} />
              </span>
              <div>
                <h2>Kích hoạt & Đăng nhập</h2>
                <p>Mỗi License Key được khóa cứng cho 1 thiết bị duy nhất.</p>
              </div>
            </div>

            <form onSubmit={handleActivate} className="login-form">
              <Field label="License Key" hint="Định dạng: MRTHIEN-VIP-XXXX-XXXX">
                <div className="input-with-icon">
                  <Lock size={16} />
                  <input
                    className="input"
                    placeholder="Nhập License Key được cấp"
                    value={keyCode}
                    autoFocus
                    onChange={(e) => {
                      setKeyCode(e.target.value.toUpperCase());
                      setError(null);
                    }}
                  />
                </div>
              </Field>
              {error && <div className="form-error">{error}</div>}

              <Button
                type="submit"
                size="lg"
                full
                loading={loading}
                icon={!loading ? <Zap size={17} /> : undefined}
                iconRight={!loading ? <ArrowRight size={17} /> : undefined}
              >
                Kích hoạt & Đăng nhập
              </Button>
            </form>

            <div className="hwid-box">
              <div className="hwid-box-head">
                <span>
                  <MonitorSmartphone size={15} /> Mã thiết bị (HWID)
                </span>
                <button
                  className="hwid-copy-btn"
                  onClick={async () => {
                    if (!hwid) return;
                    await copyText(hwid);
                    toast.success('Đã copy mã máy', hwid);
                  }}
                >
                  <Copy size={13} /> Copy
                </button>
              </div>
              <code>{hwid || 'Đang tạo mã máy...'}</code>
              <p>Gửi mã này cho Admin nếu cần reset máy hoặc gia hạn Key.</p>
            </div>

            {adminAvailable && (
              <button className="admin-login-link" onClick={() => setAdminOpen(true)}>
                <ShieldCheck size={15} /> Đăng nhập Admin
              </button>
            )}
          </div>

          <div className="login-note">
            <BadgeCheck size={15} />
            <span>
              Bảo mật AES-256 · HWID Lock · Heartbeat 60s · Hỗ trợ đổi máy 2 lần/năm với gói VIP
            </span>
          </div>
        </section>
      </div>

      <section className="plan-section">
        <div className="plan-section-head">
          <div>
            <span className="page-eyebrow">BẢNG GÓI KÍCH HOẠT</span>
            <h2>Chọn gói phù hợp với xưởng của bạn</h2>
          </div>
          <div className="plan-anchor-note">
            <Crown size={16} /> Gói Vĩnh Viễn chỉ cao hơn 1 năm 810.000đ — sở hữu trọn đời.
          </div>
        </div>

        <div className="plan-grid">
          {PLANS.map((plan) => (
            <article key={plan.id} className={`plan-card ${plan.highlight ? 'plan-highlight' : ''}`}>
              {plan.highlight && (
                <div className="plan-ribbon">
                  <Crown size={12} /> CHỦ LỰC
                </div>
              )}
              <div className="plan-top">
                <span className="plan-name">{plan.name}</span>
                <span className="plan-duration">{plan.durationLabel}</span>
              </div>
              <div className="plan-price">{plan.priceLabel}</div>
              <div className="plan-quota">{plan.quotaLabel}</div>
              <ul className="plan-perks">
                {plan.perks.map((perk) => (
                  <li key={perk}>
                    <Check size={14} /> {perk}
                  </li>
                ))}
              </ul>
              <div className="plan-role">{plan.role}</div>
            </article>
          ))}
        </div>

        <div className="plan-safety">
          <div>
            <ShieldCheck size={16} /> Thanh toán 1 lần · Kích hoạt tức thì · Bảo hành theo gói
          </div>
          <div>
            Hotline / Zalo Admin:{' '}
            <a href="https://zalo.me/0941615312" target="_blank" rel="noreferrer">
              0941 615 312
            </a>
          </div>
        </div>
      </section>

      <Modal
        open={adminOpen}
        onClose={closeAdmin}
        title="Đăng nhập Quản Trị"
        subtitle={
          admin2faRequired
            ? 'Nhập mã xác thực 2FA từ ứng dụng Authenticator để hoàn tất đăng nhập.'
            : 'Nhập mã quản trị Admin để phát hành Key và cấu hình hệ thống.'
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeAdmin}>
              Hủy
            </Button>
            <Button variant="primary" loading={adminLoading} onClick={handleAdmin} icon={<ShieldCheck size={15} />}>
              {admin2faRequired ? 'Xác thực 2FA' : 'Vào Admin Panel'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleAdmin} autoComplete="off">
          <Field label="Mã quản trị Admin">
            <input
              className="input"
              type="password"
              placeholder="Nhập mã quản trị"
              autoComplete="off"
              name="admin-access-code"
              value={adminCode}
              autoFocus
              onChange={(e) => {
                setAdminCode(e.target.value);
                setAdminTotp('');
                setAdmin2faRequired(false);
                setAdminError(null);
              }}
            />
          </Field>
          {admin2faRequired && (
            <Field
              label="Mã 2FA"
              hint="Nhập 6 số từ Google Authenticator/Authy, hoặc mã khôi phục đã lưu."
            >
              <input
                className="input"
                type="text"
                inputMode="numeric"
                placeholder="123456 hoặc ABCD-EFGH"
                autoComplete="one-time-code"
                maxLength={11}
                value={adminTotp}
                autoFocus
                onChange={(e) => {
                  setAdminTotp(e.target.value);
                  setAdminError(null);
                }}
              />
            </Field>
          )}
          {adminError && <div className="form-error" style={{ marginTop: 10 }}>{adminError}</div>}
          {adminLoading && (
            <div className="modal-loading">
              <Loader2 size={16} className="spin" /> Đang xác thực...
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
