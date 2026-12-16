// SPDX-License-Identifier: GPL-3.0-or-later
// Gọi đồ / thuê dụng cụ trong phiên chơi: gọi theo đợt (gửi quầy), sửa và hủy món.
import type { z } from 'zod';
import type { AddItemsInput, EditItemInput, SessionDto, VoidItemInput } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { roleCan } from '@sport/shared';
import { requirePerm } from './perm.ts';
import { getSession } from './play.ts';

function requireSession(ctx: AppContext, sessionId: string, statuses: string[] = ['open', 'paying']): Row {
  const s = ctx.db.get<Row>('SELECT * FROM dining_sessions WHERE id = ?', sessionId);
  if (!s) throw notFound('Phiên chơi');
  if (!statuses.includes(s.status)) throw conflict('SESSION_CLOSED', 'Phiên đã đóng');
  return s;
}

/** Gọi món: thêm một đợt mới, chỉ gửi phần mới xuống bếp (BR-O01). clientKey chống gửi trùng (BR-K04). */
export function addItems(ctx: AppContext, actor: Actor, i: z.infer<typeof AddItemsInput>): SessionDto {
  requirePerm(actor, 'order.create');
  ctx.db.tx(() => {
    // Đã xử lý đợt này rồi (gửi lại sau khi mất mạng): bỏ qua, không tạo trùng.
    if (ctx.db.get('SELECT 1 FROM order_rounds WHERE client_key = ?', i.clientKey)) return;
    const s = requireSession(ctx, i.sessionId, ['open', 'paying']);
    const now = ctx.now();
    const roundNo = (ctx.db.get<Row>('SELECT COALESCE(MAX(round_no), 0) AS n FROM order_rounds WHERE session_id = ?', s.id)!.n as number) + 1;
    const roundId = uuidv7();
    ctx.db.run('INSERT INTO order_rounds(id, session_id, round_no, client_key, created_by, created_at) VALUES (?,?,?,?,?,?)', roundId, s.id, roundNo, i.clientKey, actor.userId, now);
    for (const line of i.items) {
      const m = ctx.db.get<Row>('SELECT * FROM menu_items WHERE id = ?', line.itemId);
      if (!m || !m.active) throw badRequest('Món không tồn tại');
      if (!m.available) throw conflict('ITEM_UNAVAILABLE', `Món "${m.name}" đã hết`);
      // Giá tùy chọn tính lại từ thực đơn, không tin số do giao diện gửi lên.
      const optRows = ctx.db.all<Row>('SELECT name, price_delta FROM menu_item_options WHERE item_id = ?', m.id);
      const optMap = new Map(optRows.map((o) => [o.name, o.price_delta as number]));
      const options = line.options.map((o) => ({ name: o.name, priceDelta: optMap.get(o.name) ?? 0 }));
      const optionsPrice = options.reduce((n, o) => n + o.priceDelta, 0);
      const noCook = !!m.no_cook;
      ctx.db.run(
        `INSERT INTO order_items(id, session_id, round_id, item_id, name, kind, unit_price, options_json, options_price, qty, note, station, no_cook, done_qty, served_qty, void_qty, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,?,?,?)`,
        uuidv7(),
        s.id,
        roundId,
        m.id,
        m.name,
        m.kind,
        m.price,
        JSON.stringify(options),
        optionsPrice,
        line.qty,
        line.note,
        m.station,
        noCook ? 1 : 0,
        noCook ? line.qty : 0, // món không cần chế biến: coi như đã làm xong, chờ mang ra
        actor.userId,
        now,
        now,
      );
    }
    ctx.db.run('UPDATE dining_sessions SET updated_at = ? WHERE id = ?', now, s.id);
    ctx.audit(actor, 'order.add', 'session', s.id, { round: roundNo, count: i.items.length });
  });
  ctx.notify('orders', 'kitchen', 'tables');
  return getSession(ctx, i.sessionId);
}

/** Sửa số lượng / ghi chú món KHI CHƯA chế biến (BR giảm món chưa chế biến). */
export function editItem(ctx: AppContext, actor: Actor, orderItemId: string, i: z.infer<typeof EditItemInput>): SessionDto {
  requirePerm(actor, 'order.edit');
  let sessionId = '';
  ctx.db.tx(() => {
    const it = ctx.db.get<Row>('SELECT * FROM order_items WHERE id = ?', orderItemId);
    if (!it) throw notFound('Món');
    requireSession(ctx, it.session_id, ['open', 'paying']);
    sessionId = it.session_id;
    if (i.qty !== undefined) {
      if (it.done_qty > 0 || it.served_qty > 0 || it.void_qty > 0) throw conflict('ITEM_STARTED', 'Món đã chế biến/ra đồ, dùng Hủy món để điều chỉnh');
      if (i.qty < 1) throw badRequest('Số lượng tối thiểu 1, muốn bỏ hẳn thì hủy món');
      ctx.db.run('UPDATE order_items SET qty = ?, updated_at = ? WHERE id = ?', i.qty, ctx.now(), orderItemId);
    }
    if (i.note !== undefined) ctx.db.run('UPDATE order_items SET note = ?, updated_at = ? WHERE id = ?', i.note, ctx.now(), orderItemId);
    ctx.audit(actor, 'order.edit', 'order_item', orderItemId, i);
  });
  ctx.notify('orders', 'kitchen', 'tables');
  return getSession(ctx, sessionId);
}

/** Hủy một phần/toàn bộ món. Hủy món ĐÃ chế biến cần quyền order.void; món chưa làm chỉ cần order.edit. */
export function voidItem(ctx: AppContext, actor: Actor, orderItemId: string, i: z.infer<typeof VoidItemInput>): SessionDto {
  let sessionId = '';
  ctx.db.tx(() => {
    const it = ctx.db.get<Row>('SELECT * FROM order_items WHERE id = ?', orderItemId);
    if (!it) throw notFound('Món');
    requireSession(ctx, it.session_id, ['open', 'paying']);
    sessionId = it.session_id;
    // Quyền: món đã có phần chế biến -> cần order.void; món còn chờ bếp -> order.edit là đủ
    const needVoid = it.done_qty > 0;
    if (needVoid ? !roleCan(actor.role, 'order.void') : !roleCan(actor.role, 'order.edit')) throw forbidden();
    const maxVoidable = it.qty - it.void_qty - it.served_qty; // không hủy phần đã mang ra bàn
    if (maxVoidable <= 0) throw conflict('NOTHING_TO_VOID', 'Không còn phần nào để hủy');
    if (i.qty > maxVoidable) throw badRequest(`Chỉ hủy được tối đa ${maxVoidable}`);
    const newVoid = it.void_qty + i.qty;
    const newEff = it.qty - newVoid;
    const newDone = Math.min(it.done_qty, newEff); // phần đã làm vượt quá số còn lại coi như hao hụt (BR-O02)
    ctx.db.run('UPDATE order_items SET void_qty = ?, done_qty = ?, updated_at = ? WHERE id = ?', newVoid, newDone, ctx.now(), orderItemId);
    ctx.db.run('INSERT INTO kitchen_item_events(id, order_item_id, kind, qty, station, reason, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', uuidv7(), orderItemId, 'void', i.qty, it.station, i.reason, actor.userId, ctx.now());
    ctx.audit(actor, 'order.void', 'order_item', orderItemId, { qty: i.qty, reason: i.reason, wasted: it.done_qty - newDone });
  });
  ctx.notify('orders', 'kitchen', 'tables');
  return getSession(ctx, sessionId);
}
