// SPDX-License-Identifier: GPL-3.0-or-later
// Phiên tính giờ qua API (docs/02-dac-ta.md mục 3–6): mở bàn, đồng hồ theo giờ máy chủ, qua khung,
// tạm dừng theo chính sách, đổi bàn, chỉnh giờ, khôi phục sau khởi động lại, chống mở trùng.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { localDayStart, MINUTE, type BillDto, type SessionDto, type TableMapDto } from '../packages/shared/src/index.ts';
import { Client, makeApp, seedVenue, setupOwner, TZ, type Clock } from './helpers.ts';

const D = '2026-12-16';
const at = (hhmm: string, day = D) => {
  const [h, m] = hhmm.split(':').map(Number);
  return localDayStart(day, TZ) + (h! * 60 + m!) * MINUTE;
};

let app: FastifyInstance;
let c: Client;
let clock: Clock;
let pool1: string;
let pool2: string;
let vip: string;
let key = 0;
const k = () => `k${++key}`;

beforeEach(async () => {
  clock = { now: at('17:30') };
  ({ app } = await makeApp({ clock }));
  c = await setupOwner(app);
  ({ pool1, pool2, vip } = await seedVenue(c));
});
afterEach(() => app.close());

const open = (tableId: string, clientKey = k()) => c.ok<SessionDto>('POST', '/sessions', { tableId, clientKey, guests: 2 });
const tableOf = (m: TableMapDto, id: string) => m.areas.flatMap((a) => a.tables).find((t) => t.id === id)!;

async function addUser(role: string, username: string): Promise<Client> {
  await c.ok('POST', '/users', { username, fullName: username, role, password: 'matkhau-test-1' });
  const u = new Client(app);
  await u.login(username, 'matkhau-test-1');
  return u;
}

describe('phiên tính giờ', () => {
  it('BR-T01 chống mở trùng bàn: bàn đang chơi không mở được, gửi lại cùng clientKey trả lại phiên cũ', async () => {
    const s = await open(pool1, 'mo-1');
    const again = await c.ok<SessionDto>('POST', '/sessions', { tableId: pool1, clientKey: 'mo-1', guests: 2 });
    expect(again.sessionId).toBe(s.sessionId);
    const r = await c.req('POST', '/sessions', { tableId: pool1, clientKey: 'mo-2', guests: 2 });
    expect(r.statusCode).toBe(409);
    expect(['TABLE_BUSY', 'COURT_BOOKED']).toContain(r.json().code);
  });

  it('BR-T08 đồng hồ chạy theo giờ máy chủ: sơ đồ bàn trả serverNow, thời gian chơi và tiền tạm tính', async () => {
    await open(pool1);
    clock.now = at('17:45');
    const m = await c.ok<TableMapDto>('GET', '/map');
    expect(m.serverNow).toBe(at('17:45'));
    const t = tableOf(m, pool1);
    expect(t.status).toBe('playing');
    expect(t.runningSince).toBe(at('17:30'));
    expect(t.playMs).toBe(15 * MINUTE);
    expect(t.timeAmount).toBe(25_000); // tối thiểu 30 phút × 50.000đ/giờ
    expect(t.priceNow).toBe(50_000);
  });

  it('BR-T03 qua khung giá thường → cao điểm tách hai đoạn giá', async () => {
    const s = await open(pool1);
    clock.now = at('19:00');
    await c.ok('POST', `/sessions/${s.sessionId}/stop`);
    const bill = await c.ok<BillDto>('GET', `/sessions/${s.sessionId}/bill`);
    expect(bill.timeLines.map((l) => [l.label, l.billedMs / MINUTE, l.amount])).toEqual([
      ['Giờ thường', 30, 25_000],
      ['Cao điểm', 60, 70_000],
    ]);
    expect(bill.timeAmount).toBe(95_000);
  });

  it('BR-T03 qua ngày: phiên chơi qua nửa đêm vẫn liên tục, tách đoạn theo ngày', async () => {
    clock.now = at('22:30');
    const s = await open(pool1);
    clock.now = at('00:30', '2026-12-17');
    const ss = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/stop`);
    expect(ss.time.slices.map((x) => x.day)).toEqual([D, D, '2026-12-17']);
    expect(ss.time.amount).toBe(35_000 + 50_000 + 25_000);
  });

  it('BR-T07 đổi bàn: giữ lịch sử từng đoạn, mỗi đoạn theo bảng giá bàn của nó, sân cũ trống lại', async () => {
    const s = await open(pool1);
    clock.now = at('17:50');
    const moved = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/move`, { tableId: vip });
    expect(moved.table.name).toBe('VIP 1');
    clock.now = at('18:10');
    const st = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/stop`);
    expect(st.segments.map((g) => [g.tableName, g.endReason])).toEqual([
      ['Lỗ 01', 'move'],
      ['VIP 1', 'stop'],
    ]);
    expect(st.time.slices.map((x) => [x.tableName, x.amount])).toEqual([
      ['Lỗ 01', 16_667],
      ['VIP 1', 33_333],
    ]);
    const m = await c.ok<TableMapDto>('GET', '/map');
    expect(tableOf(m, pool1).status).toBe('free');
    expect(tableOf(m, vip).status).toBe('stopped');
    // đổi sang bàn đang có khách bị chặn
    const s2 = await open(pool2);
    const r = await c.req('POST', `/sessions/${s2.sessionId}/move`, { tableId: vip });
    expect(r.statusCode).toBe(409);
  });

  it('BR-T06 tạm dừng theo chính sách: bảng giá không cho thì chặn; có hạn mức thì phần vượt được tính tiền', async () => {
    const v = await open(vip);
    expect((await c.req('POST', `/sessions/${v.sessionId}/pause`, { reason: 'nghe điện thoại' })).statusCode).toBe(409);

    const s = await open(pool1);
    clock.now = at('17:40');
    await c.ok('POST', `/sessions/${s.sessionId}/pause`, { reason: 'ra ngoài' });
    clock.now = at('17:45');
    let m = await c.ok<TableMapDto>('GET', '/map');
    expect(tableOf(m, pool1).status).toBe('paused');
    expect(tableOf(m, pool1).playMs).toBe(10 * MINUTE); // tạm dừng không tính
    await c.ok('POST', `/sessions/${s.sessionId}/resume`);
    clock.now = at('17:50');
    await c.ok('POST', `/sessions/${s.sessionId}/pause`, { reason: 'ăn tối' });
    clock.now = at('18:05'); // dừng 15 phút, chỉ còn 5 phút miễn phí → 10 phút bị tính
    m = await c.ok<TableMapDto>('GET', '/map');
    expect(tableOf(m, pool1).playMs).toBe(25 * MINUTE);
    const r = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/resume`);
    expect(r.pauseLeftMs).toBe(0);
    expect(r.segments[2]!.startedAt).toBe(at('17:55'));
    clock.now = at('18:10');
    const st = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/stop`);
    expect(st.time.rawMs).toBe(30 * MINUTE);
    // hết hạn mức thì không tạm dừng tiếp được
    await c.ok('POST', `/sessions/${s.sessionId}/continue`);
    expect((await c.req('POST', `/sessions/${s.sessionId}/pause`, { reason: 'x' })).json().code).toBe('PAUSE_EXHAUSTED');
  });

  it('BR-T10 chỉnh giờ cần quyền và lý do, lưu giá trị cũ / mới vào nhật ký', async () => {
    const s = await open(pool1);
    clock.now = at('18:00');
    const cashier = await addUser('cashier', 'thungan');
    const seg = s.segments[0]!.id;
    expect((await cashier.req('POST', `/sessions/${s.sessionId}/adjust-time`, { segmentId: seg, field: 'start', at: at('17:40'), reason: 'mở muộn' })).statusCode).toBe(403);
    const manager = await addUser('manager', 'quanly');
    expect((await manager.req('POST', `/sessions/${s.sessionId}/adjust-time`, { segmentId: seg, field: 'start', at: at('17:40'), reason: '' })).statusCode).toBe(422);
    expect((await manager.req('POST', `/sessions/${s.sessionId}/adjust-time`, { segmentId: seg, field: 'start', at: at('18:30'), reason: 'thử tương lai' })).statusCode).toBe(422);
    const r = await manager.ok<SessionDto>('POST', `/sessions/${s.sessionId}/adjust-time`, { segmentId: seg, field: 'start', at: at('17:40'), reason: 'khách vào muộn, nhân viên mở sớm' });
    expect(r.openedAt).toBe(at('17:40'));
    expect(r.time.rawMs).toBe(20 * MINUTE);
    expect(r.adjustments[0]).toMatchObject({ oldValue: at('17:30'), newValue: at('17:40'), userName: 'quanly' });
    const audit = await c.ok<{ action: string; meta: { reason: string } }[]>('GET', '/audit?action=time.adjust');
    expect(audit[0]!.meta.reason).toContain('nhân viên mở sớm');
  });

  it('BR-T09 khôi phục đồng hồ sau khi máy chủ khởi động lại (mốc lưu trong cơ sở dữ liệu)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sport-'));
    const dbPath = path.join(dir, 'sport.db');
    const clk: Clock = { now: at('17:30') };
    const first = await makeApp({ clock: clk, dbPath });
    const c1 = await setupOwner(first.app);
    const ids = await seedVenue(c1);
    await c1.ok('POST', '/sessions', { tableId: ids.pool1, clientKey: 'r1' });
    await first.app.close();
    first.ctx.db.close();

    clk.now = at('18:30');
    const second = await makeApp({ clock: clk, dbPath });
    const c2 = new Client(second.app);
    await c2.login('owner', 'owner12345');
    const m = await c2.ok<TableMapDto>('GET', '/map');
    const t = m.areas[0]!.tables.find((x) => x.id === ids.pool1)!;
    expect(t.status).toBe('playing');
    expect(t.playMs).toBe(60 * MINUTE);
    await second.app.close();
    second.ctx.db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('dừng giờ bấm hai lần không đổi giờ kết thúc; chơi tiếp mở đoạn mới', async () => {
    const s = await open(pool1);
    clock.now = at('18:00');
    await c.ok('POST', `/sessions/${s.sessionId}/stop`);
    clock.now = at('18:10');
    const again = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/stop`);
    expect(again.segments[0]!.endedAt).toBe(at('18:00'));
    const cont = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/continue`);
    expect(cont.timerState).toBe('running');
    expect(cont.segments).toHaveLength(2);
    expect(cont.time.rawMs).toBe(30 * MINUTE);
  });
});
