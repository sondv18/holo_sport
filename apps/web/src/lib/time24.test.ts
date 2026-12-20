// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOUR_OPTIONS, joinHHMM, minuteOptions, splitHHMM } from './time24.ts';

describe('Ô chọn giờ 24h', () => {
  it('đủ 24 giờ 00..23, không có SA / CH', () => {
    expect(HOUR_OPTIONS).toHaveLength(24);
    expect(HOUR_OPTIONS[0]).toBe('00');
    expect(HOUR_OPTIONS[23]).toBe('23');
  });
  it('tách và ghép "HH:MM"', () => {
    expect(splitHHMM('18:30')).toEqual({ h: 18, m: 30 });
    expect(splitHHMM('9:05')).toEqual({ h: 9, m: 5 });
    expect(splitHHMM('')).toEqual({ h: 0, m: 0 });
    expect(joinHHMM(7, 5)).toBe('07:05');
  });
  it('phút theo bước, giữ phút đang chọn lệch bước (vd. 23:59)', () => {
    expect(minuteOptions(15)).toEqual(['00', '15', '30', '45']);
    expect(minuteOptions(15, 59)).toEqual(['00', '15', '30', '45', '59']);
    expect(minuteOptions(1)).toHaveLength(60);
  });
  it('giao diện không còn <input type="time"> / datetime-local (trình duyệt tiếng Việt hiện "09:00 SA")', () => {
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx$/.test(e.name) ? [path.join(d, e.name)] : []));
    const bad = walk(path.resolve(import.meta.dirname, '..')).filter((f) => /type=["'{]+(time|datetime-local)\b/.test(fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
    expect(bad).toEqual([]);
  });
});
