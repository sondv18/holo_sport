// SPDX-License-Identifier: GPL-3.0-or-later
// Giao diện: màu chủ đạo, màu nền menu, menu ngang/dọc. Lưu riêng trên từng máy (localStorage), áp dụng ngay
// bằng biến CSS (xem index.css: --accent-raw-* cho màu brand-*, --menu-* cho nền menu).
import { useApp } from './store.ts';

export type AccentKey = 'indigo' | 'blue' | 'teal' | 'violet' | 'rose' | 'orange' | 'green' | 'slate';

type Shades = Record<'50' | '100' | '200' | '500' | '600' | '700' | '800' | '900', string>;

/** Các bảng màu (sắc độ theo Tailwind). label = câu tiếng Việt gốc, dịch bằng t() khi hiển thị. */
export const ACCENTS: { key: AccentKey; label: string; shades: Shades }[] = [
  { key: 'indigo', label: 'Chàm', shades: { 50: '#eef2ff', 100: '#e0e7ff', 200: '#c7d2fe', 500: '#6366f1', 600: '#4f46e5', 700: '#4338ca', 800: '#3730a3', 900: '#312e81' } },
  { key: 'blue', label: 'Xanh dương', shades: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a' } },
  { key: 'teal', label: 'Xanh ngọc', shades: { 50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e', 800: '#115e59', 900: '#134e4a' } },
  { key: 'violet', label: 'Tím', shades: { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95' } },
  { key: 'rose', label: 'Hồng', shades: { 50: '#fff1f2', 100: '#ffe4e6', 200: '#fecdd3', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c', 800: '#9f1239', 900: '#881337' } },
  { key: 'orange', label: 'Cam', shades: { 50: '#fff7ed', 100: '#ffedd5', 200: '#fed7aa', 500: '#f97316', 600: '#ea580c', 700: '#c2410c', 800: '#9a3412', 900: '#7c2d12' } },
  { key: 'green', label: 'Xanh lá', shades: { 50: '#f0fdf4', 100: '#dcfce7', 200: '#bbf7d0', 500: '#22c55e', 600: '#16a34a', 700: '#15803d', 800: '#166534', 900: '#14532d' } },
  { key: 'slate', label: 'Xám than', shades: { 50: '#f8fafc', 100: '#f1f5f9', 200: '#e2e8f0', 500: '#64748b', 600: '#475569', 700: '#334155', 800: '#1e293b', 900: '#0f172a' } },
];
export const DEFAULT_ACCENT: AccentKey = 'indigo';

/** Màu nền menu (luôn đậm để chữ trắng dễ đọc). 'accent' = theo màu chủ đạo. Thứ tự sắc độ: 950 / 900 / 800 / 700. */
export type MenuKey = 'accent' | 'dark' | 'navy' | 'purple' | 'forest' | 'coffee' | 'wine';
type MenuShades = [string, string, string, string];
export const MENU_COLORS: { key: MenuKey; label: string; shades?: MenuShades }[] = [
  { key: 'accent', label: 'Theo màu chủ đạo' },
  { key: 'dark', label: 'Than đen', shades: ['#020617', '#0f172a', '#1e293b', '#334155'] },
  { key: 'navy', label: 'Xanh đêm', shades: ['#0b1438', '#172554', '#1e3a8a', '#1e40af'] },
  { key: 'purple', label: 'Tím than', shades: ['#1a0838', '#2e1065', '#4c1d95', '#5b21b6'] },
  { key: 'forest', label: 'Xanh rêu', shades: ['#021a0c', '#052e16', '#14532d', '#166534'] },
  { key: 'coffee', label: 'Nâu cà phê', shades: ['#1a100a', '#2b1b12', '#4a2f1f', '#6b4630'] },
  { key: 'wine', label: 'Đỏ đô', shades: ['#2a0606', '#450a0a', '#7f1d1d', '#991b1b'] },
];
export const DEFAULT_MENU: MenuKey = 'accent';

export type NavLayout = 'vertical' | 'horizontal';
export type ThemeMode = 'light' | 'dark';

const K_ACCENT = 'sp.accent';
const K_MENU = 'sp.menu';
const K_NAV = 'sp.nav';
const K_MODE = 'sp.mode';

function darken(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.round(((n >> s) & 255) * f);
  return `#${((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1)}`;
}

/** Bốn sắc độ của màu menu đang chọn (với 'accent' lấy theo màu chủ đạo). */
export function menuShades(menu: MenuKey, accent: AccentKey): MenuShades {
  if (menu === 'accent') {
    const a = (ACCENTS.find((x) => x.key === accent) ?? ACCENTS[0]!).shades;
    return [darken(a[900], 0.6), a[900], a[800], a[700]];
  }
  return (MENU_COLORS.find((m) => m.key === menu) ?? MENU_COLORS[0]!).shades!;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* bỏ qua */
  }
}

export const getAccent = (): AccentKey => {
  const v = read(K_ACCENT);
  return ACCENTS.some((a) => a.key === v) ? (v as AccentKey) : DEFAULT_ACCENT;
};
export const getMenu = (): MenuKey => {
  const v = read(K_MENU);
  return MENU_COLORS.some((m) => m.key === v) ? (v as MenuKey) : DEFAULT_MENU;
};
export const getMode = (): ThemeMode => (read(K_MODE) === 'dark' ? 'dark' : 'light');
export const getNavLayout = (): NavLayout => (read(K_NAV) === 'horizontal' ? 'horizontal' : 'vertical');

/** Áp dụng giao diện đã lưu (gọi một lần trước khi vẽ ứng dụng để không bị nháy màu). */
export function applyTheme(accent: AccentKey = getAccent(), menu: MenuKey = getMenu()): void {
  const root = document.documentElement;
  const mode = getMode();
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  const a = ACCENTS.find((x) => x.key === accent) ?? ACCENTS[0]!;
  for (const [k, v] of Object.entries(a.shades)) root.style.setProperty(`--accent-raw-${k}`, v);
  const ms = menuShades(menu, accent);
  ['950', '900', '800', '700'].forEach((k, i) => root.style.setProperty(`--menu-${k}`, ms[i]!));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#0b1120' : ms[1]);
}

/** Chế độ sáng / tối */
export function setMode(mode: ThemeMode): void {
  write(K_MODE, mode);
  applyTheme();
}

export function setAccent(accent: AccentKey): void {
  write(K_ACCENT, accent);
  applyTheme(accent, getMenu());
}

export function setMenu(menu: MenuKey): void {
  write(K_MENU, menu);
  applyTheme(getAccent(), menu);
}

/** Đổi bố cục menu (chỉ có tác dụng trên màn hình rộng; điện thoại luôn dùng menu trượt). */
export function setNavLayout(v: NavLayout): void {
  write(K_NAV, v);
  useApp.getState().setNavLayout(v);
}
