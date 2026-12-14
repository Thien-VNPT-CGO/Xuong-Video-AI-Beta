export const LICENSE_TOKEN_KEY = 'mt_license_token';
export const ADMIN_TOKEN_KEY = 'mt_admin_token';
export const LICENSE_CACHE_KEY = 'mt_license_cache';
export const HWID_KEY = 'mt_hwid';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
  admin?: boolean;
  formData?: FormData;
}

const AUTH_INVALID_CODES = new Set([
  'TOKEN_INVALID',
  'TOKEN_WRONG_ROLE',
  'LICENSE_NOT_FOUND',
  'LICENSE_REVOKED',
  'LICENSE_EXPIRED',
  'HWID_MISMATCH',
  'ADMIN_TOKEN_INVALID'
]);

export function getToken(admin = false): string | null {
  return localStorage.getItem(admin ? ADMIN_TOKEN_KEY : LICENSE_TOKEN_KEY);
}

async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const token = options.token !== undefined ? options.token : getToken(options.admin);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!options.formData && options.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: options.method ?? (options.body || options.formData ? 'POST' : 'GET'),
      headers,
      body: options.formData ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined)
    });
  } catch {
    throw new ApiError(0, 'Không kết nối được máy chủ. Kiểm tra server đang chạy (npm run dev).', 'NETWORK');
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message =
      data?.error?.message || data?.message || (typeof text === 'string' && text ? text.slice(0, 300) : `Lỗi HTTP ${res.status}`);
    const code = data?.error?.code || data?.code || 'ERROR';

    if (token && res.status === 401 && AUTH_INVALID_CODES.has(code)) {
      window.dispatchEvent(
        new CustomEvent('auth:invalid', { detail: { message, code, admin: Boolean(options.admin) } })
      );
    }
    throw new ApiError(res.status, message, code);
  }

  return data as T;
}

export const api = request;

export function apiAdmin<T>(path: string, options: Omit<ApiOptions, 'admin'> = {}) {
  return request<T>(path, { ...options, admin: true });
}

export function apiLicense<T>(path: string, options: Omit<ApiOptions, 'admin'> = {}) {
  return request<T>(path, options);
}

export async function uploadImage(file: File): Promise<{ url: string; fileName: string; size: number }> {
  const fd = new FormData();
  fd.append('file', file);
  return request('/uploads', { method: 'POST', formData: fd });
}

export function imageUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  return url;
}
