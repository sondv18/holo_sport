// SPDX-License-Identifier: GPL-3.0-or-later
// File Excel ghi thời điểm theo múi giờ của cơ sở, không theo UTC (9:00 sáng ở Việt Nam không thành 02:00).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fmtShopTime } from '../apps/server/src/app/shop.ts';

describe('giờ trong file Excel', () => {
  it('theo múi giờ của cơ sở', () => {
    const ms = Date.UTC(2026, 11, 20, 2, 5); // 09:05 giờ Việt Nam
    expect(fmtShopTime(ms, 'Asia/Ho_Chi_Minh')).toBe('2026-12-20 09:05');
    expect(fmtShopTime(Date.UTC(2026, 11, 31, 17, 30), 'Asia/Ho_Chi_Minh')).toBe('2027-01-01 00:30');
  });
  it('báo cáo không ghi giờ UTC bằng toISOString', () => {
    const src = fs.readFileSync(path.resolve(import.meta.dirname, '../apps/server/src/app/reports.ts'), 'utf8');
    expect(src).not.toMatch(/toISOString\(\)/);
  });
});
