// SPDX-License-Identifier: GPL-3.0-or-later
// Các file đi kèm bản phát hành không còn sót tên của khuôn dựng (HOLO Salon).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const files = ['THIRD_PARTY_LICENSES.txt', 'launcher/app.manifest', 'deploy/.env.example', 'docs/04-cai-dat-vps.md'].filter((f) => fs.existsSync(path.join(root, f)));

describe('file phát hành', () => {
  it.each(files)('%s không còn tên của khuôn (Salon)', (f) => {
    expect(read(f)).not.toMatch(/salon/i);
  });
  it('manifest của launcher mang tên SportHoloAI', () => {
    expect(read('launcher/app.manifest')).toContain('name="SportHoloAI.Launcher"');
  });
  it('file giấy phép bên thứ ba ghi tên HOLO Sport', () => {
    expect(read('THIRD_PARTY_LICENSES.txt').split(/\r?\n/)[0]).toMatch(/^HOLO Sport /);
  });
  it('ví dụ ghim phiên bản ảnh Docker trong deploy/.env.example cùng dòng 0.x của package.json', () => {
    const ver = JSON.parse(read('package.json')).version as string;
    const line = read('deploy/.env.example').split(/\r?\n/).find((l) => /ghim cố định/.test(l))!;
    const ex = [...line.matchAll(/\b(\d+\.\d+(?:\.\d+)?)\b/g)].map((m) => m[1]!);
    expect(ex.length).toBeGreaterThan(0);
    for (const v of ex) expect(ver.startsWith(v.split('.').slice(0, 2).join('.'))).toBe(true);
  });
});
