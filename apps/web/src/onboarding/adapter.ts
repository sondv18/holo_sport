// SPDX-License-Identifier: GPL-3.0-or-later
// CHỖ NỐI DUY NHẤT giữa module Hướng dẫn và ứng dụng. Chép module sang app HOLO khác: sửa file này,
// tours/index.ts (nội dung) và facts.ts (dữ kiện checklist). Các file còn lại giữ nguyên.
import { useApp } from '../lib/store.ts';
import { api } from '../lib/api.ts';
import { getLang } from '../lib/i18n.ts';
import quickGuide from '../../../../docs/HUONG-DAN-NHANH.txt?raw';
import type { Viewer } from './types.ts';

declare const __APP_VERSION__: string;

/** Mã ứng dụng: tách trạng thái nếu nhiều app HOLO chạy chung một địa chỉ. */
export const APP_ID = 'sport';
/** Tên hiển thị. */
export const APP_NAME = 'HOLO Sport';
/** Số phiên bản (package.json gốc, vite.config.ts định nghĩa __APP_VERSION__). */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';

/** Tắt hẳn hướng dẫn khi build: VITE_HOLO_ONBOARDING=off pnpm build */
export const BUILD_DISABLED: boolean = (() => {
  try {
    const v = String((import.meta as any).env?.VITE_HOLO_ONBOARDING ?? '').toLowerCase();
    return v === 'off' || v === '0' || v === 'false';
  } catch {
    return false;
  }
})();

/** Ngôn ngữ giao diện hiện tại ('vi' | 'en'). */
export const currentLang = (): string => getLang();

/** Tài khoản đang đăng nhập: id + cơ sở + vai trò + quyền. null = chưa đăng nhập.
 * HOLO Sport chỉ có một cơ sở trên mỗi máy chủ, nên mã cơ sở cố định. */
export function useAccount(): { userId: string; storeId: string; viewer: Viewer } | null {
  const me = useApp((s) => s.me);
  if (!me) return null;
  return { userId: me.id, storeId: 'main', viewer: { role: me.role, permissions: me.permissions } };
}

/** Gọi API đọc có sẵn của app (GET, kèm cookie phiên). */
export const apiGet = <T,>(path: string): Promise<T> => api.get<T>(path);

/** Đường dẫn các màn không hiện gì của module (đăng nhập/thiết lập không nằm trong Provider nên không cần liệt kê). */
export const isQuietRoute = (path: string): boolean => path.startsWith('/print/');

/** Màn có nút ❓ đặt sẵn trong giao diện (không dùng nút nổi ở góc). */
export const INLINE_HELP_ROUTES: string[] = [];

/** Đường dẫn trang Hướng dẫn (đăng ký route trong App.tsx). */
export const GUIDE_ROUTE = '/guide';

/** Hướng dẫn nhanh dạng chữ (docs/HUONG-DAN-NHANH.txt). App không có file này thì đặt null. */
export const QUICK_GUIDE_TEXT: string | null = quickGuide || null;
