// SPDX-License-Identifier: GPL-3.0-or-later
// Gọi đồ + thuê vợt, hội viên, cọc, chia tiền nhóm, thanh toán, dọn bàn, ca thu ngân, chứng từ điều chỉnh,
// báo cáo (docs/02-dac-ta.md mục 4–8, mã BR-M.., BR-C.., BR-K.., BR-R..).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { localDayStart, MINUTE, REPORT_LABELS, translate, type BillDto, type InvoiceDto, type InvoiceRowDto, type ReportDto, type SessionDto, type ShiftDto, type TableMapDto } from '../packages/shared/src/index.ts';
import { Client, makeApp, seedVenue, setupOwner, TZ, type Clock } from './helpers.ts';

const D = '2026-12-16';
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return localDayStart(D, TZ) + (h! * 60 + m!) * MINUTE;
};

let app: FastifyInstance;
let c: Client;
let clock: Clock;
let ids: { pool1: string; pool2: string; vip: string };
let beer: string;
let cue: string;
let coffee: string;
let memberId: string;

beforeEach(async () => {
  clock = { now: at('17:30') };
  ({ app } = await makeApp({ clock }));
  c = await setupOwner(app);
  ids = await seedVenue(c);
  const cat = await c.ok<{ id: string }>('POST', '/menu/categories', { name: 'Đồ uống' });
  beer = (await c.ok<{ id: string }>('POST', '/menu/items', { categoryId: cat.id, name: 'Bia', kind: 'drink', price: 25_000, noCook: true })).id;
  cue = (await c.ok<{ id: string }>('POST', '/menu/items', { categoryId: cat.id, name: 'Thuê vợt', kind: 'rental', price: 20_000, noCook: true })).id;
  coffee = (await c.ok<{ id: string }>('POST', '/menu/items', { categoryId: cat.id, name: 'Cà phê', kind: 'drink', price: 25_000, station: 'quay' })).id;
  memberId = (await c.ok<{ id: string }>('POST', '/members', { name: 'Anh Minh', phone: '0900000001', timeDiscountPct: 10, itemDiscountPct: 5 })).id;
});
afterEach(() => app.close());

async function playAndOrder(): Promise<SessionDto> {
  const s = await c.ok<SessionDto>('POST', '/sessions', { tableId: ids.pool1, clientKey: 'open-1', guests: 2, memberId });
  await c.ok('POST', '/orders/items', {
    sessionId: s.sessionId,
    clientKey: 'order-1',
    items: [
      { itemId: beer, qty: 2 },
      { itemId: cue, qty: 1 },
      { itemId: coffee, qty: 1 },
    ],
  });
  return s;
}

describe('tiền, ca, báo cáo', () => {
  it('BR-C01 chưa mở ca thì không thu cọc / thanh toán được', async () => {
    const s = await playAndOrder();
    const r = await c.req('POST', '/deposits', { sessionId: s.sessionId, clientKey: 'd1', method: 'cash', amount: 100_000 });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('NO_SHIFT');
  });

  it('BR-M01..M06 trọn luồng: gọi đồ + thuê vợt, cọc, hội viên, giảm giá có lý do, chia tiền nhóm, tiền thối', async () => {
    const shift = await c.ok<ShiftDto>('POST', '/shifts', { openingCash: 200_000 });
    const s = await playAndOrder();
    await c.ok('POST', '/deposits', { sessionId: s.sessionId, clientKey: 'd1', method: 'cash', amount: 100_000 });
    await c.ok('POST', '/deposits', { sessionId: s.sessionId, clientKey: 'd1', method: 'cash', amount: 100_000 }); // gửi lại: không trùng
    clock.now = at('18:30');
    const bill = await c.ok<BillDto>('GET', `/sessions/${s.sessionId}/bill`);
    expect(bill.timeAmount).toBe(25_000 + 35_000);
    expect(bill.itemsAmount).toBe(95_000);
    expect(bill.memberDiscount).toBe(6_000 + 4_750);
    expect(bill.subtotal).toBe(144_250);
    expect(bill.depositTotal).toBe(100_000);
    expect(bill.pendingCount).toBeGreaterThan(0); // cà phê chưa ra

    // giảm giá phải có lý do
    const noReason = await c.req('POST', '/pay', { sessionId: s.sessionId, clientKey: 'p0', discount: 4_250, payments: [{ method: 'cash', amount: 50_000 }] });
    expect(noReason.statusCode).toBe(422);
    // trả thiếu
    const short = await c.req('POST', '/pay', { sessionId: s.sessionId, clientKey: 'p0', discount: 4_250, discountReason: 'làm tròn cho khách quen', payments: [{ method: 'cash', amount: 30_000 }] });
    expect(short.statusCode).toBe(422);

    const body = {
      sessionId: s.sessionId,
      clientKey: 'pay-1',
      discount: 4_250,
      discountReason: 'làm tròn cho khách quen',
      payments: [
        { method: 'cash', amount: 20_000, payer: 'An' },
        { method: 'transfer', amount: 30_000, payer: 'Bình' },
      ],
    };
    const inv = await c.ok<InvoiceDto>('POST', '/pay', body);
    expect(inv.total).toBe(140_000);
    expect(inv.depositApplied).toBe(100_000);
    expect(inv.paid).toBe(50_000);
    expect(inv.change).toBe(10_000);
    expect(inv.payments.filter((p) => p.kind === 'payment').map((p) => p.payer)).toEqual(['An', 'Bình']);
    // BR-M06 gửi lại cùng clientKey: trả lại hóa đơn cũ, không thu hai lần
    const again = await c.ok<InvoiceDto>('POST', '/pay', body);
    expect(again.id).toBe(inv.id);

    // BR-M05 hóa đơn đã chốt không đổi khi đổi bảng giá / thời gian trôi
    clock.now = at('20:00');
    expect((await c.ok<InvoiceDto>('GET', `/invoices/${inv.id}`)).bill!.timeAmount).toBe(60_000);

    // sân trả về Trống ngay sau thanh toán (không có bước dọn như bàn bida — BR-P06)
    const m = await c.ok<TableMapDto>('GET', '/map');
    expect(m.areas[0]!.tables.find((t) => t.id === ids.pool1)!.status).toBe('free');

    // BR-C02 đối soát cuối ca: tiền mặt phải có = đầu ca + cọc + thu tiền mặt − tiền thối
    const cur = await c.ok<{ shift: ShiftDto }>('GET', '/shifts/current');
    expect(cur.shift.byMethod).toEqual({ cash: 100_000 + 20_000 - 10_000, transfer: 30_000, card: 0 });
    expect(cur.shift.expectedCash).toBe(310_000);
    const closed = await c.ok<ShiftDto>('POST', `/shifts/${shift.id}/close`, { countedCash: 309_000 });
    expect(closed.diff).toBe(-1_000);
    expect((await c.req('POST', `/shifts/${shift.id}/close`, { countedCash: 1 })).statusCode).toBe(409);
  });

  it('BR-M02 cọc lớn hơn tiền phải trả thì hoàn phần thừa bằng tiền mặt', async () => {
    await c.ok('POST', '/shifts', { openingCash: 0 });
    const s = await c.ok<SessionDto>('POST', '/sessions', { tableId: ids.vip, clientKey: 'o' });
    await c.ok('POST', '/deposits', { sessionId: s.sessionId, clientKey: 'd', method: 'cash', amount: 200_000 });
    clock.now = at('18:30'); // 60 phút × 100.000đ
    const inv = await c.ok<InvoiceDto>('POST', '/pay', { sessionId: s.sessionId, clientKey: 'p', payments: [] });
    expect(inv.total).toBe(100_000);
    expect(inv.change).toBe(100_000);
    const cur = await c.ok<{ shift: ShiftDto }>('GET', '/shifts/current');
    expect(cur.shift.expectedCash).toBe(100_000);
  });

  it('BR-K03 hóa đơn đã chốt chỉ điều chỉnh bằng chứng từ liên kết, cần quyền và lý do', async () => {
    await c.ok('POST', '/shifts', { openingCash: 0 });
    const s = await c.ok<SessionDto>('POST', '/sessions', { tableId: ids.vip, clientKey: 'o' });
    clock.now = at('18:30');
    const inv = await c.ok<InvoiceDto>('POST', '/pay', { sessionId: s.sessionId, clientKey: 'p', payments: [{ method: 'cash', amount: 100_000 }] });
    await c.ok('POST', '/users', { username: 'thungan', fullName: 'Thu ngân', role: 'cashier', password: 'matkhau-test-1' });
    const cashier = new Client(app);
    await cashier.login('thungan', 'matkhau-test-1');
    expect((await cashier.req('POST', `/invoices/${inv.id}/adjust`, { clientKey: 'a', amount: -10_000, method: 'cash', reason: 'tính dư giờ' })).statusCode).toBe(403);
    expect((await c.req('POST', `/invoices/${inv.id}/adjust`, { clientKey: 'a', amount: -10_000, method: 'cash', reason: '' })).statusCode).toBe(422);
    expect((await c.req('POST', `/invoices/${inv.id}/adjust`, { clientKey: 'a', amount: -200_000, method: 'cash', reason: 'hoàn quá' })).statusCode).toBe(422);
    const adj = await c.ok<InvoiceDto>('POST', `/invoices/${inv.id}/adjust`, { clientKey: 'a', amount: -10_000, method: 'cash', reason: 'tính dư 6 phút' });
    expect(adj.kind).toBe('adjust');
    expect(adj.refCode).toBe(inv.code);
    const orig = await c.ok<InvoiceDto>('GET', `/invoices/${inv.id}`);
    expect(orig.total).toBe(100_000); // gốc giữ nguyên
    expect(orig.adjustments.map((a) => a.total)).toEqual([-10_000]);
    const list = await c.ok<InvoiceRowDto[]>('GET', `/invoices?q=${encodeURIComponent('VIP')}&from=${D}&to=${D}`);
    expect(list).toHaveLength(2);
    const rep = await c.ok<ReportDto>('GET', `/reports?from=${D}&to=${D}`);
    expect(rep.revenue.total).toBe(90_000);
    expect(rep.revenue.adjust).toBe(-10_000);
  });

  it('BR-R01..R04 báo cáo công suất bàn, giờ chơi, doanh thu giờ / dịch vụ, ca thu ngân, xuất Excel', async () => {
    await c.ok('PUT', '/shop', { name: 'Sport Test', timezone: TZ, requireShift: true, openMin: 8 * 60, closeMin: 24 * 60 });
    await c.ok('POST', '/shifts', { openingCash: 0 });
    const s = await playAndOrder();
    clock.now = at('19:30');
    await c.ok('POST', '/pay', { sessionId: s.sessionId, clientKey: 'p', payments: [{ method: 'cash', amount: 500_000 }] });
    const r = await c.ok<ReportDto>('GET', `/reports?from=${D}&to=${D}`);
    expect(r.revenue.time).toBe(25_000 + 105_000);
    expect(r.revenue.rental).toBe(20_000);
    expect(r.revenue.items).toBe(75_000);
    const u = r.utilization.find((x) => x.tableId === ids.pool1)!;
    expect(u.playMs).toBe(120 * MINUTE);
    expect(u.pct).toBeCloseTo((2 / 16) * 100, 1);
    expect(r.playByHour[17]!.playMs).toBe(30 * MINUTE);
    expect(r.playByHour[18]!.playMs).toBe(60 * MINUTE);
    expect(r.playByType[0]).toMatchObject({ typeName: 'Lỗ', playMs: 120 * MINUTE, amount: 130_000 });
    expect(r.shifts).toHaveLength(1);
    const x = await c.req('GET', `/reports/export?from=${D}&to=${D}`);
    expect(x.statusCode).toBe(200);
    expect(String(x.headers['content-type'])).toContain('spreadsheetml');
    expect(x.rawPayload.subarray(0, 2).toString()).toBe('PK');
  });

  it('BR-R05 nhãn báo cáo đúng ngành cho thuê sân: không còn "Đồ ăn uống", "bàn", "món" (màn hình + Excel vi/en)', async () => {
    await c.ok('POST', '/shifts', { openingCash: 0 });
    const s = await playAndOrder();
    clock.now = at('19:30');
    await c.ok('POST', '/pay', { sessionId: s.sessionId, clientKey: 'p', payments: [{ method: 'cash', amount: 500_000 }] });
    const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');
    const texts = async (lang: string) => {
      const x = await c.req('GET', `/reports/export?from=${D}&to=${D}&lang=${lang}`);
      expect(x.statusCode).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(x.rawPayload as any);
      const out: string[] = [];
      wb.eachSheet((ws) => {
        out.push(ws.name);
        for (let i = 1; i <= 4; i++) ws.getRow(i).eachCell((cell) => out.push(String(cell.value)));
        ws.getColumn(1).eachCell((cell) => out.push(String(cell.value)));
      });
      return out;
    };
    const vi = await texts('vi');
    expect(vi.filter((t) => /ăn uống|\bbàn\b|\bmón\b/i.test(t))).toEqual([]);
    expect(vi).toContain(REPORT_LABELS.goods);
    expect(vi).toContain(REPORT_LABELS.goodsAndRental);
    expect(vi).toContain(REPORT_LABELS.court);
    expect(vi).toContain(REPORT_LABELS.utilization);
    const en = await texts('en');
    expect(en.filter((t) => /food|table/i.test(t))).toEqual([]);
    expect(en).toContain('Drinks & goods');
    for (const v of Object.values(REPORT_LABELS)) expect(translate('en', v)).not.toBe(v);
    // Màn Báo cáo dùng cùng bộ nhãn, không còn chữ của khuôn quán
    const web = readFileSync(new URL('../apps/web/src/pages/Reports.tsx', import.meta.url), 'utf8');
    expect(web).not.toMatch(/t\('(Đồ ăn uống|Món bán chạy)'\)/);
    expect(web).toContain('REPORT_LABELS.goods');
  });

  it('quầy: món cần pha vào màn quầy, đồ không chế biến và thuê vợt sẵn sàng mang ra ngay', async () => {
    const s = await playAndOrder();
    const kds = await c.ok<{ totalPending: number; dishes: { name: string }[] }>('GET', '/kitchen');
    expect(kds.totalPending).toBe(1);
    expect(kds.dishes[0]!.name).toBe('Cà phê');
    const ready = await c.ok<{ name: string; readyQty: number }[]>('GET', '/serving');
    expect(ready.map((x) => x.name).sort()).toEqual(['Bia', 'Thuê vợt']);
    const ss = await c.ok<SessionDto>('GET', `/sessions/${s.sessionId}`);
    expect(ss.itemsTotal).toBe(95_000);
  });
});
