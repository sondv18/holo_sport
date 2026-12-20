// SPDX-License-Identifier: GPL-3.0-or-later
import type { z } from 'zod';
import { dayOf, type ShopDto, type ShopInput } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { badRequest } from '../core/errors.ts';
import { requirePerm } from './perm.ts';

const KEY = 'shop';
const DEFAULT: ShopDto = {
  name: 'HOLO Sport',
  address: '',
  phone: '',
  timezone: '',
  bankBin: '',
  bankAccountNo: '',
  bankAccountName: '',
  paperWidth: '80',
  autoPrint: false,
  receiptFooter: 'Cảm ơn quý khách, hẹn gặp lại!',
  openMin: 360,
  closeMin: 1380,
  requireShift: true,
};

export function getShop(ctx: AppContext): ShopDto {
  return { ...DEFAULT, ...ctx.getSetting<Partial<ShopDto>>(KEY, {}) };
}

/** Ngày làm việc (yyyy-mm-dd) theo múi giờ của cơ sở. */
export function shopDay(ctx: AppContext, ms = ctx.now()): string {
  return dayOf(ms, getShop(ctx).timezone || undefined);
}

export function saveShop(ctx: AppContext, actor: Actor, input: z.infer<typeof ShopInput>): ShopDto {
  requirePerm(actor, 'settings.manage');
  if (input.timezone) {
    try {
      dayOf(0, input.timezone);
    } catch {
      throw badRequest('Múi giờ không hợp lệ');
    }
  }
  if (input.bankBin && !/^\d{6}$/.test(input.bankBin)) throw badRequest('Mã BIN ngân hàng phải gồm 6 chữ số');
  if (input.bankAccountNo && !/^[0-9A-Za-z]{1,19}$/.test(input.bankAccountNo)) throw badRequest('Số tài khoản không hợp lệ');
  ctx.db.tx(() => {
    ctx.setSetting(KEY, input);
    ctx.audit(actor, 'shop.update', 'settings', KEY, input);
  });
  ctx.notify('tables');
  return getShop(ctx);
}

/** Thời điểm dạng yyyy-mm-dd HH:MM theo múi giờ của cơ sở (file Excel; không dùng toISOString vì đó là giờ UTC). */
export function fmtShopTime(ms: number, tz?: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms);
  const g = (k: string) => p.find((x) => x.type === k)!.value;
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
}

export function shopTime(ctx: AppContext, ms: number): string {
  return fmtShopTime(ms, getShop(ctx).timezone || undefined);
}
