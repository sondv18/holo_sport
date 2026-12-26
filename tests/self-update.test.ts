// SPDX-License-Identifier: GPL-3.0-or-later
// Cập nhật ngay: chỉ nhận đúng bộ cài của bản phát hành, sai mã kiểm tra thì xóa, sao lưu trước khi giao cho launcher.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanUpdates, pickSetup } from '../apps/server/src/app/selfUpdate.ts';
import { makeApp, setupOwner, type TestApp } from './helpers.ts';

const BYTES = Buffer.from('noi dung bo cai gia '.repeat(500));
const SHA = createHash('sha256').update(BYTES).digest('hex');
const NAME = 'SportHoloAI-9.0.1-Setup.exe';
const release = (over: object = {}, tag = 'v9.0.1') => ({
  tag_name: tag,
  html_url: 'https://github.com/sondv18/holo_sport/releases/tag/' + tag,
  assets: [{ name: NAME, size: BYTES.length, digest: 'sha256:' + SHA, browser_download_url: `https://github.com/sondv18/holo_sport/releases/download/v9.0.1/${NAME}`, ...over }],
});

let env: TestApp & { dir: string; close: () => Promise<void> };
let exits: number[];
async function open(selfUpdate = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'holoupd-'));
  const a = await makeApp();
  Object.assign(a.ctx.opts, { dataDir: dir, selfUpdate, exit: (c: number) => void exits.push(c) });
  env = {
    ...a,
    dir,
    close: async () => {
      await a.app.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  const c = await setupOwner(a.app);
  return { get: (u: string) => c.req('GET', u), post: (u: string) => c.req('POST', u, {}), lan: (u: string) => a.app.inject({ method: 'POST', url: '/api/v1' + u, remoteAddress: '192.168.1.20', headers: { host: '127.0.0.1', cookie: c.cookie, 'x-csrf-token': c.csrf }, payload: {} }) };
}
const github = (rel: unknown, file: () => Response | Promise<Response> = () => new Response(BYTES)) =>
  vi.stubGlobal('fetch', vi.fn(async (u: string) => (String(u).startsWith('https://api.github.com/') ? Response.json(rel) : file())));
const settled = async (c: Awaited<ReturnType<typeof open>>) => {
  let s: any;
  await vi.waitFor(async () => {
    s = (await c.get('/system/update/status')).json();
    expect(s.phase).not.toBe('downloading');
  });
  return s;
};
const files = () => (fs.existsSync(path.join(env.dir, 'updates')) ? fs.readdirSync(path.join(env.dir, 'updates')) : []);

beforeEach(() => {
  exits = [];
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await env?.close();
});

describe('cập nhật ngay trong phần mềm', () => {
  it('tải, kiểm tra, sao lưu rồi thoát với mã 10 để launcher mở bộ cài', async () => {
    const c = await open();
    github(release());
    expect((await c.post('/system/update/install')).statusCode).toBe(409);
    expect((await c.post('/system/update/start')).statusCode).toBe(200);
    expect(await settled(c)).toMatchObject({ phase: 'ready', version: '9.0.1', received: BYTES.length });
    expect(exits).toEqual([]); // tải xong chưa đóng phần mềm
    const r = await c.post('/system/update/install');
    expect(r.json()).toMatchObject({ ok: true, version: '9.0.1' });
    expect(exits).toEqual([10]);
    expect(fs.readFileSync(path.join(env.dir, 'updates', 'ready.txt'), 'utf8')).toBe(NAME);
    expect(fs.readFileSync(path.join(env.dir, 'updates', NAME)).equals(BYTES)).toBe(true);
    expect(fs.readdirSync(path.join(env.dir, 'backups')).some((f) => f.includes('truoc-nang-cap'))).toBe(true);
    cleanUpdates(env.ctx);
    expect(files()).toEqual([]);
  });

  it('file sai mã SHA-256, thiếu hoặc thừa dữ liệu: xóa file, không cài được', async () => {
    const c = await open();
    const bad = Buffer.from(BYTES);
    bad[5] = bad[5]! ^ 1;
    for (const body of [bad, BYTES.subarray(0, 100), Buffer.concat([BYTES, BYTES])]) {
      github(release(), () => new Response(new Uint8Array(body)));
      await c.post('/system/update/start');
      expect((await settled(c)).phase).toBe('error');
      expect(files()).toEqual([]);
      expect((await c.post('/system/update/install')).statusCode).toBe(409);
    }
    expect(exits).toEqual([]);
  });

  it('mất mạng khi tải: báo lỗi, thử lại được', async () => {
    const c = await open();
    github(release(), () => Promise.reject(new Error('mất mạng')));
    await c.post('/system/update/start');
    expect((await settled(c)).phase).toBe('error');
    github(release());
    await c.post('/system/update/start');
    expect((await settled(c)).phase).toBe('ready');
  });

  it('sao lưu lỗi thì không đóng phần mềm', async () => {
    const c = await open();
    github(release());
    await c.post('/system/update/start');
    await settled(c);
    fs.rmSync(path.join(env.dir, 'backups'), { recursive: true, force: true });
    fs.writeFileSync(path.join(env.dir, 'backups'), 'chặn thư mục');
    expect((await c.post('/system/update/install')).statusCode).toBeGreaterThanOrEqual(500);
    expect(exits).toEqual([]);
    expect((await c.get('/system/update/status')).json().phase).toBe('ready');
  });

  it('bản portable/máy chủ không tự cập nhật; bản cũ hơn không cài; người không phải chủ không có quyền', async () => {
    let c = await open(false);
    github(release());
    expect((await c.post('/system/update/start')).json().code).toBe('UPDATE_UNSUPPORTED');
    await env.close();
    c = await open();
    github({ ...release(), tag_name: 'v1.0.0' });
    expect((await c.post('/system/update/start')).json().code).toBe('UPDATE_NOT_FOUND');
    github(release());
    expect((await c.lan('/system/update/start')).statusCode).toBe(403); // điện thoại trong mạng LAN
    env.ctx.db.exec('PRAGMA ignore_check_constraints = 1');
    env.ctx.db.run("UPDATE users SET role = 'manager'");
    for (const u of ['start', 'install']) expect((await c.post('/system/update/' + u)).statusCode).toBe(403);
    expect(exits).toEqual([]);
  });

  it('pickSetup chỉ nhận bộ cài đúng tên, đúng địa chỉ, có mã SHA-256', () => {
    expect(pickSetup(release())).toMatchObject({ version: '9.0.1', sha256: SHA });
    for (const bad of [{ digest: null }, { digest: 'md5:abc' }, { name: 'khac.exe' }, { size: 0 }, { size: 1e12 }, { browser_download_url: 'https://vi-du.test/' + NAME }]) expect(pickSetup(release(bad))).toBeNull();
    expect(pickSetup(release({}, 'v9.0.1/../x'))).toBeNull();
    expect(pickSetup({})).toBeNull();
  });
});
