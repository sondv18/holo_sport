// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel danh sách đơn hằng ngày, cất cạnh bản sao lưu (tùy chọn trong Cài đặt › Dữ liệu, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// Theo khuôn chung các app HOLO (tên file DonHang_YYYY-MM-DD.xlsx, giữ 5 bản, chỉ xuất ngày đã kết thúc, bù tối đa
// 5 ngày, nhớ ngày đã xuất trong app_meta.orders_excel_last_day). App chưa có thư mục sao lưu ngoài nên chỉ lưu trong
// <thư mục sao lưu>/excel. Phần riêng: trang Phiếu thanh toán sân (kể cả điều chỉnh, mất cọc đặt sân, ghi nợ) + trang Thu chi.
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { dayOf, localDayStart, nextDay, PAY_METHOD_LABELS, type PayMethod } from '@sport/shared';
import type { AppContext } from '../core/context.ts';
import { backupOptions } from '../core/backup.ts';
import { badRequest, notFound } from '../core/errors.ts';
import type { Row } from '../db/database.ts';
import { shopTz } from './play.ts';

/** Số file Excel giữ lại. */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;
const SETTING = 'backupOrdersExcel';

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>(SETTING, true);
}

export function setOrdersExcelEnabled(ctx: AppContext, on: boolean): void {
  ctx.setSetting(SETTING, on);
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupOptions(ctx.opts.dataDir).dir, 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const fileName = (day: string) => `DonHang_${day}.xlsx`;

/** Ngày làm việc (yyyy-mm-dd) cách hôm nay `back` ngày, theo múi giờ của quán (lấy giữa trưa: an toàn với giờ mùa hè). */
function dayBefore(ctx: AppContext, back: number): string {
  const tz = shopTz(ctx);
  return dayOf(localDayStart(dayOf(ctx.now(), tz), tz) - back * 86_400_000 + 12 * 3_600_000, tz);
}

/** hh:mm dd/mm/yyyy theo giờ của quán. */
function fmtTime(ms: number | null | undefined, tz?: string): string {
  if (!ms) return '';
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(ms)
      .map((x) => [x.type, x.value]),
  );
  return `${p.hour}:${p.minute} ${p.day}/${p.month}/${p.year}`;
}

/** Thời lượng h:mm. */
const hm = (ms: number) => {
  const m = Math.round(ms / 60_000);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

interface Col {
  header: string;
  money?: boolean;
  width?: number;
}
interface Sheet {
  title: string;
  columns: Col[];
  rows: (string | number)[][];
}

const INVOICE_KIND: Record<string, string> = { sale: 'Thanh toán', adjust: 'Điều chỉnh', forfeit: 'Mất cọc đặt sân' };
const INVOICE_STATUS: Record<string, string> = { paid: 'Đã thu', void: 'Đã hủy' };
const PAYMENT_KIND: Record<string, string> = { deposit: 'Thu cọc', payment: 'Thanh toán', refund: 'Hoàn tiền', adjust: 'Điều chỉnh', debt: 'Thu nợ' };

/** Các trang tính của một ngày (yyyy-mm-dd): phiếu thanh toán sân lập trong ngày + các khoản thu chi trong ngày. */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const tz = shopTz(ctx);
  const from = localDayStart(day, tz);
  const to = localDayStart(nextDay(day), tz);
  // Tiền thu ngay khi lập phiếu; khoản thu nợ về sau (kind = debt) nằm ở trang Thu chi.
  const paid = (m: string) => `(SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.invoice_id = i.id AND p.kind <> 'debt' AND p.method = '${m}')`;
  const invoices = ctx.db.all<Row>(
    `SELECT i.*, u.full_name AS staff, r.code AS ref_code, ${paid('cash')} AS cash, ${paid('transfer')} AS transfer, ${paid('card')} AS card
     FROM invoices i LEFT JOIN users u ON u.id = i.created_by LEFT JOIN invoices r ON r.id = i.ref_invoice_id
     WHERE i.created_at >= ? AND i.created_at < ? ORDER BY i.created_at, i.code`,
    from,
    to,
  );
  const pays = ctx.db.all<Row>(
    `SELECT p.*, i.code AS invoice_code, s.code AS session_code, u.full_name AS staff
     FROM payments p LEFT JOIN invoices i ON i.id = p.invoice_id LEFT JOIN dining_sessions s ON s.id = p.session_id LEFT JOIN users u ON u.id = p.user_id
     WHERE p.created_at >= ? AND p.created_at < ? ORDER BY p.created_at, p.id`,
    from,
    to,
  );
  return [
    {
      title: 'Phiếu thanh toán',
      columns: [
        { header: 'Số phiếu' },
        { header: 'Lúc', width: 18 },
        { header: 'Loại' },
        { header: 'Phiếu gốc' },
        { header: 'Trạng thái' },
        { header: 'Sân' },
        { header: 'Khách hàng', width: 18 },
        { header: 'Điện thoại' },
        { header: 'Hội viên', width: 18 },
        { header: 'Giờ chơi' },
        { header: 'Tiền giờ', money: true },
        { header: 'Đồ ăn uống', money: true },
        { header: 'Thuê thêm', money: true },
        { header: 'Giảm hội viên', money: true },
        { header: 'Giảm giá', money: true },
        { header: 'Lý do giảm', width: 20 },
        { header: 'Trừ cọc', money: true },
        { header: 'Tổng tiền', money: true },
        { header: 'Tiền mặt', money: true },
        { header: 'Chuyển khoản', money: true },
        { header: 'Thẻ', money: true },
        { header: 'Ghi nợ', money: true },
        { header: 'Lý do ghi nợ', width: 20 },
        { header: 'Thu ngân' },
        { header: 'Ghi chú', width: 28 },
      ],
      rows: invoices.map((i) => [
        i.code,
        fmtTime(i.created_at, tz),
        INVOICE_KIND[i.kind] ?? i.kind,
        i.ref_code ?? '',
        INVOICE_STATUS[i.status] ?? i.status,
        i.table_name,
        i.customer_name,
        i.customer_phone,
        i.member_name,
        i.play_ms ? hm(i.play_ms) : '',
        i.time_amount,
        i.items_amount,
        i.rental_amount,
        i.member_discount,
        i.discount,
        i.discount_reason,
        i.deposit_applied,
        i.total,
        i.cash,
        i.transfer,
        i.card,
        i.debt_amount,
        i.debt_reason,
        i.staff ?? '',
        i.note,
      ]),
    },
    {
      title: 'Thu chi',
      columns: [
        { header: 'Lúc', width: 18 },
        { header: 'Loại' },
        { header: 'Số phiếu' },
        { header: 'Lượt chơi' },
        { header: 'Hình thức' },
        { header: 'Số tiền', money: true },
        { header: 'Người trả' },
        { header: 'Thu ngân' },
        { header: 'Ghi chú', width: 28 },
      ],
      rows: pays.map((p) => [
        fmtTime(p.created_at, tz),
        PAYMENT_KIND[p.kind] ?? p.kind,
        p.invoice_code ?? '',
        p.session_code ?? '',
        PAY_METHOD_LABELS[p.method as PayMethod] ?? p.method,
        p.amount,
        p.payer,
        p.staff ?? '',
        p.note,
      ]),
    },
  ];
}

async function toXlsx(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HOLO';
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.slice(0, 31));
    ws.addRow(s.columns.map((c) => c.header)).font = { bold: true };
    for (const r of s.rows) ws.addRow(r);
    s.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width ?? (c.money ? 14 : Math.max(12, c.header.length + 2));
      if (c.money) col.numFmt = '#,##0';
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày (yyyy-mm-dd, ghi đè nếu đã có). Ngày không có phiếu thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = fileName(day);
  const dir = ordersExcelDir(ctx);
  fs.writeFileSync(path.join(dir, name), await toXlsx(sheets));
  prune(dir);
  return name;
}

/** Xuất các ngày đã kết thúc chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất. Ngày hôm nay chưa xuất vì quán còn bán. */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const yesterday = dayBefore(ctx, 1);
  const last = ctx.getMeta('orders_excel_last_day') ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = dayBefore(ctx, back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta('orders_excel_last_day', yesterday);
  return done;
}

/** Kiểm tra mỗi giờ (cùng nhịp sao lưu hằng ngày). */
export function scheduleDailyOrdersExcel(ctx: AppContext, log: (msg: string, err?: unknown) => void): NodeJS.Timeout {
  const tick = () => {
    runDailyOrdersExcel(ctx).then(
      (files) => files.length && log(`orders excel: ${files.join(', ')}`),
      (e) => log('orders excel failed', e),
    );
  };
  setTimeout(tick, 90_000).unref();
  const t = setInterval(tick, 3600_000);
  t.unref();
  return t;
}

export function listOrdersExcel(ctx: AppContext): { name: string; size: number; createdAt: number }[] {
  const dir = ordersExcelDir(ctx);
  return fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
}

export function readOrdersExcel(ctx: AppContext, name: string): Buffer {
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
