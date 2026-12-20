// SPDX-License-Identifier: GPL-3.0-or-later
// Chữ hiện cho người dùng phải đúng ngành cho thuê sân: không còn chữ của khuôn quán ăn / bida.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
function walk(dir: string, out: string[] = []): string[] {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) && !p.includes(join('i18n', 'en.ts'))) out.push(p);
  }
  return out;
}
/** Mọi câu trong t('...') / tr('...') của web, máy chủ và lõi chung. */
const literals = ['apps/web/src', 'apps/server/src', 'packages/shared/src'].flatMap((d) =>
  walk(join(root, d)).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\b(?:t|tr)\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => ({ f: f.slice(root.length), s: m[1]! }))),
);

describe('nhãn đúng ngành cho thuê sân', () => {
  it('không còn "đồ ăn uống" (màn Thanh toán, Báo cáo…)', () => {
    expect(literals.filter((x) => /ăn uống/i.test(x.s))).toEqual([]);
  });
});
