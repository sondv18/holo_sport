// SPDX-License-Identifier: GPL-3.0-or-later
import { EventEmitter } from 'node:events';
import type { SystemRole } from '@sport/shared';
import type { Db, Row } from '../db/database.ts';
import { uuidv7 } from './ids.ts';
import { RateLimiter } from './security.ts';

export interface Actor {
  userId: string;
  username: string;
  fullName: string;
  role: SystemRole;
  sessionId: string;
  ip?: string;
}

export interface ServerOptions {
  /** Tên miền được phép (Host/Origin). localhost luôn được phép. */
  allowedHosts: string[];
  secureCookie: boolean;
  /** Mã một lần để tạo tài khoản chủ lần đầu (chống người lạ chiếm máy chủ mới cài). */
  setupToken: string;
}

export interface AppOptions {
  dataDir: string;
  version: string;
  webDir?: string | null;
  now?: () => number;
  /** Khóa chính 32 byte để mã hóa thông tin nhạy cảm */
  masterKey: Buffer;
  server?: ServerOptions | null;
  /** Bản chạy trên máy Windows: token để launcher (biểu tượng khay) gọi sao lưu / tắt máy chủ. */
  launcherToken?: string | null;
  /** Launcher mở được bộ cài mới (bản cài Windows, không phải portable/máy chủ). */
  selfUpdate?: boolean;
  /** Kết thúc tiến trình sau khi trả lời (test thay bằng hàm giả). */
  exit?: (code: number) => void;
}

export class AppContext {
  readonly loginLimiter = new RateLimiter(5, 30_000);
  readonly ipLimiter = new RateLimiter(20, 60_000);
  /** Sự kiện cho các màn hình đang mở (SSE /events): 'tables', 'menu', 'orders', 'kitchen'. */
  readonly events = new EventEmitter().setMaxListeners(500);

  /** Báo các màn hình tải lại phần dữ liệu đã đổi. */
  notify(...kinds: ('tables' | 'menu' | 'orders' | 'kitchen' | 'bookings')[]): void {
    for (const k of kinds) this.events.emit('change', k);
  }

  constructor(
    readonly db: Db,
    readonly opts: AppOptions,
  ) {}

  get isServer(): boolean {
    return !!this.opts.server;
  }

  now(): number {
    return this.opts.now ? this.opts.now() : Date.now();
  }

  getSetting<T>(key: string, fallback: T): T {
    const r = this.db.get<Row>('SELECT value_json FROM settings WHERE key = ?', key);
    return r ? (JSON.parse(r.value_json) as T) : fallback;
  }
  setSetting(key: string, value: unknown): void {
    this.db.run(
      `INSERT INTO settings(key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      key,
      JSON.stringify(value),
      this.now(),
    );
  }

  getMeta(key: string): string | null {
    return this.db.get<Row>('SELECT value FROM app_meta WHERE key = ?', key)?.value ?? null;
  }
  setMeta(key: string, value: string): void {
    this.db.run('INSERT INTO app_meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  }

  audit(actor: Actor | null, action: string, entityType: string | null, entityId: string | null, meta?: unknown): void {
    this.db.run(
      'INSERT INTO audit_log(id, user_id, action, entity_type, entity_id, meta_json, ip, created_at) VALUES (?,?,?,?,?,?,?,?)',
      uuidv7(),
      actor?.userId ?? null,
      action,
      entityType,
      entityId,
      meta === undefined ? null : JSON.stringify(meta),
      actor?.ip ?? null,
      this.now(),
    );
  }
}
