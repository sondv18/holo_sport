// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkForUpdate, compareVersions } from '../apps/server/src/app/updateCheck.ts';

const ctx = (version: string) => ({ opts: { version } }) as Parameters<typeof checkForUpdate>[0];
const reply = (tag: string) => vi.fn(async () => new Response(JSON.stringify({ tag_name: tag }), { status: 200 }));

describe('kiểm tra bản mới', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('so sánh số phiên bản theo từng phần, không theo chữ', () => {
    expect(compareVersions('0.1.10', '0.1.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('0.9.9', '1.0.0')).toBeLessThan(0);
  });

  it('báo khi có bản mới, không báo khi đang dùng bản mới nhất', async () => {
    vi.stubGlobal('fetch', reply('v9.9.9'));
    expect(await checkForUpdate(ctx('0.1.0'), true)).toMatchObject({ newer: true, latest: '9.9.9', url: expect.stringContaining('/releases/latest') });
    vi.stubGlobal('fetch', reply('v0.1.0'));
    expect((await checkForUpdate(ctx('0.1.0'), true)).newer).toBe(false);
  });

  it('mất mạng thì không báo lỗi và không hỏi lại liên tục', async () => {
    const off = vi.fn(async () => {
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', off);
    expect((await checkForUpdate(ctx('0.1.0'), true)).newer).toBe(false);
    await checkForUpdate(ctx('0.1.0'));
    expect(off).toHaveBeenCalledTimes(1);
  });
});
