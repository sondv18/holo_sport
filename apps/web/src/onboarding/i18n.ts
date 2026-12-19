// SPDX-License-Identifier: GPL-3.0-or-later
// Dịch nội dung hướng dẫn: khóa là câu tiếng Việt gốc (giống i18n của app). Tra từ điển của module trước,
// thiếu thì dùng từ điển chung của app, cuối cùng giữ nguyên tiếng Việt.
import { translate, type Lang } from '@sport/shared';
import EN from './i18n.en.ts';
import { currentLang } from './adapter.ts';

function fill(s: string, params?: Record<string, string | number>): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

export function ot(text: string, params?: Record<string, string | number>): string {
  const lang = currentLang();
  if (lang === 'vi') return fill(text, params);
  if (lang === 'en' && EN[text] !== undefined) return fill(EN[text]!, params);
  try {
    return translate(lang as Lang, text, params);
  } catch {
    return fill(text, params);
  }
}
