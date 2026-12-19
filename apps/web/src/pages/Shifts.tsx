// SPDX-License-Identifier: GPL-3.0-or-later
// Ca thu ngân: mở ca (tiền đầu ca), xem thu theo hình thức, đóng ca đếm tiền mặt → chênh lệch.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PAY_METHOD_LABELS, PAY_METHODS, type ShiftDto } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd, todayIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader } from '../components/ui.tsx';

export default function Shifts() {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const cur = useQuery({ queryKey: ['shift', 'current'], queryFn: () => api.get<{ shift: ShiftDto | null }>('/shifts/current') });
  const list = useQuery({ queryKey: ['shift', 'list', from, to], queryFn: () => api.get<ShiftDto[]>(`/shifts?from=${from}&to=${to}`) });
  const [opening, setOpening] = useState(0);
  const [closing, setClosing] = useState<ShiftDto | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['shift'] });
  const open = useMutation({
    mutationFn: () => api.post('/shifts', { openingCash: opening }),
    onSuccess: () => { refresh(); toast(t('Đã mở ca')); },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const my = cur.data?.shift;
  return (
    <div className="space-y-4">
      <PageHeader title={t('Ca thu ngân')} />
      {can('shift.own') && (
        <Card tour="shifts-mine" title={t('Ca của tôi')}>
          {!cur.data ? <Loading /> : my ? <ShiftBox s={my} onClose={() => setClosing(my)} /> : (
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t('Tiền mặt đầu ca')}><Input type="number" min={0} step={10000} value={opening} onChange={(e) => setOpening(Math.max(0, Number(e.target.value)))} /></Field>
              <Button onClick={() => open.mutate()} loading={open.isPending}>{t('Mở ca')}</Button>
            </div>
          )}
        </Card>
      )}
      <Card tour="shifts-history" title={t('Lịch sử ca')} actions={<><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" /></>}>
        {!list.data ? <Loading /> : list.data.length === 0 ? <Empty title={t('Không có ca')} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500"><tr><th className="py-2">{t('Thu ngân')}</th><th>{t('Mở ca')}</th><th>{t('Đóng ca')}</th>{PAY_METHODS.map((m) => <th key={m} className="text-right">{t(PAY_METHOD_LABELS[m])}</th>)}<th className="text-right">{t('Tiền mặt phải có')}</th><th className="text-right">{t('Đếm được')}</th><th className="text-right">{t('Chênh lệch')}</th><th /></tr></thead>
              <tbody>
                {list.data.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="py-2">{s.userName}</td>
                    <td>{fmtDateTime(s.openedAt)}</td>
                    <td>{s.closedAt ? fmtDateTime(s.closedAt) : <Badge color="emerald">{t('Đang mở')}</Badge>}</td>
                    {PAY_METHODS.map((m) => <td key={m} className="text-right tabular-nums">{fmtVnd(s.byMethod[m])}</td>)}
                    <td className="text-right tabular-nums">{fmtVnd(s.expectedCash)}</td>
                    <td className="text-right tabular-nums">{s.countedCash == null ? '' : fmtVnd(s.countedCash)}</td>
                    <td className={`text-right tabular-nums ${s.diff && s.diff < 0 ? 'text-red-600' : ''}`}>{s.diff == null ? '' : fmtVnd(s.diff)}</td>
                    <td className="text-right">{s.status === 'open' && can('shift.all') && <Button size="xs" variant="outline" onClick={() => setClosing(s)}>{t('Đóng ca')}</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {closing && <CloseModal s={closing} onClose={() => setClosing(null)} onDone={() => { setClosing(null); refresh(); }} />}
    </div>
  );
}

function ShiftBox({ s, onClose }: { s: ShiftDto; onClose: () => void }) {
  return (
    <div className="space-y-2 text-sm">
      <div>{t('Mở lúc')} {fmtDateTime(s.openedAt)} · {t('Tiền đầu ca')} {fmtVnd(s.openingCash)} · {t('{n} hóa đơn', { n: s.invoices })}</div>
      <div className="flex flex-wrap gap-4">
        {PAY_METHODS.map((m) => <span key={m}>{t(PAY_METHOD_LABELS[m])}: <b className="tabular-nums">{fmtVnd(s.byMethod[m])}</b></span>)}
        <span>{t('Cọc đã thu')}: <b className="tabular-nums">{fmtVnd(s.deposits)}</b></span>
      </div>
      <div className="text-base font-semibold">{t('Tiền mặt phải có')}: {fmtVnd(s.expectedCash)}</div>
      <Button variant="outline" onClick={onClose}>{t('Đóng ca & đối soát')}</Button>
    </div>
  );
}

function CloseModal({ s, onClose, onDone }: { s: ShiftDto; onClose: () => void; onDone: () => void }) {
  const [counted, setCounted] = useState(s.expectedCash);
  const [note, setNote] = useState('');
  const m = useMutation({
    mutationFn: () => api.post(`/shifts/${s.id}/close`, { countedCash: counted, note }),
    onSuccess: () => { toast(t('Đã đóng ca')); onDone(); },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const diff = counted - s.expectedCash;
  return (
    <Modal open onClose={onClose} title={t('Đóng ca {name}', { name: s.userName })}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Hủy')}</Button><Button onClick={() => m.mutate()} loading={m.isPending}>{t('Đóng ca')}</Button></>}>
      <div className="space-y-3 text-sm">
        {s.openSessions > 0 && <div className="rounded bg-amber-50 p-2 text-amber-700">{t('Còn {n} sân đang chơi / chưa thanh toán.', { n: s.openSessions })}</div>}
        <div>{t('Tiền mặt phải có')}: <b>{fmtVnd(s.expectedCash)}</b></div>
        <Field label={t('Tiền mặt đếm được')}><Input type="number" min={0} value={counted} onChange={(e) => setCounted(Math.max(0, Number(e.target.value)))} autoFocus /></Field>
        <div className={diff === 0 ? 'text-emerald-600' : 'text-red-600'}>{t('Chênh lệch')}: {fmtVnd(diff)}</div>
        <Field label={t('Ghi chú')}><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
