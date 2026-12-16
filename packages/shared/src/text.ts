// SPDX-License-Identifier: GPL-3.0-or-later

/** Bỏ dấu tiếng Việt, đ->d, chữ thường, gộp khoảng trắng. Dùng cho cột search_text. */
export function normalizeSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Đếm số chữ (từ) của một đoạn văn bản. */
export function countWords(text: string): number {
  const m = text.trim().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Ngày làm việc dạng yyyy-mm-dd theo múi giờ cho trước (trống = múi giờ của máy).
 * Ném lỗi nếu múi giờ không hợp lệ.
 */
export function dayOf(ms: number, timezone?: string): string {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: timezone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' });
  // en-CA cho ra yyyy-mm-dd
  return fmt.format(new Date(ms));
}
