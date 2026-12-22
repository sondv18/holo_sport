// SPDX-License-Identifier: GPL-3.0-or-later
// Excel đơn hàng hằng ngày: tùy chọn trong Cài đặt › Dữ liệu, mặc định bật, giữ 5 bản gần nhất.
// HOLO Sport: trang Phiếu thanh toán sân (kể cả điều chỉnh, mất cọc, ghi nợ) + trang Thu chi.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import type { FastifyInstance } from 'fastify';
import { localDayStart, MINUTE } from '../packages/shared/src/index.ts';
import { Db } from '../apps/server/src/db/database.ts';
import { AppContext } from '../apps/server/src/core/context.ts';
import { buildApp } from '../apps/server/src/http/app.ts';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/app/ordersExcel.ts';
import { Client, seedVenue, setupOwner, TZ, type Clock } from './helpers.ts';

// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');
const DAY = 86_400_000;
const D = '2026-12-14';
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return localDayStart(D, TZ) + (h! * 60 + m!) * MINUTE;
};

let dir: string;
let clock: Clock;
let ctx: AppContext;
let app: FastifyInstance;
let c: Client;
let ids: { pool1: string; pool2: string; vip: string };

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spxl-'));
  clock = { now: at('17:30') };
  const db = new Db(':memory:');
  db.migrate();
  ctx = new AppContext(db, { dataDir: dir, version: 'test', masterKey: randomBytes(32), now: () => clock.now });
  app = await buildApp(ctx);
  c = await setupOwner(app);
  ids = await seedVenue(c); // múi giờ quán Asia/Ho_Chi_Minh
});
afterEach(async () => {
  await app.close();
  ctx.db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Sân VIP chơi 1 giờ (100.000 đ): trả 60.000 đ tiền mặt, ghi nợ phần còn lại; thu nợ bằng chuyển khoản; rồi điều chỉnh giảm 10.000 đ. */
async function playDay() {
  await c.ok('POST', '/shifts', { openingCash: 0 });
  const s = await c.ok<any>('POST', '/sessions', { tableId: ids.vip, clientKey: 'o' });
  clock.now = at('18:30');
  const inv = await c.ok<any>('POST', '/pay', {
    sessionId: s.sessionId,
    clientKey: 'p',
    allowDebt: true,
    debtReason: 'cuối tuần trả',
    customerName: 'Anh Bình',
    customerPhone: '0900000009',
    payments: [{ method: 'cash', amount: 60_000 }],
  });
  clock.now = at('18:45');
  await c.ok('POST', `/debts/${inv.id}/collect`, { clientKey: 'n', method: 'transfer', amount: 40_000 });
  clock.now = at('19:00');
  const adj = await c.ok<any>('POST', `/invoices/${inv.id}/adjust`, { clientKey: 'a', amount: -10_000, method: 'cash', reason: 'tính dư 6 phút' });
  return { inv, adj };
}

describe('Excel đơn hàng hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày thì xuất đúng 1 file; chạy lại không xuất trùng', async () => {
    expect((await c.ok<any>('GET', '/orders-excel')).enabled).toBe(true);
    const { inv, adj } = await playDay();
    expect(await runDailyOrdersExcel(ctx)).toEqual([]); // ngày đang làm chưa xuất
    clock.now += DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual([`DonHang_${D}.xlsx`]);
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(ordersExcelDir(ctx), `DonHang_${D}.xlsx`));
    const slips = wb.getWorksheet('Phiếu thanh toán')!;
    expect(slips.rowCount).toBe(3);
    const r = slips.getRow(2);
    expect(r.getCell(1).value).toBe(inv.code);
    expect(r.getCell(2).value).toBe('18:30 14/12/2026');
    expect(r.getCell(3).value).toBe('Thanh toán');
    expect(r.getCell(6).value).toBe('VIP 1');
    expect(r.getCell(7).value).toBe('Anh Bình');
    expect(r.getCell(10).value).toBe('1:00');
    expect(r.getCell(11).value).toBe(100_000);
    expect(r.getCell(18).value).toBe(100_000);
    expect(r.getCell(18).numFmt).toBe('#,##0');
    expect(r.getCell(19).value).toBe(60_000); // tiền mặt lúc lập phiếu
    expect(r.getCell(20).value).toBe(0); // thu nợ về sau không tính vào đây
    expect(r.getCell(22).value).toBe(40_000);
    expect(r.getCell(23).value).toBe('cuối tuần trả');
    const a = slips.getRow(3);
    expect(a.getCell(1).value).toBe(adj.code);
    expect(a.getCell(3).value).toBe('Điều chỉnh');
    expect(a.getCell(4).value).toBe(inv.code);
    expect(a.getCell(18).value).toBe(-10_000);
    expect(a.getCell(25).value).toBe('tính dư 6 phút');
    const cash = wb.getWorksheet('Thu chi')!;
    expect(cash.rowCount).toBe(4);
    expect(cash.getRow(2).getCell(2).value).toBe('Thanh toán');
    expect(cash.getRow(2).getCell(5).value).toBe('Tiền mặt');
    expect(cash.getRow(2).getCell(6).value).toBe(60_000);
    expect(cash.getRow(3).getCell(2).value).toBe('Thu nợ');
    expect(cash.getRow(3).getCell(5).value).toBe('Chuyển khoản');
    expect(cash.getRow(3).getCell(6).value).toBe(40_000);
    expect(cash.getRow(4).getCell(2).value).toBe('Điều chỉnh');
    expect(cash.getRow(4).getCell(6).value).toBe(-10_000);
  });

  it('API liệt kê và tải về; nhân viên không có quyền; tên file lạ bị chặn', async () => {
    await playDay();
    clock.now += DAY;
    await runDailyOrdersExcel(ctx);
    const list = await c.ok<any>('GET', '/orders-excel');
    expect(list.keep).toBe(5);
    expect(list.items.map((f: any) => f.name)).toEqual([`DonHang_${D}.xlsx`]);
    const dl = await c.req('GET', `/orders-excel/DonHang_${D}.xlsx/download`);
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect((await c.req('GET', '/orders-excel/..%2Fsp.db/download')).statusCode).toBe(422);
    await c.ok('POST', '/users', { username: 'quanly', fullName: 'Quản lý', role: 'manager', password: 'matkhau-test-1' });
    const manager = new Client(app);
    await manager.login('quanly', 'matkhau-test-1');
    expect((await manager.req('GET', '/orders-excel')).statusCode).toBe(403);
    expect((await manager.req('PUT', '/orders-excel', { enabled: false })).statusCode).toBe(403);
    expect((await manager.req('GET', `/orders-excel/DonHang_${D}.xlsx/download`)).statusCode).toBe(403);
  });

  it('giữ 5 bản gần nhất, không xóa file khác', async () => {
    await playDay();
    const d = ordersExcelDir(ctx);
    for (let i = 1; i <= 6; i++) fs.writeFileSync(path.join(d, `DonHang_2026-12-0${i}.xlsx`), 'x');
    fs.writeFileSync(path.join(d, 'ghi-chu.txt'), 'không phải file Excel đơn, không được xóa');
    expect(await exportOrdersExcel(ctx, D)).toBe(`DonHang_${D}.xlsx`);
    const kept = fs.readdirSync(d).filter((f) => f.startsWith('DonHang_')).sort();
    expect(kept).toEqual(['DonHang_2026-12-03.xlsx', 'DonHang_2026-12-04.xlsx', 'DonHang_2026-12-05.xlsx', 'DonHang_2026-12-06.xlsx', `DonHang_${D}.xlsx`]);
    expect(fs.existsSync(path.join(d, 'ghi-chu.txt'))).toBe(true);
  });

  it('ngày không có phiếu không tạo file; tắt tùy chọn thì không xuất', async () => {
    expect(await exportOrdersExcel(ctx, D)).toBeNull();
    await c.ok('PUT', '/orders-excel', { enabled: false });
    expect((await c.ok<any>('GET', '/orders-excel')).enabled).toBe(false);
    await playDay();
    clock.now += DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(ctx))).toEqual([]);
  });
});
