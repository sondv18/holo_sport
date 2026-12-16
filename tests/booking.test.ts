// SPDX-License-Identifier: GPL-3.0-or-later
// Lịch đặt sân qua API (docs/02-dac-ta.md mục 3–5): đặt lẻ, chống trùng, giữ chỗ có hạn, cọc, đổi giờ,
// gia hạn, hủy / không đến theo chính sách, đặt định kỳ, khóa bảo trì, vãng lai, nhận sân & tính tiền
// khi đến muộn / về sớm / chơi vượt giờ, đổi sân khi đang chơi, ghi nợ & thu nợ.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { localDayStart, MINUTE, type BillDto, type BookingDto, type CalendarDto, type DebtRowDto, type InvoiceDto, type SeriesDto, type SeriesPreviewDto, type SessionDto, type ShiftDto } from '../packages/shared/src/index.ts';
import { Client, makeApp, setupOwner, TZ, type Clock } from './helpers.ts';

const D = '2026-12-16'; // thứ Tư
const at = (hhmm: string, day = D) => {
  const [h, m] = hhmm.split(':').map(Number);
  return localDayStart(day, TZ) + (h! * 60 + m!) * MINUTE;
};

let app: FastifyInstance;
let c: Client;
let clock: Clock;
let s1: string;
let s2: string;
let key = 0;
const k = () => `k${++key}`;

beforeEach(async () => {
  clock = { now: at('10:00') };
  ({ app } = await makeApp({ clock }));
  c = await setupOwner(app);
  await c.ok('PUT', '/shop', { name: 'Sport Test', timezone: TZ, requireShift: true, openMin: 6 * 60, closeMin: 23 * 60 });
  const area = await c.ok<{ id: string }>('POST', '/areas', { name: 'Cụm A' });
  // Sân 5: thường 300k/giờ; T2–T6 17–22h cao điểm 400k; T7, CN cả ngày 350k; tối thiểu 60 phút
  const plan = await c.ok<{ id: string }>('POST', '/rate-plans', {
    name: 'Sân 5',
    basePricePerHour: 300_000,
    bands: [
      { label: 'Cao điểm', days: 62, startMin: 17 * 60, endMin: 22 * 60, pricePerHour: 400_000, peak: true },
      { label: 'Cuối tuần', days: 65, startMin: 0, endMin: 1440, pricePerHour: 350_000, peak: false },
    ],
    roundingMinutes: 1,
    minMinutes: 60,
    amountRound: 1000,
  });
  const type = await c.ok<{ id: string }>('POST', '/table-types', { name: 'Sân 5 người', ratePlanId: plan.id });
  s1 = (await c.ok<{ id: string }>('POST', '/tables', { areaId: area.id, typeId: type.id, name: 'Sân 1' })).id;
  s2 = (await c.ok<{ id: string }>('POST', '/tables', { areaId: area.id, typeId: type.id, name: 'Sân 2' })).id;
  await c.ok('POST', '/shifts', { openingCash: 0 });
});
afterEach(() => app.close());

const book = (tableId: string, from: string, to: string, extra: Record<string, unknown> = {}, day = D) =>
  c.ok<BookingDto>('POST', '/bookings', { clientKey: k(), tableId, start: at(from, day), end: at(to, day), customerName: 'Anh Nam', phone: '0901234567', ...extra });

async function addUser(role: string, username: string): Promise<Client> {
  await c.ok('POST', '/users', { username, fullName: username, role, password: 'matkhau-test-1' });
  const u = new Client(app);
  await u.login(username, 'matkhau-test-1');
  return u;
}

describe('lịch đặt sân', () => {
  it('BR-B01 khung giờ: theo bước lịch, đủ thời lượng tối thiểu', async () => {
    const r1 = await c.req('POST', '/bookings', { clientKey: k(), tableId: s1, start: at('18:15'), end: at('19:15'), customerName: 'A' });
    expect(r1.statusCode).toBe(422);
    const r2 = await c.req('POST', '/bookings', { clientKey: k(), tableId: s1, start: at('18:00'), end: at('18:30'), customerName: 'A' });
    expect(r2.statusCode).toBe(422);
    expect(r2.json().message).toContain('tối thiểu 60');
    const r3 = await c.req('POST', '/bookings', { clientKey: k(), tableId: s1, start: at('08:00'), end: at('09:00'), customerName: 'A' });
    expect(r3.statusCode).toBe(422); // khung giờ đã qua
  });

  it('BR-B02 báo giá theo khung giờ: ngày thường, cao điểm, cuối tuần', async () => {
    const q1 = await c.ok<{ quote: { amount: number }; depositRequired: number }>('GET', `/bookings/quote?tableId=${s1}&start=${at('14:00')}&end=${at('15:00')}`);
    expect(q1.quote.amount).toBe(300_000);
    const q2 = await c.ok<{ quote: { amount: number } }>('GET', `/bookings/quote?tableId=${s1}&start=${at('16:30')}&end=${at('18:00')}`);
    expect(q2.quote.amount).toBe(150_000 + 400_000);
    const q3 = await c.ok<{ quote: { amount: number } }>('GET', `/bookings/quote?tableId=${s1}&start=${at('18:00', '2026-12-19')}&end=${at('19:00', '2026-12-19')}`);
    expect(q3.quote.amount).toBe(350_000);
    const b = await book(s1, '18:00', '19:00');
    expect(b.quoteAmount).toBe(400_000);
    expect(b.depositRequired).toBe(120_000); // 30%
  });

  it('BR-B03 chống trùng khoảng giờ: giao nhau bị chặn, nối tiếp được, gửi lại cùng clientKey không tạo trùng', async () => {
    const a = await book(s1, '18:00', '19:30');
    const dup = await c.ok<BookingDto>('POST', '/bookings', { clientKey: 'same', tableId: s1, start: at('20:00'), end: at('21:00'), customerName: 'B' });
    const dup2 = await c.ok<BookingDto>('POST', '/bookings', { clientKey: 'same', tableId: s1, start: at('20:00'), end: at('21:00'), customerName: 'B' });
    expect(dup2.id).toBe(dup.id);
    const r = await c.req('POST', '/bookings', { clientKey: k(), tableId: s1, start: at('19:00'), end: at('20:00'), customerName: 'C' });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('COURT_BOOKED');
    expect(r.json().message).toContain(a.code);
    await book(s1, '17:00', '18:00'); // nối tiếp trước
    await book(s2, '19:00', '20:00'); // sân khác cùng giờ
  });

  it('BR-B04 giữ chỗ có hạn: hết hạn tự nhả sân; đủ cọc tự xác nhận; xác nhận không cọc cần quyền', async () => {
    const a = await book(s1, '18:00', '19:00');
    expect(a.view).toBe('hold');
    clock.now = at('10:31');
    expect((await c.ok<BookingDto>('GET', `/bookings/${a.id}`)).view).toBe('expired');
    const b = await book(s1, '18:00', '19:00');
    const dep = await c.ok<BookingDto>('POST', `/bookings/${b.id}/deposit`, { clientKey: k(), method: 'cash', amount: 120_000 });
    expect(dep.view).toBe('confirmed');
    expect(dep.depositPaid).toBe(120_000);
    // lễ tân không được xác nhận không cọc
    const cashier = await addUser('cashier', 'letan');
    const r = await cashier.req('POST', '/bookings', { clientKey: k(), tableId: s2, start: at('18:00'), end: at('19:00'), customerName: 'D', confirm: true });
    expect(r.statusCode).toBe(403);
    const x = await book(s2, '18:00', '19:00', { confirm: true });
    expect(x.view).toBe('confirmed');
  });

  it('BR-B05 đổi giờ / đổi sân: chống trùng trừ chính nó, báo giá lại; sát giờ cần quản lý', async () => {
    const a = await book(s1, '18:00', '19:00', { confirm: true });
    const moved = await c.ok<BookingDto>('POST', `/bookings/${a.id}/reschedule`, { tableId: s1, start: at('18:30'), end: at('19:30'), reason: 'khách xin lùi' });
    expect(moved.start).toBe(at('18:30'));
    await book(s2, '20:00', '21:00');
    const r = await c.req('POST', `/bookings/${a.id}/reschedule`, { tableId: s2, start: at('20:00'), end: at('21:00'), reason: 'đổi sân' });
    expect(r.json().code).toBe('COURT_BOOKED');
    const cashier = await addUser('cashier', 'letan');
    clock.now = at('15:00'); // còn 3 giờ < 6 giờ
    const r2 = await cashier.req('POST', `/bookings/${a.id}/reschedule`, { tableId: s1, start: at('20:00'), end: at('21:00'), reason: 'đổi giờ' });
    expect(r2.statusCode).toBe(403);
    const ok = await c.ok<BookingDto>('POST', `/bookings/${a.id}/reschedule`, { tableId: s1, start: at('14:00', '2026-12-19'), end: at('15:00', '2026-12-19'), reason: 'dời sang thứ Bảy' });
    expect(ok.quoteAmount).toBe(350_000);
  });

  it('BR-B06 gia hạn chỉ khi khung kế tiếp trên sân còn trống', async () => {
    const a = await book(s1, '18:00', '19:00', { confirm: true });
    const ext = await c.ok<BookingDto>('POST', `/bookings/${a.id}/extend`, { minutes: 30 });
    expect(ext.end).toBe(at('19:30'));
    expect(ext.quoteAmount).toBe(600_000);
    await book(s1, '19:30', '20:30');
    const r = await c.req('POST', `/bookings/${a.id}/extend`, { minutes: 30 });
    expect(r.json().code).toBe('COURT_BOOKED');
  });

  it('BR-B07 hủy theo chính sách: hủy sớm hoàn hết, hủy muộn hoàn một phần (phí hủy thành hóa đơn), sân hủy hoàn hết', async () => {
    const early = await book(s1, '18:00', '19:00', {}, '2026-12-18');
    await c.ok('POST', `/bookings/${early.id}/deposit`, { clientKey: k(), method: 'cash', amount: 120_000 });
    const e1 = await c.ok<BookingDto>('POST', `/bookings/${early.id}/cancel`, { clientKey: k(), kind: 'customer', reason: 'khách bận' });
    expect(e1.view).toBe('cancelled');
    expect(e1.invoiceId).toBeNull();

    const late = await book(s1, '18:00', '19:00');
    await c.ok('POST', `/bookings/${late.id}/deposit`, { clientKey: k(), method: 'cash', amount: 120_000 });
    const l1 = await c.ok<BookingDto>('POST', `/bookings/${late.id}/cancel`, { clientKey: 'huy-1', kind: 'customer', reason: 'khách bận' });
    const inv = await c.ok<InvoiceDto>('GET', `/invoices/${l1.invoiceId}`);
    expect(inv.kind).toBe('forfeit');
    expect(inv.total).toBe(60_000);
    // gửi lại cùng clientKey không hoàn hai lần
    await c.ok('POST', `/bookings/${late.id}/cancel`, { clientKey: 'huy-1', kind: 'customer', reason: 'khách bận' });

    const rain = await book(s2, '18:00', '19:00');
    await c.ok('POST', `/bookings/${rain.id}/deposit`, { clientKey: k(), method: 'transfer', amount: 120_000 });
    const r1 = await c.ok<BookingDto>('POST', `/bookings/${rain.id}/cancel`, { clientKey: k(), kind: 'venue', reason: 'trời mưa, sân ngập', method: 'transfer' });
    expect(r1.invoiceId).toBeNull();
    // ca: tiền mặt = 120 + 120 − 120 (hoàn sớm) − 60 (hoàn muộn) = 60; chuyển khoản 120 − 120 = 0
    const cur = await c.ok<{ shift: ShiftDto }>('GET', '/shifts/current');
    expect(cur.shift.byMethod).toEqual({ cash: 60_000, transfer: 0, card: 0 });
    // khung giờ đã hủy đặt lại được
    await book(s1, '18:00', '19:00');
  });

  it('BR-B08 không đến: chỉ đánh dấu sau giờ bắt đầu + N phút; mất cọc theo chính sách', async () => {
    const a = await book(s1, '18:00', '19:00');
    await c.ok('POST', `/bookings/${a.id}/deposit`, { clientKey: k(), method: 'cash', amount: 120_000 });
    clock.now = at('18:10');
    expect((await c.req('POST', `/bookings/${a.id}/no-show`, { clientKey: k() })).json().code).toBe('TOO_EARLY');
    clock.now = at('18:16');
    const ns = await c.ok<BookingDto>('POST', `/bookings/${a.id}/no-show`, { clientKey: k(), reason: 'gọi không nghe' });
    expect(ns.view).toBe('no_show');
    expect((await c.ok<InvoiceDto>('GET', `/invoices/${ns.invoiceId}`)).total).toBe(120_000);
    // sân được nhả: khách vãng lai vào ngay
    await c.ok<SessionDto>('POST', '/sessions', { clientKey: k(), tableId: s1, minutes: 60 });
  });

  it('BR-B09 đặt định kỳ hàng tuần: xem trước, trùng thì chặn cả lịch hoặc bỏ qua buổi trùng; ngưng từ một ngày', async () => {
    await book(s1, '19:00', '20:00', { confirm: true }, '2026-12-30');
    const input = { clientKey: 'dk-1', tableId: s1, dow: 3, startMin: 19 * 60, durationMin: 60, fromDay: '2026-12-16', toDay: '2027-01-06', customerName: 'CLB Thứ Tư', phone: '0912' };
    const pv = await c.ok<SeriesPreviewDto>('POST', '/series/preview', input);
    expect(pv.occurrences.map((o) => o.day)).toEqual(['2026-12-16', '2026-12-23', '2026-12-30', '2027-01-06']);
    expect(pv.conflicts).toBe(1);
    expect((await c.req('POST', '/series', input)).json().code).toBe('COURT_BOOKED');
    const sr = await c.ok<SeriesDto>('POST', '/series', { ...input, skipConflicts: true });
    expect(sr.created).toBe(3);
    const again = await c.ok<SeriesDto>('POST', '/series', { ...input, skipConflicts: true });
    expect(again.id).toBe(sr.id);
    const cal = await c.ok<CalendarDto>('GET', '/calendar?day=2026-12-23');
    expect(cal.items.filter((i) => i.recurring)).toHaveLength(1);
    const cancelled = await c.ok<SeriesDto>('POST', `/series/${sr.id}/cancel`, { fromDay: '2026-12-23', reason: 'CLB nghỉ Tết' });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelled).toBe(2);
    expect(cancelled.upcoming).toBe(1);
  });

  it('BR-B10 khách vãng lai: giữ sân từ bây giờ, chặn lượt đặt trùng; lượt đặt đang chờ chặn mở sân', async () => {
    clock.now = at('17:10');
    await book(s2, '18:00', '19:00', { confirm: true });
    const r = await c.req('POST', '/sessions', { clientKey: k(), tableId: s2, minutes: 60 });
    expect(r.json().code).toBe('COURT_BOOKED');
    const w = await c.ok<SessionDto>('POST', '/sessions', { clientKey: k(), tableId: s1, minutes: 60 });
    expect(w.booking).not.toBeNull();
    const r2 = await c.req('POST', '/bookings', { clientKey: k(), tableId: s1, start: at('18:00'), end: at('19:00'), customerName: 'X' });
    expect(r2.json().code).toBe('COURT_BOOKED');
  });

  it('BR-B11 khóa sân bảo trì: trùng lượt đặt thì phải xác nhận; khung bị khóa không đặt được', async () => {
    const a = await book(s1, '18:00', '19:00', { confirm: true });
    const r = await c.req('POST', '/blocks', { tableId: s1, start: at('17:00'), end: at('20:00'), reason: 'thay lưới' });
    expect(r.json().code).toBe('COURT_BOOKED');
    expect(r.json().details.codes).toEqual([a.code]);
    const blk = await c.ok<{ id: string; affected: string[] }>('POST', '/blocks', { tableId: s1, start: at('17:00'), end: at('20:00'), reason: 'thay lưới', force: true });
    expect(blk.affected).toEqual([a.code]);
    expect((await c.req('POST', '/bookings', { clientKey: k(), tableId: s1, start: at('19:00'), end: at('20:00'), customerName: 'X' })).json().code).toBe('COURT_BOOKED');
    await c.ok('DELETE', `/blocks/${blk.id}`);
    await book(s1, '19:00', '20:00');
  });
});

describe('nhận sân & tính tiền theo lượt đặt', () => {
  async function playAndBill(checkin: string, stop: string): Promise<BillDto> {
    const a = await book(s1, '18:00', '19:00', { confirm: true });
    clock.now = at(checkin);
    const s = await c.ok<SessionDto>('POST', `/bookings/${a.id}/checkin`, { clientKey: k() });
    clock.now = at(stop);
    await c.ok('POST', `/sessions/${s.sessionId}/stop`);
    return c.ok<BillDto>('GET', `/sessions/${s.sessionId}/bill`);
  }

  it('BR-X01 đến muộn vẫn tính trọn khung đã đặt; nhận sớm quá N phút bị chặn', async () => {
    const a = await book(s2, '18:00', '19:00', { confirm: true });
    clock.now = at('17:40');
    expect((await c.req('POST', `/bookings/${a.id}/checkin`, { clientKey: k() })).json().code).toBe('TOO_EARLY');
    const b = await playAndBill('18:20', '19:00');
    expect(b.booking!.lateMs).toBe(20 * MINUTE);
    expect(b.billedMs).toBe(60 * MINUTE);
    expect(b.timeAmount).toBe(400_000);
  });

  it('BR-X02 về sớm vẫn tính trọn khung đã đặt', async () => {
    const b = await playAndBill('18:00', '18:40');
    expect(b.booking!.earlyLeaveMs).toBe(20 * MINUTE);
    expect(b.timeAmount).toBe(400_000);
  });

  it('BR-X03 chơi vượt giờ: trong ân hạn bỏ qua, quá ân hạn tính theo giờ thực tế', async () => {
    const b = await playAndBill('18:00', '19:04');
    expect(b.booking!.overtimeWaived).toBe(true);
    expect(b.timeAmount).toBe(400_000);
  });

  it('BR-X03b quá ân hạn tính thêm theo giờ thực tế', async () => {
    const b = await playAndBill('18:00', '19:15');
    expect(b.booking!.overtimeWaived).toBe(false);
    expect(b.billedMs).toBe(75 * MINUTE);
    expect(b.timeAmount).toBe(500_000);
  });

  it('BR-X04 đổi sân khi đang chơi: sân mới phải trống tới hết giờ đặt; giữ giá từng đoạn; thanh toán trừ cọc, lượt đặt hoàn thành', async () => {
    const a = await book(s1, '18:00', '19:00');
    await c.ok('POST', `/bookings/${a.id}/deposit`, { clientKey: k(), method: 'cash', amount: 120_000 });
    await book(s2, '18:30', '19:30', { confirm: true });
    clock.now = at('18:00');
    const s = await c.ok<SessionDto>('POST', `/bookings/${a.id}/checkin`, { clientKey: k() });
    clock.now = at('18:10');
    expect((await c.req('POST', `/sessions/${s.sessionId}/move`, { tableId: s2 })).json().code).toBe('COURT_BOOKED');
    const cal = await c.ok<CalendarDto>('GET', `/calendar?day=${D}`);
    const other = cal.items.find((i) => i.tableId === s2)!;
    await c.ok('POST', `/bookings/${other.id}/cancel`, { clientKey: k(), kind: 'venue', reason: 'nhường sân' });
    const moved = await c.ok<SessionDto>('POST', `/sessions/${s.sessionId}/move`, { tableId: s2 });
    expect(moved.table.name).toBe('Sân 2');
    clock.now = at('19:00');
    const bill = await c.ok<BillDto>('GET', `/sessions/${s.sessionId}/bill`);
    expect(bill.depositTotal).toBe(120_000);
    expect(bill.timeLines.map((l) => l.tableName)).toEqual(['Sân 1', 'Sân 2']);
    const inv = await c.ok<InvoiceDto>('POST', '/pay', { sessionId: s.sessionId, clientKey: k(), payments: [{ method: 'cash', amount: 280_000 }] });
    expect(inv.total).toBe(400_000);
    expect(inv.depositApplied).toBe(120_000);
    expect((await c.ok<BookingDto>('GET', `/bookings/${a.id}`)).view).toBe('completed');
  });

  it('BR-M08 ghi nợ cần quyền, tên khách và lý do; thu nợ không vượt số còn nợ', async () => {
    const a = await book(s1, '18:00', '19:00', { confirm: true });
    clock.now = at('18:00');
    const s = await c.ok<SessionDto>('POST', `/bookings/${a.id}/checkin`, { clientKey: k() });
    clock.now = at('19:00');
    expect((await c.req('POST', '/pay', { sessionId: s.sessionId, clientKey: k(), payments: [{ method: 'cash', amount: 100_000 }] })).statusCode).toBe(422);
    expect((await c.req('POST', '/pay', { sessionId: s.sessionId, clientKey: k(), allowDebt: true, payments: [{ method: 'cash', amount: 100_000 }] })).statusCode).toBe(422);
    const inv = await c.ok<InvoiceDto>('POST', '/pay', { sessionId: s.sessionId, clientKey: k(), allowDebt: true, debtReason: 'khách quen, cuối tháng trả', payments: [{ method: 'cash', amount: 100_000 }] });
    expect(inv.debt).toBe(300_000);
    expect(inv.customerName).toBe('Anh Nam');
    const debts = await c.ok<DebtRowDto[]>('GET', '/debts');
    expect(debts.map((d) => d.remaining)).toEqual([300_000]);
    expect((await c.req('POST', `/debts/${inv.id}/collect`, { clientKey: k(), method: 'cash', amount: 400_000 })).statusCode).toBe(422);
    const d = await c.ok<DebtRowDto>('POST', `/debts/${inv.id}/collect`, { clientKey: 'thu-1', method: 'transfer', amount: 300_000 });
    await c.ok('POST', `/debts/${inv.id}/collect`, { clientKey: 'thu-1', method: 'transfer', amount: 300_000 });
    expect(d.remaining).toBe(0);
    expect(await c.ok<DebtRowDto[]>('GET', '/debts')).toEqual([]);
    const cashier = await addUser('cashier', 'letan2');
    await cashier.ok('POST', '/shifts', { openingCash: 0 });
    const b2 = await book(s2, '19:00', '20:00', { confirm: true });
    const s2s = await cashier.ok<SessionDto>('POST', `/bookings/${b2.id}/checkin`, { clientKey: k() });
    clock.now = at('20:00');
    expect((await cashier.req('POST', '/pay', { sessionId: s2s.sessionId, clientKey: k(), allowDebt: true, debtReason: 'quen', payments: [] })).statusCode).toBe(403);
  });
});
