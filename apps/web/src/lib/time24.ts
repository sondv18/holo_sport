// SPDX-License-Identifier: GPL-3.0-or-later
// Ô chọn giờ 24h (thay <input type="time">: trình duyệt vẽ theo ngôn ngữ máy, có máy hiện "09:00 SA" / "9:00 AM").

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Tách "HH:MM" thành giờ, phút; sai dạng thì trả về 00:00. */
export function splitHHMM(v: string): { h: number; m: number } {
  const r = /^(\d{1,2}):(\d{2})/.exec(v ?? '');
  if (!r) return { h: 0, m: 0 };
  return { h: Math.min(23, Number(r[1])), m: Math.min(59, Number(r[2])) };
}

export const joinHHMM = (h: number, m: number): string => `${pad2(h)}:${pad2(m)}`;

/** Các giờ 00..23. */
export const HOUR_OPTIONS: string[] = Array.from({ length: 24 }, (_, i) => pad2(i));

/** Các phút theo bước (vd. 15 => 00, 15, 30, 45); phút đang chọn lệch bước (vd. 23:59) vẫn có trong danh sách. */
export function minuteOptions(step: number, current?: number): string[] {
  const s = Math.max(1, Math.min(60, Math.floor(step) || 1));
  const list: number[] = [];
  for (let m = 0; m < 60; m += s) list.push(m);
  if (current !== undefined && current >= 0 && current < 60 && !list.includes(current)) list.push(current);
  return list.sort((a, b) => a - b).map(pad2);
}
