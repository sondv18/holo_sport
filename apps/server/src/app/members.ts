// SPDX-License-Identifier: GPL-3.0-or-later
// Hội viên: ưu đãi % tiền giờ và % tiền đồ, áp tự động khi thanh toán phiên có gắn hội viên (BR-M07).
import type { z } from 'zod';
import { normalizeSearch, type MemberDto, type MemberInput } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';

function memberDto(ctx: AppContext, r: Row): MemberDto {
  const visits = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM dining_sessions WHERE member_id = ? AND status = 'closed'", r.id)!.n as number;
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    code: r.code,
    timeDiscountPct: r.time_discount_pct,
    itemDiscountPct: r.item_discount_pct,
    note: r.note,
    active: !!r.active,
    visits,
    createdAt: r.created_at,
  };
}

export function listMembers(ctx: AppContext, q: string): MemberDto[] {
  const s = normalizeSearch(q);
  const rows = s
    ? ctx.db.all<Row>('SELECT * FROM members WHERE search_text LIKE ? ORDER BY active DESC, name COLLATE NOCASE LIMIT 200', `%${s}%`)
    : ctx.db.all<Row>('SELECT * FROM members ORDER BY active DESC, name COLLATE NOCASE LIMIT 500');
  return rows.map((r) => memberDto(ctx, r));
}

export function saveMember(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof MemberInput>): MemberDto {
  requirePerm(actor, 'member.manage');
  const now = ctx.now();
  const mid = id ?? uuidv7();
  const search = normalizeSearch(`${i.name} ${i.phone} ${i.code}`);
  ctx.db.tx(() => {
    if (i.phone && ctx.db.get('SELECT 1 FROM members WHERE phone = ? AND id <> ?', i.phone, mid)) throw conflict('DUP_PHONE', 'Số điện thoại đã có hội viên khác');
    if (id) {
      const before = ctx.db.get<Row>('SELECT * FROM members WHERE id = ?', id);
      if (!before) throw notFound('Hội viên');
      ctx.db.run(
        'UPDATE members SET name=?, phone=?, code=?, time_discount_pct=?, item_discount_pct=?, note=?, search_text=?, active=?, updated_at=? WHERE id=?',
        i.name,
        i.phone,
        i.code,
        i.timeDiscountPct,
        i.itemDiscountPct,
        i.note,
        search,
        i.active,
        now,
        id,
      );
      ctx.audit(actor, 'member.update', 'member', mid, { before: { time: before.time_discount_pct, item: before.item_discount_pct }, after: i });
    } else {
      ctx.db.run(
        'INSERT INTO members(id, name, phone, code, time_discount_pct, item_discount_pct, note, search_text, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        mid,
        i.name,
        i.phone,
        i.code,
        i.timeDiscountPct,
        i.itemDiscountPct,
        i.note,
        search,
        i.active,
        now,
        now,
      );
      ctx.audit(actor, 'member.create', 'member', mid, i);
    }
  });
  return memberDto(ctx, ctx.db.get<Row>('SELECT * FROM members WHERE id = ?', mid)!);
}
