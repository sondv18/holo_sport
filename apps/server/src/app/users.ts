// SPDX-License-Identifier: GPL-3.0-or-later
// Tài khoản đăng nhập. Chủ sân tạo tài khoản cho quản lý, lễ tân, nhân viên sân.
import type { z } from 'zod';
import type { UserDto, UserInput } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { hashSecret } from '../core/security.ts';
import { requirePerm } from './perm.ts';

function userDto(r: Row): UserDto {
  return { id: r.id, username: r.username, fullName: r.full_name, role: r.role, active: !!r.active, lastLoginAt: r.last_login_at, createdAt: r.created_at };
}

export function listUsers(ctx: AppContext, actor: Actor): UserDto[] {
  requirePerm(actor, 'users.manage');
  return ctx.db.all<Row>('SELECT * FROM users ORDER BY active DESC, full_name COLLATE NOCASE').map(userDto);
}

export function saveUser(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof UserInput>): UserDto {
  requirePerm(actor, 'users.manage');
  const now = ctx.now();
  if (!id) {
    if (!input.password) throw badRequest('Nhập mật khẩu cho tài khoản mới');
    if (ctx.db.get('SELECT 1 FROM users WHERE username = ?', input.username)) throw conflict('USERNAME_TAKEN', 'Tên đăng nhập đã có');
    const nid = uuidv7();
    ctx.db.tx(() => {
      ctx.db.run(
        'INSERT INTO users(id, username, full_name, password_hash, role, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
        nid,
        input.username,
        input.fullName,
        hashSecret(input.password!),
        input.role,
        input.active ? 1 : 0,
        now,
        now,
      );
      ctx.audit(actor, 'user.create', 'user', nid, { username: input.username, role: input.role });
    });
    return userDto(ctx.db.get<Row>('SELECT * FROM users WHERE id = ?', nid)!);
  }
  const cur = ctx.db.get<Row>('SELECT * FROM users WHERE id = ?', id);
  if (!cur) throw notFound('Người dùng');
  // Tài khoản chủ sân: giữ vai trò, không khóa được
  if (cur.role === 'owner' && !input.active) throw forbidden('Không khóa được tài khoản chủ sân');
  const role = cur.role === 'owner' ? 'owner' : input.role;
  if (ctx.db.get('SELECT 1 FROM users WHERE username = ? AND id <> ?', input.username, id)) throw conflict('USERNAME_TAKEN', 'Tên đăng nhập đã có');
  ctx.db.tx(() => {
    ctx.db.run(
      'UPDATE users SET username = ?, full_name = ?, role = ?, active = ?, updated_at = ? WHERE id = ?',
      input.username,
      input.fullName,
      role,
      cur.role === 'owner' ? 1 : input.active ? 1 : 0,
      now,
      id,
    );
    if (input.password) {
      ctx.db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashSecret(input.password), id);
      ctx.db.run('DELETE FROM sessions WHERE user_id = ?', id);
    }
    if (!input.active && cur.role !== 'owner') ctx.db.run('DELETE FROM sessions WHERE user_id = ?', id);
    ctx.audit(actor, 'user.update', 'user', id, { role, active: input.active, passwordChanged: !!input.password });
  });
  return userDto(ctx.db.get<Row>('SELECT * FROM users WHERE id = ?', id)!);
}
