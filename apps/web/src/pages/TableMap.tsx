// SPDX-License-Identifier: GPL-3.0-or-later
// Sơ đồ sân: trạng thái từng sân, đồng hồ chạy theo giờ máy chủ, tiền giờ + đồ tạm tính, giá giờ hiện
// hành (thường / cao điểm); mở sân, vào phiên chơi, xác nhận dọn sân.
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flame, Pause, Sparkles } from 'lucide-react';
import { fmtDuration, type MapTableDto, type MemberDto, type SessionDto, type TableMapDto, type TableStatus } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { useStableKey } from '../lib/live.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { useTick } from '../lib/clock.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs } from '../components/ui.tsx';

const STATUS: Record<TableStatus, { label: string; box: string; dot: string }> = {
  free: { label: 'Trống', box: 'border-emerald-300 bg-emerald-50 hover:border-emerald-400', dot: 'bg-emerald-500' },
  playing: { label: 'Đang chơi', box: 'border-brand-400 bg-brand-50 hover:border-brand-500', dot: 'bg-brand-500' },
  paused: { label: 'Tạm dừng', box: 'border-amber-400 bg-amber-50 hover:border-amber-500', dot: 'bg-amber-500' },
  stopped: { label: 'Chờ thanh toán', box: 'border-violet-400 bg-violet-50 hover:border-violet-500', dot: 'bg-violet-500' },
  cleaning: { label: 'Chờ dọn', box: 'border-slate-300 bg-slate-100', dot: 'bg-slate-400' },
  locked: { label: 'Tạm khóa', box: 'border-slate-200 bg-slate-50 opacity-70', dot: 'bg-slate-300' },
};

export default function TableMap() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['map'], queryFn: () => api.get<TableMapDto>('/map'), refetchInterval: 20_000 });
  const [opening, setOpening] = useState<MapTableDto | null>(null);
  const [area, setArea] = useState('all');
  const now = useTick();

  const clean = useMutation({
    mutationFn: (tableId: string) => api.post(`/tables/${tableId}/clean`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['map'] });
      toast(t('Đã dọn sân'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });

  const click = (tb: MapTableDto) => {
    if (tb.sessionId) return nav(`/session/${tb.sessionId}`);
    if (tb.status === 'free' && can('table.manage')) setOpening(tb);
    else if (tb.status === 'free') nav('/schedule');
  };

  const all = q.data?.areas.flatMap((a) => a.tables) ?? [];
  const count = (st: TableStatus) => all.filter((x) => x.status === st).length;

  return (
    <div className="space-y-5">
      <div data-tour="map-header">
        <PageHeader
          title={t('Sân đang chơi')}
          subtitle={<Legend />}
          actions={q.data && <span className="text-sm text-slate-600">{t('{a} đang chơi · {b} trống', { a: count('playing') + count('paused'), b: count('free') })}</span>}
        />
      </div>
      {!q.data ? (
        <Loading />
      ) : q.data.areas.length === 0 ? (
        <Empty title={t('Chưa có cụm sân/sân')}>{t('Vào Sân & bảng giá để khai báo, hoặc tạo dữ liệu mẫu ở Cài đặt.')}</Empty>
      ) : (
        <>
          {q.data.areas.length > 1 && (
            <Tabs
              value={q.data.areas.some((a) => a.id === area) ? area : 'all'}
              onChange={setArea}
              items={[{ id: 'all', label: t('Tất cả') }, ...q.data.areas.map((a) => ({ id: a.id, label: a.name }))]}
            />
          )}
          {q.data.areas
            .filter((a) => area === 'all' || a.id === area)
            .map((a) => (
              <div key={a.id}>
                <h3 className="mb-2 font-semibold text-slate-700">{a.name}</h3>
                <div data-tour="map-courts" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                  {a.tables.map((tb) => {
                    const s = STATUS[tb.status];
                    const playMs = tb.playMs + (tb.runningSince != null ? Math.max(0, now - q.data.serverNow) : 0);
                    return (
                      // Hướng dẫn: ô sân trống mang data-tour="map-court-free", ô có khách mang data-tour="map-court-busy"
                      <button key={tb.id} data-tour={tb.status === 'free' ? 'map-court-free' : tb.sessionId ? 'map-court-busy' : undefined} onClick={() => click(tb)} className={`flex min-h-32 flex-col rounded-xl border-2 p-3 text-left transition-colors ${s.box}`}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-800">{tb.name}</span>
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.dot}`} />
                        </div>
                        <span className="text-xs text-slate-500">
                          {tb.typeName} · {t(s.label)}
                        </span>
                        {tb.sessionId ? (
                          <div className="mt-auto pt-2">
                            <div className="flex items-center gap-1 font-mono text-xl font-bold tabular-nums text-slate-900">
                              {tb.status === 'paused' && <Pause size={14} className="text-amber-600" />}
                              {fmtDuration(playMs)}
                            </div>
                            <div className="text-sm font-semibold tabular-nums">{fmtVnd(tb.timeAmount + tb.itemsTotal)}</div>
                            <div className="truncate text-xs text-slate-500">
                              {tb.memberName && `${tb.memberName} · `}
                              {tb.pending > 0 && t('{n} món chờ', { n: tb.pending })}
                              {tb.deposit > 0 && ` · ${t('cọc')} ${fmtVnd(tb.deposit)}`}
                            </div>
                          </div>
                        ) : tb.status === 'cleaning' && can('clean.confirm') ? (
                          <Button
                            className="mt-auto"
                            size="xs"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              clean.mutate(tb.id);
                            }}
                          >
                            <Sparkles size={14} /> {t('Đã dọn xong')}
                          </Button>
                        ) : (
                          <span className="mt-auto flex items-center gap-1 pt-2 text-xs text-slate-500">
                            {tb.peakNow && <Flame size={12} className="text-red-500" />}
                            {fmtVnd(tb.priceNow)}/{t('giờ')} · {t(tb.bandNow)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
        </>
      )}
      {opening && <OpenModal table={opening} onClose={() => setOpening(null)} onOpened={(id) => nav(`/session/${id}`)} />}
    </div>
  );
}

function OpenModal({ table, onClose, onOpened }: { table: MapTableDto; onClose: () => void; onOpened: (sessionId: string) => void }) {
  const [guests, setGuests] = useState(2);
  const [memberId, setMemberId] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [key, resetKey] = useStableKey();
  const members = useQuery({ queryKey: ['members', ''], queryFn: () => api.get<MemberDto[]>('/members') });
  const open = useMutation({
    mutationFn: () => api.post<SessionDto>('/sessions', { tableId: table.id, clientKey: key(), guests, minutes, customerName: name, phone, memberId: memberId || undefined }),
    onSuccess: (s) => {
      resetKey();
      onOpened(s.sessionId);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Mở sân {name}', { name: table.name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={() => open.mutate()} loading={open.isPending}>
            {t('Mở sân & bắt đầu tính giờ')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          {table.typeName} · {fmtVnd(table.priceNow)}/{t('giờ')} ({t(table.bandNow)})
        </p>
        <p className="text-xs text-slate-500">{t('Khách vãng lai: giữ sân từ bây giờ theo thời lượng dự kiến để không trùng lịch đặt sau; tiền tính theo giờ chơi thực tế.')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Thời lượng dự kiến')}>
            <Select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[60, 90, 120, 150, 180].map((m) => (
                <option key={m} value={m}>
                  {fmtDuration(m * 60_000, false)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Số người chơi')}>
            <Input type="number" min={0} value={guests} onChange={(e) => setGuests(Number(e.target.value))} />
          </Field>
          <Field label={t('Tên khách')}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <Field label={t('Điện thoại')}>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
        </div>
        <Field label={t('Hội viên')}>
          <Select value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">{t('— Khách lẻ —')}</option>
            {(members.data ?? [])
              .filter((m) => m.active)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.phone && `· ${m.phone}`}
                </option>
              ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

function Legend() {
  return (
    <span className="flex flex-wrap gap-3 text-xs">
      {(Object.keys(STATUS) as TableStatus[]).filter((k) => k !== 'cleaning').map((k) => (
        <span key={k} className="flex items-center gap-1">
          <span className={`h-2.5 w-2.5 rounded-full ${STATUS[k].dot}`} /> {t(STATUS[k].label)}
        </span>
      ))}
    </span>
  );
}
