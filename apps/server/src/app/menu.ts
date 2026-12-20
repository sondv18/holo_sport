// SPDX-License-Identifier: GPL-3.0-or-later
// Thực đơn: nhóm món, món ăn và tùy chọn (topping/size/mức cay). Đánh dấu còn/hết món.
import type { z } from 'zod';
import type { AvailabilityInput, CategoryDto, CategoryInput, MenuItemDto, MenuItemInput, MenuOptionDto } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';

const categoryDto = (r: Row): CategoryDto => ({ id: r.id, name: r.name, sort: r.sort, active: !!r.active });
const optionDto = (r: Row): MenuOptionDto => ({ id: r.id, groupName: r.group_name, name: r.name, priceDelta: r.price_delta, sort: r.sort });

function itemDto(r: Row, options: MenuOptionDto[]): MenuItemDto {
  return {
    id: r.id,
    categoryId: r.category_id,
    name: r.name,
    unit: r.unit,
    price: r.price,
    kind: r.kind,
    station: r.station,
    noCook: !!r.no_cook,
    available: !!r.available,
    prepMinutes: r.prep_minutes,
    imageUrl: r.image_url,
    note: r.note,
    sort: r.sort,
    active: !!r.active,
    options,
  };
}

export function listCategories(ctx: AppContext): CategoryDto[] {
  return ctx.db.all<Row>('SELECT * FROM menu_categories ORDER BY active DESC, sort, name COLLATE NOCASE').map(categoryDto);
}

export function listItems(ctx: AppContext): MenuItemDto[] {
  const items = ctx.db.all<Row>('SELECT * FROM menu_items ORDER BY active DESC, sort, name COLLATE NOCASE');
  const opts = ctx.db.all<Row>('SELECT * FROM menu_item_options ORDER BY item_id, sort');
  const byItem = new Map<string, MenuOptionDto[]>();
  for (const o of opts) {
    const a = byItem.get(o.item_id) ?? [];
    a.push(optionDto(o));
    byItem.set(o.item_id, a);
  }
  return items.map((r) => itemDto(r, byItem.get(r.id) ?? []));
}

export function saveCategory(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof CategoryInput>): CategoryDto {
  requirePerm(actor, 'menu.manage');
  const now = ctx.now();
  const cid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run('UPDATE menu_categories SET name=?, sort=?, active=?, updated_at=? WHERE id=?', i.name, i.sort, i.active, now, id);
      if (!r.changes) throw notFound('Nhóm món');
    } else {
      ctx.db.run('INSERT INTO menu_categories(id, name, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?)', cid, i.name, i.sort, i.active, now, now);
    }
    ctx.audit(actor, id ? 'category.update' : 'category.create', 'category', cid, i);
  });
  ctx.notify('menu');
  return categoryDto(ctx.db.get<Row>('SELECT * FROM menu_categories WHERE id = ?', cid)!);
}

export function saveItem(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof MenuItemInput>): MenuItemDto {
  requirePerm(actor, 'menu.manage');
  if (!ctx.db.get('SELECT 1 FROM menu_categories WHERE id = ?', i.categoryId)) throw badRequest('Nhóm hàng không tồn tại');
  const now = ctx.now();
  const iid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run(
        'UPDATE menu_items SET category_id=?, name=?, kind=?, unit=?, price=?, station=?, no_cook=?, available=?, prep_minutes=?, image_url=?, note=?, sort=?, active=?, updated_at=? WHERE id=?',
        i.categoryId,
        i.name,
        i.kind,
        i.unit,
        i.price,
        i.station,
        i.noCook,
        i.available,
        i.prepMinutes,
        i.imageUrl,
        i.note,
        i.sort,
        i.active,
        now,
        id,
      );
      if (!r.changes) throw notFound('Món');
    } else {
      ctx.db.run(
        'INSERT INTO menu_items(id, category_id, name, kind, unit, price, station, no_cook, available, prep_minutes, image_url, note, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        iid,
        i.categoryId,
        i.name,
        i.kind,
        i.unit,
        i.price,
        i.station,
        i.noCook,
        i.available,
        i.prepMinutes,
        i.imageUrl,
        i.note,
        i.sort,
        i.active,
        now,
        now,
      );
    }
    // Tùy chọn: xóa và ghi lại cho đơn giản.
    ctx.db.run('DELETE FROM menu_item_options WHERE item_id = ?', iid);
    i.options.forEach((o, idx) => ctx.db.run('INSERT INTO menu_item_options(id, item_id, group_name, name, price_delta, sort) VALUES (?,?,?,?,?,?)', uuidv7(), iid, o.groupName, o.name, o.priceDelta, o.sort || idx));
    ctx.audit(actor, id ? 'item.update' : 'item.create', 'item', iid, { name: i.name });
  });
  ctx.notify('menu');
  const opts = ctx.db.all<Row>('SELECT * FROM menu_item_options WHERE item_id = ? ORDER BY sort', iid).map(optionDto);
  return itemDto(ctx.db.get<Row>('SELECT * FROM menu_items WHERE id = ?', iid)!, opts);
}

/** Đánh dấu còn / hết món nhanh (quyền menu.manage). */
export function setAvailability(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof AvailabilityInput>): MenuItemDto {
  requirePerm(actor, 'menu.manage');
  const m = ctx.db.get<Row>('SELECT * FROM menu_items WHERE id = ?', id);
  if (!m) throw notFound('Món');
  ctx.db.tx(() => {
    ctx.db.run('UPDATE menu_items SET available = ?, updated_at = ? WHERE id = ?', i.available, ctx.now(), id);
    ctx.audit(actor, 'item.availability', 'item', id, i);
  });
  ctx.notify('menu');
  const opts = ctx.db.all<Row>('SELECT * FROM menu_item_options WHERE item_id = ? ORDER BY sort', id).map(optionDto);
  return itemDto(ctx.db.get<Row>('SELECT * FROM menu_items WHERE id = ?', id)!, opts);
}
