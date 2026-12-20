// SPDX-License-Identifier: GPL-3.0-or-later
import { getLang, t } from './i18n.ts';

export const loc = () => (getLang() === 'en' ? 'en-US' : 'vi-VN');

/** Bỏ dấu âm của số bằng 0 sau khi làm tròn ("-0 ₫", "-0"): -0, -0,3 đ, -0,0001… đều hiện là 0. */
const noNegZero = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(Math.abs(n) * f) === 0 ? 0 : n;
};
export const fmtNum = (n: number) => new Intl.NumberFormat(loc()).format(noNegZero(n, 3));
/** Tiền đồng: 70.000 ₫ (lưu số nguyên đồng). */
export const fmtVnd = (n: number) => new Intl.NumberFormat(loc(), { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(noNegZero(n, 0));
/** Ưu đãi hội viên: "−10% giờ · −5% đồ", bỏ phần 0% (không hiện "−0%"). */
export function fmtMemberDiscount(timePct: number, itemPct: number): string {
  const parts = [timePct > 0 && `−${timePct}% ${t('giờ')}`, itemPct > 0 && `−${itemPct}% ${t('đồ')}`].filter(Boolean);
  return parts.length ? parts.join(' · ') : t('Không ưu đãi');
}
export const fmtUsd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n < 1 ? 4 : 2 }).format(n);
export const fmtDateTime = (ms: number | null | undefined) =>
  ms ? new Intl.DateTimeFormat(loc(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ms) : '';
export const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

/** "5 phút trước" */
export function fmtAgo(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(loc(), { numeric: 'auto' });
  if (s < 60) return rtf.format(-s, 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  if (s < 30 * 86400) return rtf.format(-Math.round(s / 86400), 'day');
  return fmtDateTime(ms);
}

/** Ngày theo giờ máy, dạng yyyy-mm-dd (không dùng toISOString: đó là ngày UTC, lệch 1 ngày trước 7:00 giờ VN). */
export function isoDayLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Ngày hôm nay theo giờ máy, dạng yyyy-mm-dd. */
export function todayIso(): string {
  return isoDayLocal(Date.now());
}

export function monthStartMs(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}
