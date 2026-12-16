// SPDX-License-Identifier: GPL-3.0-or-later
// Đa ngôn ngữ: bản dịch viết sẵn trong mã nguồn (không gọi dịch vụ ngoài, chạy được khi mất mạng).
// Khóa = câu tiếng Việt gốc. Tham số dạng {ten}: t('Không tìm thấy mã {code}', { code }).
// Thiếu bản dịch thì hiện nguyên tiếng Việt.
import { EN } from './en.ts';

export type Lang = 'vi' | 'en';
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'en', label: 'English' },
];
export const DEFAULT_LANG: Lang = 'vi';
export const isLang = (v: unknown): v is Lang => v === 'vi' || v === 'en';

const DICTS: Record<Exclude<Lang, 'vi'>, Record<string, string>> = { en: EN };

function fill(s: string, params?: Record<string, string | number>): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Dịch một câu gốc tiếng Việt (có thể kèm tham số {x}). */
export function translate(lang: Lang, text: string, params?: Record<string, string | number>): string {
  if (lang === 'vi') return fill(text, params);
  const tr = DICTS[lang][text];
  return fill(tr ?? text, params);
}

// Câu đã ghép sẵn tham số (vd. lỗi từ server "Không tìm thấy mã vạch 123"): so với các mẫu có {x}.
type Tpl = { re: RegExp; names: string[]; out: string };
const tplCache: Partial<Record<Lang, Tpl[]>> = {};
function templates(lang: Exclude<Lang, 'vi'>): Tpl[] {
  const hit = tplCache[lang];
  if (hit) return hit;
  const list: Tpl[] = [];
  for (const [k, v] of Object.entries(DICTS[lang])) {
    if (!/\{\w+\}/.test(k)) continue;
    const names: string[] = [];
    const src = k
      .split(/(\{\w+\})/)
      .map((part) => {
        const m = /^\{(\w+)\}$/.exec(part);
        if (m) {
          names.push(m[1]!);
          return '([\\s\\S]+?)';
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('');
    list.push({ re: new RegExp('^' + src + '$'), names, out: v });
  }
  // Mẫu dài (nhiều chữ cố định) ưu tiên trước
  list.sort((a, b) => b.re.source.length - a.re.source.length);
  tplCache[lang] = list;
  return list;
}

/** Dịch một câu đã hoàn chỉnh (không biết khóa gốc): khớp nguyên văn, rồi khớp mẫu {x}, rồi dịch từng vế "A: B" / "A. B". */
export function translateMessage(lang: Lang, msg: string): string {
  if (lang === 'vi' || !msg) return msg;
  const dict = DICTS[lang];
  const exact = dict[msg];
  if (exact !== undefined) return exact;
  for (const t of templates(lang)) {
    const m = t.re.exec(msg);
    if (m) {
      const params: Record<string, string> = {};
      t.names.forEach((n, i) => (params[n] = translateMessage(lang, m[i + 1]!)));
      return fill(t.out, params);
    }
  }
  // Câu ghép: "Phần đầu: chi tiết" hoặc nhiều câu
  const sep = /^(.+?)(: |\. )(.+)$/.exec(msg);
  if (sep && (dict[sep[1]!] !== undefined || dict[sep[1]! + '.'] !== undefined)) {
    const head = dict[sep[1]!] ?? dict[sep[1]! + '.']!.replace(/\.$/, '');
    return head + sep[2] + translateMessage(lang, sep[3]!);
  }
  return msg;
}

/** Số khóa có bản dịch (dùng cho kiểm thử). */
export const dictionary = (lang: Exclude<Lang, 'vi'>) => DICTS[lang];
