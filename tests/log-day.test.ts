// SPDX-License-Identifier: GPL-3.0-or-later
// ngày đặt tên file nhật ký theo giờ máy (giờ Việt Nam), không theo UTC: trước 7:00 sáng không lệch về hôm qua.
import { describe, expect, it } from 'vitest';
import { localDay } from '../apps/server/src/core/backup.ts';

describe('ngày của file nhật ký', () => {
  it('dùng ngày theo giờ máy', () => {
    const d = new Date(2026, 11, 20, 6, 30); // 6:30 sáng 20/12 giờ máy
    expect(localDay(d)).toBe('20261220');
  });
  it('0:15 sáng ngày đầu năm vẫn là ngày mới (UTC còn là năm cũ)', () => {
    const d = new Date(2026, 0, 1, 0, 15);
    expect(localDay(d)).toBe('20260101');
  });
});
