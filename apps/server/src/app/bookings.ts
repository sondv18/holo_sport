// SPDX-License-Identifier: GPL-3.0-or-later
// LỊCH ĐẶT SÂN (phía máy chủ): chính sách, báo giá, đặt lẻ, cọc giữ chỗ, xác nhận, đổi giờ / đổi sân,
// gia hạn, nhận sân (mở phiên tính giờ), khách vãng lai, hủy & hoàn cọc theo chính sách, không đến,
// đặt định kỳ hàng tuần, khóa sân bảo trì, lưới lịch theo ngày, tìm kiếm & xuất Excel.
// Chống trùng: mọi thao tác ghi kiểm trùng TRONG giao dịch BEGIN IMMEDIATE (ctx.db.tx), nên hai máy đặt
// cùng một khung giờ thì một bên nhận lỗi COURT_BOOKED. Quy tắc: docs/02-dac-ta.md mục 3–4 (BR-B, BR-X).
import ExcelJS from 'exceljs';
import type { z } from 'zod';
import {
  cancelOutcome,
  DEFAULT_POLICY,
  depositRequired,
  isActive,
  localDayStart,
  MINUTE,
  nextDay,
  normalizeSearch,
  quote,
  translate,
  validateWindow,
  viewStatus,
  weeklyOccurrences,
  addDays,
  fmtDuration,
  type BlockInput,
  type BookingDepositInput,
  type BookingDto,
  type BookingInput,
  type BookingPolicy,
  type BookingQuery,
  type BookingStatus,
  type CalendarDto,
  type CancelInput,
  type CheckinInput,
  type Lang,
  type MoveCourtInput,
  type NoShowInput,
  type PolicyInput,
  type QuoteDto,
  type QuoteQuery,
  type RatePlan,
  type RescheduleInput,
  type SeriesCancelInput,
  type SeriesDto,
  type SeriesInput,
  type SeriesPreviewDto,
  type SessionDto,
  type WalkinInput,
} from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { roleCan } from '@sport/shared';
import { requirePerm } from './perm.ts';
import { getShop, shopDay } from './shop.ts';
import { genCode, nextDailySeq, openSessionIdForTable } from './common.ts';
import { planOfTable } from './venue.ts';
import { getSession, moveSession, openSessionTx, shopTz } from './play.ts';
import { shiftFor } from './money.ts';
import { dayRange, sheet } from './reports.ts';

// ---------- chính sách
export function getPolicy(ctx: AppContext): BookingPolicy {
  return { ...DEFAULT_POLICY, ...ctx.getSetting<Partial<BookingPolicy>>('policy', {}) };
}

export function savePolicy(ctx: AppContext, actor: Actor, i: z.infer<typeof PolicyInput>): BookingPolicy {
  requirePerm(actor, 'settings.manage');
  ctx.db.tx(() => {
    const before = getPolicy(ctx);
    ctx.setSetting('policy', i);
    ctx.audit(actor, 'policy.update', 'settings', 'policy', { before, after: i });
  });
  ctx.notify('bookings');
  return getPolicy(ctx);
}

// ---------- sân & chống trùng
interface Court {
  id: string;
  name: string;
  typeName: string;
  locked: boolean;
  plan: RatePlan;
}

function court(ctx: AppContext, tableId: string): Court {
  const t = ctx.db.get<Row>('SELECT * FROM dining_tables WHERE id = ?', tableId);
  if (!t || !t.active) throw notFound('Sân');
  const p = planOfTable(ctx, tableId);
  return { id: t.id, name: t.name, typeName: p.typeName, locked: !!t.locked, plan: p.plan };
}

/**
 * Lượt đặt / khóa bảo trì giao với [s, e) trên một sân (BR-B03). Lượt đang chơi chiếm sân tới
 * max(giờ kết thúc đặt, hiện tại) — khách chơi vượt giờ vẫn giữ sân.
 */
export function conflictsOf(ctx: AppContext, tableId: string, s: number, e: number, excludeId: string | null): string[] {
  const now = ctx.now();
  const rows = ctx.db.all<Row>(
    `SELECT code FROM bookings WHERE table_id = ? AND id <> ?
       AND (status IN ('confirmed','checked_in') OR (status = 'hold' AND hold_until > ?))
       AND start_at < ? AND (CASE WHEN status = 'checked_in' THEN MAX(end_at, ?) ELSE end_at END) > ?
     ORDER BY start_at`,
    tableId,
    excludeId ?? '',
    now,
    e,
    now,
    s,
  );
  const blocks = ctx.db.all<Row>('SELECT reason FROM court_blocks WHERE table_id = ? AND active = 1 AND start_at < ? AND end_at > ?', tableId, e, s);
  return [...rows.map((r) => r.code as string), ...blocks.map((b) => `Bảo trì: ${b.reason}`)];
}

function assertFree(ctx: AppContext, tableId: string, s: number, e: number, excludeId: string | null): void {
  const hit = conflictsOf(ctx, tableId, s, e, excludeId);
  if (hit.length) throw conflict('COURT_BOOKED', `Sân đã có lịch trùng khung giờ (${hit.join(', ')})`, { codes: hit });
}

// ---------- DTO
const SELECT = `SELECT b.*, t.name AS table_name, COALESCE(tt.name,'') AS type_name, COALESCE(m.name,'') AS member_name, COALESCE(se.code,'') AS series_code
  FROM bookings b JOIN dining_tables t ON t.id = b.table_id LEFT JOIN table_types tt ON tt.id = t.type_id
  LEFT JOIN members m ON m.id = b.member_id LEFT JOIN booking_series se ON se.id = b.series_id`;

export function depositPaid(ctx: AppContext, bookingId: string): number {
  return ctx.db.get<Row>("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE booking_id = ? AND kind = 'deposit'", bookingId)!.n as number;
}

function dto(ctx: AppContext, r: Row): BookingDto {
  const now = ctx.now();
  const plan = JSON.parse(r.plan_json) as RatePlan;
  const inv = ctx.db.get<Row>("SELECT id FROM invoices WHERE booking_id = ? AND kind IN ('sale','forfeit') ORDER BY created_at DESC LIMIT 1", r.id);
  return {
    id: r.id,
    code: r.code,
    seriesId: r.series_id,
    seriesCode: r.series_code ?? '',
    tableId: r.table_id,
    tableName: r.table_name,
    typeName: r.type_name,
    start: r.start_at,
    end: r.end_at,
    status: r.status,
    view: viewStatus(r.status, r.hold_until, now),
    holdUntil: r.hold_until,
    source: r.source,
    customerName: r.customer_name,
    phone: r.phone,
    memberId: r.member_id,
    memberName: r.member_name ?? '',
    planName: plan.name,
    quote: quote(plan, r.table_id, r.table_name, r.start_at, r.end_at, shopTz(ctx)),
    quoteAmount: r.quote_amount,
    depositRequired: r.deposit_required,
    depositPaid: depositPaid(ctx, r.id),
    sessionId: r.session_id,
    checkedInAt: r.checked_in_at,
    cancelKind: r.cancel_kind,
    cancelReason: r.cancel_reason,
    note: r.note,
    invoiceId: inv?.id ?? null,
    createdAt: r.created_at,
    serverNow: now,
  };
}

function row(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>(`${SELECT} WHERE b.id = ?`, id);
  if (!r) throw notFound('Lượt đặt sân');
  return r;
}

export function getBooking(ctx: AppContext, actor: Actor, id: string): BookingDto {
  requirePerm(actor, 'booking.view');
  return dto(ctx, row(ctx, id));
}

// ---------- báo giá
export function quoteFor(ctx: AppContext, actor: Actor, q: z.infer<typeof QuoteQuery>): QuoteDto {
  requirePerm(actor, 'booking.view');
  const c = court(ctx, q.tableId);
  const policy = getPolicy(ctx);
  const error = validateWindow(q.start, q.end, c.plan, policy, shopTz(ctx));
  const qt = quote(c.plan, c.id, c.name, q.start, Math.max(q.start, q.end), shopTz(ctx));
  return { quote: qt, depositRequired: depositRequired(qt.amount, policy), error, conflicts: error ? [] : conflictsOf(ctx, q.tableId, q.start, q.end, q.excludeId || null) };
}

// ---------- tạo lượt đặt (dùng chung cho đặt lẻ, định kỳ, vãng lai) — gọi trong giao dịch
interface NewBooking {
  clientKey: string | null;
  tableId: string;
  start: number;
  end: number;
  source: 'phone' | 'online' | 'walk_in' | 'recurring';
  status: 'hold' | 'confirmed';
  customerName: string;
  phone: string;
  memberId: string | null;
  note: string;
  seriesId: string | null;
  walkIn?: boolean;
}

function insertBookingTx(ctx: AppContext, actor: Actor, b: NewBooking): string {
  const c = court(ctx, b.tableId);
  if (c.locked) throw conflict('COURT_LOCKED', 'Sân đang ngừng nhận đặt');
  const policy = getPolicy(ctx);
  const tz = shopTz(ctx);
  const err = validateWindow(b.start, b.end, c.plan, policy, tz, b.walkIn);
  if (err) throw badRequest(err);
  if (b.memberId && !ctx.db.get('SELECT 1 FROM members WHERE id = ? AND active = 1', b.memberId)) throw badRequest('Hội viên không tồn tại');
  assertFree(ctx, b.tableId, b.start, b.end, null);
  const qt = quote(c.plan, c.id, c.name, b.start, b.end, tz);
  const dep = depositRequired(qt.amount, policy);
  const now = ctx.now();
  const status = b.status === 'hold' && dep === 0 ? 'confirmed' : b.status;
  const id = uuidv7();
  const day = shopDay(ctx);
  const code = genCode('DS', day, nextDailySeq(ctx, 'booking', day));
  ctx.db.run(
    `INSERT INTO bookings(id, code, client_key, series_id, table_id, start_at, end_at, status, hold_until, source, customer_name, phone, member_id,
       plan_json, policy_json, quote_amount, deposit_required, note, search_text, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    code,
    b.clientKey,
    b.seriesId,
    b.tableId,
    b.start,
    b.end,
    status,
    status === 'hold' ? now + policy.holdMinutes * MINUTE : null,
    b.source,
    b.customerName,
    b.phone,
    b.memberId,
    JSON.stringify(c.plan),
    JSON.stringify(policy),
    qt.amount,
    dep,
    b.note,
    normalizeSearch(`${code} ${b.customerName} ${b.phone} ${c.name}`),
    actor.userId,
    now,
    now,
  );
  return id;
}

/** Đặt sân lẻ (BR-B01..B04): kiểm khung giờ, chống trùng, chốt giá dự kiến, giữ chỗ có hạn chờ cọc. */
export function createBooking(ctx: AppContext, actor: Actor, i: z.infer<typeof BookingInput>): BookingDto {
  requirePerm(actor, 'booking.create');
  if (i.confirm) requirePerm(actor, 'booking.override');
  let id = '';
  ctx.db.tx(() => {
    const dup = ctx.db.get<Row>('SELECT id FROM bookings WHERE client_key = ?', i.clientKey);
    if (dup) {
      id = dup.id;
      return;
    }
    const policy = getPolicy(ctx);
    if (i.start < ctx.now() - policy.slotMinutes * MINUTE) throw badRequest('Không đặt sân cho khung giờ đã qua');
    id = insertBookingTx(ctx, actor, { ...i, memberId: i.memberId ?? null, status: i.confirm ? 'confirmed' : 'hold', seriesId: null });
    ctx.audit(actor, 'booking.create', 'booking', id, { tableId: i.tableId, start: i.start, end: i.end, customer: i.customerName, confirm: i.confirm });
  });
  ctx.notify('bookings');
  return dto(ctx, row(ctx, id));
}

function requireEditable(r: Row, now: number): void {
  if (r.status === 'cancelled' || r.status === 'no_show' || r.status === 'completed') throw conflict('BOOKING_CLOSED', 'Lượt đặt đã kết thúc, không sửa được');
  if (r.status === 'hold' && (r.hold_until ?? 0) <= now) throw conflict('HOLD_EXPIRED', 'Giữ chỗ đã hết hạn, sân đã được nhả');
}

/** Thu cọc cho lượt đặt (BR-B04): đủ cọc yêu cầu thì giữ chỗ tự chuyển Đã xác nhận. clientKey chống ghi trùng. */
export function addBookingDeposit(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof BookingDepositInput>): BookingDto {
  requirePerm(actor, 'booking.create');
  requirePerm(actor, 'payment.process');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM payments WHERE client_key = ?', i.clientKey)) return;
    const r = row(ctx, id);
    const now = ctx.now();
    requireEditable(r, now);
    const shiftId = shiftFor(ctx, actor);
    ctx.db.run(
      'INSERT INTO payments(id, kind, session_id, booking_id, method, amount, note, client_key, shift_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      'deposit',
      r.session_id,
      id,
      i.method,
      i.amount,
      i.note,
      i.clientKey,
      shiftId,
      actor.userId,
      now,
    );
    if (r.status === 'hold' && depositPaid(ctx, id) >= r.deposit_required) {
      ctx.db.run("UPDATE bookings SET status = 'confirmed', hold_until = NULL, updated_at = ? WHERE id = ?", now, id);
    }
    ctx.audit(actor, 'booking.deposit', 'booking', id, { code: r.code, amount: i.amount, method: i.method });
  });
  ctx.notify('bookings', 'tables');
  return dto(ctx, row(ctx, id));
}

/** Xác nhận không cần cọc (khách quen) — cần booking.override (BR-B04). */
export function confirmBooking(ctx: AppContext, actor: Actor, id: string): BookingDto {
  requirePerm(actor, 'booking.override');
  ctx.db.tx(() => {
    const r = row(ctx, id);
    if (r.status !== 'hold') throw conflict('NOT_HOLD', 'Lượt đặt không ở trạng thái giữ chỗ');
    const now = ctx.now();
    // giữ chỗ đã hết hạn: kiểm lại trùng trước khi xác nhận
    if ((r.hold_until ?? 0) <= now) assertFree(ctx, r.table_id, r.start_at, r.end_at, id);
    ctx.db.run("UPDATE bookings SET status = 'confirmed', hold_until = NULL, updated_at = ? WHERE id = ?", now, id);
    ctx.audit(actor, 'booking.confirm', 'booking', id, { code: r.code, deposit: depositPaid(ctx, id), required: r.deposit_required });
  });
  ctx.notify('bookings');
  return dto(ctx, row(ctx, id));
}

/**
 * Đổi giờ / đổi sân trước khi chơi (BR-B05): kiểm khung giờ, chống trùng (trừ chính nó), báo giá lại theo
 * bảng giá hiện hành của sân mới; sát giờ chơi hơn rescheduleHours cần booking.override; lưu cũ / mới.
 */
export function reschedule(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof RescheduleInput>): BookingDto {
  requirePerm(actor, 'booking.edit');
  ctx.db.tx(() => {
    const r = row(ctx, id);
    const now = ctx.now();
    requireEditable(r, now);
    if (r.status === 'checked_in') throw conflict('CHECKED_IN', 'Khách đang chơi: dùng gia hạn hoặc đổi sân');
    const policy = JSON.parse(r.policy_json) as BookingPolicy;
    if (r.start_at - now < policy.rescheduleHours * 3_600_000 && !roleCan(actor.role, 'booking.override')) throw forbidden(`Đổi lịch sát giờ chơi (dưới ${policy.rescheduleHours} giờ) cần quản lý duyệt`);
    if (i.start < now - policy.slotMinutes * MINUTE) throw badRequest('Không đổi sang khung giờ đã qua');
    const c = court(ctx, i.tableId);
    if (c.locked) throw conflict('COURT_LOCKED', 'Sân đang ngừng nhận đặt');
    const err = validateWindow(i.start, i.end, c.plan, getPolicy(ctx), shopTz(ctx));
    if (err) throw badRequest(err);
    assertFree(ctx, i.tableId, i.start, i.end, id);
    const qt = quote(c.plan, c.id, c.name, i.start, i.end, shopTz(ctx));
    ctx.db.run(
      'UPDATE bookings SET table_id = ?, start_at = ?, end_at = ?, plan_json = ?, quote_amount = ?, search_text = ?, updated_at = ? WHERE id = ?',
      i.tableId,
      i.start,
      i.end,
      JSON.stringify(c.plan),
      qt.amount,
      normalizeSearch(`${r.code} ${r.customer_name} ${r.phone} ${c.name}`),
      now,
      id,
    );
    ctx.audit(actor, 'booking.reschedule', 'booking', id, {
      code: r.code,
      before: { table: r.table_name, start: r.start_at, end: r.end_at, amount: r.quote_amount },
      after: { table: c.name, start: i.start, end: i.end, amount: qt.amount },
      reason: i.reason,
    });
  });
  ctx.notify('bookings');
  return dto(ctx, row(ctx, id));
}

/** Gia hạn thêm giờ (BR-B06): chỉ khi khung kế tiếp trên sân còn trống; thời lượng thêm theo bước lịch. */
export function extend(ctx: AppContext, actor: Actor, id: string, minutes: number): BookingDto {
  requirePerm(actor, 'booking.edit');
  ctx.db.tx(() => {
    const r = row(ctx, id);
    const now = ctx.now();
    requireEditable(r, now);
    const policy = getPolicy(ctx);
    if (minutes % policy.slotMinutes !== 0) throw badRequest(`Gia hạn theo bội số ${policy.slotMinutes} phút`);
    const newEnd = r.end_at + minutes * MINUTE;
    assertFree(ctx, r.table_id, r.end_at, newEnd, id);
    const plan = JSON.parse(r.plan_json) as RatePlan;
    const qt = quote(plan, r.table_id, r.table_name, r.start_at, newEnd, shopTz(ctx));
    ctx.db.run('UPDATE bookings SET end_at = ?, quote_amount = ?, updated_at = ? WHERE id = ?', newEnd, qt.amount, now, id);
    ctx.audit(actor, 'booking.extend', 'booking', id, { code: r.code, oldEnd: r.end_at, newEnd, minutes });
  });
  ctx.notify('bookings', 'tables');
  return dto(ctx, row(ctx, id));
}

/**
 * Đổi sân. Chưa chơi = đổi lịch sang sân khác cùng giờ. Đang chơi (BR-X04): sân mới phải trống từ bây giờ tới
 * hết giờ đặt; đóng đoạn chơi ở sân cũ, mở đoạn mới với bảng giá của sân mới (giữ lịch sử giá từng đoạn).
 */
export function moveCourt(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof MoveCourtInput>): BookingDto {
  requirePerm(actor, 'booking.edit');
  const r0 = row(ctx, id);
  if (r0.status !== 'checked_in') return reschedule(ctx, actor, id, { tableId: i.tableId, start: r0.start_at, end: r0.end_at, reason: i.reason });
  ctx.db.tx(() => {
    const r = row(ctx, id);
    if (r.status !== 'checked_in' || !r.session_id) throw conflict('NOT_PLAYING', 'Lượt đặt không ở trạng thái đang chơi');
    if (r.table_id === i.tableId) throw badRequest('Khách đang ở sân này');
    const c = court(ctx, i.tableId);
    if (c.locked) throw conflict('COURT_LOCKED', 'Sân đang ngừng nhận đặt');
    const now = ctx.now();
    assertFree(ctx, i.tableId, now, Math.max(r.end_at, now + MINUTE), id);
    moveSession(ctx, actor, r.session_id, i.tableId);
    ctx.db.run('UPDATE bookings SET table_id = ?, updated_at = ? WHERE id = ?', i.tableId, now, id);
    ctx.audit(actor, 'booking.move', 'booking', id, { code: r.code, from: r.table_name, to: c.name, reason: i.reason });
  });
  ctx.notify('bookings', 'tables');
  return dto(ctx, row(ctx, id));
}

/** Đổi sân từ màn phiên chơi: tìm lượt đặt của phiên rồi đổi như moveCourt. */
export function moveSessionCourt(ctx: AppContext, actor: Actor, sessionId: string, tableId: string): SessionDto {
  const b = ctx.db.get<Row>('SELECT id FROM bookings WHERE session_id = ?', sessionId);
  if (b) moveCourt(ctx, actor, b.id, { tableId, reason: 'Đổi sân khi đang chơi' });
  else moveSession(ctx, actor, sessionId, tableId);
  return getSession(ctx, sessionId);
}

// ---------- hủy / không đến (BR-B07, BR-B08)
function settleDeposit(ctx: AppContext, actor: Actor, r: Row, refund: number, forfeit: number, method: 'cash' | 'transfer' | 'card', note: string): void {
  if (refund <= 0 && forfeit <= 0) return;
  const shiftId = shiftFor(ctx, actor);
  const now = ctx.now();
  const day = shopDay(ctx);
  let invoiceId: string | null = null;
  if (forfeit > 0) {
    invoiceId = uuidv7();
    ctx.db.run(
      `INSERT INTO invoices(id, code, kind, booking_id, customer_name, customer_phone, status, table_name, member_name, total, deposit_applied, note, shift_id, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      invoiceId,
      genCode('PH', day, nextDailySeq(ctx, 'forfeit', day)),
      'forfeit',
      r.id,
      r.customer_name,
      r.phone,
      'paid',
      r.table_name,
      r.member_name ?? '',
      forfeit,
      forfeit,
      note,
      shiftId,
      actor.userId,
      now,
    );
  }
  if (refund > 0) {
    ctx.db.run(
      'INSERT INTO payments(id, kind, booking_id, invoice_id, method, amount, note, shift_id, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      'refund',
      r.id,
      invoiceId,
      method,
      -refund,
      `Hoàn cọc ${r.code}`,
      shiftId,
      actor.userId,
      now,
    );
  }
  if (invoiceId) ctx.db.run("UPDATE payments SET invoice_id = ? WHERE booking_id = ? AND kind = 'deposit'", invoiceId, r.id);
}

export function cancelBooking(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CancelInput>): BookingDto {
  requirePerm(actor, 'booking.cancel');
  ctx.db.tx(() => {
    if (ctx.getMeta(`ck:cancel:${i.clientKey}`)) return;
    const r = row(ctx, id);
    if (!['hold', 'confirmed'].includes(r.status)) throw conflict('BOOKING_CLOSED', 'Chỉ hủy được lượt đặt chưa chơi');
    const now = ctx.now();
    const dep = depositPaid(ctx, id);
    const out = cancelOutcome(JSON.parse(r.policy_json) as BookingPolicy, r.start_at, dep, now, i.kind);
    settleDeposit(ctx, actor, r, out.refund, out.forfeit, i.method, `Phí hủy ${r.code}: ${i.reason}`);
    ctx.db.run(
      "UPDATE bookings SET status = 'cancelled', cancel_kind = ?, cancel_reason = ?, cancelled_by = ?, cancelled_at = ?, updated_at = ? WHERE id = ?",
      i.kind,
      i.reason,
      actor.userId,
      now,
      now,
      id,
    );
    ctx.setMeta(`ck:cancel:${i.clientKey}`, id);
    ctx.audit(actor, 'booking.cancel', 'booking', id, { code: r.code, kind: i.kind, reason: i.reason, deposit: dep, refund: out.refund, forfeit: out.forfeit, rule: out.rule });
  });
  ctx.notify('bookings');
  return dto(ctx, row(ctx, id));
}

export function noShow(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof NoShowInput>): BookingDto {
  requirePerm(actor, 'booking.cancel');
  ctx.db.tx(() => {
    if (ctx.getMeta(`ck:noshow:${i.clientKey}`)) return;
    const r = row(ctx, id);
    if (!['hold', 'confirmed'].includes(r.status)) throw conflict('BOOKING_CLOSED', 'Lượt đặt không ở trạng thái chờ khách');
    const policy = JSON.parse(r.policy_json) as BookingPolicy;
    const now = ctx.now();
    if (now < r.start_at + policy.noShowAfterMinutes * MINUTE) throw conflict('TOO_EARLY', `Chỉ đánh dấu không đến sau giờ bắt đầu ${policy.noShowAfterMinutes} phút`);
    const dep = depositPaid(ctx, id);
    const out = cancelOutcome(policy, r.start_at, dep, now, 'no_show');
    settleDeposit(ctx, actor, r, out.refund, out.forfeit, i.method, `Khách không đến ${r.code}`);
    ctx.db.run("UPDATE bookings SET status = 'no_show', cancel_kind = 'no_show', cancel_reason = ?, cancelled_by = ?, cancelled_at = ?, updated_at = ? WHERE id = ?", i.reason, actor.userId, now, now, id);
    ctx.setMeta(`ck:noshow:${i.clientKey}`, id);
    ctx.audit(actor, 'booking.no_show', 'booking', id, { code: r.code, deposit: dep, refund: out.refund, forfeit: out.forfeit });
  });
  ctx.notify('bookings');
  return dto(ctx, row(ctx, id));
}

// ---------- nhận sân (mở phiên tính giờ)
function checkInTx(ctx: AppContext, actor: Actor, r: Row, clientKey: string, guests: number): string {
  const now = ctx.now();
  if (r.status === 'checked_in' && r.session_id) return r.session_id;
  if (!['hold', 'confirmed'].includes(r.status)) throw conflict('BOOKING_CLOSED', 'Lượt đặt đã kết thúc');
  const policy = JSON.parse(r.policy_json) as BookingPolicy;
  if (now < r.start_at - policy.earlyCheckinMinutes * MINUTE) throw conflict('TOO_EARLY', `Chỉ nhận sân sớm tối đa ${policy.earlyCheckinMinutes} phút trước giờ đặt`);
  if (now >= r.end_at) throw conflict('TOO_LATE', 'Đã quá giờ đặt, không nhận sân được');
  // nhận sớm hoặc giữ chỗ đã hết hạn: sân phải trống từ bây giờ
  assertFree(ctx, r.table_id, Math.min(now, r.start_at), r.end_at, r.id);
  if (openSessionIdForTable(ctx, r.table_id)) throw conflict('TABLE_BUSY', 'Sân đang có khách chơi (lượt trước chưa trả sân)');
  const sid = openSessionTx(ctx, actor, { tableId: r.table_id, clientKey, guests, memberId: r.member_id ?? undefined, note: r.note, bookingId: r.id });
  ctx.db.run("UPDATE bookings SET status = 'checked_in', hold_until = NULL, session_id = ?, checked_in_at = ?, updated_at = ? WHERE id = ?", sid, now, now, r.id);
  ctx.db.run("UPDATE payments SET session_id = ? WHERE booking_id = ? AND kind = 'deposit'", sid, r.id);
  ctx.audit(actor, 'booking.checkin', 'booking', r.id, { code: r.code, lateMin: Math.max(0, Math.round((now - r.start_at) / MINUTE)) });
  return sid;
}

/** Nhận sân (BR-X01): mở phiên tính giờ gắn lượt đặt; đến muộn vẫn tính khung đã đặt. */
export function checkIn(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CheckinInput>): SessionDto {
  requirePerm(actor, 'table.manage');
  let sid = '';
  ctx.db.tx(() => {
    sid = checkInTx(ctx, actor, row(ctx, id), i.clientKey, i.guests);
  });
  ctx.notify('bookings', 'tables', 'orders');
  return getSession(ctx, sid);
}

/** Khách vãng lai (BR-B10): tạo lượt đặt bắt đầu ngay + nhận sân trong một giao dịch; vẫn chống trùng lịch sau. */
export function walkIn(ctx: AppContext, actor: Actor, i: z.infer<typeof WalkinInput>): SessionDto {
  requirePerm(actor, 'table.manage');
  let sid = '';
  ctx.db.tx(() => {
    const dup = ctx.db.get<Row>('SELECT id FROM dining_sessions WHERE client_key = ?', i.clientKey);
    if (dup) {
      sid = dup.id;
      return;
    }
    const now = ctx.now();
    const id = insertBookingTx(ctx, actor, {
      clientKey: `walkin:${i.clientKey}`,
      tableId: i.tableId,
      start: now,
      end: now + i.minutes * MINUTE,
      source: 'walk_in',
      status: 'confirmed',
      customerName: i.customerName || 'Khách vãng lai',
      phone: i.phone,
      memberId: i.memberId ?? null,
      note: i.note,
      seriesId: null,
      walkIn: true,
    });
    sid = checkInTx(ctx, actor, row(ctx, id), i.clientKey, i.guests);
    ctx.audit(actor, 'booking.walkin', 'booking', id, { tableId: i.tableId, minutes: i.minutes });
  });
  ctx.notify('bookings', 'tables', 'orders');
  return getSession(ctx, sid);
}

// ---------- lưới lịch theo ngày
export function calendar(ctx: AppContext, actor: Actor, day: string): CalendarDto {
  requirePerm(actor, 'booking.view');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw badRequest('Ngày không hợp lệ');
  const tz = shopTz(ctx);
  const shop = getShop(ctx);
  const d0 = localDayStart(day, tz);
  const from = d0 + shop.openMin * MINUTE;
  const to = shop.closeMin > shop.openMin ? d0 + shop.closeMin * MINUTE : localDayStart(nextDay(day), tz) + shop.closeMin * MINUTE;
  const now = ctx.now();
  const courts = ctx.db.all<Row>(
    `SELECT t.id, t.name, t.locked, COALESCE(tt.name,'') AS type_name, COALESCE(a.name,'') AS area_name FROM dining_tables t
     LEFT JOIN table_types tt ON tt.id = t.type_id LEFT JOIN areas a ON a.id = t.area_id
     WHERE t.active = 1 ORDER BY a.sort, a.name, t.sort, t.name COLLATE NOCASE`,
  );
  const items = ctx.db.all<Row>(
    `SELECT b.*, (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.booking_id = b.id AND p.kind = 'deposit') AS dep FROM bookings b
     WHERE b.start_at < ? AND (CASE WHEN b.status = 'checked_in' THEN MAX(b.end_at, ?) ELSE b.end_at END) > ?
       AND (b.status IN ('confirmed','checked_in','completed') OR (b.status = 'hold' AND b.hold_until > ?)) ORDER BY b.start_at`,
    to,
    now,
    from,
    now,
  );
  const blocks = ctx.db.all<Row>('SELECT * FROM court_blocks WHERE active = 1 AND start_at < ? AND end_at > ?', to, from);
  return {
    day,
    serverNow: now,
    dayStart: d0,
    from,
    to,
    slotMinutes: getPolicy(ctx).slotMinutes,
    courts: courts.map((c) => ({ id: c.id, name: c.name, typeName: c.type_name, areaName: c.area_name, locked: !!c.locked, sessionId: openSessionIdForTable(ctx, c.id) })),
    items: items.map((b) => ({
      id: b.id,
      code: b.code,
      tableId: b.table_id,
      start: b.start_at,
      end: b.status === 'checked_in' ? Math.max(b.end_at, now) : b.end_at,
      view: viewStatus(b.status, b.hold_until, now),
      customerName: b.customer_name,
      phone: b.phone,
      recurring: !!b.series_id,
      depositPaid: b.dep,
      depositRequired: b.deposit_required,
      quoteAmount: b.quote_amount,
      sessionId: b.session_id,
    })),
    blocks: blocks.map((b) => ({ id: b.id, tableId: b.table_id, start: b.start_at, end: b.end_at, reason: b.reason })),
  };
}

// ---------- tìm kiếm, lọc, xuất Excel
export function listBookings(ctx: AppContext, actor: Actor, q: z.infer<typeof BookingQuery>): BookingDto[] {
  requirePerm(actor, 'booking.view');
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q.from || q.to) {
    const [s, e] = dayRange(ctx, q.from || q.to, q.to || q.from);
    where.push('b.start_at >= ? AND b.start_at < ?');
    params.push(s, e);
  }
  const now = ctx.now();
  if (q.status === 'expired') {
    where.push("b.status = 'hold' AND b.hold_until <= ?");
    params.push(now);
  } else if (q.status === 'hold') {
    where.push("b.status = 'hold' AND b.hold_until > ?");
    params.push(now);
  } else if (q.status) {
    where.push('b.status = ?');
    params.push(q.status);
  }
  if (q.q) {
    where.push('b.search_text LIKE ?');
    params.push(`%${normalizeSearch(q.q).replace(/[%_]/g, '')}%`);
  }
  const rows = ctx.db.all<Row>(`${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.start_at DESC LIMIT ?`, ...params, q.limit);
  return rows.map((r) => dto(ctx, r));
}

const STATUS_VI: Record<string, string> = {
  hold: 'Giữ chỗ',
  expired: 'Hết hạn giữ chỗ',
  confirmed: 'Đã xác nhận',
  checked_in: 'Đang chơi',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
  no_show: 'Không đến',
};

export async function bookingsXlsx(ctx: AppContext, actor: Actor, q: z.infer<typeof BookingQuery>, lang: Lang): Promise<Buffer> {
  const list = listBookings(ctx, actor, { ...q, limit: 1000 });
  const tr = (s: string) => translate(lang, s);
  const tz = shopTz(ctx);
  const fmt = (ms: number) => new Date(ms).toLocaleString('vi-VN', { timeZone: tz, hour12: false });
  const wb = new ExcelJS.Workbook();
  sheet(
    wb,
    tr('Lịch đặt sân'),
    `${tr('Lịch đặt sân')} · ${getShop(ctx).name} · ${q.from || '…'} → ${q.to || '…'}`,
    [tr('Mã'), tr('Sân'), tr('Bắt đầu'), tr('Thời lượng'), tr('Khách'), tr('Điện thoại'), tr('Trạng thái'), tr('Giá dự kiến'), tr('Cọc yêu cầu'), tr('Đã cọc'), tr('Định kỳ'), tr('Lý do hủy')],
    list.map((b) => [
      b.code,
      b.tableName,
      fmt(b.start),
      fmtDuration(b.end - b.start, false),
      b.customerName,
      b.phone,
      tr(STATUS_VI[b.view] ?? b.view),
      b.quoteAmount,
      b.depositRequired,
      b.depositPaid,
      b.seriesCode,
      b.cancelReason,
    ]),
    [7, 8, 9],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------- đặt định kỳ hàng tuần (BR-B09)
function planSeries(ctx: AppContext, i: z.infer<typeof SeriesInput>): SeriesPreviewDto & { court: Court } {
  const c = court(ctx, i.tableId);
  const policy = getPolicy(ctx);
  const tz = shopTz(ctx);
  if (i.fromDay > i.toDay) throw badRequest('Từ ngày phải trước đến ngày');
  if (i.toDay > addDays(i.fromDay, policy.maxRecurringWeeks * 7)) throw badRequest(`Đặt định kỳ tối đa ${policy.maxRecurringWeeks} tuần một lần`);
  const occ = weeklyOccurrences(i.fromDay, i.toDay, i.dow, i.startMin, i.durationMin, tz).filter((o) => o.end > ctx.now());
  if (!occ.length) throw badRequest('Không có buổi nào trong khoảng ngày đã chọn');
  const err = validateWindow(occ[0]!.start, occ[0]!.end, c.plan, policy, tz);
  if (err) throw badRequest(err);
  const occurrences = occ.map((o) => ({ ...o, amount: quote(c.plan, c.id, c.name, o.start, o.end, tz).amount, conflict: conflictsOf(ctx, i.tableId, o.start, o.end, null).join(', ') }));
  return {
    occurrences,
    total: occurrences.filter((o) => !o.conflict).reduce((n, o) => n + o.amount, 0),
    conflicts: occurrences.filter((o) => o.conflict).length,
    court: c,
  };
}

export function previewSeries(ctx: AppContext, actor: Actor, i: z.infer<typeof SeriesInput>): SeriesPreviewDto {
  requirePerm(actor, 'booking.create');
  const { court: _c, ...p } = planSeries(ctx, i);
  return p;
}

/** Tạo lịch định kỳ: các buổi đều Đã xác nhận (khách quen); trùng thì từ chối cả lịch, hoặc bỏ qua buổi trùng nếu chọn. */
export function createSeries(ctx: AppContext, actor: Actor, i: z.infer<typeof SeriesInput>): SeriesDto {
  requirePerm(actor, 'booking.create');
  let id = '';
  ctx.db.tx(() => {
    const dup = ctx.db.get<Row>('SELECT id FROM booking_series WHERE client_key = ?', i.clientKey);
    if (dup) {
      id = dup.id;
      return;
    }
    const p = planSeries(ctx, i);
    if (p.conflicts && !i.skipConflicts) {
      throw conflict('COURT_BOOKED', `Có ${p.conflicts} buổi trùng lịch`, { days: p.occurrences.filter((o) => o.conflict).map((o) => o.day) });
    }
    const now = ctx.now();
    const day = shopDay(ctx);
    id = uuidv7();
    const code = genCode('DK', day, nextDailySeq(ctx, 'series', day));
    ctx.db.run(
      `INSERT INTO booking_series(id, code, client_key, table_id, dow, start_min, duration_min, from_day, to_day, customer_name, phone, member_id, note, status, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      code,
      i.clientKey,
      i.tableId,
      i.dow,
      i.startMin,
      i.durationMin,
      i.fromDay,
      i.toDay,
      i.customerName,
      i.phone,
      i.memberId ?? null,
      i.note,
      'active',
      actor.userId,
      now,
      now,
    );
    let n = 0;
    for (const o of p.occurrences) {
      if (o.conflict) continue;
      insertBookingTx(ctx, actor, {
        clientKey: null,
        tableId: i.tableId,
        start: o.start,
        end: o.end,
        source: 'recurring',
        status: 'confirmed',
        customerName: i.customerName,
        phone: i.phone,
        memberId: i.memberId ?? null,
        note: i.note,
        seriesId: id,
      });
      n++;
    }
    ctx.audit(actor, 'series.create', 'series', id, { code, court: p.court.name, dow: i.dow, startMin: i.startMin, durationMin: i.durationMin, created: n, skipped: p.conflicts });
  });
  ctx.notify('bookings');
  return listSeries(ctx, actor).find((s) => s.id === id)!;
}

export function listSeries(ctx: AppContext, actor: Actor): SeriesDto[] {
  requirePerm(actor, 'booking.view');
  const now = ctx.now();
  return ctx.db
    .all<Row>(
      `SELECT s.*, t.name AS table_name,
        (SELECT COUNT(*) FROM bookings b WHERE b.series_id = s.id) AS created,
        (SELECT COUNT(*) FROM bookings b WHERE b.series_id = s.id AND b.status = 'confirmed' AND b.start_at > ?) AS upcoming,
        (SELECT COUNT(*) FROM bookings b WHERE b.series_id = s.id AND b.status = 'completed') AS completed,
        (SELECT COUNT(*) FROM bookings b WHERE b.series_id = s.id AND b.status IN ('cancelled','no_show')) AS cancelled
       FROM booking_series s JOIN dining_tables t ON t.id = s.table_id ORDER BY s.status, s.created_at DESC`,
      now,
    )
    .map((s) => ({
      id: s.id,
      code: s.code,
      tableName: s.table_name,
      dow: s.dow,
      startMin: s.start_min,
      durationMin: s.duration_min,
      fromDay: s.from_day,
      toDay: s.to_day,
      customerName: s.customer_name,
      phone: s.phone,
      status: s.status,
      created: s.created,
      upcoming: s.upcoming,
      completed: s.completed,
      cancelled: s.cancelled,
    }));
}

/** Ngưng lịch định kỳ từ một ngày: hủy các buổi chưa chơi từ ngày đó (hoàn cọc nếu có theo chính sách khách hủy). */
export function cancelSeries(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof SeriesCancelInput>): SeriesDto {
  requirePerm(actor, 'booking.cancel');
  ctx.db.tx(() => {
    const s = ctx.db.get<Row>('SELECT * FROM booking_series WHERE id = ?', id);
    if (!s) throw notFound('Lịch định kỳ');
    const from = localDayStart(i.fromDay, shopTz(ctx));
    const list = ctx.db.all<Row>("SELECT id FROM bookings WHERE series_id = ? AND status IN ('hold','confirmed') AND start_at >= ?", id, from);
    for (const b of list) cancelBooking(ctx, actor, b.id, { clientKey: `series:${id}:${b.id}`, kind: 'customer', reason: i.reason, method: 'cash' });
    const toDay = i.fromDay > s.from_day ? addDays(i.fromDay, -1) : s.from_day;
    ctx.db.run("UPDATE booking_series SET status = 'cancelled', to_day = ?, updated_at = ? WHERE id = ?", toDay, ctx.now(), id);
    ctx.audit(actor, 'series.cancel', 'series', id, { code: s.code, fromDay: i.fromDay, cancelled: list.length, reason: i.reason });
  });
  ctx.notify('bookings');
  return listSeries(ctx, actor).find((s) => s.id === id)!;
}

// ---------- khóa sân bảo trì / mưa / sân hỏng (BR-B11)
export function createBlock(ctx: AppContext, actor: Actor, i: z.infer<typeof BlockInput>): { id: string; affected: string[] } {
  requirePerm(actor, 'court.maintain');
  if (!(i.end > i.start)) throw badRequest('Giờ kết thúc phải sau giờ bắt đầu');
  court(ctx, i.tableId);
  let id = '';
  let affected: string[] = [];
  ctx.db.tx(() => {
    affected = conflictsOf(ctx, i.tableId, i.start, i.end, null).filter((c) => !c.startsWith('Bảo trì'));
    if (affected.length && !i.force) throw conflict('COURT_BOOKED', `Khung giờ bảo trì trùng ${affected.length} lượt đặt (${affected.join(', ')}). Đổi sân / hủy các lượt này hoặc xác nhận vẫn khóa.`, { codes: affected });
    id = uuidv7();
    ctx.db.run('INSERT INTO court_blocks(id, table_id, start_at, end_at, reason, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)', id, i.tableId, i.start, i.end, i.reason, 1, actor.userId, ctx.now());
    ctx.audit(actor, 'court.block', 'table', i.tableId, { start: i.start, end: i.end, reason: i.reason, affected });
  });
  ctx.notify('bookings');
  return { id, affected };
}

export function removeBlock(ctx: AppContext, actor: Actor, id: string): { ok: true } {
  requirePerm(actor, 'court.maintain');
  ctx.db.tx(() => {
    const b = ctx.db.get<Row>('SELECT * FROM court_blocks WHERE id = ? AND active = 1', id);
    if (!b) throw notFound('Khóa sân');
    ctx.db.run('UPDATE court_blocks SET active = 0 WHERE id = ?', id);
    ctx.audit(actor, 'court.unblock', 'table', b.table_id, { start: b.start_at, end: b.end_at, reason: b.reason });
  });
  ctx.notify('bookings');
  return { ok: true };
}

export const ACTIVE_STATUSES: BookingStatus[] = ['hold', 'confirmed', 'checked_in'];
export { isActive };
