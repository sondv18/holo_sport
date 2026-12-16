// SPDX-License-Identifier: GPL-3.0-or-later
import { create } from 'zustand';
import { DEFAULT_LANG, isLang, type Lang, type MeDto, type Permission } from '@sport/shared';

interface Toast {
  id: number;
  kind: 'ok' | 'error' | 'info';
  text: string;
}

interface AppState {
  mode: 'desktop' | 'server';
  setMode: (m: 'desktop' | 'server') => void;
  version: string;
  setVersion: (v: string) => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Bố cục menu trên máy tính: cột dọc bên trái (mặc định) hoặc thanh ngang trên cùng. Đổi qua setNavLayout() (lib/theme.ts). */
  navLayout: 'vertical' | 'horizontal';
  setNavLayout: (v: 'vertical' | 'horizontal') => void;
  /** Còn kết nối máy chủ không (SSE). Mất kết nối: đồng hồ vẫn chạy theo mốc đã đồng bộ. */
  online: boolean;
  setOnline: (v: boolean) => void;
  me: MeDto | null;
  setMe: (m: MeDto | null) => void;
  /** Người đang đăng nhập có quyền p không (máy chủ vẫn kiểm lại). */
  can: (p: Permission) => boolean;
  toasts: Toast[];
  toast: (text: string, kind?: Toast['kind']) => void;
  dismiss: (id: number) => void;
}

let seq = 0;
export const useApp = create<AppState>((set, get) => ({
  mode: 'desktop',
  setMode: (mode) => set({ mode }),
  version: '',
  setVersion: (version) => set({ version }),
  lang: (() => {
    try {
      const v = localStorage.getItem('sp.lang');
      return isLang(v) ? v : DEFAULT_LANG;
    } catch {
      return DEFAULT_LANG;
    }
  })(),
  setLang: (lang) => set({ lang }),
  navLayout: (() => {
    try {
      return localStorage.getItem('sp.nav') === 'horizontal' ? 'horizontal' : 'vertical';
    } catch {
      return 'vertical';
    }
  })(),
  setNavLayout: (navLayout) => set({ navLayout }),
  online: true,
  setOnline: (online) => set({ online }),
  me: null,
  setMe: (me) => set({ me }),
  can: (p) => !!get().me?.permissions.includes(p),
  toasts: [],
  toast: (text, kind = 'ok') => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    setTimeout(() => get().dismiss(id), kind === 'error' ? 6000 : 3000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (text: string, kind?: Toast['kind']) => useApp.getState().toast(text, kind);
