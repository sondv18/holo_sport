// SPDX-License-Identifier: GPL-3.0-or-later
import { useState, type ReactNode } from 'react';
import { Check, Moon, PanelLeft, PanelTop, Sun } from 'lucide-react';
import { LANGS } from '@sport/shared';
import { setLang, t } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { ACCENTS, MENU_COLORS, getAccent, getMenu, getMode, menuShades, setAccent, setMenu, setMode, setNavLayout, type AccentKey, type MenuKey, type NavLayout, type ThemeMode } from '../lib/theme.ts';
import { Card, cx } from './ui.tsx';
import { Flag } from './LangSwitch.tsx';

/** Ô lựa chọn dạng thẻ có dấu tích. */
function Choice({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      title={title}
      className={cx(
        'flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm',
        on ? 'border-brand-600 bg-brand-50 font-semibold text-brand-800 ring-1 ring-brand-600' : 'border-slate-200 text-slate-700 hover:bg-slate-50',
      )}
    >
      {children}
    </button>
  );
}

/** Cài đặt > Giao diện: ngôn ngữ, sáng/tối, menu ngang/dọc, màu chủ đạo, màu nền menu. Áp dụng ngay, lưu riêng trên máy này. */
export function Appearance() {
  const lang = useApp((s) => s.lang);
  const navLayout = useApp((s) => s.navLayout);
  const [accent, setA] = useState<AccentKey>(getAccent);
  const [menu, setMn] = useState<MenuKey>(getMenu);
  const [mode, setMd] = useState<ThemeMode>(getMode);
  const modes: { key: ThemeMode; label: string; hint: string; icon: ReactNode }[] = [
    { key: 'light', label: t('Sáng'), hint: t('Nền trắng'), icon: <Sun size={20} /> },
    { key: 'dark', label: t('Tối'), hint: t('Nền tối, dịu mắt khi làm buổi tối. Bản in vẫn nền trắng.'), icon: <Moon size={20} /> },
  ];
  const layouts: { key: NavLayout; label: string; hint: string; icon: ReactNode }[] = [
    { key: 'vertical', label: t('Menu dọc'), hint: t('Cột menu bên trái'), icon: <PanelLeft size={20} /> },
    { key: 'horizontal', label: t('Giao diện ngang'), hint: t('Menu nằm ngang trên cùng, rộng chỗ hơn cho bảng và danh sách'), icon: <PanelTop size={20} /> },
  ];

  return (
    <div data-tour="settings-appearance" className="space-y-4">
      <Card title={t('Ngôn ngữ')}>
        <div className="grid max-w-md grid-cols-2 gap-2">
          {LANGS.map((l) => (
            <Choice key={l.code} on={lang === l.code} onClick={() => setLang(l.code)}>
              <Flag lang={l.code} />
              <span className="flex-1">{l.label}</span>
              {lang === l.code && <Check size={16} className="text-brand-600" />}
            </Choice>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">{t('Chỉ đổi ngôn ngữ của menu, nút bấm, thông báo; không đổi tên dịch vụ, tên khách đã nhập.')}</p>
      </Card>

      <Card title={t('Giao diện')}>
        <div className="space-y-6">
          <div>
            <div className="mb-2 text-sm font-medium">{t('Chế độ màu')}</div>
            <div className="grid max-w-2xl gap-2 sm:grid-cols-2">
              {modes.map((m) => (
                <Choice
                  key={m.key}
                  on={mode === m.key}
                  onClick={() => {
                    setMode(m.key);
                    setMd(m.key);
                  }}
                >
                  <span className={cx('shrink-0', mode === m.key ? 'text-brand-600' : 'text-slate-400')}>{m.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block">{m.label}</span>
                    <span className="block text-xs font-normal text-slate-500">{m.hint}</span>
                  </span>
                  {mode === m.key && <Check size={16} className="text-brand-600" />}
                </Choice>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-sm font-medium">{t('Bố cục menu')}</div>
            <div className="grid max-w-2xl gap-2 sm:grid-cols-2">
              {layouts.map((l) => (
                <Choice key={l.key} on={navLayout === l.key} onClick={() => setNavLayout(l.key)}>
                  <span className={cx('shrink-0', navLayout === l.key ? 'text-brand-600' : 'text-slate-400')}>{l.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block">{l.label}</span>
                    <span className="block text-xs font-normal text-slate-500">{l.hint}</span>
                  </span>
                  {navLayout === l.key && <Check size={16} className="text-brand-600" />}
                </Choice>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">{t('Trên điện thoại luôn dùng menu trượt.')}</p>
          </div>

          <div>
            <div className="mb-2 text-sm font-medium">{t('Màu chủ đạo')}</div>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {ACCENTS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => {
                    setAccent(a.key);
                    setA(a.key);
                  }}
                  aria-pressed={accent === a.key}
                  title={t(a.label)}
                  className={cx('flex flex-col items-center gap-1 rounded-lg p-1.5 text-[11px] text-slate-600 hover:bg-slate-50', accent === a.key && 'font-semibold text-slate-900')}
                >
                  <span
                    className={cx('flex h-9 w-9 items-center justify-center rounded-full ring-offset-2 ring-offset-white dark-ring-offset', accent === a.key && 'ring-2 ring-slate-400')}
                    style={{ backgroundColor: a.shades[600] }}
                  >
                    {accent === a.key && <Check size={18} color="#fff" />}
                  </span>
                  <span className="truncate">{t(a.label)}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-sm font-medium">{t('Màu nền menu')}</div>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {MENU_COLORS.map((m) => {
                const [, c900, c800] = menuShades(m.key, accent);
                const on = menu === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setMenu(m.key);
                      setMn(m.key);
                    }}
                    aria-pressed={on}
                    title={t(m.label)}
                    className={cx('flex flex-col items-center gap-1 rounded-lg p-1.5 text-[11px] leading-tight text-slate-600 hover:bg-slate-50', on && 'font-semibold text-slate-900')}
                  >
                    {/* Mẫu thu nhỏ một thanh menu: nền + một mục đang chọn */}
                    <span
                      className={cx('relative flex h-9 w-12 flex-col justify-center gap-1 rounded-md px-1.5 ring-offset-2 ring-offset-white', on ? 'ring-2 ring-slate-400' : 'ring-1 ring-black/10')}
                      style={{ backgroundColor: c900 }}
                    >
                      <span className="h-1.5 w-full rounded-sm bg-white/30" />
                      <span className="h-1.5 w-3/4 rounded-sm" style={{ backgroundColor: c800 }} />
                      {on && <Check size={16} color="#fff" className="absolute inset-0 m-auto drop-shadow" />}
                    </span>
                    <span className="text-center">{t(m.label)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-slate-500">{t('Áp dụng ngay và lưu riêng trên máy này; mỗi máy, mỗi người có thể chọn khác nhau.')}</p>
        </div>
      </Card>
    </div>
  );
}
