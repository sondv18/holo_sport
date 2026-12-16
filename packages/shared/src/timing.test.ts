// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm thử lõi tính giờ thuần (docs/02-dac-ta.md mục 3, mã BR-T..).
import { describe, expect, it } from 'vitest';
import { billedMinutes, computeTimeCharge, groupSlices, localClock, localDayStart, MINUTE, nextDay, validatePlan, type PlayInterval, type RatePlan } from './timing.ts';

const TZ = 'Asia/Ho_Chi_Minh';
const at = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return localDayStart(day, TZ) + (h! * 60 + m!) * MINUTE;
};
const D = '2026-12-16'; // thứ Tư

const plan = (over: Partial<RatePlan> = {}): RatePlan => ({
  id: 'p',
  name: 'Bàn lỗ',
  basePricePerHour: 50_000,
  bands: [{ label: 'Cao điểm', days: 127, startMin: 18 * 60, endMin: 23 * 60, pricePerHour: 70_000, peak: true }],
  roundingMinutes: 1,
  roundingMode: 'up',
  minMinutes: 0,
  graceMinutes: 0,
  pausePolicy: 'none',
  maxPauseMinutes: 0,
  amountRound: 1,
  ...over,
});
const iv = (from: number, to: number, p = plan(), tableId = 'A'): PlayInterval => ({ from, to, tableId, tableName: tableId, plan: p });

describe('lõi tính giờ', () => {
  it('giờ địa phương theo múi giờ cơ sở', () => {
    const t = at(D, '18:30');
    expect(localClock(t, TZ)).toMatchObject({ day: D, dow: 3, minute: 18 * 60 + 30 });
    expect(new Date(localDayStart(D, TZ)).toISOString()).toBe('2026-12-15T17:00:00.000Z');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
  });

  it('BR-T02 kiểm tra bảng giá: khung chồng lấn / ngược giờ bị từ chối', () => {
    expect(validatePlan(plan())).toBe('');
    expect(validatePlan(plan({ bands: [{ label: 'x', days: 127, startMin: 1200, endMin: 600, pricePerHour: 1, peak: false }] }))).not.toBe('');
    expect(
      validatePlan(
        plan({
          bands: [
            { label: 'a', days: 127, startMin: 600, endMin: 800, pricePerHour: 1, peak: false },
            { label: 'b', days: 2, startMin: 700, endMin: 900, pricePerHour: 1, peak: false },
          ],
        }),
      ),
    ).not.toBe('');
    // khác ngày thì không chồng
    expect(
      validatePlan(
        plan({
          bands: [
            { label: 'a', days: 1, startMin: 600, endMin: 800, pricePerHour: 1, peak: false },
            { label: 'b', days: 2, startMin: 700, endMin: 900, pricePerHour: 1, peak: false },
          ],
        }),
      ),
    ).toBe('');
  });

  it('BR-T03 tách đoạn giá khi qua khung giờ thường → cao điểm', () => {
    const c = computeTimeCharge([iv(at(D, '17:30'), at(D, '19:00'))], TZ);
    expect(c.slices.map((s) => [s.label, s.billedMs / MINUTE, s.amount])).toEqual([
      ['Giờ thường', 30, 25_000],
      ['Cao điểm', 60, 70_000],
    ]);
    expect(c.amount).toBe(95_000);
  });

  it('BR-T03 tách đoạn khi qua ngày (qua nửa đêm), mỗi ngày một lát', () => {
    const c = computeTimeCharge([iv(at(D, '22:30'), at(nextDay(D), '00:30'))], TZ);
    expect(c.slices.map((s) => [s.day, s.label, s.billedMs / MINUTE, s.amount])).toEqual([
      [D, 'Cao điểm', 30, 35_000],
      [D, 'Giờ thường', 60, 50_000],
      [nextDay(D), 'Giờ thường', 30, 25_000],
    ]);
    expect(c.amount).toBe(110_000);
  });

  it('BR-T03 khung giá theo thứ trong tuần', () => {
    const weekend = plan({ bands: [{ label: 'Cuối tuần', days: 1 | 64, startMin: 0, endMin: 1440, pricePerHour: 90_000, peak: true }] });
    expect(computeTimeCharge([iv(at(D, '10:00'), at(D, '11:00'), weekend)], TZ).amount).toBe(50_000); // thứ Tư
    expect(computeTimeCharge([iv(at('2026-12-19', '10:00'), at('2026-12-19', '11:00'), weekend)], TZ).amount).toBe(90_000); // thứ Bảy
  });

  it('BR-T04 làm tròn thời gian lên / gần nhất / xuống theo bội số phút', () => {
    const p = (mode: RatePlan['roundingMode']) => plan({ roundingMinutes: 5, roundingMode: mode });
    expect(billedMinutes(61 * MINUTE, p('up')).minutes).toBe(65);
    expect(billedMinutes(60 * MINUTE, p('up')).minutes).toBe(60);
    expect(billedMinutes(62 * MINUTE, p('nearest')).minutes).toBe(60);
    expect(billedMinutes(63 * MINUTE, p('nearest')).minutes).toBe(65);
    expect(billedMinutes(64 * MINUTE, p('down')).minutes).toBe(60);
  });

  it('BR-T05 tối thiểu và miễn phí khi mở nhầm', () => {
    const p = plan({ minMinutes: 30, graceMinutes: 3 });
    expect(billedMinutes(12 * MINUTE, p)).toEqual({ minutes: 30, rule: 'minimum' });
    expect(billedMinutes(2 * MINUTE, p)).toEqual({ minutes: 0, rule: 'grace' });
    const c = computeTimeCharge([iv(at(D, '10:00'), at(D, '10:12'), p)], TZ);
    expect(c.billedMs).toBe(30 * MINUTE);
    expect(c.amount).toBe(25_000);
  });

  it('BR-T04 phần làm tròn dồn vào lát cuối (giá lúc dừng chơi), tổng làm tròn tiền tới 1.000đ', () => {
    const p = plan({ roundingMinutes: 5, amountRound: 1000 });
    const c = computeTimeCharge([iv(at(D, '17:30'), at(D, '18:31'), p)], TZ);
    expect(c.slices.map((s) => s.billedMs / MINUTE)).toEqual([30, 35]);
    expect(c.subtotal).toBe(25_000 + 40_833);
    expect(c.amount).toBe(66_000);
    expect(c.roundingAdjust).toBe(167);
  });

  it('BR-T07 đổi bàn: mỗi bàn một đoạn giá riêng, làm tròn / tối thiểu tính trên TỔNG phiên', () => {
    const vip = plan({ basePricePerHour: 100_000, bands: [], minMinutes: 30, roundingMinutes: 5 });
    const pool = plan({ minMinutes: 30, roundingMinutes: 5 });
    const c = computeTimeCharge([iv(at(D, '10:00'), at(D, '10:20'), pool, 'Lỗ 01'), iv(at(D, '10:20'), at(D, '10:40'), vip, 'VIP')], TZ);
    // không bị tính tối thiểu 30 phút cho từng bàn
    expect(c.billedMs).toBe(40 * MINUTE);
    expect(c.slices.map((s) => [s.tableName, s.amount])).toEqual([
      ['Lỗ 01', 16_667],
      ['VIP', 33_333],
    ]);
    expect(groupSlices(c.slices)).toHaveLength(2);
  });

  it('làm tròn xuống trừ ngược từ lát cuối', () => {
    const p = plan({ roundingMinutes: 15, roundingMode: 'down' });
    const c = computeTimeCharge([iv(at(D, '17:50'), at(D, '18:05'), p), iv(at(D, '18:10'), at(D, '18:14'), p)], TZ);
    // 10 + 5 + 4 = 19 phút → 15 phút; bớt 4 phút ở lát cuối
    expect(c.billedMs).toBe(15 * MINUTE);
    expect(c.slices.map((s) => s.billedMs / MINUTE)).toEqual([10, 5, 0]);
  });
});
