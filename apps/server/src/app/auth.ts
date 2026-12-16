// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import { permissionsOf, type ChangePasswordInput, type LoginInput, type MeDto, type SetupInput, type SystemRole } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { AppError, conflict, forbidden } from '../core/errors.ts';
import { randomToken, sha256, uuidv7 } from '../core/ids.ts';
import { hashSecret, safeEqual, verifySecret } from '../core/security.ts';

const SESSION_TTL = 30 * 24 * 3600_000;

export function isSetupDone(ctx: AppContext): boolean {
  return !!ctx.db.get('SELECT 1 FROM users LIMIT 1');
}

export function setup(ctx: AppContext, input: z.infer<typeof SetupInput>): void {
  if (isSetupDone(ctx)) throw conflict('ALREADY_SETUP', 'Hệ thống đã được khởi tạo');
  const tok = ctx.opts.server?.setupToken;
  if (tok && !safeEqual(input.setupToken ?? '', tok)) throw forbidden('Mã khởi tạo không đúng');
  const now = ctx.now();
  const id = uuidv7();
  ctx.db.tx(() => {
    ctx.db.run(
      'INSERT INTO users(id, username, full_name, password_hash, role, active, created_at, updated_at) VALUES (?,?,?,?,?,1,?,?)',
      id,
      input.username,
      input.fullName,
      hashSecret(input.password),
      'owner',
      now,
      now,
    );
    ctx.audit({ userId: id, username: input.username, fullName: input.fullName, role: 'owner', sessionId: '' }, 'setup', 'user', id);
  });
  // Mã khởi tạo chỉ dùng một lần: xóa file để không còn nằm trên đĩa.
  if (ctx.opts.server) fs.rmSync(path.join(ctx.opts.dataDir, 'setup-token.txt'), { force: true });
}

export function login(ctx: AppContext, input: z.infer<typeof LoginInput>, ip: string, ua: string): { token: string; me: MeDto } {
  const now = ctx.now();
  const key = input.username.toLowerCase();
  const wait = Math.max(ctx.loginLimiter.check(key, now), ctx.ipLimiter.check(ip, now));
  if (wait > 0) throw new AppError(429, 'TOO_MANY_ATTEMPTS', `Đăng nhập sai nhiều lần, thử lại sau ${wait} giây`);
  const u = ctx.db.get<Row>('SELECT * FROM users WHERE username = ?', input.username);
  if (!u || !u.active || !verifySecret(input.password, u.password_hash)) {
    ctx.loginLimiter.fail(key, now);
    ctx.ipLimiter.fail(ip, now);
    throw new AppError(401, 'BAD_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu');
  }
  ctx.loginLimiter.success(key);
  const token = randomToken();
  const csrf = randomToken(18);
  const sid = sha256(token);
  ctx.db.tx(() => {
    ctx.db.run('DELETE FROM sessions WHERE expires_at < ?', now);
    ctx.db.run(
      'INSERT INTO sessions(id, user_id, csrf, ip, user_agent, created_at, last_seen_at, expires_at) VALUES (?,?,?,?,?,?,?,?)',
      sid,
      u.id,
      csrf,
      ip,
      ua.slice(0, 300),
      now,
      now,
      now + SESSION_TTL,
    );
    ctx.db.run('UPDATE users SET last_login_at = ? WHERE id = ?', now, u.id);
    ctx.audit({ userId: u.id, username: u.username, fullName: u.full_name, role: u.role, sessionId: sid, ip }, 'login', 'user', u.id);
  });
  return { token, me: { id: u.id, username: u.username, fullName: u.full_name, role: u.role, permissions: permissionsOf(u.role), csrfToken: csrf } };
}

export function resolveSession(ctx: AppContext, token: string | undefined): { actor: Actor; csrf: string } | null {
  if (!token) return null;
  const sid = sha256(token);
  const now = ctx.now();
  const r = ctx.db.get<Row>(
    `SELECT s.id, s.csrf, s.expires_at, s.last_seen_at, u.id AS user_id, u.username, u.full_name, u.role, u.active
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
    sid,
  );
  if (!r || r.expires_at < now || !r.active) return null;
  if (now - r.last_seen_at > 60_000) ctx.db.run('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?', now, now + SESSION_TTL, sid);
  return {
    actor: { userId: r.user_id, username: r.username, fullName: r.full_name, role: r.role as SystemRole, sessionId: sid },
    csrf: r.csrf,
  };
}

export function logout(ctx: AppContext, actor: Actor): void {
  ctx.db.run('DELETE FROM sessions WHERE id = ?', actor.sessionId);
}

export function changePassword(ctx: AppContext, actor: Actor, input: z.infer<typeof ChangePasswordInput>): void {
  const u = ctx.db.get<Row>('SELECT password_hash FROM users WHERE id = ?', actor.userId);
  if (!u || !verifySecret(input.current, u.password_hash)) throw new AppError(422, 'BAD_PASSWORD', 'Mật khẩu hiện tại không đúng');
  ctx.db.tx(() => {
    ctx.db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hashSecret(input.next), ctx.now(), actor.userId);
    ctx.db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', actor.userId, actor.sessionId);
    ctx.audit(actor, 'change_password', 'user', actor.userId);
  });
}
