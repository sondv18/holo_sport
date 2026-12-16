// SPDX-License-Identifier: GPL-3.0-or-later
// Nhật ký thao tác: ai làm gì, lúc nào, giá trị cũ / mới, lý do (sửa, hủy, giảm giá, chỉnh giờ…) (BR-K01).
import type { z } from 'zod';
import type { AuditQuery, AuditRowDto } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { requirePerm } from './perm.ts';
import { dayRange } from './reports.ts';

export function listAudit(ctx: AppContext, actor: Actor, q: z.infer<typeof AuditQuery>): AuditRowDto[] {
  requirePerm(actor, 'audit.view');
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q.from || q.to) {
    const [start, end] = dayRange(ctx, q.from || q.to, q.to || q.from);
    where.push('a.created_at >= ? AND a.created_at < ?');
    params.push(start, end);
  }
  if (q.action) {
    where.push('a.action LIKE ?');
    params.push(`${q.action.replace(/[%_]/g, '')}%`);
  }
  if (q.q) {
    where.push('(a.meta_json LIKE ? OR u.full_name LIKE ? OR a.entity_id = ?)');
    const like = `%${q.q.replace(/[%_]/g, '')}%`;
    params.push(like, like, q.q);
  }
  const rows = ctx.db.all<Row>(
    `SELECT a.*, u.full_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.created_at DESC LIMIT ?`,
    ...params,
    q.limit,
  );
  return rows.map((r) => ({
    id: r.id,
    userName: r.full_name ?? '',
    action: r.action,
    entityType: r.entity_type ?? '',
    entityId: r.entity_id ?? '',
    meta: r.meta_json ? JSON.parse(r.meta_json) : null,
    createdAt: r.created_at,
  }));
}
