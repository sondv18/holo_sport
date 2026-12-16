// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm tra giấy phép các thư viện đi kèm bản phát hành (chỉ dependency production) có tương thích GPL-3.0
// và sinh THIRD_PARTY_LICENSES.txt. Chạy: node scripts/check-licenses.mjs [--out path]
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED = new Set([
  'MIT', 'MIT/X11', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'Apache-2.0', 'BlueOak-1.0.0', 'Unlicense', 'CC0-1.0',
  'Zlib', '(MIT AND Zlib)', '(MIT OR GPL-3.0-or-later)', '(MIT OR Apache-2.0)', 'Python-2.0', 'MPL-2.0',
]);
// Gói khai báo thiếu trường license nhưng mã nguồn ghi rõ giấy phép (đã kiểm tra thủ công)
const MANUAL = { buffers: 'MIT/X11 (theo README của gói)' };

const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'THIRD_PARTY_LICENSES.txt';
const json = JSON.parse(execSync('pnpm licenses list --prod --json', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
const bad = [];
const parts = [
  'HOLO Sport - giấy phép của các thành phần bên thứ ba đi kèm bản phát hành',
  'HOLO Sport phát hành theo GPL-3.0-or-later. Các thành phần dưới đây giữ giấy phép riêng của chúng.',
  '',
  'Node.js runtime: MIT và các giấy phép đi kèm - xem runtime/LICENSE',
  '',
];
for (const [license, pkgs] of Object.entries(json)) {
  for (const p of pkgs) {
    const effective = license === 'Unknown' && MANUAL[p.name] ? MANUAL[p.name] : license;
    if (!ALLOWED.has(license) && !MANUAL[p.name]) bad.push(`${p.name}@${p.versions?.join(',')}: ${license}`);
    let text = '';
    for (const dir of p.paths ?? []) {
      const f = fs.existsSync(dir) ? fs.readdirSync(dir).find((x) => /^(licen[cs]e|copying)(\.|$)/i.test(x)) : null;
      if (f) {
        text = fs.readFileSync(path.join(dir, f), 'utf8').trim();
        break;
      }
    }
    parts.push('='.repeat(78), `${p.name} ${p.versions?.join(', ') ?? ''} — ${effective}`, p.homepage ? `Trang: ${p.homepage}` : '', '', text || '(không có file giấy phép trong gói)', '');
  }
}
fs.writeFileSync(out, parts.join('\n'));
if (bad.length) {
  console.error('Giấy phép cần xem xét:\n' + bad.join('\n'));
  process.exit(1);
}
console.log(`OK: ${Object.values(json).flat().length} gói, đã ghi ${out}`);
