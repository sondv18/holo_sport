// SPDX-License-Identifier: GPL-3.0-or-later
import { useApp } from '../lib/store.ts';
import { cx } from './ui.tsx';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-96 max-w-[90vw] flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          onClick={() => dismiss(t.id)}
          className={cx(
            'pointer-events-auto cursor-pointer rounded-lg px-4 py-3 text-sm font-medium shadow-lg',
            t.kind === 'error' ? 'bg-red-600 text-white' : t.kind === 'info' ? 'bg-slate-800 text-white' : 'bg-emerald-600 text-white',
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
