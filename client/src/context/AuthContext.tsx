import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { ADMIN_TOKEN_KEY, LICENSE_CACHE_KEY, LICENSE_TOKEN_KEY, api } from '../lib/api';
import { getMachineId } from '../lib/hwid';
import type { LicenseView } from '../types';
import { useToast } from './ToastContext';

interface ActivateResponse {
  token: string;
  license: LicenseView;
}

interface AuthApi {
  license: LicenseView | null;
  token: string | null;
  adminToken: string | null;
  adminLabel: string | null;
  hwid: string;
  booting: boolean;
  sessionStartedAt: number;
  hasLicense: boolean;
  isAdmin: boolean;
  activate: (keyCode: string) => Promise<LicenseView>;
  adminLogin: (code: string, totp?: string) => Promise<{ twoFactorEnabled: boolean }>;
  logout: () => void;
  logoutAdmin: () => void;
  refreshLicense: () => Promise<void>;
}

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(LICENSE_TOKEN_KEY));
  const [adminToken, setAdminToken] = useState<string | null>(() => localStorage.getItem(ADMIN_TOKEN_KEY));
  const [adminLabel, setAdminLabel] = useState<string | null>(() => localStorage.getItem('mt_admin_label'));
  const [license, setLicense] = useState<LicenseView | null>(() => {
    try {
      const raw = localStorage.getItem(LICENSE_CACHE_KEY);
      return raw ? (JSON.parse(raw) as LicenseView) : null;
    } catch {
      return null;
    }
  });
  const [hwid, setHwid] = useState('');
  const [booting, setBooting] = useState(true);
  const sessionStartedAt = useRef(Date.now()).current;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const persistLicense = useCallback((next: LicenseView | null, nextToken?: string | null) => {
    setLicense(next);
    if (next) localStorage.setItem(LICENSE_CACHE_KEY, JSON.stringify(next));
    else localStorage.removeItem(LICENSE_CACHE_KEY);

    if (nextToken !== undefined) {
      setToken(nextToken);
      if (nextToken) localStorage.setItem(LICENSE_TOKEN_KEY, nextToken);
      else localStorage.removeItem(LICENSE_TOKEN_KEY);
    }
  }, []);

  const logout = useCallback(() => {
    persistLicense(null, null);
    setAdminToken(null);
    setAdminLabel(null);
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem('mt_admin_label');
  }, [persistLicense]);

  const logoutAdmin = useCallback(() => {
    setAdminToken(null);
    setAdminLabel(null);
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem('mt_admin_label');
  }, []);

  // Sinh HWID
  useEffect(() => {
    void getMachineId().then(setHwid);
  }, []);

  const refreshLicense = useCallback(async () => {
    if (!localStorage.getItem(LICENSE_TOKEN_KEY)) return;
    const res = await api<{ license: LicenseView }>('/license/heartbeat', {
      method: 'POST',
      body: { hwid: localStorage.getItem('mt_hwid') ?? undefined }
    });
    persistLicense(res.license);
  }, [persistLicense]);

  // Khôi phục phiên + heartbeat 60s
  useEffect(() => {
    const storedToken = localStorage.getItem(LICENSE_TOKEN_KEY);
    if (!storedToken) {
      setBooting(false);
      return;
    }
    let cancelled = false;

    const boot = async () => {
      try {
        const res = await api<{ license: LicenseView }>('/license/me', { token: storedToken });
        if (!cancelled) persistLicense(res.license);
      } catch (error) {
        if (!cancelled) {
          persistLicense(null, null);
          if (error instanceof Error) toastRef.current.warning('Phiên đăng nhập đã kết thúc', error.message);
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    };
    void boot();

    const timer = setInterval(() => {
      void api<{ license: LicenseView }>('/license/heartbeat', { method: 'POST' })
        .then((res) => {
          if (!cancelled) persistLicense(res.license);
        })
        .catch(() => {
          /* xử lý qua sự kiện auth:invalid */
        });
    }, 60_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [persistLicense]);

  // Lắng nghe token invalid từ API client
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; code?: string; admin?: boolean }>).detail;
      if (detail?.admin) {
        logoutAdmin();
        toastRef.current.error('Phiên Admin đã hết hạn', detail?.message || 'Vui lòng đăng nhập Admin lại.');
        return;
      }
      if (detail?.code === 'HWID_MISMATCH') {
        toastRef.current.error(
          'Key đang dùng trên máy khác',
          'Mỗi Key chỉ dùng cho 1 máy duy nhất. Liên hệ Admin để reset HWID.'
        );
        return;
      }
      persistLicense(null, null);
      toastRef.current.error('Phiên đăng nhập không hợp lệ', detail?.message || 'Vui lòng đăng nhập lại bằng License Key.');
    };
    window.addEventListener('auth:invalid', handler);
    return () => window.removeEventListener('auth:invalid', handler);
  }, [persistLicense]);

  const activate = useCallback(
    async (keyCode: string) => {
      const machineId = await getMachineId();
      setHwid(machineId);
      const res = await api<ActivateResponse>('/license/activate', {
        method: 'POST',
        token: null,
        body: {
          keyCode: keyCode.trim().toUpperCase(),
          hwid: machineId,
          deviceInfo: {
            userAgent: navigator.userAgent,
            platform: navigator.platform,
            language: navigator.language,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            screen: `${screen.width}x${screen.height}`
          }
        }
      });
      persistLicense(res.license, res.token);
      return res.license;
    },
    [persistLicense]
  );

  const adminLogin = useCallback(async (code: string, totp?: string) => {
    const res = await api<{ token: string; label: string; twoFactorEnabled?: boolean }>('/license/admin/login', {
      method: 'POST',
      token: null,
      body: { adminCode: code, ...(totp ? { totp } : {}) }
    });
    setAdminToken(res.token);
    setAdminLabel(res.label);
    localStorage.setItem(ADMIN_TOKEN_KEY, res.token);
    localStorage.setItem('mt_admin_label', res.label);
    return { twoFactorEnabled: Boolean(res.twoFactorEnabled) };
  }, []);

  const hasLicense = Boolean(token && license);

  return (
    <AuthContext.Provider
      value={{
        license,
        token,
        adminToken,
        adminLabel,
        hwid,
        booting,
        sessionStartedAt,
        hasLicense,
        isAdmin: Boolean(adminToken),
        activate,
        adminLogin,
        logout,
        logoutAdmin,
        refreshLicense
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider');
  return ctx;
}
