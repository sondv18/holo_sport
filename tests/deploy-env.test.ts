// SPDX-License-Identifier: GPL-3.0-or-later
// Lệnh cài VPS một bước (deploy/install.sh) ghi file .env đúng tên biến mà docker-compose.yml đọc
// (từng sót tiền tố của khuôn dựng, vd. SL_SECRET, khiến docker compose dừng vì thiếu biến bắt buộc).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const install = read('deploy/install.sh');
const compose = read('deploy/docker-compose.yml');
const prefix = /\$\{([A-Z]+)_DOMAIN/.exec(compose)![1]!;

describe('cài VPS một bước', () => {
  it('install.sh ghi mọi biến bắt buộc của docker-compose.yml', () => {
    const required = [...compose.matchAll(/\$\{([A-Z_]+):\?/g)].map((m) => m[1]!);
    expect(required.length).toBeGreaterThan(0);
    for (const v of required) expect(install).toContain(`${v}=`);
  });
  it(`biến cấu hình trong install.sh đều mang tiền tố ${'${prefix}'}_`, () => {
    const used = [...install.matchAll(/\b([A-Z]+)_(SECRET|VERSION|BACKUP_KEEP|DOMAIN)=/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const p of used) expect(p).toBe(prefix);
  });
});
