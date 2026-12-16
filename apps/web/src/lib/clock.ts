// SPDX-License-Identifier: GPL-3.0-or-later
// Đồng hồ theo giờ MÁY CHỦ (BR-T08): mỗi phản hồi có serverNow → lưu độ lệch so với giờ máy này,
// đồng hồ trên màn hình = Date.now() + độ lệch. Máy trạm lệch giờ hay mất mạng vẫn đếm đúng vì mốc
// bắt đầu nằm ở máy chủ; nối lại thì tải lại và khớp.
import { useEffect, useState } from 'react';
import { clockOffset, type TimeCharge } from '@sport/shared';

let offset = 0;

export function syncServerClock(serverNow: number | undefined): void {
  if (typeof serverNow === 'number' && serverNow > 0) offset = clockOffset(serverNow, Date.now());
}

export const serverNow = () => Date.now() + offset;

/** Vẽ lại mỗi `ms` (mặc định 1 giây) để đồng hồ chạy. */
export function useTick(ms = 1000): number {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
  return serverNow();
}

/**
 * Đồng hồ + tiền giờ tạm tính, chạy mỗi giây theo giờ máy chủ: lấy kết quả máy chủ tính lúc serverNow,
 * cộng phần thời gian trôi thêm; tiền chỉ tăng khi vượt thời gian đã tính (làm tròn / tối thiểu), theo giá
 * của lát cuối. Máy chủ vẫn là nơi tính chính thức (tải lại mỗi 30 giây và khi có thay đổi).
 */
export function liveFigures(
  s: { timerState: 'running' | 'paused' | 'stopped'; serverNow: number; time: TimeCharge; booking?: { walkIn: boolean; end: number } | null },
  now: number,
): { playMs: number; amount: number } {
  const extra = s.timerState === 'running' ? Math.max(0, now - s.serverNow) : 0;
  // Có lượt đặt (không phải vãng lai): tiền là trọn khung đặt, không tăng theo giây; vượt giờ do máy chủ tính
  // (có ân hạn) ở lần tải lại kế tiếp.
  if (s.booking && !s.booking.walkIn) return { playMs: s.time.rawMs, amount: s.time.amount };
  const playMs = s.time.rawMs + extra;
  const last = s.time.slices[s.time.slices.length - 1];
  // Đang trong thời gian miễn phí (mở nhầm bàn): giữ 0đ, chờ máy chủ tính lại khi hết thời gian miễn phí.
  if (!extra || !last || s.time.rule === 'grace' || playMs <= s.time.billedMs) return { playMs, amount: s.time.amount };
  return { playMs, amount: Math.round(s.time.amount + ((playMs - s.time.billedMs) * last.pricePerHour) / 3_600_000) };
}

