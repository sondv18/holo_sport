// SPDX-License-Identifier: GPL-3.0-or-later
// Hộp thoại gỡ cài đặt và Caddyfile không mang chữ của khuôn Salon (phiếu, thợ, xoay tua).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const nsi = fs.readdirSync(path.join(root, 'installer')).filter((f) => f.endsWith('.nsi'));

describe('chữ trong bộ cài', () => {
  it.each(nsi)('installer/%s: hộp thoại xóa dữ liệu nêu đúng dữ liệu của sân', (f) => {
    const src = fs.readFileSync(path.join(root, 'installer', f), 'utf8');
    expect(src).toContain('DỮ LIỆU (sân, lượt đặt, hội viên, hóa đơn)');
    expect(src).not.toMatch(/phiếu|thợ/);
  });
  it('deploy/Caddyfile nói lịch sân, không nhắc bảng xoay tua', () => {
    const src = fs.readFileSync(path.join(root, 'deploy/Caddyfile'), 'utf8');
    expect(src).not.toMatch(/xoay tua/i);
    expect(src).toContain('# Lịch sân cập nhật tức thời (SSE)');
  });
});
