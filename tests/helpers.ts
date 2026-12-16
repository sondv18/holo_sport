// SPDX-License-Identifier: GPL-3.0-or-later
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Db } from '../apps/server/src/db/database.ts';
import { AppContext } from '../apps/server/src/core/context.ts';
import { buildApp } from '../apps/server/src/http/app.ts';

export interface TestApp {
  app: FastifyInstance;
  ctx: AppContext;
}

/** Đồng hồ giả lập cho test tính giờ: clock.now đổi được giữa các bước. */
export interface Clock {
  now: number;
}

export async function makeApp(opts: { clock?: Clock; dbPath?: string } = {}): Promise<TestApp> {
  const db = new Db(opts.dbPath ?? ':memory:');
  db.migrate();
  const clock = opts.clock;
  const ctx = new AppContext(db, { dataDir: '.', version: 'test', masterKey: randomBytes(32), now: clock ? () => clock.now : undefined });
  const app = await buildApp(ctx);
  return { app, ctx };
}

/** Phiên đăng nhập: giữ cookie + CSRF, gọi API gọn. */
export class Client {
  cookie = '';
  csrf = '';
  constructor(private app: FastifyInstance) {}

  async login(username: string, password: string) {
    const r = await this.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { host: '127.0.0.1' }, payload: { username, password } });
    if (r.statusCode !== 200) throw new Error(`login ${r.statusCode} ${r.body}`);
    this.cookie = String(r.headers['set-cookie']).split(';')[0]!;
    this.csrf = r.json().csrfToken;
    return r.json();
  }

  async req(method: string, url: string, payload?: unknown) {
    const r = await this.app.inject({
      method: method as any,
      url: '/api/v1' + url,
      headers: { host: '127.0.0.1', cookie: this.cookie, 'x-csrf-token': this.csrf },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
    return r;
  }
  async ok<T = any>(method: string, url: string, payload?: unknown): Promise<T> {
    const r = await this.req(method, url, payload);
    if (r.statusCode >= 300) throw new Error(`${method} ${url} → ${r.statusCode} ${r.body}`);
    return r.json() as T;
  }
}

export async function setupOwner(app: FastifyInstance): Promise<Client> {
  const r = await app.inject({
    method: 'POST',
    url: '/api/v1/setup',
    headers: { host: '127.0.0.1' },
    payload: { fullName: 'Chủ', username: 'owner', password: 'owner12345' },
  });
  if (r.statusCode !== 200) throw new Error(r.body);
  const c = new Client(app);
  await c.login('owner', 'owner12345');
  return c;
}

export const TZ = 'Asia/Ho_Chi_Minh';

/** Cơ sở mẫu cho test: bảng giá lỗ (thường 50k, cao điểm 18–23h 70k, làm tròn 5 phút, tối thiểu 30, tạm dừng 10 phút), VIP 100k. */
export async function seedVenue(cl: Client) {
  await cl.ok('PUT', '/shop', { name: 'Sport Test', timezone: TZ, requireShift: true });
  const area = await cl.ok<{ id: string }>('POST', '/areas', { name: 'Tầng 1' });
  const poolPlan = await cl.ok<{ id: string }>('POST', '/rate-plans', {
    name: 'Bàn lỗ',
    basePricePerHour: 50_000,
    bands: [{ label: 'Cao điểm', days: 127, startMin: 18 * 60, endMin: 23 * 60, pricePerHour: 70_000, peak: true }],
    roundingMinutes: 5,
    roundingMode: 'up',
    minMinutes: 30,
    pausePolicy: 'limited',
    maxPauseMinutes: 10,
    amountRound: 1000,
  });
  const vipPlan = await cl.ok<{ id: string }>('POST', '/rate-plans', { name: 'VIP', basePricePerHour: 100_000, roundingMinutes: 1, amountRound: 1, pausePolicy: 'none' });
  const tPool = await cl.ok<{ id: string }>('POST', '/table-types', { name: 'Lỗ', ratePlanId: poolPlan.id });
  const tVip = await cl.ok<{ id: string }>('POST', '/table-types', { name: 'VIP', ratePlanId: vipPlan.id });
  const a = await cl.ok<{ id: string }>('POST', '/tables', { areaId: area.id, typeId: tPool.id, name: 'Lỗ 01' });
  const b = await cl.ok<{ id: string }>('POST', '/tables', { areaId: area.id, typeId: tPool.id, name: 'Lỗ 02' });
  const v = await cl.ok<{ id: string }>('POST', '/tables', { areaId: area.id, typeId: tVip.id, name: 'VIP 1' });
  return { pool1: a.id, pool2: b.id, vip: v.id };
}

