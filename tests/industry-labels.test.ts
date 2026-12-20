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

  it('màn Nước & dụng cụ, Tổng quan, Báo cáo không gọi hàng là "món ăn" / "nhóm món"', () => {
    const bad = /^(Món ăn|Nhóm món|Thêm món|Sửa món|Tên món|Chưa có món|Chưa có nhóm món|Hãy tạo nhóm món trước|Món bán chạy.*|Chưa có món nào bán ra|Nhóm món không tồn tại)$/;
    expect(literals.filter((x) => bad.test(x.s))).toEqual([]);
    // Lời tour phải khớp nhãn nút trên màn hình ("+ Thêm mặt hàng")
    const tours = readFileSync(join(root, 'apps/web/src/onboarding/tours/index.ts'), 'utf8');
    expect(tours).not.toMatch(/Thêm món|Danh sách món|nhóm món|món bán chạy/i);
    expect(tours).toContain('"+ Thêm mặt hàng"');
  });
});
