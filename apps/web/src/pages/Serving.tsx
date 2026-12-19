// SPDX-License-Identifier: GPL-3.0-or-later
// Ra đồ: danh sách món quầy / bếp đã làm xong, chờ nhân viên mang ra sân và xác nhận đã phục vụ.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { STATION_LABELS, type ReadyItemDto } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Empty, Loading, PageHeader } from '../components/ui.tsx';

export default function Serving() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['serving'], queryFn: () => api.get<ReadyItemDto[]>('/serving'), refetchInterval: 8_000 });
  const serve = useMutation({
    mutationFn: ({ id, qty }: { id: string; qty: number }) => api.post('/serving/serve', { orderItemId: id, qty }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['serving'] });
      void qc.invalidateQueries({ queryKey: ['kitchen'] });
      toast(t('Đã mang ra sân'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const station = (s: string) => t(STATION_LABELS[s] ?? s);
  return (
    <div>
      <div data-tour="serving-header"><PageHeader title={t('Ra đồ')} subtitle={q.data ? t('{n} món sẵn sàng mang ra', { n: q.data.reduce((s, x) => s + x.readyQty, 0) }) : ''} /></div>
      {!q.data ? (
        <Loading />
      ) : q.data.length === 0 ? (
        <Empty title={t('Chưa có món nào chờ mang ra')} />
      ) : (
        <div data-tour="serving-list" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.map((it) => (
            <div key={it.orderItemId} className="rounded-xl border border-sky-200 bg-sky-50/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">{it.name} <span className="text-sky-700">× {it.readyQty}</span></div>
                  {it.options.length > 0 && <div className="text-xs text-slate-500">{it.options.map((o) => o.name).join(', ')}</div>}
                  {it.note && <div className="text-xs text-amber-600">{it.note}</div>}
                </div>
                <Badge color="violet">{station(it.station)}</Badge>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-600">{it.tableName}</span>
                <Button size="sm" onClick={() => serve.mutate({ id: it.orderItemId, qty: it.readyQty })}>{t('Đã mang ra')}</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
