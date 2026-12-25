// SPDX-License-Identifier: GPL-3.0-or-later
// Đặt lại mật khẩu tài khoản cao nhất khi chủ quên. Chỉ làm được ngay trên máy cài phần mềm:
//   - Windows: biểu tượng cạnh đồng hồ > Đặt lại mật khẩu (API /launcher/*, xác thực bằng token trong file cục bộ)
//   - VPS: docker compose exec <dịch vụ> node server/main.cjs reset-password [tên đăng nhập]
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppContext } from '../core/context.ts';
import { AppError } from '../core/errors.ts';
import { hashSecret } from '../core/security.ts';
import { Db, type Row } from '../db/database.ts';

export interface TopAccount {
  id: string;
  username: string;
  fullName: string;
}

/** Các tài khoản cao nhất đang hoạt động (tài khoản khác do người này đặt lại trong phần mềm). */
export function topAccounts(ctx: AppContext): TopAccount[] {
  return ctx.db
    .all<Row>("SELECT id, username, full_name FROM users WHERE role = 'owner' AND active = 1 ORDER BY created_at")
    .map((r) => ({ id: r.id, username: r.username, fullName: r.full_name }));
}

/** Đặt mật khẩu mới, đăng xuất mọi thiết bị của tài khoản đó, mở khóa đăng nhập sai nhiều lần, ghi nhật ký. */
export function resetTopPassword(ctx: AppContext, username: string, password: string, via: 'launcher' | 'cli'): void {
  if (password.length < 8 || password.length > 128) throw new AppError(422, 'BAD_PASSWORD', 'Mật khẩu mới phải từ 8 đến 128 ký tự');
  const u = topAccounts(ctx).find((a) => a.username.toLowerCase() === username.trim().toLowerCase());
  if (!u) throw new AppError(404, 'NOT_FOUND', 'Không có tài khoản chủ hoặc quản trị với tên đăng nhập này');
  const now = ctx.now();
  ctx.db.tx(() => {
    ctx.db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hashSecret(password), now, u.id);
    ctx.db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
    ctx.audit(null, 'reset_password', 'user', u.id, { username: u.username, via });
  });
  ctx.loginLimiter.clear();
  ctx.ipLimiter.clear();
}

/** Mật khẩu tạm dễ đọc: bỏ các ký tự dễ nhầm (0/O, 1/l/I). */
export function tempPassword(): string {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  return [...randomBytes(12)].map((b) => abc[b % 32]).join('');
}

/** Lệnh reset-password chạy trên máy chủ. Trả về mã thoát. */
export function resetPasswordCli(dataDir: string, dbFile: string, username?: string, out: (s: string) => void = console.log): number {
  const file = path.join(dataDir, dbFile);
  if (!fs.existsSync(file)) {
    out(`Chưa có dữ liệu tại ${file}`);
    return 1;
  }
  const db = new Db(file);
  try {
    const ctx = new AppContext(db, { dataDir, version: 'cli', masterKey: Buffer.alloc(32) });
    const list = topAccounts(ctx);
    if (!list.length) {
      out('Chưa tạo tài khoản chủ hoặc quản trị. Hãy mở trang web để thiết lập lần đầu.');
      return 1;
    }
    const pick = username ?? (list.length === 1 ? list[0]!.username : null);
    if (!pick) {
      out('Có nhiều tài khoản. Chạy lại lệnh, thêm tên đăng nhập ở cuối:');
      for (const a of list) out(`  ${a.username}  (${a.fullName})`);
      return 1;
    }
    const password = tempPassword();
    try {
      resetTopPassword(ctx, pick, password, 'cli');
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      out(e.message);
      return 1;
    }
    out(`Tên đăng nhập: ${pick}`);
    out(`Mật khẩu tạm:  ${password}`);
    out('Hãy đăng nhập rồi đổi mật khẩu ngay. Các thiết bị đang đăng nhập tài khoản này đã bị đăng xuất.');
    out('Nếu trang web vẫn báo đăng nhập sai nhiều lần: chờ hết thời gian khóa rồi thử lại.');
    return 0;
  } finally {
    db.close();
  }
}
