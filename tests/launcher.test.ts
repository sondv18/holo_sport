// SPDX-License-Identifier: GPL-3.0-or-later
// API cho launcher bản Windows: chỉ gọi được bằng token trong file cục bộ, không bằng phiên đăng nhập.
import { describe, expect, it } from 'vitest';
import { makeApp, setupOwner } from './helpers.ts';

describe('launcher API', () => {
  it('requires the local launcher token', async () => {
    const t = await makeApp();
    try {
      const call = (token?: string) =>
        t.app.inject({ method: 'POST', url: '/api/v1/launcher/backup', headers: { host: '127.0.0.1', ...(token ? { 'x-launcher-token': token } : {}) }, payload: {} });
      // Bản VPS không có token: luôn từ chối
      expect((await call('x')).statusCode).toBe(401);

      (t.ctx.opts as { launcherToken?: string }).launcherToken = 'tok-123';
      expect((await call()).statusCode).toBe(401);
      expect((await call('sai')).statusCode).toBe(401);
      // Chưa tạo tài khoản chủ: không sao lưu
      expect((await call('tok-123')).json()).toEqual({ ok: false });

      // Đăng nhập rồi vẫn không gọi được nếu thiếu token
      const owner = await setupOwner(t.app);
      expect((await owner.req('POST', '/launcher/backup', {})).statusCode).toBe(401);

      // Mở bằng trình duyệt (bản chạy trên máy): đúng địa chỉ, chặn đường dẫn lạ
      process.env.SP_NO_OPEN = '1';
      const ok = await owner.ok('POST', '/system/open-browser', { path: '/settings?tab=shop&x=1' });
      expect(ok.url).toBe('http://127.0.0.1/settings?tab=shop&x=1');
      expect((await owner.req('POST', '/system/open-browser', { path: 'https://evil.example' })).statusCode).toBe(422);
      expect((await owner.req('POST', '/system/open-browser', { path: '/a"b' })).statusCode).toBe(422);
      // Chưa đăng nhập: không được
      expect((await t.app.inject({ method: 'POST', url: '/api/v1/system/open-browser', headers: { host: '127.0.0.1' }, payload: { path: '/' } })).statusCode).toBe(401);
    } finally {
      delete process.env.SP_NO_OPEN;
      await t.app.close();
    }
  });
});
