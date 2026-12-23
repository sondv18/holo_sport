// SPDX-License-Identifier: GPL-3.0-or-later
// Tiền: ca thu ngân, thu cọc, xem trước hóa đơn, thanh toán (chia tiền nhóm, nhiều hình thức), hóa đơn
// đã chốt + chứng từ điều chỉnh liên kết, danh sách hóa đơn. Quy tắc: docs/02-dac-ta.md mục 5–6.
import type { z } from 'zod';
import {
  groupSlices,
  type BillDto,
  type BillLineDto,
  type CloseShiftInput,
  type DepositInput,
  type InvoiceAdjustInput,
  type InvoiceDto,
  type InvoiceQuery,
  type InvoiceRowDto,
  type OpenShiftInput,
  type PayInput,
  type PayMethod,
  type SessionDto,
  type ShiftDto,
  type DebtCollectInput,
  type DebtRowDto,
} from '@sport/shared';
import { roleCan } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { effectiveQty, genCode, nextDailySeq, parseOptions } from './common.ts';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { billingOf, bookingOfSession, getSession, shopTz, stop } from './play.ts';
import { computeTimeCharge } from '@sport/shared';
import { dayRange } from './reports.ts';

// ---------- ca thu ngân

function emptyByMethod(): Record<PayMethod, number> {
  return { cash: 0, transfer: 0, card: 0 };
}

export function shiftDto(ctx: AppContext, r: Row): ShiftDto {
  const pays = ctx.db.all<Row>('SELECT kind, method, amount FROM payments WHERE shift_id = ?', r.id);
  const byMethod = emptyByMethod();
  let deposits = 0;
  for (const p of pays) {
    byMethod[p.method as PayMethod] += p.amount;
    if (p.kind === 'deposit') deposits += p.amount;
  }
  const invoices = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM invoices WHERE shift_id = ? AND kind = 'sale'", r.id)!.n as number;
  const expectedCash = r.status === 'closed' && r.expected_cash != null ? r.expected_cash : r.opening_cash + byMethod.cash;
  const openSessions = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM dining_sessions WHERE status IN ('open','paying')")!.n as number;
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.full_name ?? '',
    status: r.status,
    openedAt: r.opened_at,
    closedAt: r.closed_at,
    openingCash: r.opening_cash,
    byMethod,
    deposits,
    invoices,
    expectedCash,
    countedCash: r.counted_cash,
    diff: r.counted_cash == null ? null : r.counted_cash - expectedCash,
    note: r.note,
    openSessions,
  };
}

const SHIFT_SQL = 'SELECT sh.*, u.full_name FROM shifts sh LEFT JOIN users u ON u.id = sh.user_id';

export function myShift(ctx: AppContext, actor: Actor): ShiftDto | null {
  const r = ctx.db.get<Row>(`${SHIFT_SQL} WHERE sh.user_id = ? AND sh.status = 'open'`, actor.userId);
  return r ? shiftDto(ctx, r) : null;
}

export function openShift(ctx: AppContext, actor: Actor, i: z.infer<typeof OpenShiftInput>): ShiftDto {
  requirePerm(actor, 'shift.own');
  const id = uuidv7();
  ctx.db.tx(() => {
    if (ctx.db.get("SELECT 1 FROM shifts WHERE user_id = ? AND status = 'open'", actor.userId)) throw conflict('SHIFT_OPEN', 'Bạn đang có ca chưa đóng');
    ctx.db.run('INSERT INTO shifts(id, user_id, status, opening_cash, note, opened_at) VALUES (?,?,?,?,?,?)', id, actor.userId, 'open', i.openingCash, i.note, ctx.now());
    ctx.audit(actor, 'shift.open', 'shift', id, i);
  });
  return shiftDto(ctx, ctx.db.get<Row>(`${SHIFT_SQL} WHERE sh.id = ?`, id)!);
}

/** Đóng ca: đếm tiền mặt thực tế, so với tiền mặt phải có (đầu ca + thu − chi tiền mặt) → chênh lệch (BR-C02). */
export function closeShift(ctx: AppContext, actor: Actor, shiftId: string, i: z.infer<typeof CloseShiftInput>): ShiftDto {
  ctx.db.tx(() => {
    const r = ctx.db.get<Row>(`${SHIFT_SQL} WHERE sh.id = ?`, shiftId);
    if (!r) throw notFound('Ca');
    if (r.user_id === actor.userId) requirePerm(actor, 'shift.own');
    else requirePerm(actor, 'shift.all');
    if (r.status !== 'open') throw conflict('SHIFT_CLOSED', 'Ca đã đóng');
    const dto = shiftDto(ctx, r);
    ctx.db.run("UPDATE shifts SET status = 'closed', counted_cash = ?, expected_cash = ?, note = ?, closed_at = ?, closed_by = ? WHERE id = ?", i.countedCash, dto.expectedCash, i.note, ctx.now(), actor.userId, shiftId);
    ctx.audit(actor, 'shift.close', 'shift', shiftId, { expected: dto.expectedCash, counted: i.countedCash, diff: i.countedCash - dto.expectedCash });
  });
  return shiftDto(ctx, ctx.db.get<Row>(`${SHIFT_SQL} WHERE sh.id = ?`, shiftId)!);
}

export function listShifts(ctx: AppContext, actor: Actor, from: string, to: string): ShiftDto[] {
  const all = roleCan(actor.role, 'shift.all') || roleCan(actor.role, 'report.view');
  if (!all) requirePerm(actor, 'shift.own');
  const [start, end] = dayRange(ctx, from, to);
  const rows = ctx.db.all<Row>(`${SHIFT_SQL} WHERE (sh.opened_at >= ? AND sh.opened_at < ? OR sh.status = 'open') ${all ? '' : 'AND sh.user_id = ?'} ORDER BY sh.opened_at DESC`, start, end, ...(all ? [] : [actor.userId]));
  return rows.map((r) => shiftDto(ctx, r));
}

/** Ca đang mở của người thu; cài đặt bắt buộc ca mà chưa mở thì chặn (BR-C01). */
export function shiftFor(ctx: AppContext, actor: Actor): string | null {
  const r = ctx.db.get<Row>("SELECT id FROM shifts WHERE user_id = ? AND status = 'open'", actor.userId);
  if (r) return r.id;
  if (getShop(ctx).requireShift) throw conflict('NO_SHIFT', 'Chưa mở ca thu ngân. Mở ca trước khi thu tiền');
  return null;
}

// ---------- cọc

/** Thu cọc cho phiên (BR-M01). clientKey chống ghi trùng khi gửi lại. */
export function addDeposit(ctx: AppContext, actor: Actor, i: z.infer<typeof DepositInput>): SessionDto {
  requirePerm(actor, 'payment.process');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM payments WHERE client_key = ?', i.clientKey)) return;
    const s = ctx.db.get<Row>('SELECT * FROM dining_sessions WHERE id = ?', i.sessionId);
    if (!s) throw notFound('Phiên chơi');
    if (s.status === 'closed') throw conflict('SESSION_CLOSED', 'Phiên đã thanh toán');
    const shiftId = shiftFor(ctx, actor);
    const id = uuidv7();
    ctx.db.run(
      'INSERT INTO payments(id, kind, session_id, method, amount, note, client_key, shift_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id,
      'deposit',
      s.id,
      i.method,
      i.amount,
      i.note,
      i.clientKey,
      shiftId,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'deposit.add', 'session', s.id, { amount: i.amount, method: i.method });
  });
  ctx.notify('tables', 'orders');
  return getSession(ctx, i.sessionId);
}

// ---------- hóa đơn

function itemLines(ctx: AppContext, sessionId: string): { lines: BillLineDto[]; items: number; rental: number; pending: number } {
  const rows = ctx.db.all<Row>('SELECT * FROM order_items WHERE session_id = ? ORDER BY created_at', sessionId);
  const map = new Map<string, BillLineDto>();
  let items = 0;
  let rental = 0;
  let pending = 0;
  for (const it of rows) {
    const eff = effectiveQty(it);
    pending += Math.max(0, eff - it.served_qty);
    if (eff <= 0) continue;
    const unitPrice = it.unit_price + it.options_price;
    const key = `${it.name}|${it.options_json}|${unitPrice}`;
    let line = map.get(key);
    if (!line) {
      line = { name: it.name, kind: it.kind, options: parseOptions(it.options_json), qty: 0, unitPrice, amount: 0 };
      map.set(key, line);
    }
    line.qty += eff;
    line.amount += unitPrice * eff;
    items += unitPrice * eff;
    if (it.kind === 'rental') rental += unitPrice * eff;
  }
  return { lines: [...map.values()], items, rental, pending };
}

/** Tính hóa đơn của phiên tại thời điểm hiện tại: tiền giờ từng đoạn + đồ + ưu đãi hội viên − cọc (BR-M02). */
export function computeBill(ctx: AppContext, sessionId: string): BillDto & { rentalAmount: number } {
  const s = ctx.db.get<Row>('SELECT * FROM dining_sessions WHERE id = ?', sessionId);
  if (!s) throw notFound('Phiên chơi');
  const now = s.status === 'closed' ? (s.closed_at ?? ctx.now()) : ctx.now();
  const billing = billingOf(ctx, sessionId, now);
  const time = computeTimeCharge(billing.intervals, shopTz(ctx));
  const bk = bookingOfSession(ctx, sessionId);
  const { lines, items, rental, pending } = itemLines(ctx, sessionId);
  const member = s.member_id ? ctx.db.get<Row>('SELECT * FROM members WHERE id = ?', s.member_id) : null;
  const memberDiscount = member ? Math.round((time.amount * member.time_discount_pct) / 100) + Math.round((items * member.item_discount_pct) / 100) : 0;
  const depositTotal = ctx.db.get<Row>("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE (session_id = ? OR (booking_id IS NOT NULL AND booking_id = ?)) AND kind = 'deposit'", sessionId, bk?.id ?? '')!.n as number;
  const table = ctx.db.get<Row>('SELECT t.name FROM session_tables st JOIN dining_tables t ON t.id = st.table_id WHERE st.session_id = ?', sessionId);
  return {
    sessionId: s.id,
    code: s.code,
    tableName: table?.name ?? '',
    guests: s.guests,
    memberName: member?.name ?? '',
    timerState: s.timer_state,
    openedAt: s.opened_at,
    closedAt: now,
    playMs: time.rawMs,
    billedMs: time.billedMs,
    timeRule: time.rule,
    timeLines: groupSlices(time.slices),
    timeRounding: time.roundingAdjust,
    timeAmount: time.amount,
    lines,
    itemsAmount: items,
    rentalAmount: rental,
    memberDiscount,
    subtotal: time.amount + items - memberDiscount,
    depositTotal,
    pendingCount: pending,
    booking: bk
      ? {
          id: bk.id,
          code: bk.code,
          walkIn: bk.source === 'walk_in',
          start: bk.start_at,
          end: bk.end_at,
          customerName: bk.customer_name,
          phone: bk.phone,
          lateMs: billing.lateMs,
          earlyLeaveMs: billing.earlyLeaveMs,
          overtimeMs: billing.overtimeMs,
          overtimeWaived: billing.overtimeWaived,
        }
      : null,
    serverNow: ctx.now(),
  };
}

export function billPreview(ctx: AppContext, actor: Actor, sessionId: string): BillDto {
  requirePerm(actor, 'payment.process');
  return computeBill(ctx, sessionId);
}

function invoiceDto(ctx: AppContext, inv: Row): InvoiceDto {
  const payments = ctx.db
    .all<Row>('SELECT kind, method, amount, payer, created_at FROM payments WHERE invoice_id = ? ORDER BY created_at', inv.id)
    .map((p) => ({ kind: p.kind, method: p.method, amount: p.amount, payer: p.payer, createdAt: p.created_at }));
  const paid = payments.filter((p) => p.kind === 'payment').reduce((n, p) => n + p.amount, 0);
  const debtCollected = payments.filter((p) => p.kind === 'debt').reduce((n, p) => n + p.amount, 0);
  const change = -payments.filter((p) => p.kind === 'refund').reduce((n, p) => n + p.amount, 0);
  const ref = inv.ref_invoice_id ? ctx.db.get<Row>('SELECT code FROM invoices WHERE id = ?', inv.ref_invoice_id) : null;
  const adjustments = ctx.db
    .all<Row>("SELECT id, code, total, note, created_at FROM invoices WHERE ref_invoice_id = ? AND kind = 'adjust' ORDER BY created_at", inv.id)
    .map((a) => ({ id: a.id, code: a.code, total: a.total, note: a.note, createdAt: a.created_at }));
  const cashier = ctx.db.get<Row>('SELECT full_name FROM users WHERE id = ?', inv.created_by);
  return {
    id: inv.id,
    code: inv.code,
    kind: inv.kind,
    refInvoiceId: inv.ref_invoice_id,
    refCode: ref?.code ?? '',
    sessionId: inv.session_id,
    status: inv.status,
    bill: inv.bill_json ? JSON.parse(inv.bill_json) : null,
    timeAmount: inv.time_amount,
    itemsAmount: inv.items_amount,
    memberDiscount: inv.member_discount,
    discount: inv.discount,
    discountReason: inv.discount_reason,
    depositApplied: inv.deposit_applied,
    total: inv.total,
    debt: inv.debt_amount,
    debtCollected,
    customerName: inv.customer_name,
    paid,
    change,
    payments,
    adjustments,
    note: inv.note,
    cashierName: cashier?.full_name ?? '',
    createdAt: inv.created_at,
  };
}

export function getInvoice(ctx: AppContext, id: string): InvoiceDto {
  const inv = ctx.db.get<Row>('SELECT * FROM invoices WHERE id = ?', id);
  if (!inv) throw notFound('Hóa đơn');
  return invoiceDto(ctx, inv);
}

/**
 * Thanh toán (BR-M03..M06): tự dừng giờ nếu còn chạy, chốt hóa đơn (lưu ảnh chụp bill_json — hóa đơn đã
 * chốt không tính lại), trừ cọc, ghi các khoản thu (mỗi người trong nhóm một dòng nếu chia tiền), tiền
 * thối / hoàn cọc ghi khoản chi tiền mặt, đóng phiên, bàn chuyển chờ dọn. clientKey chống thu trùng.
 */
export function pay(ctx: AppContext, actor: Actor, i: z.infer<typeof PayInput>): InvoiceDto {
  requirePerm(actor, 'payment.process');
  if (i.discount > 0) {
    requirePerm(actor, 'order.price');
    if (i.discountReason.trim().length < 3) throw badRequest('Nhập lý do giảm giá (tối thiểu 3 ký tự)');
  }
  let invoiceId = '';
  ctx.db.tx(() => {
    const dup = ctx.db.get<Row>('SELECT id FROM invoices WHERE client_key = ?', i.clientKey);
    if (dup) {
      invoiceId = dup.id;
      return;
    }
    const s = ctx.db.get<Row>('SELECT * FROM dining_sessions WHERE id = ?', i.sessionId);
    if (!s) throw notFound('Phiên chơi');
    if (s.status === 'closed') {
      const existing = ctx.db.get<Row>("SELECT id FROM invoices WHERE session_id = ? AND kind = 'sale' ORDER BY created_at DESC LIMIT 1", i.sessionId);
      if (existing) {
        invoiceId = existing.id;
        return;
      }
      throw conflict('SESSION_CLOSED', 'Phiên đã đóng');
    }
    const shiftId = shiftFor(ctx, actor);
    if (s.timer_state !== 'stopped') stop(ctx, actor, s.id);
    const bill = computeBill(ctx, i.sessionId);
    if (i.discount > bill.subtotal) throw badRequest('Giảm giá vượt quá số tiền');
    const total = bill.subtotal - i.discount;
    const due = total - bill.depositTotal;
    const payments = i.payments.filter((p) => p.amount > 0);
    const paid = payments.reduce((n, p) => n + p.amount, 0);
    let debt = 0;
    let customerName = i.customerName.trim();
    let customerPhone = i.customerPhone.trim();
    const bk = bookingOfSession(ctx, s.id);
    if (bk && !customerName) customerName = bk.customer_name;
    if (bk && !customerPhone) customerPhone = bk.phone;
    if (!customerName && bill.memberName) customerName = bill.memberName;
    if (paid < due) {
      if (!i.allowDebt) throw badRequest(`Khách trả thiếu ${(due - paid).toLocaleString('vi-VN')}đ`);
      requirePerm(actor, 'payment.debt');
      if (!customerName || customerName === 'Khách vãng lai') throw badRequest('Ghi nợ cần tên khách');
      if (i.debtReason.trim().length < 3) throw badRequest('Nhập lý do ghi nợ (tối thiểu 3 ký tự)');
      debt = due - paid;
    }
    const change = Math.max(0, paid + bill.depositTotal - total);
    if (change > 0 && change > paid + bill.depositTotal) throw badRequest('Số tiền không hợp lệ');
    const now = ctx.now();
    const day = shopDay(ctx);
    invoiceId = uuidv7();
    const code = genCode('HD', day, nextDailySeq(ctx, 'invoice', day));
    ctx.db.run(
      `INSERT INTO invoices(id, code, kind, session_id, booking_id, customer_name, customer_phone, debt_amount, debt_reason, client_key, status, bill_json, table_name, member_name, play_ms, time_amount, items_amount, rental_amount,
        member_discount, discount, discount_reason, deposit_applied, total, note, shift_id, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      invoiceId,
      code,
      'sale',
      s.id,
      bk?.id ?? null,
      customerName,
      customerPhone,
      debt,
      debt ? i.debtReason : '',
      i.clientKey,
      'paid',
      JSON.stringify(bill),
      bill.tableName,
      bill.memberName,
      bill.playMs,
      bill.timeAmount,
      bill.itemsAmount,
      bill.rentalAmount,
      bill.memberDiscount,
      i.discount,
      i.discountReason,
      Math.min(bill.depositTotal, total),
      total,
      i.note,
      shiftId,
      actor.userId,
      now,
    );
    for (const p of payments) {
      ctx.db.run(
        'INSERT INTO payments(id, kind, session_id, invoice_id, method, amount, payer, shift_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        uuidv7(),
        'payment',
        s.id,
        invoiceId,
        p.method,
        p.amount,
        p.payer,
        shiftId,
        actor.userId,
        now,
      );
    }
    // Tiền thối (hoặc hoàn phần cọc thừa) trả bằng tiền mặt
    if (change > 0) {
      ctx.db.run(
        'INSERT INTO payments(id, kind, session_id, invoice_id, method, amount, note, shift_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        uuidv7(),
        'refund',
        s.id,
        invoiceId,
        'cash',
        -change,
        'Tiền thối / hoàn cọc',
        shiftId,
        actor.userId,
        now,
      );
    }
    ctx.db.run("UPDATE payments SET invoice_id = ? WHERE (session_id = ? OR (booking_id IS NOT NULL AND booking_id = ?)) AND kind = 'deposit'", invoiceId, s.id, bk?.id ?? '');
    if (bk) ctx.db.run("UPDATE bookings SET status = 'completed', updated_at = ? WHERE id = ?", now, bk.id);
    ctx.db.run("UPDATE dining_sessions SET status = 'closed', timer_state = 'stopped', closed_by = ?, closed_at = ?, updated_at = ? WHERE id = ?", actor.userId, now, now, s.id);
    ctx.audit(actor, 'invoice.pay', 'invoice', invoiceId, {
      code,
      total,
      timeAmount: bill.timeAmount,
      itemsAmount: bill.itemsAmount,
      memberDiscount: bill.memberDiscount,
      discount: i.discount,
      discountReason: i.discountReason,
      payers: payments.length,
      debt,
      debtReason: debt ? i.debtReason : '',
    });
  });
  ctx.notify('tables', 'orders', 'kitchen', 'bookings');
  return getInvoice(ctx, invoiceId);
}

/**
 * Hóa đơn đã chốt không sửa / xóa; muốn điều chỉnh (tính sai giờ, trả lại tiền…) phải lập CHỨNG TỪ ĐIỀU
 * CHỈNH liên kết tới hóa đơn gốc: số tiền dương = thu thêm, âm = hoàn khách; bắt buộc lý do (BR-K03).
 */
export function adjustInvoice(ctx: AppContext, actor: Actor, invoiceId: string, i: z.infer<typeof InvoiceAdjustInput>): InvoiceDto {
  requirePerm(actor, 'invoice.adjust');
  let id = '';
  ctx.db.tx(() => {
    const dup = ctx.db.get<Row>('SELECT id FROM invoices WHERE client_key = ?', i.clientKey);
    if (dup) {
      id = dup.id;
      return;
    }
    const orig = ctx.db.get<Row>('SELECT * FROM invoices WHERE id = ?', invoiceId);
    if (!orig) throw notFound('Hóa đơn');
    if (orig.kind !== 'sale') throw badRequest('Chỉ điều chỉnh hóa đơn bán');
    const already = ctx.db.get<Row>("SELECT COALESCE(SUM(total),0) AS n FROM invoices WHERE ref_invoice_id = ? AND kind = 'adjust'", invoiceId)!.n as number;
    if (orig.total + already + i.amount < 0) throw badRequest('Hoàn vượt quá số tiền của hóa đơn');
    const shiftId = shiftFor(ctx, actor);
    const now = ctx.now();
    const day = shopDay(ctx);
    id = uuidv7();
    const code = genCode('DC', day, nextDailySeq(ctx, 'adjust', day));
    ctx.db.run(
      `INSERT INTO invoices(id, code, kind, ref_invoice_id, session_id, client_key, status, table_name, member_name, total, note, shift_id, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      code,
      'adjust',
      invoiceId,
      orig.session_id,
      i.clientKey,
      'paid',
      orig.table_name,
      orig.member_name,
      i.amount,
      i.reason,
      shiftId,
      actor.userId,
      now,
    );
    ctx.db.run(
      'INSERT INTO payments(id, kind, session_id, invoice_id, method, amount, note, shift_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      'adjust',
      orig.session_id,
      id,
      i.method,
      i.amount,
      i.reason,
      shiftId,
      actor.userId,
      now,
    );
    ctx.audit(actor, 'invoice.adjust', 'invoice', id, { ref: orig.code, amount: i.amount, reason: i.reason });
  });
  return getInvoice(ctx, id);
}

/** Danh sách hóa đơn: tìm theo mã / bàn / hội viên, lọc ngày và loại. */
export function listInvoices(ctx: AppContext, actor: Actor, q: z.infer<typeof InvoiceQuery>): InvoiceRowDto[] {
  if (!roleCan(actor.role, 'report.view') && !roleCan(actor.role, 'payment.process')) throw forbidden();
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q.from || q.to) {
    const [start, end] = dayRange(ctx, q.from || q.to, q.to || q.from);
    where.push('i.created_at >= ? AND i.created_at < ?');
    params.push(start, end);
  }
  if (q.kind) {
    where.push('i.kind = ?');
    params.push(q.kind);
  }
  if (q.q) {
    where.push('(i.code LIKE ? OR i.table_name LIKE ? OR i.member_name LIKE ? OR i.customer_name LIKE ? OR i.customer_phone LIKE ?)');
    const like = `%${q.q.replace(/[%_]/g, '')}%`;
    params.push(like, like, like, like, like);
  }
  const rows = ctx.db.all<Row>(
    `SELECT i.*, u.full_name, r.code AS ref_code FROM invoices i LEFT JOIN users u ON u.id = i.created_by LEFT JOIN invoices r ON r.id = i.ref_invoice_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.created_at DESC LIMIT ?`,
    ...params,
    q.limit,
  );
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    kind: r.kind,
    refCode: r.ref_code ?? '',
    tableName: r.table_name,
    memberName: r.customer_name || r.member_name,
    playMs: r.play_ms,
    timeAmount: r.time_amount,
    itemsAmount: r.items_amount,
    discount: r.discount + r.member_discount,
    total: r.total,
    cashierName: r.full_name ?? '',
    createdAt: r.created_at,
  }));
}

// ---------- công nợ (BR-M08)
function debtRow(ctx: AppContext, r: Row): DebtRowDto {
  const collected = ctx.db.get<Row>("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE invoice_id = ? AND kind = 'debt'", r.id)!.n as number;
  return {
    invoiceId: r.id,
    code: r.code,
    customerName: r.customer_name,
    phone: r.customer_phone,
    total: r.total,
    debt: r.debt_amount,
    collected,
    remaining: r.debt_amount - collected,
    reason: r.debt_reason,
    createdAt: r.created_at,
  };
}

/** Khách còn nợ (hóa đơn ghi nợ chưa thu đủ). */
export function listDebts(ctx: AppContext, actor: Actor, all = false): DebtRowDto[] {
  if (!roleCan(actor.role, 'report.view') && !roleCan(actor.role, 'payment.process')) throw forbidden();
  return ctx.db
    .all<Row>("SELECT * FROM invoices WHERE kind = 'sale' AND debt_amount > 0 ORDER BY created_at DESC LIMIT 1000")
    .map((r) => debtRow(ctx, r))
    .filter((d) => all || d.remaining > 0);
}

/** Thu nợ: không vượt số còn nợ; ghi vào ca đang mở; clientKey chống ghi trùng. */
export function collectDebt(ctx: AppContext, actor: Actor, invoiceId: string, i: z.infer<typeof DebtCollectInput>): DebtRowDto {
  requirePerm(actor, 'payment.process');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM payments WHERE client_key = ?', i.clientKey)) return;
    const inv = ctx.db.get<Row>('SELECT * FROM invoices WHERE id = ?', invoiceId);
    if (!inv || inv.debt_amount <= 0) throw notFound('Khoản nợ');
    const d = debtRow(ctx, inv);
    if (i.amount > d.remaining) throw badRequest(`Thu vượt số còn nợ (${d.remaining.toLocaleString('vi-VN')}đ)`);
    const shiftId = shiftFor(ctx, actor);
    ctx.db.run(
      'INSERT INTO payments(id, kind, session_id, booking_id, invoice_id, method, amount, payer, note, client_key, shift_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      'debt',
      inv.session_id,
      inv.booking_id,
      inv.id,
      i.method,
      i.amount,
      inv.customer_name,
      `Thu nợ ${inv.code}`,
      i.clientKey,
      shiftId,
      actor.userId,
      ctx.now(),
    );
    ctx.audit(actor, 'debt.collect', 'invoice', inv.id, { code: inv.code, amount: i.amount, method: i.method });
  });
  ctx.notify('bookings');
  return debtRow(ctx, ctx.db.get<Row>('SELECT * FROM invoices WHERE id = ?', invoiceId)!);
}
