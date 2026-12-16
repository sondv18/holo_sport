// SPDX-License-Identifier: GPL-3.0-or-later
// Công cụ bản dịch tiếng Anh cho giao diện (khóa = câu tiếng Việt gốc trong t('...')).
//   node scripts/i18n.mjs missing [out.json]       liệt kê câu t('...') trong apps/web/src chưa có trong en.ts
//   node scripts/i18n.mjs merge tr.json [nhóm]     gộp {"câu Việt": "English"} vào cuối en.ts, bỏ câu đã có
// Kiểm tra tự động: tests/i18n.test.ts báo lỗi nếu còn câu thiếu bản dịch.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const enPath = path.join(root, 'packages/shared/src/i18n/en.ts');
const unq = (s) => s.replace(/\\'/g, "'");
const haveKeys = (src) => new Set([...src.matchAll(/^\s*'((?:[^'\\]|\\.)*)':/gm)].map((m) => unq(m[1])));

function walk(dir, out = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(d.name)) out.push(p);
  }
  return out;
}

const [cmd, arg, group] = process.argv.slice(2);
if (cmd === 'missing') {
  const keys = new Set();
  for (const f of walk(path.join(root, 'apps/web/src'))) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(unq(m[1]));
  }
  const have = haveKeys(fs.readFileSync(enPath, 'utf8'));
  const missing = [...keys].filter((k) => !have.has(k));
  console.log(`Câu trong giao diện: ${keys.size}, đã dịch: ${have.size}, thiếu: ${missing.length}`);
  if (arg) fs.writeFileSync(arg, JSON.stringify(Object.fromEntries(missing.map((k) => [k, ''])), null, 1));
  else for (const k of missing) console.log(k);
} else if (cmd === 'merge' && arg) {
  let en = fs.readFileSync(enPath, 'utf8');
  const have = haveKeys(en);
  const q = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
  const lines = Object.entries(JSON.parse(fs.readFileSync(arg, 'utf8')))
    .filter(([k, v]) => !have.has(k) && v)
    .map(([k, v]) => `  ${q(k)}: ${q(v)},`);
  const end = en.lastIndexOf('};');
  en = `${en.slice(0, end)}\n  // ${group || 'Bổ sung'}\n${lines.join('\n')}\n${en.slice(end)}`;
  fs.writeFileSync(enPath, en);
  console.log(`Đã thêm ${lines.length} câu`);
} else {
  console.log('Dùng: node scripts/i18n.mjs missing [out.json] | merge tr.json [tên nhóm]');
  process.exit(1);
}
