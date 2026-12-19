// SPDX-License-Identifier: GPL-3.0-or-later
// Màn quầy nước / bếp: xem theo món (gộp số lượng) hoặc theo sân; đánh dấu làm xong từng phần.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { STATION_LABELS, type KdsDto } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Loading, PageHeader, Tabs } from '../components/ui.tsx';

export default function Kitchen() {
  const qc = useQueryClient();
  const [view, setView] = useState<'dish' | 'table'>('dish');
  const q = useQuery({ queryKey: ['kitchen'], queryFn: () => api.get<KdsDto>('/kitchen'), refetchInterval: 8_000 });
  const done = useMutation({
    mutationFn: ({ id, qty }: { id: string; qty: number }) => api.post('/kitchen/done', { orderItemId: id, qty }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['kitchen'] });
      void qc.invalidateQueries({ queryKey: ['serving'] });
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  // "Ra hết": đánh dấu xong toàn bộ số còn lại của một món (mọi sân) hoặc một sân (mọi món).
  const doneAll = useMutation({
    mutationFn: async (rows: { id: string; qty: number }[]) => {
      for (const r of rows) if (r.qty > 0) await api.post('/kitchen/done', { orderItemId: r.id, qty: r.qty });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['kitchen'] });
      void qc.invalidateQueries({ queryKey: ['serving'] });
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const busy = done.isPending || doneAll.isPending;
  const d = q.data;
  const station = (s: string) => t(STATION_LABELS[s] ?? s);
  return (
    <div>
      <PageHeader
        title={t('Quầy nước')}
        subtitle={d ? t('Tổng món còn phải làm: {n}', { n: d.totalPending }) : ''}
      />
      <Tabs tour="kitchen-view" value={view} onChange={setView} items={[{ id: 'dish', label: t('Theo món') }, { id: 'table', label: t('Theo sân') }]} />
      {!d ? (
        <Loading />
      ) : d.totalPending === 0 ? (
        <Empty title={t('Không còn món nào chờ làm 🎉')} />
      ) : view === 'dish' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {d.dishes.map((dish) => (
            <Card key={dish.key}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{dish.name}</div>
                  {dish.options.length > 0 && <div className="text-xs text-slate-500">{dish.options.map((o) => o.name).join(', ')}</div>}
                  <Badge className="mt-1" color="violet">{station(dish.station)}</Badge>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold text-amber-600 tabular-nums">{dish.totalPending}</div>
                  <div className="text-xs text-slate-400">{t('suất')}</div>
                  <Button
                    className="mt-1"
                    size="xs"
                    disabled={busy}
                    onClick={() => doneAll.mutate(dish.tables.map((r) => ({ id: r.orderItemId, qty: r.pending })))}
                  >
                    {t('Ra hết')}
                  </Button>
                </div>
              </div>
              <div className="mt-3 space-y-1.5">
                {dish.tables.map((r) => (
                  <div key={r.orderItemId} className="flex items-center gap-2 text-sm">
                    <span className="flex-1 truncate">{r.tableName} · {t('còn {n}', { n: r.pending })}{r.note && <span className="text-amber-600"> · {r.note}</span>}</span>
                    <Button size="xs" variant="outline" disabled={busy} onClick={() => done.mutate({ id: r.orderItemId, qty: 1 })}>{t('Ra 1')}</Button>
                    <Button size="xs" disabled={busy} onClick={() => done.mutate({ id: r.orderItemId, qty: r.pending })}>{t('Xong')}</Button>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {d.tables.map((g) => (
            <Card
              key={g.sessionId}
              title={g.tableName}
              actions={
                <Button size="xs" disabled={busy} onClick={() => doneAll.mutate(g.items.map((it) => ({ id: it.orderItemId, qty: it.pending })))}>
                  {t('Ra hết')}
                </Button>
              }
            >
              <div className="space-y-1.5">
                {g.items.map((it) => (
                  <div key={it.orderItemId} className="flex items-center gap-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{it.name} <span className="text-amber-600">× {it.pending}</span></div>
                      {it.options.length > 0 && <div className="truncate text-xs text-slate-500">{it.options.map((o) => o.name).join(', ')}</div>}
                      {it.note && <div className="truncate text-xs text-amber-600">{it.note}</div>}
                    </div>
                    <Button size="xs" variant="outline" disabled={busy} onClick={() => done.mutate({ id: it.orderItemId, qty: 1 })}>{t('Ra 1')}</Button>
                    <Button size="xs" disabled={busy} onClick={() => done.mutate({ id: it.orderItemId, qty: it.pending })}>{t('Xong')}</Button>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
