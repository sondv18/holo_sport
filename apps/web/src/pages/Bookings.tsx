// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách đặt sân: tìm theo mã / khách / SĐT / sân (không dấu), lọc ngày và trạng thái, xuất Excel;
// tab Định kỳ: các lịch đặt hàng tuần, số buổi sắp tới / đã chơi / đã hủy, ngưng lịch từ một ngày.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { addDays, DOW_LABELS, fmtDuration, minToHHMM, type BookingDto, type SeriesDto } from '@sport/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd, todayIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs } from '../components/ui.tsx';
import { BookingModal, VIEW } from './Schedule.tsx';

export default function Bookings() {
  const [tab, setTab] = useState<'list' | 'series'>('list');
  return (
    <div>
      <PageHeader title={t('Đặt sân')} />
      <div className="mb-4">
        <Tabs
          tour="bookings-tabs"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'list', label: t('Danh sách đặt sân') },
            { id: 'series', label: t('Khách định kỳ') },
          ]}
        />
      </div>
      {tab === 'list' ? <List /> : <SeriesList />}
    </div>
  );
}

function List() {
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(addDays(todayIso(), 7));
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const qs = `q=${encodeURIComponent(q)}&from=${from}&to=${to}&status=${status}`;
  const list = useQuery({ queryKey: ['bookings', qs], queryFn: () => api.get<BookingDto[]>(`/bookings?${qs}`) });
  const exp = useMutation({ mutationFn: () => download(`/bookings/export?${qs}`, `lich-dat-san_${from}_${to}.xlsx`), onError: (e) => toast(errMsg(e), 'error') });
  return (
    <Card tour="bookings-list">
      <div className="mb-3 flex flex-wrap gap-2">
        <Input placeholder={t('Mã, khách, điện thoại, sân…')} value={q} onChange={(e) => setQ(e.target.value)} className="w-60" />
        <div className="w-40"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="w-40"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
          <option value="">{t('Tất cả trạng thái')}</option>
          {(Object.keys(VIEW) as (keyof typeof VIEW)[]).map((k) => (
            <option key={k} value={k}>
              {t(VIEW[k].label)}
            </option>
          ))}
        </Select>
        <Button variant="outline" onClick={() => exp.mutate()} loading={exp.isPending} className="ml-auto">
          <Download size={16} /> {t('Xuất Excel')}
        </Button>
      </div>
      {!list.data ? (
        <Loading />
      ) : list.data.length === 0 ? (
        <Empty title={t('Không có lượt đặt')} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-2">{t('Mã')}</th>
                <th>{t('Sân')}</th>
                <th>{t('Bắt đầu')}</th>
                <th>{t('Thời lượng')}</th>
                <th>{t('Khách')}</th>
                <th>{t('Trạng thái')}</th>
                <th className="text-right">{t('Giá dự kiến')}</th>
                <th className="text-right">{t('Cọc')}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((b) => (
                <tr key={b.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => setOpen(b.id)}>
                  <td className="py-2 font-medium">
                    {b.code} {b.seriesCode && <Badge color="violet">{b.seriesCode}</Badge>}
                  </td>
                  <td>{b.tableName}</td>
                  <td>{fmtDateTime(b.start)}</td>
                  <td>{fmtDuration(b.end - b.start, false)}</td>
                  <td>
                    {b.customerName} <span className="text-slate-500">{b.phone}</span>
                  </td>
                  <td>
                    <Badge color={VIEW[b.view].color}>{t(VIEW[b.view].label)}</Badge>
                  </td>
                  <td className="text-right tabular-nums">{fmtVnd(b.quoteAmount)}</td>
                  <td className="text-right tabular-nums">
                    {fmtVnd(b.depositPaid)}
                    {b.depositRequired > 0 && <span className="text-slate-400"> / {fmtVnd(b.depositRequired)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <BookingModal id={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function SeriesList() {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['series'], queryFn: () => api.get<SeriesDto[]>('/series') });
  const [stop, setStop] = useState<SeriesDto | null>(null);
  const [fromDay, setFromDay] = useState(todayIso());
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () => api.post(`/series/${stop!.id}/cancel`, { fromDay, reason }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['series'] });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast(t('Đã ngưng lịch định kỳ'));
      setStop(null);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Card>
      {!list.data ? (
        <Loading />
      ) : list.data.length === 0 ? (
        <Empty title={t('Chưa có lịch định kỳ')}>{t('Tạo ở màn Lịch sân → Đặt định kỳ.')}</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-2">{t('Mã')}</th>
                <th>{t('Khách')}</th>
                <th>{t('Sân')}</th>
                <th>{t('Lịch')}</th>
                <th>{t('Khoảng ngày')}</th>
                <th className="text-right">{t('Sắp tới')}</th>
                <th className="text-right">{t('Đã chơi')}</th>
                <th className="text-right">{t('Hủy / không đến')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data.map((s) => (
                <tr key={s.id} className="border-t border-slate-100">
                  <td className="py-2 font-medium">
                    {s.code} {s.status === 'cancelled' && <Badge color="red">{t('Đã ngưng')}</Badge>}
                  </td>
                  <td>
                    {s.customerName} <span className="text-slate-500">{s.phone}</span>
                  </td>
                  <td>{s.tableName}</td>
                  <td>
                    {t(DOW_LABELS[s.dow]!)} {minToHHMM(s.startMin)} · {fmtDuration(s.durationMin * 60_000, false)}
                  </td>
                  <td>
                    {fmtDate(s.fromDay)} → {fmtDate(s.toDay)}
                  </td>
                  <td className="text-right tabular-nums">{s.upcoming}</td>
                  <td className="text-right tabular-nums">{s.completed}</td>
                  <td className="text-right tabular-nums">{s.cancelled}</td>
                  <td className="text-right">
                    {s.status === 'active' && can('booking.cancel') && (
                      <Button size="xs" variant="outline" onClick={() => setStop(s)}>
                        {t('Ngưng lịch')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {stop && (
        <Modal
          open
          onClose={() => setStop(null)}
          title={t('Ngưng lịch {c}', { c: stop.code })}
          footer={
            <Button variant="danger" onClick={() => cancel.mutate()} loading={cancel.isPending} disabled={reason.trim().length < 3}>
              {t('Ngưng lịch')}
            </Button>
          }
        >
          <div className="space-y-3">
            <Field label={t('Hủy các buổi từ ngày')}>
              <Input type="date" value={fromDay} onChange={(e) => setFromDay(e.target.value)} />
            </Field>
            <Field label={t('Lý do')}>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
    </Card>
  );
}
