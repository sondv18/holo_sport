// SPDX-License-Identifier: GPL-3.0-or-later
// Tiếng Anh: số 1 đi với danh từ số ít (hàm dịch dùng chung).
import { describe, expect, it } from 'vitest';
import { singularize, translate } from '@sport/shared';

describe('Tiếng Anh: số ít khi tham số bằng 1', () => {
  it('danh từ ngay sau số', () => {
    expect(singularize('{n} orders', { n: 1 })).toBe('{n} order');
    expect(singularize('{n} orders', { n: 2 })).toBe('{n} orders');
    expect(singularize('{n} orders', { n: '1' })).toBe('{n} order');
    expect(singularize('{n} entries and {m} boxes', { n: 1, m: 1 })).toBe('{n} entry and {m} box');
    expect(singularize('{n} unpaid orders', { n: 1 })).toBe('{n} unpaid order');
    expect(singularize('{n} days ago', { n: 1 })).toBe('{n} day ago');
    expect(singularize('{n} items are late', { n: 1 })).toBe('{n} item is late');
    expect(singularize('{n} members owe money', { n: 1 })).toBe('{n} member owes money');
  });
  it('không đụng động từ, giới từ, từ không phải số nhiều', () => {
    expect(singularize('{code} is used', { code: 1 })).toBe('{code} is used');
    expect(singularize('{n} in discounts', { n: 1 })).toBe('{n} in discounts');
    expect(singularize('{n} pcs', { n: 1 })).toBe('{n} pcs');
    expect(singularize('{n} class', { n: 1 })).toBe('{n} class');
    expect(singularize('SKU {sku} already exists', { sku: 1 })).toBe('SKU {sku} already exists');
    expect(singularize('Item {code} belongs to another branch', { code: 1 })).toBe('Item {code} belongs to another branch');
    expect(singularize('{a}/{b} pcs requires', { a: 1, b: 1 })).toBe('{a}/{b} pcs requires');
  });
  it('translate tiếng Anh áp dụng, tiếng Việt giữ nguyên', () => {
    expect(translate('vi', '{n} đơn', { n: 1 })).toBe('1 đơn');
    const en = translate('en', '{n} đơn', { n: 1 });
    expect(en === '1 order' || !/1 orders/.test(en)).toBe(true);
  });
});
