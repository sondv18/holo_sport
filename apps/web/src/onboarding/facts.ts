// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn của HOLO Sport (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const [shop, tables, items, bookings, invoices] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/shop')),
    safe(() => apiGet<unknown[]>('/tables')),
    safe(() => apiGet<unknown[]>('/menu/items')),
    has('booking.view') ? safe(() => apiGet<unknown[]>('/bookings?limit=1')) : undefined,
    has('report.view') || has('payment.process') ? safe(() => apiGet<unknown[]>('/invoices?kind=sale&limit=1')) : undefined,
  ]);
  return {
    shopInfo: shop ? !!(shop.phone?.trim() || shop.address?.trim()) : undefined,
    hasCourt: Array.isArray(tables) ? tables.length > 0 : undefined,
    hasMenuItem: Array.isArray(items) ? items.length > 0 : undefined,
    hasBooking: Array.isArray(bookings) ? bookings.length > 0 : undefined,
    hasInvoice: Array.isArray(invoices) ? invoices.length > 0 : undefined,
  };
}
