// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { billingIntervals, cancelOutcome, DEFAULT_POLICY, depositRequired, isActive, validateWindow, viewStatus, weeklyOccurrences } from './booking.ts';
import { localDayStart, MINUTE, type PlayInterval, type RatePlan } from './timing.ts';

const TZ = 'Asia/Ho_Chi_Minh';
const D = localDayStart('2026-12-16', TZ);
const h = (hh: number, mm = 0) => D + (hh * 60 + mm) * MINUTE;
const plan: RatePlan = { id: 'p', name: 'Sân', basePricePerHour: 300_000, bands: [], roundingMinutes: 1, roundingMode: 'up', minMinutes: 60, graceMinutes: 0, pausePolicy: 'none', maxPauseMinutes: 0, amountRound: 1000 };
const iv = (from: number, to: number, tableName = 'Sân 1'): PlayInterval => ({ from, to, tableId: tableName, tableName, plan });

describe('lõi lịch đặt sân', () => {
  it('BR-B01 validateWindow: bước lịch, bội số, tối thiểu; vãng lai bỏ qua bước giờ bắt đầu', () => {
    expect(validateWindow(h(18), h(19), plan, DEFAULT_POLICY, TZ)).toBe('');
    expect(validateWindow(h(18, 10), h(19, 10), plan, DEFAULT_POLICY, TZ)).toContain('Giờ bắt đầu');
    expect(validateWindow(h(18), h(18, 45), plan, DEFAULT_POLICY, TZ)).toContain('bội số');
    expect(validateWindow(h(18), h(18, 30), plan, DEFAULT_POLICY, TZ)).toContain('tối thiểu');
    expect(validateWindow(h(18, 7), h(19, 7), plan, DEFAULT_POLICY, TZ, true)).toBe('');
  });

  it('BR-B03 trạng thái chiếm sân: giữ chỗ hết hạn thì nhả sân', () => {
    expect(isActive('hold', h(10), h(9))).toBe(true);
    expect(isActive('hold', h(10), h(10))).toBe(false);
    expect(viewStatus('hold', h(10), h(11))).toBe('expired');
    expect(isActive('cancelled', null, h(9))).toBe(false);
  });

  it('BR-B04 cọc yêu cầu làm tròn lên 1.000đ', () => {
    expect(depositRequired(450_000, { depositPct: 30 })).toBe(135_000);
    expect(depositRequired(333_333, { depositPct: 30 })).toBe(100_000);
    expect(depositRequired(400_000, { depositPct: 0 })).toBe(0);
  });

  it('BR-X01..X03 billingIntervals: đến muộn, về sớm, khoảng trống trong khung, vượt giờ có ân hạn', () => {
    const late = billingIntervals({ start: h(18), end: h(19) }, [iv(h(18, 20), h(19))], DEFAULT_POLICY);
    expect(late.lateMs).toBe(20 * MINUTE);
    expect(late.intervals.reduce((n, i) => n + i.to - i.from, 0)).toBe(60 * MINUTE);
    const gap = billingIntervals({ start: h(18), end: h(19) }, [iv(h(18), h(18, 20)), iv(h(18, 30), h(18, 50), 'Sân 2')], DEFAULT_POLICY);
    expect(gap.intervals.map((i) => [i.tableName, (i.to - i.from) / MINUTE])).toEqual([
      ['Sân 1', 20],
      ['Sân 1', 10],
      ['Sân 2', 20],
      ['Sân 2', 10],
    ]);
    const grace = billingIntervals({ start: h(18), end: h(19) }, [iv(h(18), h(19, 5))], DEFAULT_POLICY);
    expect(grace.overtimeWaived).toBe(true);
    expect(grace.intervals[0]!.to).toBe(h(19));
    const over = billingIntervals({ start: h(18), end: h(19) }, [iv(h(17, 50), h(19, 20))], DEFAULT_POLICY);
    expect(over.intervals[0]).toMatchObject({ from: h(18), to: h(19, 20) });
    expect(billingIntervals(null, [iv(h(18), h(18, 10))], DEFAULT_POLICY).intervals).toHaveLength(1);
  });

  it('BR-B07 / BR-B08 cancelOutcome: sân hủy, hủy sớm, hủy muộn, không đến', () => {
    const p = DEFAULT_POLICY;
    expect(cancelOutcome(p, h(18), 120_000, h(17), 'venue')).toEqual({ rule: 'venue', refund: 120_000, forfeit: 0 });
    expect(cancelOutcome(p, h(18) + 86_400_000, 120_000, h(17), 'customer')).toEqual({ rule: 'free', refund: 120_000, forfeit: 0 });
    expect(cancelOutcome(p, h(18), 120_000, h(10), 'customer')).toEqual({ rule: 'late', refund: 60_000, forfeit: 60_000 });
    expect(cancelOutcome(p, h(18), 125_000, h(10), 'customer')).toEqual({ rule: 'late', refund: 62_000, forfeit: 63_000 });
    expect(cancelOutcome(p, h(18), 120_000, h(18, 20), 'no_show')).toEqual({ rule: 'no_show', refund: 0, forfeit: 120_000 });
  });

  it('BR-B09 weeklyOccurrences: đúng thứ trong tuần, gồm cả hai đầu', () => {
    const o = weeklyOccurrences('2026-12-14', '2027-01-04', 1, 19 * 60, 90, TZ); // thứ Hai
    expect(o.map((x) => x.day)).toEqual(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04']);
    expect(o[0]!.end - o[0]!.start).toBe(90 * MINUTE);
  });
  it('BR-X01b nhận sân sớm: phần trước giờ bắt đầu không tính tiền, tránh làm tròn đẩy lên thêm một bước', () => {
    const start = h(12, 30);
    const end = h(13, 30);
    const r = billingIntervals({ start, end }, [iv(h(12, 28), h(13, 30))], { overtimeGraceMinutes: 5 });
    expect(r.lateMs).toBe(0);
    expect(r.intervals.map((x) => [x.from, x.to])).toEqual([[start, end]]);
    expect(r.overtimeMs).toBe(0);
    // vẫn đang chơi trước giờ bắt đầu: tạm tính theo trọn khung đặt
    const early = billingIntervals({ start, end }, [iv(h(12, 28), h(12, 29))], { overtimeGraceMinutes: 5 });
    expect(early.intervals.map((x) => [x.from, x.to])).toEqual([[start, end]]);
  });
});
