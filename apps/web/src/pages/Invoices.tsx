// SPDX-License-Identifier: GPL-3.0-or-later
// Hóa đơn: tìm theo mã / sân / hội viên, lọc ngày và loại; xem chi tiết; lập chứng từ điều chỉnh (BR-K03).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fmtDuration, PAY_METHOD_LABELS, PAY_METHODS, type InvoiceDto, type InvoiceRowDto, type PayMethod } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { useStableKey } from '../lib/live.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd, todayIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select } from '../components/ui.tsx';
import { InvoiceView } from './Payment.tsx';

export default function Invoices() {
  const can = useApp((s) => s.can);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const [kind, setKind] = useState('');
  const list = useQuery({ queryKey: ['invoices', q, from, to, kind], queryFn: () => api.get<InvoiceRowDto[]>(`/invoices?q=${encodeURIComponent(q)}&from=${from}&to=${to}&kind=${kind}`) });
  const [open, setOpen] = useState<string | null>(null);
  const [adjust, setAdjust] = useState<InvoiceRowDto | null>(null);
  const total = (list.data ?? []).reduce((n, r) => n + r.total, 0);
  return (
    <div>
      <PageHeader title={t('Hóa đơn')} subtitle={list.data ? t('{n} chứng từ · tổng {v}', { n: list.data.length, v: fmtVnd(total) }) : undefined} />
      <Card tour="invoices-list">
        <div data-tour="invoices-filter" className="mb-3 flex flex-wrap gap-2">
          <Input placeholder={t('Mã, sân, khách, điện thoại…')} value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          <Select value={kind} onChange={(e) => setKind(e.target.value)} className="w-40">
            <option value="">{t('Tất cả')}</option>
            <option value="sale">{t('Bán')}</option>
            <option value="adjust">{t('Điều chỉnh')}</option>
            <option value="forfeit">{t('Phí hủy sân')}</option>
          </Select>
        </div>
        {!list.data ? <Loading /> : list.data.length === 0 ? <Empty title={t('Không có hóa đơn')} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr><th className="py-2">{t('Mã')}</th><th>{t('Thời điểm')}</th><th>{t('Sân')}</th><th>{t('Hội viên')}</th><th className="text-right">{t('Giờ chơi')}</th><th className="text-right">{t('Tiền giờ')}</th><th className="text-right">{t('Tiền đồ')}</th><th className="text-right">{t('Giảm')}</th><th className="text-right">{t('Tổng')}</th><th>{t('Thu ngân')}</th><th /></tr></thead>
              <tbody>
                {list.data.map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="py-2 font-medium">{r.code} {r.kind === 'adjust' && <Badge color="amber">{t('ĐC')} {r.refCode}</Badge>}{r.kind === 'forfeit' && <Badge color="red">{t('Phí hủy')}</Badge>}</td>
                    <td>{fmtDateTime(r.createdAt)}</td>
                    <td>{r.tableName}</td>
                    <td>{r.memberName}</td>
                    <td className="text-right tabular-nums">{r.playMs ? fmtDuration(r.playMs, false) : ''}</td>
                    <td className="text-right tabular-nums">{fmtVnd(r.timeAmount)}</td>
                    <td className="text-right tabular-nums">{fmtVnd(r.itemsAmount)}</td>
                    <td className="text-right tabular-nums">{r.discount ? fmtVnd(r.discount) : ''}</td>
                    <td className="text-right font-semibold tabular-nums">{fmtVnd(r.total)}</td>
                    <td>{r.cashierName}</td>
                    <td className="whitespace-nowrap text-right">
                      <Button size="xs" variant="ghost" onClick={() => setOpen(r.id)}>{t('Xem')}</Button>
                      {r.kind === 'sale' && can('invoice.adjust') && <Button size="xs" variant="outline" onClick={() => setAdjust(r)}>{t('Điều chỉnh')}</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {open && <Detail id={open} onClose={() => setOpen(null)} />}
      {adjust && <AdjustModal row={adjust} onClose={() => setAdjust(null)} />}
    </div>
  );
}

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['invoice', id], queryFn: () => api.get<InvoiceDto>(`/invoices/${id}`) });
  return (
    <Modal open onClose={onClose} title={t('Chi tiết hóa đơn')}>
      {!q.data ? <Loading /> : <InvoiceView inv={q.data} />}
    </Modal>
  );
}

function AdjustModal({ row, onClose }: { row: InvoiceRowDto; onClose: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [reason, setReason] = useState('');
  const [key, resetKey] = useStableKey();
  const m = useMutation({
    mutationFn: () => api.post(`/invoices/${row.id}/adjust`, { clientKey: key(), amount, method, reason }),
    onSuccess: () => {
      resetKey();
      void qc.invalidateQueries({ queryKey: ['invoices'] });
      toast(t('Đã lập chứng từ điều chỉnh'));
      onClose();
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Modal open onClose={onClose} title={t('Điều chỉnh hóa đơn {code}', { code: row.code })}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Hủy')}</Button><Button onClick={() => m.mutate()} loading={m.isPending} disabled={!amount || reason.trim().length < 3}>{t('Lập chứng từ')}</Button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">{t('Hóa đơn đã chốt không sửa được. Lập chứng từ điều chỉnh liên kết: số âm là hoàn tiền cho khách, số dương là thu thêm.')}</p>
        <Field label={t('Số tiền điều chỉnh (đồng)')}><Input type="number" value={amount} onChange={(e) => setAmount(Math.trunc(Number(e.target.value)))} /></Field>
        <Field label={t('Hình thức')}><Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{PAY_METHODS.map((x) => <option key={x} value={x}>{t(PAY_METHOD_LABELS[x])}</option>)}</Select></Field>
        <Field label={t('Lý do (bắt buộc)')}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
