// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu mẫu để dùng thử: cụm sân, bảng giá ngày thường / cao điểm / cuối tuần, loại sân, sân (bóng đá,
// cầu lông, pickleball, tennis), đồ uống, đồ cho thuê (vợt, bóng), hội viên, vài lượt đặt hôm nay / ngày mai
// và một lịch định kỳ. Chỉ chủ sân tạo được và chỉ khi CHƯA có sân nào (không ghi đè dữ liệu thật).
import { localClock, localDayStart, MINUTE, nextDay } from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { conflict } from '../core/errors.ts';
import { requirePerm } from './perm.ts';
import { saveArea, savePlan, saveTable, saveType } from './venue.ts';
import { saveCategory, saveItem } from './menu.ts';
import { saveMember } from './members.ts';
import { shopDay } from './shop.ts';
import { shopTz } from './play.ts';
import { createBooking, createSeries, getPolicy } from './bookings.ts';

const H = (h: number) => h * 60;
const WEEKDAY = 62; // T2–T6
const WEEKEND = 65; // CN + T7

export function seedDemo(ctx: AppContext, actor: Actor): { tables: number; bookings: number } {
  requirePerm(actor, 'settings.manage');
  if (ctx.db.get('SELECT 1 FROM dining_tables LIMIT 1')) throw conflict('HAS_DATA', 'Cơ sở đã có sân, không tạo dữ liệu mẫu');
  return ctx.db.tx(() => {
    const football = saveArea(ctx, actor, null, { name: 'Cụm sân bóng', sort: 1, active: true });
    const hall = saveArea(ctx, actor, null, { name: 'Nhà thi đấu', sort: 2, active: true });
    const outdoor = saveArea(ctx, actor, null, { name: 'Sân ngoài trời', sort: 3, active: true });
    const common = { roundingMinutes: 15, roundingMode: 'up' as const, minMinutes: 60, graceMinutes: 0, amountRound: 1000, pausePolicy: 'none' as const, maxPauseMinutes: 0, active: true };
    const plan = (name: string, base: number, peak: number, weekend: number) =>
      savePlan(ctx, actor, null, {
        ...common,
        name,
        basePricePerHour: base,
        bands: [
          { label: 'Cao điểm tối', days: WEEKDAY, startMin: H(17), endMin: H(22), pricePerHour: peak, peak: true },
          { label: 'Cuối tuần', days: WEEKEND, startMin: H(6), endMin: H(22), pricePerHour: weekend, peak: false },
        ],
      });
    const p7 = plan('Sân 7 người', 400_000, 600_000, 550_000);
    const p5 = plan('Sân 5 người', 250_000, 350_000, 300_000);
    const pBad = plan('Cầu lông', 80_000, 110_000, 100_000);
    const pPick = plan('Pickleball', 120_000, 160_000, 150_000);
    const pTen = plan('Tennis', 200_000, 250_000, 240_000);
    const type = (name: string, ratePlanId: string, sort: number) => saveType(ctx, actor, null, { name, ratePlanId, sort, active: true });
    const t7 = type('Bóng đá 7', p7.id, 1);
    const t5 = type('Bóng đá 5', p5.id, 2);
    const tBad = type('Cầu lông', pBad.id, 3);
    const tPick = type('Pickleball', pPick.id, 4);
    const tTen = type('Tennis', pTen.id, 5);
    const courts: [string, string, string, number][] = [
      [football.id, t7.id, 'Sân 7A', 1],
      [football.id, t5.id, 'Sân 5A', 2],
      [football.id, t5.id, 'Sân 5B', 3],
      [football.id, t5.id, 'Sân 5C', 4],
      [hall.id, tBad.id, 'Cầu lông 1', 11],
      [hall.id, tBad.id, 'Cầu lông 2', 12],
      [hall.id, tBad.id, 'Cầu lông 3', 13],
      [hall.id, tBad.id, 'Cầu lông 4', 14],
      [outdoor.id, tPick.id, 'Pickleball 1', 21],
      [outdoor.id, tPick.id, 'Pickleball 2', 22],
      [outdoor.id, tTen.id, 'Tennis 1', 31],
    ];
    const ids = courts.map(([areaId, typeId, name, sort]) => saveTable(ctx, actor, null, { areaId, typeId, name, sort, active: true }).id);

    const drink = saveCategory(ctx, actor, null, { name: 'Nước uống', sort: 1, active: true });
    const rent = saveCategory(ctx, actor, null, { name: 'Thuê dụng cụ', sort: 2, active: true });
    const extra = saveCategory(ctx, actor, null, { name: 'Dịch vụ thêm', sort: 3, active: true });
    const item = (categoryId: string, name: string, kind: 'drink' | 'food' | 'rental' | 'other', price: number, unit = '') =>
      saveItem(ctx, actor, null, { categoryId, name, kind, unit, price, station: 'quay', noCook: true, available: true, prepMinutes: 0, imageUrl: '', note: '', sort: 0, active: true, options: [] });
    item(drink.id, 'Nước suối', 'drink', 10_000, 'chai');
    item(drink.id, 'Revive', 'drink', 15_000, 'chai');
    item(drink.id, 'Sting', 'drink', 15_000, 'chai');
    item(drink.id, 'Trà đá bình', 'drink', 20_000, 'bình');
    item(drink.id, 'Bia Tiger', 'drink', 25_000, 'lon');
    item(rent.id, 'Thuê vợt cầu lông', 'rental', 20_000, 'cây');
    item(rent.id, 'Thuê vợt pickleball', 'rental', 30_000, 'cây');
    item(rent.id, 'Thuê vợt tennis', 'rental', 50_000, 'cây');
    item(rent.id, 'Ống cầu lông', 'rental', 25_000, 'quả');
    item(rent.id, 'Hộp bóng tennis', 'rental', 90_000, 'hộp');
    item(rent.id, 'Thuê bóng đá', 'rental', 20_000, 'quả');
    item(rent.id, 'Áo bib (bộ 7)', 'rental', 30_000, 'bộ');
    item(extra.id, 'Trọng tài', 'other', 150_000, 'trận');
    item(extra.id, 'Phụ thu đèn sân tennis', 'other', 30_000, 'giờ');
    saveMember(ctx, actor, null, { name: 'Anh Minh (hội viên vàng)', phone: '0900000001', code: 'HV001', timeDiscountPct: 10, itemDiscountPct: 5, note: '', active: true });
    saveMember(ctx, actor, null, { name: 'Chị Lan', phone: '0900000002', code: 'HV002', timeDiscountPct: 5, itemDiscountPct: 0, note: '', active: true });

    // Vài lượt đặt hôm nay / ngày mai (bỏ qua khung đã qua) + một lịch định kỳ hàng tuần
    const tz = shopTz(ctx);
    const today = shopDay(ctx);
    const now = ctx.now();
    const slot = getPolicy(ctx).slotMinutes;
    let n = 0;
    const sample: [number, number, number, string, string, boolean][] = [
      [1, 17, 18.5, 'Đội FC Văn Phòng', '0901111222', true],
      [0, 18, 19.5, 'Anh Tuấn', '0902222333', true],
      [4, 18, 20, 'Chị Hà', '0903333444', false],
      [5, 19, 21, 'Nhóm cầu lông Phú Nhuận', '0904444555', true],
      [8, 17, 18, 'Anh Khoa', '0905555666', false],
      [10, 6, 7.5, 'Chú Bảy', '0906666777', true],
      [2, 20, 21, 'Anh Dũng', '0907777888', true],
    ];
    for (const day of [today, nextDay(today)]) {
      const d0 = localDayStart(day, tz);
      for (const [ci, fromH, toH, name, phone, confirm] of sample) {
        const start = d0 + Math.round(fromH * 60) * MINUTE;
        const end = d0 + Math.round(toH * 60) * MINUTE;
        if (start < now - slot * MINUTE) continue;
        try {
          createBooking(ctx, actor, { clientKey: `demo:${day}:${ci}:${fromH}`, tableId: ids[ci]!, start, end, source: 'phone', confirm, customerName: name, phone, memberId: null, note: '' });
          n++;
        } catch {
          /* trùng hoặc ngoài giờ: bỏ qua */
        }
      }
    }
    try {
      const dow = localClock(localDayStart(nextDay(today), tz) + 12 * 3_600_000, tz).dow;
      createSeries(ctx, actor, {
        clientKey: `demo-series:${today}`,
        tableId: ids[3]!,
        dow,
        startMin: H(19),
        durationMin: 90,
        fromDay: nextDay(today),
        toDay: addWeeks(today, 8),
        skipConflicts: true,
        customerName: 'CLB bóng đá định kỳ',
        phone: '0908888999',
        memberId: null,
        note: 'Khách định kỳ',
      });
    } catch {
      /* bỏ qua */
    }
    ctx.audit(actor, 'demo.seed', null, null, { tables: ids.length, bookings: n });
    return { tables: ids.length, bookings: n };
  });
}

function addWeeks(day: string, w: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + w * 7)).toISOString().slice(0, 10);
}
