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

/** Ngày kiểu máy 2026-12-24 nằm trong câu hiển thị thành 24/12/2026; mã phiếu có dấu nối và chữ khác giữ nguyên. */
export function viDates(text: string | number | null | undefined): string {
  return String(text ?? '').replace(/(?<![\w-])(\d{4})-(\d\d)-(\d\d)(?![\w-])/g, '$3/$2/$1');
}

function fill(s: string, params?: Record<string, string | number>): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? viDates(params[k]) : m));
}

// Tiếng Anh: tham số bằng 1 thì danh từ đứng ngay sau ở số ít ("1 order", không "1 orders"; "1 entry", "1 box"),
// kèm động từ ngay sau: are/were/have => is/was/has, need/owe/remain... => needs/owes/remains. Bỏ qua động từ/từ không phải danh từ số nhiều (is, was, has...) và cụm có giới từ ("{n} in discounts").
const NOT_PLURAL = new Set(['is', 'was', 'has', 'does', 'this', 'its', 'as', 'us', 'pcs', 'yes', 'plus', 'less', 'news', 'series', 'status', 'bus', 'gas', 'always', 'perhaps',
  'exists', 'belongs', 'uses', 'exceeds', 'requires', 'needs', 'remains', 'expires', 'owes', 'holds', 'contains', 'stays', 'overlaps', 'matches', 'reaches', 'runs', 'starts', 'ends', 'means', 'includes', 'goes', 'takes', 'applies', 'appears', 'seems', 'lacks', 'gets', 'keeps', 'works', 'makes', 'becomes', 'covers', 'allows', 'supports']);
const NOT_ADJ = new Set(['in', 'of', 'on', 'at', 'to', 'for', 'from', 'by', 'with', 'is', 'are', 'was', 'were', 'and', 'or', 'has', 'have', 'will', 'can', 'already', 'still', 'only', 'also', 'not', 'now', 'never', 'just', 'then']);
function singularWord(w: string): string {
  if (NOT_PLURAL.has(w) || /(ss|us|is)$/.test(w)) return w;
  if (/[^aeiou]ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(ch|sh|x|z)es$/.test(w) || /sses$/.test(w)) return w.slice(0, -2);
  return w.slice(0, -1);
}
const VERB_ONE: Record<string, string> = { are: 'is', were: 'was', have: 'has' };
export function singularize(tpl: string, params?: Record<string, string | number>): string {
  if (!params) return tpl;
  return tpl.replace(/\{(\w+)\} (?:([a-z-]+) )?([a-z]+s)\b( (?:are|were|have|need|owe|remain|stay|exceed|require|wait|belong|expire)\b)?/g, (m, k: string, adj: string | undefined, noun: string, verb: string | undefined) => {
    if (!(k in params) || String(params[k]).trim() !== '1') return m;
    if (adj && (NOT_ADJ.has(adj) || NOT_PLURAL.has(adj))) return m;
    if (NOT_PLURAL.has(noun)) return m;
    const one = singularWord(noun);
    if (one === noun) return m;
    const v = verb ? ' ' + (VERB_ONE[verb.trim()] ?? verb.trim() + 's') : '';
    return `{${k}} ${adj ? adj + ' ' : ''}${one}${v}`;
  });
}

/** Dịch một câu gốc tiếng Việt (có thể kèm tham số {x}). */
export function translate(lang: Lang, text: string, params?: Record<string, string | number>): string {
  if (lang === 'vi') return fill(text, params);
  const tr = DICTS[lang][text];
  return fill(tr === undefined ? text : lang === 'en' ? singularize(tr, params) : tr, params);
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
  if (lang === 'vi' || !msg) return viDates(msg);
  const dict = DICTS[lang];
  const exact = dict[msg];
  if (exact !== undefined) return exact;
  for (const t of templates(lang)) {
    const m = t.re.exec(msg);
    if (m) {
      const params: Record<string, string> = {};
      t.names.forEach((n, i) => (params[n] = translateMessage(lang, m[i + 1]!)));
      return fill(lang === 'en' ? singularize(t.out, params) : t.out, params);
    }
  }
  // Câu ghép: "Phần đầu: chi tiết" hoặc nhiều câu
  const sep = /^(.+?)(: |\. )(.+)$/.exec(msg);
  if (sep && (dict[sep[1]!] !== undefined || dict[sep[1]! + '.'] !== undefined)) {
    const head = dict[sep[1]!] ?? dict[sep[1]! + '.']!.replace(/\.$/, '');
    return head + sep[2] + translateMessage(lang, sep[3]!);
  }
  return viDates(msg);
}

/** Số khóa có bản dịch (dùng cho kiểm thử). */
export const dictionary = (lang: Exclude<Lang, 'vi'>) => DICTS[lang];
