// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { countWords, normalizeSearch, permissionsOf, roleCan, translate } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Bàn lỗ số một')).toBe(4);
  });

  it('BR-K02 quyền theo vai trò (đặc tả mục 9)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'time.adjust')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('cashier', 'payment.process')).toBe(true);
    expect(roleCan('cashier', 'time.adjust')).toBe(false);
    expect(roleCan('cashier', 'invoice.adjust')).toBe(false);
    expect(roleCan('waiter', 'payment.process')).toBe(false);
    expect(roleCan('bar', 'bar.update')).toBe(true);
    expect(permissionsOf('bar')).toEqual(['bar.view', 'bar.update', 'serve.confirm']);
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});
