// SPDX-License-Identifier: GPL-3.0-or-later
// Màn PHIÊN CHƠI của một sân: đồng hồ theo giờ máy chủ, tạm dừng / tiếp tục / dừng giờ / chơi tiếp,
// đổi sân, chỉnh giờ (quyền + lý do), hội viên, cọc, gọi đồ + thuê vợt, bóng, lịch sử các đoạn giá.
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, CalendarDays, Clock3, CreditCard, History, Minus, Pause, Play, Plus, Send, Square, UserRound, Wallet } from 'lucide-react';
import {
  fmtDuration,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  type CategoryDto,
  type MemberDto,
  type MenuItemDto,
  type OrderItemStatus,
  type PayMethod,
  type SelectedOptionDto,
  type SessionDto,
  type TableMapDto,
} from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { newKey, useStableKey } from '../lib/live.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtMemberDiscount, fmtVnd } from '../lib/format.ts';
import { liveFigures, serverNow, useTick } from '../lib/clock.ts';
import { BookingModal } from './Schedule.tsx';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, LocalDateTimeInput, Modal, PageHeader, Select } from '../components/ui.tsx';

const ST: Record<OrderItemStatus, { label: string; color: string }> = {
  queued: { label: 'Chờ quầy', color: 'slate' },
  cooking: { label: 'Đang làm', color: 'amber' },
  ready: { label: 'Chờ ra', color: 'blue' },
  served: { label: 'Đã ra', color: 'emerald' },
  void: { label: 'Đã hủy', color: 'red' },
};
const TIMER: Record<SessionDto['timerState'], { label: string; color: string }> = {
  running: { label: 'Đang chơi', color: 'emerald' },
  paused: { label: 'Tạm dừng', color: 'amber' },
  stopped: { label: 'Đã dừng giờ', color: 'slate' },
};
const END_REASON: Record<string, string> = { pause: 'Tạm dừng', move: 'Đổi sân', stop: 'Dừng giờ', '': 'Đang chạy' };

type Draft = { key: string; item: MenuItemDto; qty: number; note: string; options: SelectedOptionDto[] };

function LiveTime({ s }: { s: SessionDto }) {
  const now = useTick();
  const f = liveFigures(s, now);
  return (
    <div className="flex flex-wrap items-end gap-6">
      <div>
        {s.booking && !s.booking.walkIn ? (
          <>
            <div className="text-xs text-slate-500">{now <= s.booking.end ? t('Còn lại trong khung đặt') : t('Quá giờ đặt')}</div>
            <div className={`font-mono text-4xl font-bold tabular-nums ${now <= s.booking.end ? 'text-slate-900' : 'text-rose-600'}`}>{fmtDuration(Math.abs(s.booking.end - now))}</div>
          </>
        ) : (
          <>
            <div className="text-xs text-slate-500">{t('Thời gian chơi')}</div>
            <div className="font-mono text-4xl font-bold tabular-nums text-slate-900">{fmtDuration(f.playMs)}</div>
          </>
        )}
      </div>
      <div>
        <div className="text-xs text-slate-500">{t('Tiền giờ tạm tính')}</div>
        <div className="text-2xl font-bold tabular-nums text-brand-700">{fmtVnd(f.amount)}</div>
      </div>
    </div>
  );
}

export default function SessionPage() {
  const { sessionId } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const can = useApp((st) => st.can);
  const order = useQuery({ queryKey: ['order', sessionId], queryFn: () => api.get<SessionDto>(`/sessions/${sessionId}`), enabled: !!sessionId, refetchInterval: 30_000 });
  const cats = useQuery({ queryKey: ['menu-categories'], queryFn: () => api.get<CategoryDto[]>('/menu/categories') });
  const items = useQuery({ queryKey: ['menu-items'], queryFn: () => api.get<MenuItemDto[]>('/menu/items') });

  const [cat, setCat] = useState<string>('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft[]>([]);
  const [optFor, setOptFor] = useState<MenuItemDto | null>(null);
  const [modal, setModal] = useState<'move' | 'adjust' | 'member' | 'deposit' | 'pause' | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [sendKey, resetSendKey] = useStableKey();

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['order', sessionId] });
    void qc.invalidateQueries({ queryKey: ['map'] });
  };
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api.post<SessionDto>(`/sessions/${sessionId}/${path}`, body ?? {}),
    onSuccess: (data) => {
      qc.setQueryData(['order', sessionId], data);
      void qc.invalidateQueries({ queryKey: ['map'] });
      setModal(null);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });

  const send = useMutation({
    mutationFn: () =>
      api.post<SessionDto>('/orders/items', {
        sessionId,
        clientKey: sendKey(),
        items: draft.map((d) => ({ itemId: d.item.id, qty: d.qty, note: d.note, options: d.options.map((o) => ({ name: o.name, priceDelta: o.priceDelta })) })),
      }),
    onSuccess: () => {
      resetSendKey();
      setDraft([]);
      refresh();
      toast(t('Đã gửi quầy'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const voidItem = useMutation({
    mutationFn: ({ id, qty, reason }: { id: string; qty: number; reason: string }) => api.post(`/orders/items/${id}/void`, { qty, reason }),
    onSuccess: () => { refresh(); toast(t('Đã hủy món')); },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const serve = useMutation({
    mutationFn: ({ id, qty }: { id: string; qty: number }) => api.post('/serving/serve', { orderItemId: id, qty }),
    onSuccess: () => { refresh(); toast(t('Đã mang ra sân')); },
    onError: (e) => toast(errMsg(e), 'error'),
  });

  const visibleItems = useMemo(() => {
    const list = (items.data ?? []).filter((i) => i.active && i.available);
    const norm = (x: string) => x.toLowerCase();
    return list.filter((i) => (!cat || i.categoryId === cat) && (!search || norm(i.name).includes(norm(search))));
  }, [items.data, cat, search]);

  const addItem = (it: MenuItemDto) => {
    if (it.options.length) return setOptFor(it);
    setDraft((d) => {
      const ex = d.find((x) => x.item.id === it.id && x.options.length === 0 && !x.note);
      if (ex) return d.map((x) => (x === ex ? { ...x, qty: x.qty + 1 } : x));
      return [...d, { key: newKey(), item: it, qty: 1, note: '', options: [] }];
    });
  };

  if (!order.data || !cats.data || !items.data) return <Loading />;
  const o = order.data;
  const draftTotal = draft.reduce((n, d) => n + (d.item.price + d.options.reduce((x, op) => x + op.priceDelta, 0)) * d.qty, 0);
  const closed = o.status === 'closed';
  const busy = act.isPending;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${o.table.name} · ${o.code}`}
        subtitle={`${o.table.typeName}${o.guests ? ' · ' + t('{n} khách', { n: o.guests }) : ''} · ${t('Mở lúc')} ${fmtDateTime(o.openedAt)}`}
        back={<Button variant="ghost" size="sm" onClick={() => nav('/map')}>← {t('Sơ đồ sân')}</Button>}
        actions={
          !closed && (
            <>
              {can('table.manage') && o.timerState !== 'paused' && <Button size="sm" variant="outline" onClick={() => setModal('move')}><ArrowLeftRight size={16} /> {t('Đổi sân')}</Button>}
              {can('time.adjust') && <Button size="sm" variant="outline" onClick={() => setModal('adjust')}><Clock3 size={16} /> {t('Chỉnh giờ')}</Button>}
              {can('table.manage') && <Button size="sm" variant="outline" onClick={() => setModal('member')}><UserRound size={16} /> {o.member ? o.member.name : t('Hội viên')}</Button>}
              {can('payment.process') && <Button size="sm" variant="outline" onClick={() => setModal('deposit')}><Wallet size={16} /> {t('Thu cọc')}</Button>}
              {can('payment.process') && <Button size="sm" onClick={() => nav(`/pay/${sessionId}`)}><CreditCard size={16} /> {t('Thanh toán')}</Button>}
            </>
          )
        }
      />
      {closed && <div className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">{t('Phiên đã thanh toán và đóng.')}</div>}
      {o.booking && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          <CalendarDays size={16} />
          <span>
            {t('Lượt đặt')} <b>{o.booking.code}</b> · {o.booking.customerName} {o.booking.phone && `· ${o.booking.phone}`} · {fmtDateTime(o.booking.start)} → {fmtDateTime(o.booking.end)}
          </span>
          {!closed && serverNow() > o.booking.end && <Badge color="red">{t('Quá giờ đặt {m} phút', { m: Math.floor((serverNow() - o.booking.end) / 60_000) })}</Badge>}
          <Button size="xs" variant="outline" className="ml-auto" onClick={() => setBookingOpen(true)}>
            {t('Chi tiết / gia hạn')}
          </Button>
        </div>
      )}
      {bookingOpen && o.booking && <BookingModal id={o.booking.id} onClose={() => setBookingOpen(false)} />}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Badge color={TIMER[o.timerState].color}>{t(TIMER[o.timerState].label)}</Badge>
            <LiveTime s={o} />
          </div>
          {!closed && (
            <div className="flex flex-wrap gap-2">
              {o.timerState === 'running' && can('time.pause') && o.pausePolicy !== 'none' && (
                <Button variant="outline" onClick={() => setModal('pause')} disabled={busy}><Pause size={16} /> {t('Tạm dừng')}</Button>
              )}
              {o.timerState === 'paused' && can('time.pause') && <Button onClick={() => act.mutate({ path: 'resume' })} loading={busy}><Play size={16} /> {t('Tiếp tục')}</Button>}
              {o.timerState !== 'stopped' && can('table.manage') && (
                <Button variant="danger" onClick={() => confirm(t('Dừng giờ sân {name}?', { name: o.table.name })) && act.mutate({ path: 'stop' })} loading={busy}>
                  <Square size={16} /> {t('Dừng giờ')}
                </Button>
              )}
              {o.timerState === 'stopped' && can('table.manage') && <Button variant="outline" onClick={() => act.mutate({ path: 'continue' })} loading={busy}><Play size={16} /> {t('Chơi tiếp')}</Button>}
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
          <span>{t('Tiền đồ')}: <b className="tabular-nums">{fmtVnd(o.itemsTotal)}</b></span>
          {o.depositTotal > 0 && <span>{t('Đã cọc')}: <b className="tabular-nums">{fmtVnd(o.depositTotal)}</b></span>}
          {o.member && <span>{t('Hội viên')}: <b>{o.member.name}</b> ({fmtMemberDiscount(o.member.timeDiscountPct, o.member.itemDiscountPct)})</span>}
          {o.pausePolicy === 'limited' && o.pauseLeftMs != null && <span>{t('Tạm dừng miễn phí còn')}: <b>{fmtDuration(o.pauseLeftMs, false)}</b></span>}
          {o.time.rule === 'minimum' && <span className="text-amber-600">{t('Đang tính thời gian tối thiểu')}</span>}
          {o.time.rule === 'grace' && <span className="text-emerald-600">{t('Chưa tính tiền (dưới thời gian miễn phí)')}</span>}
        </div>
        <details className="mt-3 text-sm">
          <summary className="flex cursor-pointer items-center gap-1 text-slate-500"><History size={14} /> {t('Các đoạn giá ({n})', { n: o.time.slices.length })}</summary>
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-slate-500"><tr><th className="py-1">{t('Sân')}</th><th>{t('Khung giá')}</th><th>{t('Từ')}</th><th>{t('Đến')}</th><th className="text-right">{t('Tính')}</th><th className="text-right">{t('Tiền')}</th></tr></thead>
            <tbody>
              {o.time.slices.map((sl, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1">{sl.tableName}</td>
                  <td>{t(sl.label)} · {fmtVnd(sl.pricePerHour)}/{t('giờ')}</td>
                  <td>{fmtDateTime(sl.from)}</td>
                  <td>{fmtDateTime(sl.to)}</td>
                  <td className="text-right tabular-nums">{fmtDuration(sl.billedMs, false)}</td>
                  <td className="text-right tabular-nums">{fmtVnd(sl.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 text-xs text-slate-500">
            {o.segments.map((g) => `${g.tableName}: ${fmtDateTime(g.startedAt)} → ${g.endedAt ? fmtDateTime(g.endedAt) : '…'} (${t(END_REASON[g.endReason] ?? g.endReason)})`).join(' · ')}
          </div>
          {o.adjustments.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs text-amber-700">
              {o.adjustments.map((a) => (
                <li key={a.id}>{fmtDateTime(a.createdAt)} · {a.userName}: {a.field === 'start' ? t('giờ bắt đầu') : t('giờ kết thúc')} {a.oldValue ? fmtDateTime(a.oldValue) : ''} → {fmtDateTime(a.newValue)} · {a.reason}</li>
              ))}
            </ul>
          )}
        </details>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setCat('')} className={`rounded-full px-3 py-1 text-sm ${!cat ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{t('Tất cả')}</button>
            {cats.data.filter((c) => c.active).map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={`rounded-full px-3 py-1 text-sm ${cat === c.id ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{c.name}</button>
            ))}
          </div>
          <Input placeholder={t('Tìm món…')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {visibleItems.map((it) => (
              <button key={it.id} disabled={closed || !can('order.create')} onClick={() => addItem(it)} className="rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-brand-400 disabled:opacity-50">
                <div className="line-clamp-2 text-sm font-medium">{it.name}</div>
                <div className="mt-1 text-sm font-semibold text-brand-700">{fmtVnd(it.price)}</div>
                {it.kind === 'rental' && <div className="text-[11px] text-violet-600">{t('Thuê dụng cụ')}</div>}
              </button>
            ))}
            {visibleItems.length === 0 && <div className="col-span-full"><Empty title={t('Không có món')} /></div>}
          </div>
        </div>

        <div className="space-y-4">
          {draft.length > 0 && (
            <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3">
              <div className="mb-2 font-semibold text-slate-700">{t('Đợt mới (chưa gửi)')}</div>
              <div className="space-y-2">
                {draft.map((d) => (
                  <div key={d.key} className="flex items-center gap-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{d.item.name}</div>
                      {d.options.length > 0 && <div className="truncate text-xs text-slate-500">{d.options.map((x) => x.name).join(', ')}</div>}
                      {d.note && <div className="truncate text-xs text-amber-600">{d.note}</div>}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="xs" variant="outline" onClick={() => setDraft((x) => x.map((y) => (y.key === d.key ? { ...y, qty: Math.max(1, y.qty - 1) } : y)))}><Minus size={14} /></Button>
                      <span className="w-6 text-center tabular-nums">{d.qty}</span>
                      <Button size="xs" variant="outline" onClick={() => setDraft((x) => x.map((y) => (y.key === d.key ? { ...y, qty: y.qty + 1 } : y)))}><Plus size={14} /></Button>
                      <Button size="xs" variant="ghost" onClick={() => setDraft((x) => x.filter((y) => y.key !== d.key))}>×</Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <span className="font-semibold">{fmtVnd(draftTotal)}</span>
                <Button onClick={() => send.mutate()} loading={send.isPending}><Send size={16} /> {t('Gửi quầy')}</Button>
              </div>
            </div>
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="mb-2 font-semibold text-slate-700">{t('Đồ đã gọi')}</div>
            {o.items.length === 0 ? (
              <Empty title={t('Chưa gọi gì')} />
            ) : (
              <div className="space-y-1.5">
                {o.items.map((it) => (
                  <div key={it.id} className="flex items-start gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
                    <span className="mt-0.5 w-6 text-center text-xs text-slate-400">#{it.roundNo}</span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        {it.name} × {it.qty}
                        {it.voidQty > 0 && <span className="text-red-500"> (−{it.voidQty})</span>}
                      </div>
                      {it.options.length > 0 && <div className="text-xs text-slate-500">{it.options.map((x) => x.name).join(', ')}</div>}
                      {it.note && <div className="text-xs text-amber-600">{it.note}</div>}
                      <div className="mt-0.5 text-xs text-slate-400">{fmtVnd(it.lineTotal)}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge color={ST[it.status].color}>{t(ST[it.status].label)}</Badge>
                      {!closed && (
                        <div className="flex gap-1">
                          {can('serve.confirm') && it.doneQty > it.servedQty && <Button size="xs" variant="outline" onClick={() => serve.mutate({ id: it.id, qty: it.doneQty - it.servedQty })}>{t('Ra đồ')}</Button>}
                          {(can('order.edit') || can('order.void')) && it.qty - it.voidQty - it.servedQty > 0 && (
                            <Button size="xs" variant="ghost" onClick={() => {
                              const max = it.qty - it.voidQty - it.servedQty;
                              const reason = prompt(t('Lý do hủy {n} suất "{name}"?', { n: max, name: it.name }) ?? undefined);
                              if (reason !== null) voidItem.mutate({ id: it.id, qty: max, reason });
                            }}>{t('Hủy')}</Button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {optFor && <OptionPicker item={optFor} onClose={() => setOptFor(null)} onAdd={(d) => { setDraft((x) => [...x, d]); setOptFor(null); }} />}
      {modal === 'move' && <TablePicker onClose={() => setModal(null)} onPick={(tableId) => act.mutate({ path: 'move', body: { tableId } })} busy={busy} />}
      {modal === 'pause' && <PauseModal s={o} onClose={() => setModal(null)} onOk={(reason) => act.mutate({ path: 'pause', body: { reason } })} busy={busy} />}
      {modal === 'adjust' && <AdjustModal s={o} onClose={() => setModal(null)} onOk={(body) => act.mutate({ path: 'adjust-time', body })} busy={busy} />}
      {modal === 'member' && <MemberModal s={o} onClose={() => setModal(null)} onOk={(memberId) => act.mutate({ path: 'member', body: { memberId } })} busy={busy} />}
      {modal === 'deposit' && <DepositModal s={o} onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} />}
    </div>
  );
}

function PauseModal({ s, onClose, onOk, busy }: { s: SessionDto; onClose: () => void; onOk: (reason: string) => void; busy: boolean }) {
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onClose} title={t('Tạm dừng đồng hồ')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Hủy')}</Button><Button onClick={() => onOk(reason)} loading={busy}>{t('Tạm dừng')}</Button></>}>
      {s.pausePolicy === 'limited' && <p className="mb-3 text-sm text-slate-600">{t('Bảng giá cho tạm dừng miễn phí tối đa; quá thời gian còn lại sẽ tính tiền như đang chơi. Còn lại: {v}', { v: fmtDuration(s.pauseLeftMs ?? 0, false) })}</p>}
      <Field label={t('Lý do')}><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('ra ngoài, nghe điện thoại…')} autoFocus /></Field>
    </Modal>
  );
}

/** "YYYY-MM-DDTHH:MM" (ô ngày + giờ 24h) ↔ ms (giờ của máy đang dùng). */
const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function AdjustModal({ s, onClose, onOk, busy }: { s: SessionDto; onClose: () => void; onOk: (b: { segmentId: string; field: 'start' | 'end'; at: number; reason: string }) => void; busy: boolean }) {
  const [segId, setSegId] = useState(s.segments[0]?.id ?? '');
  const seg = s.segments.find((g) => g.id === segId);
  const [field, setField] = useState<'start' | 'end'>('start');
  const [value, setValue] = useState(seg ? toLocalInput(seg.startedAt) : '');
  const [reason, setReason] = useState('');
  const pick = (id: string, f: 'start' | 'end') => {
    const g = s.segments.find((x) => x.id === id);
    setSegId(id);
    setField(f);
    if (g) setValue(toLocalInput(f === 'start' ? g.startedAt : (g.endedAt ?? g.startedAt)));
  };
  return (
    <Modal open onClose={onClose} title={t('Chỉnh giờ')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Hủy')}</Button><Button onClick={() => onOk({ segmentId: segId, field, at: new Date(value).getTime(), reason })} loading={busy} disabled={reason.trim().length < 3 || !value}>{t('Lưu chỉnh giờ')}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-amber-700">{t('Mọi lần chỉnh giờ đều lưu người chỉnh, giờ cũ, giờ mới và lý do.')}</p>
        <Field label={t('Đoạn chơi')}>
          <Select value={segId} onChange={(e) => pick(e.target.value, field)}>
            {s.segments.map((g) => <option key={g.id} value={g.id}>{g.tableName} · {fmtDateTime(g.startedAt)} → {g.endedAt ? fmtDateTime(g.endedAt) : '…'}</option>)}
          </Select>
        </Field>
        <Field label={t('Chỉnh')}>
          <Select value={field} onChange={(e) => pick(segId, e.target.value as 'start' | 'end')}>
            <option value="start">{t('Giờ bắt đầu')}</option>
            <option value="end" disabled={!seg?.endedAt}>{t('Giờ kết thúc')}</option>
          </Select>
        </Field>
        <Field label={t('Giờ mới')}><LocalDateTimeInput value={value} onChange={setValue} /></Field>
        <Field label={t('Lý do (bắt buộc)')}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function MemberModal({ s, onClose, onOk, busy }: { s: SessionDto; onClose: () => void; onOk: (id: string | null) => void; busy: boolean }) {
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['members', q], queryFn: () => api.get<MemberDto[]>(`/members?q=${encodeURIComponent(q)}`) });
  return (
    <Modal open onClose={onClose} title={t('Hội viên của phiên')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Đóng')}</Button>{s.member && <Button variant="outline" onClick={() => onOk(null)} loading={busy}>{t('Bỏ hội viên')}</Button>}</>}>
      <Input placeholder={t('Tìm tên, số điện thoại, mã…')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <div className="mt-3 max-h-80 space-y-1 overflow-y-auto">
        {(list.data ?? []).filter((m) => m.active).map((m) => (
          <button key={m.id} onClick={() => onOk(m.id)} className="flex w-full items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-left text-sm hover:border-brand-400">
            <span><b>{m.name}</b> <span className="text-slate-500">{m.phone}</span></span>
            <span className="text-xs text-slate-500">{fmtMemberDiscount(m.timeDiscountPct, m.itemDiscountPct)}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function DepositModal({ s, onClose, onDone }: { s: SessionDto; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(100_000);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [note, setNote] = useState('');
  const [key, resetKey] = useStableKey();
  const m = useMutation({
    mutationFn: () => api.post('/deposits', { sessionId: s.sessionId, clientKey: key(), method, amount, note }),
    onSuccess: () => { resetKey(); toast(t('Đã thu cọc')); onDone(); },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Modal open onClose={onClose} title={t('Thu cọc')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Hủy')}</Button><Button onClick={() => m.mutate()} loading={m.isPending} disabled={amount <= 0}>{t('Thu {v}', { v: fmtVnd(amount) })}</Button></>}>
      <div className="space-y-3">
        {s.deposits.length > 0 && <div className="text-sm text-slate-600">{t('Đã cọc')}: {s.deposits.map((d) => fmtVnd(d.amount)).join(' + ')}</div>}
        <Field label={t('Số tiền')}><Input type="number" min={0} step={10000} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))} /></Field>
        <Field label={t('Hình thức')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {PAY_METHODS.map((x) => <option key={x} value={x}>{t(PAY_METHOD_LABELS[x])}</option>)}
          </Select>
        </Field>
        <Field label={t('Ghi chú')}><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function OptionPicker({ item, onClose, onAdd }: { item: MenuItemDto; onClose: () => void; onAdd: (d: Draft) => void }) {
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const chosen = item.options.filter((o) => sel[o.id]);
  return (
    <Modal open onClose={onClose} title={item.name}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Hủy')}</Button><Button onClick={() => onAdd({ key: newKey(), item, qty, note, options: chosen.map((o) => ({ name: o.name, priceDelta: o.priceDelta })) })}>{t('Thêm vào đợt')}</Button></>}>
      <div className="space-y-3">
        <div className="space-y-1">
          {item.options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 p-2 text-sm">
              <input type="checkbox" checked={!!sel[o.id]} onChange={(e) => setSel((s) => ({ ...s, [o.id]: e.target.checked }))} />
              <span className="flex-1">{o.groupName && <span className="text-slate-400">{o.groupName}: </span>}{o.name}</span>
              {o.priceDelta !== 0 && <span className="text-slate-500">{o.priceDelta > 0 ? '+' : ''}{fmtVnd(o.priceDelta)}</span>}
            </label>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Field label={t('Số lượng')} className="w-28"><Input type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value)))} /></Field>
          <Field label={t('Ghi chú')} className="flex-1"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('ít cay, không hành…')} /></Field>
        </div>
      </div>
    </Modal>
  );
}


function TablePicker({ onClose, onPick, busy }: { onClose: () => void; onPick: (id: string) => void; busy: boolean }) {
  const q = useQuery({ queryKey: ['map'], queryFn: () => api.get<TableMapDto>('/map') });
  const free = (q.data?.areas ?? []).flatMap((a) => a.tables.filter((t2) => t2.status === 'free').map((t2) => ({ ...t2, area: a.name })));
  const [pick, setPick] = useState('');
  return (
    <Modal open onClose={onClose} title={t('Đổi sang sân trống')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Hủy')}</Button><Button onClick={() => pick && onPick(pick)} loading={busy} disabled={!pick}>{t('Xác nhận')}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{t('Giờ đã chơi ở sân cũ giữ nguyên giá cũ; từ lúc đổi tính theo bảng giá của sân mới.')}</p>
      {free.length === 0 ? <Empty title={t('Không còn sân trống')} /> : (
        <Select value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">{t('— Chọn sân —')}</option>
          {free.map((tb) => <option key={tb.id} value={tb.id}>{tb.area} · {tb.name} ({tb.typeName} · {fmtVnd(tb.priceNow)}/{t('giờ')})</option>)}
        </Select>
      )}
    </Modal>
  );
}
