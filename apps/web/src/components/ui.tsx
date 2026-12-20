// SPDX-License-Identifier: GPL-3.0-or-later
// Bộ thành phần giao diện tự viết, chỉ dùng Tailwind.
import { forwardRef, useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { X } from 'lucide-react';
import { t } from '../lib/i18n.ts';
import { HOUR_OPTIONS, joinHHMM, minuteOptions, splitHHMM } from '../lib/time24.ts';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/50',
  secondary: 'bg-slate-200 text-slate-800 hover:bg-slate-300 disabled:opacity-50',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/50',
  ghost: 'text-slate-700 hover:bg-slate-200/70 disabled:opacity-50',
  outline: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'xs' | 'sm' | 'md'; loading?: boolean }>(
  function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...rest }, ref) {
    const s = size === 'xs' ? 'h-7 px-2 text-xs' : size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-sm';
    return (
      <button
        ref={ref}
        type="button"
        disabled={disabled || loading}
        className={cx(
          'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed',
          VARIANTS[variant],
          s,
          className,
        )}
        {...rest}
      >
        {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
        {children}
      </button>
    );
  },
);

/** Ô nhập rộng hết khung, trừ khi className tự đặt độ rộng (w-…): tránh w-full đè w-40 theo thứ tự CSS. */
const widthOf = (className?: string) => (className && /(^|\s)w-/.test(className) ? '' : 'w-full');
const FIELD = 'rounded-md border border-slate-300 bg-white text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 disabled:bg-slate-100';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx('h-10 px-3', widthOf(className), FIELD, className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx('px-3 py-2 leading-relaxed', widthOf(className), FIELD, className)} {...rest} />;
});

/** Ô chọn giờ 24h (giờ + phút), giá trị "HH:MM". Không dùng <input type="time"> vì trình duyệt tiếng Việt hiện kiểu 12 giờ (SA / CH). */
export function TimeInput({ value, onChange, step = 15, disabled, className }: { value: string; onChange: (v: string) => void; step?: number; disabled?: boolean; className?: string }) {
  const { h, m } = splitHHMM(value);
  const sel = cx('h-10 min-w-0 flex-1 px-2 tabular-nums', FIELD);
  return (
    <div className={cx('flex items-center gap-1', /(^|\s)w-/.test(className ?? '') ? '' : 'w-full', className)}>
      <select aria-label={t('Giờ')} className={sel} disabled={disabled} value={HOUR_OPTIONS[h]} onChange={(e) => onChange(joinHHMM(Number(e.target.value), m))}>
        {HOUR_OPTIONS.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <span className="text-slate-500">:</span>
      <select aria-label={t('Phút')} className={sel} disabled={disabled} value={String(m).padStart(2, '0')} onChange={(e) => onChange(joinHHMM(h, Number(e.target.value)))}>
        {minuteOptions(step, m).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Ngày + giờ 24h, giá trị chuỗi "YYYY-MM-DDTHH:MM" như datetime-local (thay <input type="datetime-local"> hiện SA / CH). */
export function LocalDateTimeInput({ value, onChange, step = 1 }: { value: string; onChange: (v: string) => void; step?: number }) {
  const [day = '', time = '00:00'] = (value ?? '').split('T');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="date" className="w-44" value={day} onChange={(e) => e.target.value && onChange(`${e.target.value}T${time}`)} />
      <TimeInput className="w-36" value={time} step={step} onChange={(v) => day && onChange(`${day}T${v}`)} />
    </div>
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx('h-10 px-2', widthOf(className), FIELD, className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, children, hint, className }: { label: ReactNode; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

/** tour: tên data-tour cho module Hướng dẫn (apps/web/src/onboarding). */
export function Card({ children, className, title, actions, tour }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; tour?: string }) {
  return (
    <section data-tour={tour} className={cx('rounded-xl border border-slate-200 bg-white shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, back, tour }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: ReactNode; tour?: string }) {
  return (
    <div data-tour={tour} className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && <div className="mb-1 text-sm">{back}</div>}
        <h1 className="truncate text-2xl font-bold text-slate-900">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-slate-500">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean | 'xl' | 'full' }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cx('w-full rounded-xl bg-white shadow-xl', wide === 'full' ? 'max-w-[1440px]' : wide === 'xl' ? 'max-w-6xl' : wide ? 'max-w-4xl' : 'max-w-lg')} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <button className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={onClose} aria-label={t('Đóng')}>
            <X size={18} />
          </button>
        </div>
        <div className={cx('overflow-y-auto px-5 py-4', wide === 'full' ? 'max-h-[calc(100vh-10rem)]' : 'max-h-[75vh]')}>{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <div className="flex h-full min-h-40 items-center justify-center gap-2 text-slate-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
      {label ?? t('Đang tải…')}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      {icon && <div className="mb-3 text-slate-400">{icon}</div>}
      <div className="font-semibold text-slate-700">{title}</div>
      {children && <div className="mt-2 max-w-md text-sm text-slate-500">{children}</div>}
    </div>
  );
}

const BADGE: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-700',
  blue: 'bg-blue-100 text-blue-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
  emerald: 'bg-emerald-100 text-emerald-800',
  violet: 'bg-violet-100 text-violet-800',
  teal: 'bg-teal-100 text-teal-800',
  brand: 'bg-brand-100 text-brand-800',
};

export function Badge({ color = 'slate', children, className }: { color?: string; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold', BADGE[color] ?? BADGE.slate, className)}>{children}</span>;
}


export function Tabs<T extends string>({ value, onChange, items, tour }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[]; tour?: string }) {
  return (
    <div data-tour={tour} className="mb-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] border-slate-200">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => onChange(it.id)}
          className={cx(
            '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold',
            value === it.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Thanh chọn 0..5 (0 = không đặt). */
export function Scale({ value, onChange, labels, disabled }: { value: number; onChange: (v: number) => void; labels: readonly string[]; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          onClick={() => onChange(value === n ? 0 : n)}
          className={cx(
            'rounded-md border px-2 py-1 text-xs font-medium',
            value === n ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-brand-400',
          )}
        >
          {t(labels[n] ?? String(n))}
        </button>
      ))}
    </div>
  );
}

/** Công tắc bật/tắt (dạng trượt). */
export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cx(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-brand-600' : 'bg-slate-300',
      )}
    >
      <span className={cx('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5.5' : 'translate-x-0.5')} />
    </button>
  );
}
