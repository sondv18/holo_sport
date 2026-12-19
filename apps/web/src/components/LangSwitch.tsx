// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useId, useRef, useState } from 'react';
import { LANGS, type Lang } from '@sport/shared';
import { Check, ChevronDown } from 'lucide-react';
import { setLang } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { cx } from './ui.tsx';

/** Cờ vẽ bằng SVG (biểu tượng cờ emoji không hiện trên Windows). */
export function Flag({ lang, className }: { lang: Lang; className?: string }) {
  const id = 'flag' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const box = cx('inline-block h-[14px] w-[21px] shrink-0 overflow-hidden rounded-[2px] ring-1 ring-black/10', className);
  if (lang === 'vi') {
    return (
      <svg viewBox="0 0 30 20" className={box} aria-hidden="true">
        <rect width="30" height="20" fill="#DA251D" />
        <polygon fill="#FFFF00" points="15,4 16.43,8.03 20.71,8.15 17.31,10.75 18.53,14.85 15,12.43 11.47,14.85 12.69,10.75 9.29,8.15 13.57,8.03" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" className={box} aria-hidden="true">
      <clipPath id={`${id}t`}>
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" clipPath={`url(#${id}t)`} stroke="#C8102E" strokeWidth="4" />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}

/** Chọn ngôn ngữ giao diện (mặc định Tiếng Việt): nút cờ + mã, bấm mở danh sách. dark = đặt trên nền menu đậm; up = mở danh sách lên trên (chân cột menu). */
export function LangSwitch({ dark, up, className }: { dark?: boolean; up?: boolean; className?: string }) {
  const lang = useApp((s) => s.lang);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={ref} data-tour="lang-switch" className={cx('relative shrink-0', className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language / Ngôn ngữ"
        title="Language / Ngôn ngữ"
        className={cx('flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold', dark ? 'text-white/90 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100')}
      >
        <Flag lang={lang} />
        {lang.toUpperCase()}
        <ChevronDown size={14} className={dark ? 'text-white/60' : 'text-slate-400'} />
      </button>
      {open && (
        <ul role="listbox" className={cx('absolute z-50 w-44', up ? 'bottom-full left-0 mb-1' : 'right-0 top-full mt-1', ' overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-sm text-slate-800 shadow-lg')}>
          {LANGS.map((l) => (
            <li key={l.code}>
              <button
                type="button"
                role="option"
                aria-selected={lang === l.code}
                onClick={() => {
                  setOpen(false);
                  if (l.code !== lang) setLang(l.code);
                }}
                className={cx('flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-100', lang === l.code && 'font-semibold')}
              >
                <Flag lang={l.code} />
                <span className="flex-1">{l.label}</span>
                {lang === l.code && <Check size={14} className="text-brand-600" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
