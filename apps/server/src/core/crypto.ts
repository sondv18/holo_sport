// SPDX-License-Identifier: GPL-3.0-or-later
// Mã hóa thông tin bí mật bằng AES-256-GCM. Khóa chính nằm ngoài file SQLite:
// file secret.key trong thư mục dữ liệu (chạy trên máy) hoặc biến môi trường SP_SECRET (VPS).
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function loadMasterKey(dataDir: string, envSecret?: string): Buffer {
  if (envSecret && envSecret.trim()) return createHash('sha256').update(envSecret.trim()).digest();
  const file = path.join(dataDir, 'secret.key');
  try {
    const b = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'base64');
    if (b.length === 32) return b;
  } catch {
    /* chưa có */
  }
  const k = randomBytes(32);
  fs.writeFileSync(file, k.toString('base64'), { mode: 0o600 });
  return k;
}

/** Trả chuỗi "v1.<iv>.<tag>.<dữ liệu>" (base64url). */
export function encryptSecret(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), enc.toString('base64url')].join('.');
}

export function decryptSecret(key: Buffer, packed: string): string {
  const [v, iv, tag, data] = packed.split('.');
  if (v !== 'v1' || !iv || !tag || data === undefined) throw new Error('Dữ liệu mã hóa không hợp lệ');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

/** Hiển thị gợi ý key: "sk-…a1b2". */
export function keyHint(k: string): string {
  if (k.length <= 8) return '••••';
  return `${k.slice(0, 3)}…${k.slice(-4)}`;
}
