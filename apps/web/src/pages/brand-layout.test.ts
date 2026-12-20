// SPDX-License-Identifier: GPL-3.0-or-later
// Logo lệch: thẻ đăng nhập (kèm logo) bị đẩy sang phải vì nút ngôn ngữ mang cả "relative" lẫn "absolute"
// nên nằm trong luồng flex; thanh trên cùng của điện thoại không có logo.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AuthShell } from './Login.tsx';

const classOf = (html: string, attr: string) => html.match(new RegExp(`${attr}[^>]*?class="([^"]*)"|class="([^"]*)"[^>]*?${attr}`))?.slice(1).find(Boolean) ?? '';

describe('logo và khung đăng nhập', () => {
  const html = renderToStaticMarkup(createElement(AuthShell, { title: 'Đăng nhập', children: null }));

  it('nút ngôn ngữ nằm ngoài luồng flex, không đẩy lệch thẻ có logo', () => {
    expect(classOf(html, 'data-auth="lang"').split(' ')).toContain('absolute');
    const sw = classOf(html, 'data-tour="lang-switch"').split(' ');
    expect(sw.includes('relative') && sw.includes('absolute')).toBe(false);
    // Thẻ đăng nhập là phần tử duy nhất còn trong luồng flex căn giữa
    const shell = html.slice(0, html.indexOf('data-auth="card"'));
    expect(shell).toContain('justify-center');
    expect(html).toContain('HOLO Sport');
  });

  it('thanh trên cùng điện thoại có logo như cột menu và trang đăng nhập', () => {
    const src = readFileSync(new URL('../components/Layout.tsx', import.meta.url), 'utf8');
    const mobile = src.slice(src.indexOf('data-brand="mobile"'));
    expect(mobile.slice(0, mobile.indexOf('</Link>'))).toMatch(/<Trophy /);
    expect(src).not.toContain('<Link to="/map" className="font-bold">');
  });

  it('logo về trang chủ theo quyền ("/"), không cố định Lịch sân: quầy nước không có quyền xem lịch', () => {
    const src = readFileSync(new URL('../components/Layout.tsx', import.meta.url), 'utf8');
    const links = [...src.matchAll(/<Link to="([^"]+)" data-brand="(\w+)"/g)].map((m) => [m[2], m[1]]);
    expect(links).toEqual([['side', '/'], ['top', '/'], ['mobile', '/']]);
  });
});
