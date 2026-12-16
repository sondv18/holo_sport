// SPDX-License-Identifier: GPL-3.0-or-later
// Quầy pha chế / bếp: xem món cần làm theo bàn hoặc tổng hợp theo món, đánh dấu làm xong,
// và danh sách món đã xong chờ mang ra (ra đồ).
import type { z } from 'zod';
import type { KdsDishDto, KdsDto, KdsItemDto, KdsTableGroupDto, MarkDoneInput, ReadyItemDto, SessionDto, ServeInput } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { dishKey, parseOptions, pendingQty, readyQty } from './common.ts';
import { requirePerm } from './perm.ts';
import { getSession } from './play.ts';

/** tên bàn gộp theo phiên (ghép bàn), vd "Bàn 01 + Bàn 05". */
function tableNamesBySession(ctx: AppContext): Map<string, { names: string; openedAt: number }> {
  const rows = ctx.db.all<Row>(
    `SELECT s.id AS session_id, s.opened_at, t.name FROM dining_sessions s
     JOIN session_tables st ON st.session_id = s.id JOIN dining_tables t ON t.id = st.table_id
     WHERE s.status IN ('open','paying') ORDER BY t.sort, t.name`,
  );
  const m = new Map<string, { names: string; openedAt: number }>();
  for (const r of rows) {
    const cur = m.get(r.session_id);
    if (cur) cur.names += ' + ' + r.name;
    else m.set(r.session_id, { names: r.name, openedAt: r.opened_at });
  }
  return m;
}

/** Màn hình bếp: cùng một nguồn dữ liệu, trả cả hai chế độ xem (theo món / theo bàn). */
export function kds(ctx: AppContext, station?: string): KdsDto {
  const names = tableNamesBySession(ctx);
  const items = ctx.db.all<Row>(
    `SELECT oi.* FROM order_items oi JOIN dining_sessions s ON s.id = oi.session_id
     WHERE s.status IN ('open','paying') AND oi.no_cook = 0 ${station ? 'AND oi.station = ?' : ''}
     ORDER BY oi.created_at`,
    ...(station ? [station] : []),
  );
  const now = ctx.now();
  const dishes = new Map<string, KdsDishDto>();
  const tables = new Map<string, KdsTableGroupDto>();
  let totalPending = 0;
  for (const it of items) {
    const pending = pendingQty(it);
    if (pending <= 0) continue;
    totalPending += pending;
    const opts = parseOptions(it.options_json);
    const sess = names.get(it.session_id);
    const tableName = sess?.names ?? '?';
    // theo món
    const key = dishKey(it.name, it.station, opts);
    let d = dishes.get(key);
    if (!d) {
      d = { key, name: it.name, station: it.station, options: opts, totalPending: 0, tables: [] };
      dishes.set(key, d);
    }
    d.totalPending += pending;
    d.tables.push({ sessionId: it.session_id, orderItemId: it.id, tableName, pending, note: it.note });
    // theo bàn
    let g = tables.get(it.session_id);
    if (!g) {
      g = { sessionId: it.session_id, tableName, openedAt: sess?.openedAt ?? it.created_at, items: [] };
      tables.set(it.session_id, g);
    }
    const kItem: KdsItemDto = { orderItemId: it.id, name: it.name, station: it.station, options: opts, note: it.note, qty: it.qty - it.void_qty, doneQty: it.done_qty, pending, waitingMs: now - it.created_at };
    g.items.push(kItem);
  }
  return {
    totalPending,
    dishes: [...dishes.values()].sort((a, b) => b.totalPending - a.totalPending),
    tables: [...tables.values()].sort((a, b) => a.openedAt - b.openedAt),
  };
}

/** Bếp đánh dấu đã làm xong một phần số lượng (KDS-04/05). */
export function markDone(ctx: AppContext, actor: Actor, i: z.infer<typeof MarkDoneInput>): KdsDto {
  requirePerm(actor, 'bar.update');
  let station: string | undefined;
  ctx.db.tx(() => {
    const it = ctx.db.get<Row>('SELECT * FROM order_items WHERE id = ?', i.orderItemId);
    if (!it) throw notFound('Món');
    station = it.station;
    const pending = pendingQty(it);
    if (pending <= 0) throw conflict('NOTHING_PENDING', 'Món đã làm xong hết');
    if (i.qty > pending) throw badRequest(`Chỉ còn ${pending} suất phải làm`);
    ctx.db.run('UPDATE order_items SET done_qty = done_qty + ?, updated_at = ? WHERE id = ?', i.qty, ctx.now(), i.orderItemId);
    ctx.db.run('INSERT INTO kitchen_item_events(id, order_item_id, kind, qty, station, user_id, created_at) VALUES (?,?,?,?,?,?,?)', uuidv7(), i.orderItemId, 'done', i.qty, it.station, actor.userId, ctx.now());
    ctx.audit(actor, 'kitchen.done', 'order_item', i.orderItemId, { qty: i.qty });
  });
  ctx.notify('kitchen', 'orders', 'tables');
  return kds(ctx, station);
}

/** Món đã làm xong, chờ nhân viên mang ra bàn (màn ra đồ). */
export function readyList(ctx: AppContext): ReadyItemDto[] {
  const names = tableNamesBySession(ctx);
  const items = ctx.db.all<Row>(
    `SELECT oi.* FROM order_items oi JOIN dining_sessions s ON s.id = oi.session_id
     WHERE s.status IN ('open','paying') AND oi.done_qty > oi.served_qty ORDER BY oi.updated_at`,
  );
  return items.map((it) => ({
    orderItemId: it.id,
    sessionId: it.session_id,
    tableName: names.get(it.session_id)?.names ?? '?',
    name: it.name,
    station: it.station,
    options: parseOptions(it.options_json),
    note: it.note,
    readyQty: readyQty(it),
  }));
}

/** Nhân viên xác nhận đã mang món ra bàn (KDS-07). */
export function serve(ctx: AppContext, actor: Actor, i: z.infer<typeof ServeInput>): SessionDto {
  requirePerm(actor, 'serve.confirm');
  let sessionId = '';
  ctx.db.tx(() => {
    const it = ctx.db.get<Row>('SELECT * FROM order_items WHERE id = ?', i.orderItemId);
    if (!it) throw notFound('Món');
    sessionId = it.session_id;
    const ready = readyQty(it);
    if (ready <= 0) throw conflict('NOTHING_READY', 'Chưa có suất nào sẵn sàng');
    if (i.qty > ready) throw badRequest(`Chỉ có ${ready} suất sẵn sàng`);
    ctx.db.run('UPDATE order_items SET served_qty = served_qty + ?, updated_at = ? WHERE id = ?', i.qty, ctx.now(), i.orderItemId);
    ctx.db.run('INSERT INTO kitchen_item_events(id, order_item_id, kind, qty, station, user_id, created_at) VALUES (?,?,?,?,?,?,?)', uuidv7(), i.orderItemId, 'serve', i.qty, it.station, actor.userId, ctx.now());
    ctx.audit(actor, 'order.serve', 'order_item', i.orderItemId, { qty: i.qty });
  });
  ctx.notify('kitchen', 'orders', 'tables');
  return getSession(ctx, sessionId);
}
