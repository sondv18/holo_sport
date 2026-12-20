// SPDX-License-Identifier: GPL-3.0-or-later
// Sao lưu cơ sở dữ liệu: VACUUM INTO ra một file .db độc lập (an toàn khi máy chủ đang chạy).
// Chạy hằng ngày và trước khi nâng cấp cấu trúc dữ liệu. Giữ SP_BACKUP_KEEP bản mới nhất mỗi loại.
import fs from 'node:fs';
import path from 'node:path';
import type { AppContext } from './context.ts';
import type { Db } from '../db/database.ts';

export type BackupReason = 'hang-ngay' | 'truoc-nang-cap' | 'thu-cong' | 'thoat';

export interface BackupOptions {
  dir: string;
  keep: number;
}

export function backupOptions(dataDir: string): BackupOptions {
  const keep = Number(process.env.SP_BACKUP_KEEP ?? 14);
  return {
    dir: path.resolve(process.env.SP_BACKUP_DIR || path.join(dataDir, 'backups')),
    keep: Number.isFinite(keep) && keep >= 1 ? Math.floor(keep) : 14,
  };
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Tạo một bản sao lưu, trả đường dẫn file. */
export function createBackup(db: Db, opts: BackupOptions, reason: BackupReason): string {
  fs.mkdirSync(opts.dir, { recursive: true });
  const file = path.join(opts.dir, `sport-${stamp()}-${reason}.db`);
  const tmp = `${file}.tmp`;
  fs.rmSync(tmp, { force: true });
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  fs.renameSync(tmp, file);
  prune(opts, reason);
  return file;
}

function prune(opts: BackupOptions, reason: BackupReason): void {
  const files = fs
    .readdirSync(opts.dir)
    .filter((f) => f.startsWith('sport-') && f.endsWith(`-${reason}.db`))
    .sort();
  for (const f of files.slice(0, Math.max(0, files.length - opts.keep))) fs.rmSync(path.join(opts.dir, f), { force: true });
}

export function listBackups(opts: BackupOptions): { name: string; size: number; createdAt: number }[] {
  if (!fs.existsSync(opts.dir)) return [];
  return fs
    .readdirSync(opts.dir)
    .filter((f) => /^sport-.*\.db$/.test(f))
    .map((name) => {
      const st = fs.statSync(path.join(opts.dir, name));
      return { name, size: st.size, createdAt: st.mtimeMs };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Kiểm tra mỗi giờ; quá 20 giờ từ bản gần nhất thì sao lưu. */
export function scheduleDailyBackup(ctx: AppContext, opts: BackupOptions, log: (msg: string, err?: unknown) => void): NodeJS.Timeout {
  const tick = () => {
    const last = Number(ctx.getMeta('last_backup_at') ?? 0);
    if (Date.now() - last < 20 * 3600_000) return;
    try {
      const f = createBackup(ctx.db, opts, 'hang-ngay');
      ctx.setMeta('last_backup_at', String(Date.now()));
      log(`backup ok: ${f}`);
    } catch (e) {
      log('backup failed', e);
    }
  };
  setTimeout(tick, 60_000).unref();
  const t = setInterval(tick, 3600_000);
  t.unref();
  return t;
}

/** Ngày theo giờ máy chạy phần mềm, dạng yyyymmdd (tên file nhật ký; không dùng toISOString vì đó là giờ UTC). */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}
