export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, message: string, code = 'ERROR', details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, code = 'BAD_REQUEST') {
  return new AppError(400, message, code);
}

export function notFound(message = 'Không tìm thấy dữ liệu', code = 'NOT_FOUND') {
  return new AppError(404, message, code);
}

export function unauthorized(message = 'Chưa xác thực', code = 'UNAUTHORIZED') {
  return new AppError(401, message, code);
}

export function forbidden(message = 'Không có quyền truy cập', code = 'FORBIDDEN') {
  return new AppError(403, message, code);
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'mr-thien-video';
}
