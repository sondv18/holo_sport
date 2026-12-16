// SPDX-License-Identifier: GPL-3.0-or-later
// Gộp server thành 1 file CJS chạy trên Node 26 (không có module native).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'cjs',
  outfile: 'dist/main.cjs',
  sourcemap: 'linked',
  legalComments: 'external',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  external: ['node:sqlite'],
  logLevel: 'info',
});
