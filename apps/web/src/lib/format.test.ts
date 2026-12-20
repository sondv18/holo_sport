// SPDX-License-Identifier: GPL-3.0-or-later
// Lỗi "-0 đ": số tiền / số lượng bằng 0 nhưng mang dấu âm (giảm giá 0, chênh lệch ca 0, làm tròn tiền giờ…).
import { describe, expect, it } from 'vitest';
import { fmtMemberDiscount, fmtNum, fmtVnd } from './format.ts';

const plain = (s: string) => s.replace(/\s/g, ' ');

describe('định dạng tiền / số không hiện "-0"', () => {
  it('fmtVnd: -0 và số âm làm tròn về 0 hiện "0 ₫"', () => {
    for (const n of [-0, 0, -0.3, -0.49, 0.4]) expect(plain(fmtVnd(n))).toBe('0 ₫');
  });
  it('fmtVnd: số âm thật vẫn giữ dấu', () => {
    expect(plain(fmtVnd(-10_000))).toBe('-10.000 ₫');
    expect(plain(fmtVnd(-0.6))).toBe('-1 ₫');
    expect(plain(fmtVnd(70_000))).toBe('70.000 ₫');
  });
  it('fmtNum: -0 và số âm rất nhỏ hiện "0"', () => {
    expect(fmtNum(-0)).toBe('0');
    expect(fmtNum(-0.0001)).toBe('0');
    expect(fmtNum(-1.5)).toBe('-1,5');
    expect(fmtNum(1234)).toBe('1.234');
  });
  it('ưu đãi hội viên bỏ phần 0%, không hiện "−0%"', () => {
    expect(fmtMemberDiscount(0, 10)).toBe('−10% đồ');
    expect(fmtMemberDiscount(15, 0)).toBe('−15% giờ');
    expect(fmtMemberDiscount(15, 10)).toBe('−15% giờ · −10% đồ');
    expect(fmtMemberDiscount(0, 0)).toBe('Không ưu đãi');
  });
});
