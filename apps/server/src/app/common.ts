// SPDX-License-Identifier: GPL-3.0-or-later
// Hàm dùng chung cho nghiệp vụ sân thể thao: sinh mã, suy ra trạng thái / số lượng của món, tiền đồ đã gọi.
import type { OrderItemDto, OrderItemStatus, SelectedOptionDto } from '@sport/shared';
import type { AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';

/** Số thứ tự tăng dần theo ngày cho một loại mã (phiên, hóa đơn). Nằm trong transaction gọi ngoài. */
export function nextDailySeq(ctx: AppContext, scope: string, day: string): number {
  const key = `seq:${scope}:${day}`;
  const cur = Number(ctx.getMeta(key) ?? '0') + 1;
  ctx.setMeta(key, String(cur));
  return cur;
}

/** Mã hiển thị: tiền tố + yyMMdd + 4 số, vd DS2612160007. */
export function genCode(prefix: string, day: string, seq: number): string {
  return `${prefix}${day.slice(2).replace(/-/g, '')}${String(seq).padStart(4, '0')}`;
}

// Các hàm dưới nhận một dòng order_items (Row) với các cột qty/void_qty/done_qty/served_qty.
export const effectiveQty = (r: Row) => Math.max(0, r.qty - r.void_qty);
/** Còn phải làm (chờ bếp + đang làm). */
export const pendingQty = (r: Row) => Math.max(0, r.qty - r.void_qty - r.done_qty);
/** Đã làm xong, chờ mang ra bàn. */
export const readyQty = (r: Row) => Math.max(0, r.done_qty - r.served_qty);

export function itemStatus(r: Row): OrderItemStatus {
  const eff = effectiveQty(r);
  if (eff <= 0) return 'void';
  if (r.served_qty >= eff) return 'served';
  if (r.done_qty > r.served_qty) return 'ready';
  if (r.done_qty > 0) return 'cooking';
  return 'queued';
}

export function parseOptions(json: string): SelectedOptionDto[] {
  try {
    const a = JSON.parse(json);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

/** Khóa gộp các món giống nhau ở màn bếp "theo món": tên + trạm + tùy chọn. */
export function dishKey(name: string, station: string, opts: SelectedOptionDto[]): string {
  return [name, station, ...opts.map((o) => o.name).sort()].join('|');
}

export function orderItemDto(r: Row): OrderItemDto {
  const options = parseOptions(r.options_json);
  const eff = effectiveQty(r);
  return {
    id: r.id,
    roundNo: r.round_no,
    itemId: r.item_id,
    name: r.name,
    kind: r.kind ?? 'drink',
    unitPrice: r.unit_price,
    options,
    optionsPrice: r.options_price,
    qty: r.qty,
    note: r.note,
    station: r.station,
    noCook: !!r.no_cook,
    doneQty: r.done_qty,
    servedQty: r.served_qty,
    voidQty: r.void_qty,
    status: itemStatus(r),
    lineTotal: (r.unit_price + r.options_price) * eff,
    createdAt: r.created_at,
  };
}

/** Phiên đang mở (open/paying) chiếm một bàn, nếu có. */
export function openSessionIdForTable(ctx: AppContext, tableId: string): string | null {
  const r = ctx.db.get<Row>(
    `SELECT s.id FROM dining_sessions s JOIN session_tables st ON st.session_id = s.id
     WHERE st.table_id = ? AND s.status IN ('open','paying') LIMIT 1`,
    tableId,
  );
  return r?.id ?? null;
}

/** Tiền đồ đã gọi (trừ phần hủy). */
export function sessionSubtotal(ctx: AppContext, sessionId: string): number {
  const r = ctx.db.get<Row>(
    'SELECT COALESCE(SUM((unit_price + options_price) * (qty - void_qty)), 0) AS s FROM order_items WHERE session_id = ?',
    sessionId,
  );
  return (r?.s as number) ?? 0;
}
