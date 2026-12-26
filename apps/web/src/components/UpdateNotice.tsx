// SPDX-License-Identifier: GPL-3.0-or-later
// Dải báo có phiên bản mới, chỉ hiện với chủ. Ẩn được cho từng phiên bản.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { UpdateButton, type UpdateCheck } from './UpdateButton.tsx';

const KEY = 'holo_update_hidden';
const readHidden = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function UpdateNotice() {
  const owner = useApp((s) => s.me?.role === 'owner');
  const [hidden, setHidden] = useState(readHidden);
  const q = useQuery({
    queryKey: ['update-check'],
    queryFn: () => api.get<UpdateCheck>('/system/update-check'),
    enabled: owner,
    staleTime: 6 * 3600_000,
    retry: false,
  });
  const u = q.data;
  if (!owner || !u?.newer || !u.latest || u.latest === hidden) return null;
  const hide = () => {
    try {
      localStorage.setItem(KEY, u.latest!);
    } catch {
      /* trình duyệt chặn lưu: chỉ ẩn tới khi tải lại trang */
    }
    setHidden(u.latest!);
  };
  return (
    <div role="status" className="mb-4 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 print:hidden">
      <span className="min-w-0 flex-1">
        {t('Có phiên bản mới {v}.', { v: u.latest })}{' '}
        <a href={u.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
          {t('Xem và tải về')}
        </a>
        <UpdateButton info={u} />
      </span>
      <button type="button" onClick={hide} className="rounded p-1 hover:bg-amber-100" aria-label={t('Ẩn thông báo phiên bản này')} title={t('Ẩn thông báo phiên bản này')}>
        <X size={16} />
      </button>
    </div>
  );
}
