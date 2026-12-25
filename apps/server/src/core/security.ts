// SPDX-License-Identifier: GPL-3.0-or-later
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 32;

export function hashSecret(secret: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(secret, salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifySecret(secret: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(secret, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Giới hạn số lần thử sai theo khóa (username/ip). Bộ nhớ trong tiến trình là đủ cho app 1 máy. */
export class RateLimiter {
  private fails = new Map<string, { count: number; lockedUntil: number }>();
  constructor(
    private readonly maxFails = 5,
    private readonly baseLockMs = 30_000,
  ) {}

  check(key: string, now: number): number {
    const f = this.fails.get(key);
    if (f && f.lockedUntil > now) return Math.ceil((f.lockedUntil - now) / 1000);
    return 0;
  }
  fail(key: string, now: number): void {
    const f = this.fails.get(key) ?? { count: 0, lockedUntil: 0 };
    f.count++;
    if (f.count >= this.maxFails) {
      const level = f.count - this.maxFails;
      f.lockedUntil = now + this.baseLockMs * 2 ** Math.min(level, 6);
    }
    this.fails.set(key, f);
  }
  success(key: string): void {
    this.fails.delete(key);
  }
  /** Mở khóa tất cả (sau khi đặt lại mật khẩu ngay trên máy cài). */
  clear(): void {
    this.fails.clear();
  }
}

/** So sánh chuỗi bí mật không lộ thời gian (mã khởi tạo, token). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
