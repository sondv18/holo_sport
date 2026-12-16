// SPDX-License-Identifier: GPL-3.0-or-later
// Nhật ký thao tác: ai làm gì, lúc nào, giá trị cũ / mới, lý do. Lọc theo loại thao tác, ngày, từ khóa.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AuditRowDto } from '@sport/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, todayIso } from '../lib/format.ts';
import { Card, Empty, Input, Loading, PageHeader, Select } from '../components/ui.tsx';

const ACTIONS: { id: string; label: string }[] = [
  { id: '', label: 'Tất cả' },
  { id: 'time.', label: 'Đồng hồ (tạm dừng, dừng, chỉnh giờ)' },
  { id: 'time.adjust', label: 'Chỉnh giờ' },
  { id: 'session.', label: 'Phiên chơi (mở, đổi sân)' },
  { id: 'order.', label: 'Gọi đồ / hủy món' },
  { id: 'invoice.', label: 'Thanh toán / điều chỉnh' },
  { id: 'deposit.', label: 'Cọc' },
  { id: 'shift.', label: 'Ca thu ngân' },
  { id: 'rate.', label: 'Bảng giá' },
  { id: 'user.', label: 'Tài khoản' },
];

export default function Audit() {
  const [action, setAction] = useState('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const list = useQuery({ queryKey: ['audit', action, q, from, to], queryFn: () => api.get<AuditRowDto[]>(`/audit?action=${encodeURIComponent(action)}&q=${encodeURIComponent(q)}&from=${from}&to=${to}`) });
  return (
    <div>
      <PageHeader title={t('Nhật ký thao tác')} />
      <Card>
        <div className="mb-3 flex flex-wrap gap-2">
          <Select value={action} onChange={(e) => setAction(e.target.value)} className="w-64">
            {ACTIONS.map((a) => <option key={a.id} value={a.id}>{t(a.label)}</option>)}
          </Select>
          <Input placeholder={t('Từ khóa, người làm…')} value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </div>
        {!list.data ? <Loading /> : list.data.length === 0 ? <Empty title={t('Không có thao tác')} /> : (
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500"><tr><th className="py-2">{t('Thời điểm')}</th><th>{t('Người làm')}</th><th>{t('Thao tác')}</th><th>{t('Chi tiết')}</th></tr></thead>
            <tbody>
              {list.data.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="whitespace-nowrap py-2">{fmtDateTime(r.createdAt)}</td>
                  <td>{r.userName}</td>
                  <td className="font-mono text-xs">{r.action}</td>
                  <td className="max-w-xl break-all font-mono text-xs text-slate-600">{r.meta ? JSON.stringify(r.meta) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
