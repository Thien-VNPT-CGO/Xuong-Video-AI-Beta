import crypto from 'node:crypto';
import { masterKey } from '../config.js';

/** AES-256-GCM encrypt → "v1:<iv>:<tag>:<cipher>" (base64 parts) */
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

export function decryptSecret(payload: string | null | undefined): string {
  if (!payload) return '';
  try {
    const [version, ivB64, tagB64, dataB64] = payload.split(':');
    if (version !== 'v1' || !ivB64 || !tagB64 || !dataB64) return payload;
    const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function randomHex(bytes = 4): string {
  return crypto.randomBytes(bytes).toString('hex').toUpperCase();
}

export function randomDigits(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += crypto.randomInt(0, 10).toString();
  return out;
}

export function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateGatewayKey(): string {
  return `gwk_live_${crypto.randomBytes(24).toString('hex')}`;
}

export function maskSecret(value: string, visible = 4): string {
  if (!value) return '';
  if (value.length <= visible) return '••••';
  return '••••••' + value.slice(-visible);
}
