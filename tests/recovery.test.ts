// SPDX-License-Identifier: GPL-3.0-or-later
// Đặt lại mật khẩu khi chủ quên: chỉ làm được trên máy cài (token launcher) hoặc bằng lệnh trên máy chủ.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resetPasswordCli } from '../apps/server/src/app/recovery.ts';
import { randomBytes } from 'node:crypto';
import { Db } from '../apps/server/src/db/database.ts';
import { AppContext } from '../apps/server/src/core/context.ts';
import { buildApp } from '../apps/server/src/http/app.ts';
import { setupOwner } from './helpers.ts';

const HOST = '127.0.0.1';
async function open(file = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'holo-rec-'));
  const db = new Db(file ? path.join(dir, 'sport.db') : ':memory:');
  db.migrate();
  const ctx = new AppContext(db, { dataDir: dir, version: 'test', masterKey: randomBytes(32), launcherToken: 'launcher-test-token' });
  const app = await buildApp(ctx);
  const c = await setupOwner(app);
  return {
    app,
    ctx,
    dir,
    me: async () => (await c.req('GET', '/auth/me')).statusCode,
    close: async () => {
      await app.close();
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
const AUDIT = "SELECT meta_json AS m FROM audit_log WHERE action = 'reset_password'";
type Env = Awaited<ReturnType<typeof open>>;
const launcher = (e: Env, method: 'GET' | 'POST', url: string, payload?: object, token = 'launcher-test-token') =>
  e.app.inject({ method, url: '/api/v1/launcher/' + url, headers: { host: HOST, 'x-launcher-token': token }, ...(payload ? { payload } : {}) });
const login = async (e: Env, password: string) =>
  (await e.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { host: HOST }, payload: { username: 'owner', password } })).statusCode;

describe('đặt lại mật khẩu khi chủ quên', () => {
  it('launcher: đổi được mật khẩu, đăng xuất phiên cũ, mở khóa đăng nhập, ghi nhật ký không kèm mật khẩu', async () => {
    const e = await open();
    try {
      expect((await launcher(e, 'GET', 'accounts')).body.trim().split('\t')[0]).toBe('owner');
      expect(await e.me()).toBe(200);
      for (let i = 0; i < 6; i++) await login(e, 'sai-mat-khau');
      expect(await login(e, 'owner12345')).toBe(429);

      const r = await launcher(e, 'POST', 'reset-password', { username: 'OWNER', password: 'mật khẩu "mới" 1' });
      expect(r.statusCode).toBe(200);
      expect(await e.me()).toBe(401);
      expect(await login(e, 'owner12345')).toBe(401);
      expect(await login(e, 'mật khẩu "mới" 1')).toBe(200);
      const logs = e.ctx.db.all<{ m: string }>(AUDIT);
      expect(logs).toHaveLength(1);
      expect(JSON.parse(logs[0]!.m)).toEqual({ username: 'owner', via: 'launcher' });
    } finally {
      await e.close();
    }
  });

  it('từ chối khi sai token, mật khẩu ngắn, tài khoản không phải cao nhất; mật khẩu cũ còn nguyên', async () => {
    const e = await open();
    try {
      expect((await launcher(e, 'GET', 'accounts', undefined, 'sai')).statusCode).toBe(401);
      expect((await launcher(e, 'POST', 'reset-password', { username: 'owner', password: 'matkhau123' }, 'sai')).statusCode).toBe(401);
      expect((await launcher(e, 'POST', 'reset-password', { username: 'owner', password: 'ngan' })).statusCode).toBe(422);
      expect((await launcher(e, 'POST', 'reset-password', {})).statusCode).toBe(422);
      expect((await launcher(e, 'POST', 'reset-password', { username: 'nguoi-la', password: 'matkhau123' })).statusCode).toBe(404);
      expect(await login(e, 'owner12345')).toBe(200);
    } finally {
      await e.close();
    }
  });

  it('lệnh trên máy chủ: cấp mật khẩu tạm khi phần mềm đang chạy', async () => {
    const e = await open(true);
    try {
      const out: string[] = [];
      expect(resetPasswordCli(e.dir, 'sport.db', undefined, (s) => out.push(s))).toBe(0);
      const pass = /Mật khẩu tạm:\s+(\S+)/.exec(out.join('\n'))![1]!;
      expect(pass).toMatch(/^[a-z2-9]{12}$/);
      expect(await e.me()).toBe(401);
      expect(await login(e, pass)).toBe(200);
      expect(resetPasswordCli(e.dir, 'sport.db', 'nguoi-la', () => {})).toBe(1);
      expect(resetPasswordCli(path.join(e.dir, 'khong-co'), 'sport.db', undefined, () => {})).toBe(1);
      expect(await login(e, pass)).toBe(200);
    } finally {
      await e.close();
    }
  });

  it('lệnh và hướng dẫn khớp với bản cài: tên file dữ liệu, tên dịch vụ Docker, mục ở biểu tượng cạnh đồng hồ', () => {
    const root = path.resolve(import.meta.dirname, '..');
    const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
    const main = read('apps/server/src/main.ts');
    expect(main).toContain("new Db(");
    expect(main.split("path.join(dataDir, 'sport.db')").length).toBeGreaterThan(1);
    expect(main).toContain("resetPasswordCli(dataDir, 'sport.db'");
    expect(read('deploy/docker-compose.yml')).toMatch(/^ {2}app:/m);
    expect(read('apps/web/src/components/ForgotPassword.tsx')).toContain('docker compose exec app node server/main.cjs reset-password');
    expect(read('launcher/SportHoloAI.cs')).toContain('menu.Items.Add("Đặt lại mật khẩu", null');
  });
});
