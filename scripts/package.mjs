// SPDX-License-Identifier: GPL-3.0-or-later
// Đóng gói bản phát hành Windows:
//   release/SportHoloAI/                 thư mục ứng dụng (exe launcher + runtime Node + server + web)
//   release/SportHoloAI-<ver>-portable.zip   bản chạy ngay (dữ liệu nằm cạnh exe)
//   release/SportHoloAI-<ver>-Setup.exe      bộ cài NSIS (nếu máy có makensis)
// Yêu cầu: đã chạy `pnpm build` (web + server). Launcher tự build bằng csc.
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const ver = pkg.version;
const rel = path.join(root, 'release');
const app = path.join(rel, 'SportHoloAI');
const cp = (a, b) => fs.cpSync(a, b, { recursive: true });
const must = (p, hint) => {
  if (!fs.existsSync(p)) {
    console.error(`Thiếu ${p}. ${hint}`);
    process.exit(1);
  }
};

const nodeExe = process.env.SP_NODE_EXE ?? (fs.existsSync(path.join(root, '.tools/node/node.exe')) ? path.join(root, '.tools/node/node.exe') : process.execPath);
must(path.join(root, 'apps/server/dist/main.cjs'), 'Chạy `pnpm build` trước.');
must(path.join(root, 'apps/web/dist/index.html'), 'Chạy `pnpm build` trước.');

console.log('> Build launcher');
execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'launcher/build.ps1')], { stdio: 'inherit' });

console.log('> Kiểm tra giấy phép bên thứ ba');
execSync(`node "${path.join(root, 'scripts/check-licenses.mjs')}" --out "${path.join(root, 'apps/server/dist/THIRD_PARTY_LICENSES.txt')}"`, { stdio: 'inherit', cwd: root });

console.log('> Ghép thư mục ứng dụng');
// Chỉ xóa sản phẩm đóng gói cũ; giữ các thứ khác trong release/ (vd. release/video)
fs.mkdirSync(rel, { recursive: true });
fs.rmSync(app, { recursive: true, force: true });
fs.rmSync(path.join(rel, 'portable'), { recursive: true, force: true });
for (const f of fs.readdirSync(rel)) if (/^SportHoloAI-.*-(portable\.zip|Setup\.exe)$/.test(f)) fs.rmSync(path.join(rel, f), { force: true });
fs.mkdirSync(path.join(app, 'runtime'), { recursive: true });
fs.mkdirSync(path.join(app, 'server'), { recursive: true });
fs.copyFileSync(path.join(root, 'launcher/bin/SportHoloAI.exe'), path.join(app, 'SportHoloAI.exe'));
fs.copyFileSync(nodeExe, path.join(app, 'runtime/node.exe'));
const nodeLicense = path.join(path.dirname(nodeExe), 'LICENSE');
if (fs.existsSync(nodeLicense)) fs.copyFileSync(nodeLicense, path.join(app, 'runtime/LICENSE'));
fs.copyFileSync(path.join(root, 'apps/server/dist/main.cjs'), path.join(app, 'server/main.cjs'));
fs.copyFileSync(path.join(root, 'apps/server/dist/main.cjs.LEGAL.txt'), path.join(app, 'server/main.cjs.LEGAL.txt'));
cp(path.join(root, 'apps/web/dist'), path.join(app, 'web'));
// Trang giấy phép của bộ cài: miễn trừ trách nhiệm + điều khoản bổ sung GPL-3 §7 + toàn văn GPL-3 (BOM để NSIS hiện đúng tiếng Việt)
const legal = ['MIEN-TRU-TRACH-NHIEM.md', 'DIEU-KHOAN-BO-SUNG.md'].map((f) => fs.readFileSync(path.join(root, f), 'utf8'));
fs.writeFileSync(path.join(app, 'LICENSE.txt'), '\ufeff' + [...legal, fs.readFileSync(path.join(root, 'LICENSE'), 'utf8')].join('\n\n' + '='.repeat(72) + '\n\n'));
for (const f of ['MIEN-TRU-TRACH-NHIEM.md', 'DIEU-KHOAN-BO-SUNG.md', 'SECURITY.md']) fs.copyFileSync(path.join(root, f), path.join(app, f));
fs.copyFileSync(path.join(root, 'apps/server/dist/THIRD_PARTY_LICENSES.txt'), path.join(app, 'THIRD_PARTY_LICENSES.txt'));
fs.copyFileSync(path.join(root, 'docs/HUONG-DAN-NHANH.txt'), path.join(app, 'HUONG-DAN-NHANH.txt'));
fs.writeFileSync(path.join(app, 'VERSION.txt'), `HOLO Sport ${ver}\nMã nguồn: xem README và LICENSE (GPL-3.0-or-later)\n`);

console.log('> Bản portable');
const portableDir = path.join(rel, 'portable', 'SportHoloAI');
cp(app, portableDir);
fs.writeFileSync(path.join(portableDir, 'portable.txt'), 'Có file này: dữ liệu được lưu trong thư mục data cạnh SportHoloAI.exe.\n');
const zip = path.join(rel, `SportHoloAI-${ver}-portable.zip`);
execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${portableDir}' -DestinationPath '${zip}' -Force`], { stdio: 'inherit' });
fs.rmSync(path.join(rel, 'portable'), { recursive: true, force: true });

console.log('> Bộ cài NSIS');
const candidates = [process.env.MAKENSIS, 'C:/Program Files (x86)/NSIS/makensis.exe', 'C:/Program Files/NSIS/makensis.exe'].filter(Boolean);
const makensis = candidates.find((c) => fs.existsSync(c)) ?? (() => {
  try {
    execSync('makensis -VERSION', { stdio: 'ignore' });
    return 'makensis';
  } catch {
    return null;
  }
})();
if (makensis) {
  execFileSync(makensis, [`/DVERSION=${ver}`, `/DSRCDIR=${app}`, `/DOUTFILE=${path.join(rel, `SportHoloAI-${ver}-Setup.exe`)}`, path.join(root, 'installer/SportHoloAI.nsi')], { stdio: 'inherit' });
} else {
  console.warn('! Không tìm thấy makensis (NSIS). Bỏ qua bộ cài .exe; bản portable vẫn dùng được. CI trên GitHub sẽ build bộ cài.');
}
console.log(`Xong: ${rel}`);
