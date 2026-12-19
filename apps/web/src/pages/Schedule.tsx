// SPDX-License-Identifier: GPL-3.0-or-later
// LỊCH SÂN: lưới sân × khung giờ trong ngày (giờ mở → đóng cửa, bước theo chính sách). Bấm ô trống để đặt
// sân (báo giá + kiểm trùng tức thời), bấm lượt đặt để thu cọc / xác nhận / nhận sân / đổi giờ / đổi sân /
// gia hạn / hủy / không đến. Đặt định kỳ hàng tuần và khóa sân bảo trì ở thanh trên. (BR-B.., BR-X..)
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronLeft, ChevronRight, Repeat, Wrench } from 'lucide-react';
import {
  addDays,
  DOW_LABELS,
  fmtDuration,
  minToHHMM,
  PAY_METHOD_LABELS,
  PAY_METHODS,
  type BookingDto,
  type BookingView,
  type CalendarDto,
  type CalendarItemDto,
  type MemberDto,
  type PayMethod,
  type QuoteDto,
  type SeriesPreviewDto,
  type SessionDto,
} from '@sport/shared';
import { api, ApiError, errMsg } from '../lib/api.ts';
import { useStableKey } from '../lib/live.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd, todayIso } from '../lib/format.ts';
import { useTick, serverNow } from '../lib/clock.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Empty, Field, Input, Loading, Modal, PageHeader, Select, Switch, Textarea, cx } from '../components/ui.tsx';

const SLOT_W = 46;
const ROW_H = 52;

export const VIEW: Record<BookingView, { label: string; color: string; box: string }> = {
  hold: { label: 'Giữ chỗ', color: 'amber', box: 'border-amber-400 bg-amber-100 text-amber-900' },
  expired: { label: 'Hết hạn giữ chỗ', color: 'slate', box: 'border-slate-300 bg-slate-100 text-slate-500' },
  confirmed: { label: 'Đã xác nhận', color: 'blue', box: 'border-blue-400 bg-blue-100 text-blue-900' },
  checked_in: { label: 'Đang chơi', color: 'emerald', box: 'border-emerald-500 bg-emerald-100 text-emerald-900' },
  completed: { label: 'Hoàn thành', color: 'slate', box: 'border-slate-300 bg-slate-200 text-slate-600' },
  cancelled: { label: 'Đã hủy', color: 'red', box: 'border-red-300 bg-red-50 text-red-700' },
  no_show: { label: 'Không đến', color: 'red', box: 'border-red-300 bg-red-50 text-red-700' },
};

const hhmm = (dayStart: number, ms: number) => minToHHMM(Math.round((ms - dayStart) / 60_000) % 1440);

export default function Schedule() {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const [day, setDay] = useState(todayIso());
  const q = useQuery({ queryKey: ['calendar', day], queryFn: () => api.get<CalendarDto>(`/calendar?day=${day}`), refetchInterval: 30_000 });
  const [newAt, setNewAt] = useState<{ tableId: string; start: number } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [series, setSeries] = useState(false);
  const [block, setBlock] = useState(false);
  const now = useTick(30_000);

  const unblock = useMutation({
    mutationFn: (id: string) => api.del(`/blocks/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast(t('Đã mở khóa sân'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });

  const cal = q.data;
  const slots = cal ? Math.max(1, Math.round((cal.to - cal.from) / (cal.slotMinutes * 60_000))) : 0;
  const slotMs = (cal?.slotMinutes ?? 30) * 60_000;
  const x = (ms: number) => ((Math.max(cal!.from, Math.min(cal!.to, ms)) - cal!.from) / slotMs) * SLOT_W;

  // Mở lịch hôm nay: cuộn ngang để giờ hiện tại nằm khoảng giữa khung nhìn (không phải kéo tìm giờ đang chơi).
  const gridRef = useRef<HTMLDivElement>(null);
  const loaded = !!cal && cal.courts.length > 0;
  useEffect(() => {
    const el = gridRef.current;
    if (!loaded || !el || !cal || now < cal.from || now > cal.to) return;
    el.scrollLeft = Math.max(0, x(now) - (el.clientWidth - 160) * 0.35);
    // chỉ khi đổi ngày / tải xong lần đầu, không giật mỗi lần đồng hồ nhích
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, loaded]);

  return (
    <div className="space-y-4">
      <PageHeader
        tour="schedule-header"
        title={t('Lịch sân')}
        subtitle={<Legend />}
        actions={
          <>
            {can('booking.create') && (
              <Button variant="outline" onClick={() => setSeries(true)}>
                <Repeat size={16} /> {t('Đặt định kỳ')}
              </Button>
            )}
            {can('court.maintain') && (
              <Button variant="outline" onClick={() => setBlock(true)}>
                <Wrench size={16} /> {t('Khóa sân bảo trì')}
              </Button>
            )}
          </>
        }
      />
      <div data-tour="schedule-date" className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setDay(addDays(day, -1))} aria-label={t('Ngày trước')}>
          <ChevronLeft size={16} />
        </Button>
        <div className="w-44"><Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        <Button variant="outline" size="sm" onClick={() => setDay(addDays(day, 1))} aria-label={t('Ngày sau')}>
          <ChevronRight size={16} />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDay(todayIso())}>
          {t('Hôm nay')}
        </Button>
        {cal && (
          <span className="text-sm text-slate-600">
            {DOW_LABELS[new Date(day + 'T12:00:00Z').getUTCDay()]} {fmtDate(day)} · {t('{n} lượt đặt', { n: cal.items.length })}
          </span>
        )}
      </div>
      {!cal ? (
        <Loading />
      ) : cal.courts.length === 0 ? (
        <Empty title={t('Chưa có sân')}>{t('Vào Sân & bảng giá để khai báo, hoặc tạo dữ liệu mẫu ở Cài đặt.')}</Empty>
      ) : (
        <div ref={gridRef} data-tour="schedule-grid" className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <div style={{ width: 160 + slots * SLOT_W }}>
            {/* đầu cột giờ */}
            <div className="sticky top-0 z-10 flex border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <div className="sticky left-0 z-20 w-40 shrink-0 border-r border-slate-200 bg-slate-50 px-3 py-2 font-semibold">{t('Sân')}</div>
              {Array.from({ length: slots }, (_, i) => (
                <div key={i} className="shrink-0 border-r border-slate-100 py-2 pl-1" style={{ width: SLOT_W }}>
                  {(i * cal.slotMinutes) % 60 === 0 ? hhmm(cal.dayStart, cal.from + i * slotMs) : ''}
                </div>
              ))}
            </div>
            {cal.courts.map((ct) => (
              <div key={ct.id} className="flex border-b border-slate-100" style={{ height: ROW_H }}>
                <div className="sticky left-0 z-10 w-40 shrink-0 border-r border-slate-200 bg-white px-3 py-1.5">
                  <div className="truncate text-sm font-semibold text-slate-800">{ct.name}</div>
                  <div className="truncate text-[11px] text-slate-500">
                    {ct.typeName}
                    {ct.locked && ` · ${t('Ngừng nhận đặt')}`}
                  </div>
                </div>
                <div className="relative" style={{ width: slots * SLOT_W }}>
                  {Array.from({ length: slots }, (_, i) => {
                    const start = cal.from + i * slotMs;
                    const past = start + slotMs <= now;
                    return (
                      <button
                        key={i}
                        aria-label={`${ct.name} ${hhmm(cal.dayStart, start)}`}
                        disabled={past || ct.locked || !can('booking.create')}
                        onClick={() => setNewAt({ tableId: ct.id, start: Math.max(start, start) })}
                        className={cx('absolute top-0 h-full border-r border-slate-100', past ? 'bg-slate-50' : 'hover:bg-brand-50')}
                        style={{ left: i * SLOT_W, width: SLOT_W }}
                      />
                    );
                  })}
                  {cal.blocks
                    .filter((b) => b.tableId === ct.id)
                    .map((b) => (
                      <button
                        key={b.id}
                        title={b.reason}
                        onClick={() => can('court.maintain') && window.confirm(t('Mở khóa sân ({r})?', { r: b.reason })) && unblock.mutate(b.id)}
                        className="absolute top-1 bottom-1 overflow-hidden rounded-md border border-slate-400 px-1.5 text-left text-[11px] text-slate-700"
                        style={{ left: x(b.start), width: Math.max(8, x(b.end) - x(b.start)), background: 'repeating-linear-gradient(45deg,#e2e8f0,#e2e8f0 6px,#f8fafc 6px,#f8fafc 12px)' }}
                      >
                        <Wrench size={11} className="inline" /> {b.reason}
                      </button>
                    ))}
                  {cal.items
                    .filter((b) => b.tableId === ct.id)
                    .map((b) => (
                      <Item key={b.id} b={b} left={x(b.start)} width={Math.max(10, x(b.end) - x(b.start))} dayStart={cal.dayStart} onClick={() => setOpenId(b.id)} />
                    ))}
                  {now >= cal.from && now <= cal.to && <div className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-red-500" style={{ left: x(now) }} />}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {newAt && cal && <NewBookingModal cal={cal} init={newAt} onClose={() => setNewAt(null)} onCreated={(b) => setOpenId(b.id)} />}
      {openId && cal && <BookingModal id={openId} cal={cal} onClose={() => setOpenId(null)} />}
      {series && cal && <SeriesModal cal={cal} onClose={() => setSeries(false)} />}
      {block && cal && <BlockModal cal={cal} onClose={() => setBlock(false)} />}
    </div>
  );
}

function Item({ b, left, width, dayStart, onClick }: { b: CalendarItemDto; left: number; width: number; dayStart: number; onClick: () => void }) {
  const v = VIEW[b.view];
  return (
    <button onClick={onClick} className={cx('absolute top-1 bottom-1 overflow-hidden rounded-md border-l-4 px-1.5 text-left text-[11px] leading-tight shadow-sm', v.box)} style={{ left, width }} title={`${b.code} · ${b.customerName}`}>
      <div className="truncate font-semibold">
        {b.recurring && <Repeat size={10} className="mr-0.5 inline" />}
        {b.customerName}
      </div>
      <div className="truncate opacity-80">
        {hhmm(dayStart, b.start)}–{hhmm(dayStart, b.end)}
        {b.depositRequired > 0 && ` · ${t('cọc')} ${b.depositPaid >= b.depositRequired ? '✓' : `${Math.round(b.depositPaid / 1000)}k/${Math.round(b.depositRequired / 1000)}k`}`}
      </div>
    </button>
  );
}

function Legend() {
  const keys: BookingView[] = ['hold', 'confirmed', 'checked_in', 'completed'];
  return (
    <span className="flex flex-wrap gap-3 text-xs">
      {keys.map((k) => (
        <span key={k} className="flex items-center gap-1">
          <span className={cx('h-3 w-3 rounded border', VIEW[k].box)} /> {t(VIEW[k].label)}
        </span>
      ))}
      <span className="flex items-center gap-1">
        <Wrench size={12} /> {t('Bảo trì')}
      </span>
    </span>
  );
}

// ---------- chọn giờ trong ngày theo lưới
function useSlotOptions(cal: CalendarDto) {
  return useMemo(() => {
    const slotMs = cal.slotMinutes * 60_000;
    const out: { v: number; label: string }[] = [];
    for (let s = cal.from; s < cal.to; s += slotMs) out.push({ v: s, label: hhmm(cal.dayStart, s) });
    return out;
  }, [cal]);
}

const durations = (slot: number) => Array.from({ length: Math.floor(300 / slot) }, (_, i) => (i + 1) * slot);

function MemberSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const members = useQuery({ queryKey: ['members', ''], queryFn: () => api.get<MemberDto[]>('/members') });
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('— Khách lẻ —')}</option>
      {(members.data ?? [])
        .filter((m) => m.active)
        .map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} {m.phone && `· ${m.phone}`}
          </option>
        ))}
    </Select>
  );
}

function QuoteBox({ tableId, start, end, excludeId }: { tableId: string; start: number; end: number; excludeId?: string }) {
  const q = useQuery({
    queryKey: ['quote', tableId, start, end, excludeId ?? ''],
    queryFn: () => api.get<QuoteDto>(`/bookings/quote?tableId=${tableId}&start=${start}&end=${end}&excludeId=${excludeId ?? ''}`),
    enabled: !!tableId && end > start,
  });
  if (!q.data) return null;
  const d = q.data;
  return (
    <div className={cx('rounded-lg border p-3 text-sm', d.error || d.conflicts.length ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-slate-50')}>
      {d.error ? (
        <div className="text-red-700">{t(d.error)}</div>
      ) : d.conflicts.length ? (
        <div className="text-red-700">{t('Trùng lịch: {c}', { c: d.conflicts.join(', ') })}</div>
      ) : (
        <>
          {d.quote.slices.map((s, i) => (
            <div key={i} className="flex justify-between text-slate-600">
              <span>
                {t(s.label)} · {fmtVnd(s.pricePerHour)}/{t('giờ')} × {fmtDuration(s.billedMs, false)}
              </span>
              <span className="tabular-nums">{fmtVnd(s.amount)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between font-semibold">
            <span>{t('Giá dự kiến')}</span>
            <span className="tabular-nums">{fmtVnd(d.quote.amount)}</span>
          </div>
          {d.depositRequired > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>{t('Cọc yêu cầu')}</span>
              <span className="tabular-nums">{fmtVnd(d.depositRequired)}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function NewBookingModal({ cal, init, onClose, onCreated }: { cal: CalendarDto; init: { tableId: string; start: number }; onClose: () => void; onCreated: (b: BookingDto) => void }) {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const opts = useSlotOptions(cal);
  const [tableId, setTableId] = useState(init.tableId);
  const [start, setStart] = useState(init.start);
  const [mins, setMins] = useState(Math.max(60, cal.slotMinutes));
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [memberId, setMemberId] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [key, resetKey] = useStableKey();
  const end = start + mins * 60_000;
  const save = useMutation({
    mutationFn: () => api.post<BookingDto>('/bookings', { clientKey: key(), tableId, start, end, customerName: name, phone, memberId: memberId || null, note, confirm }),
    onSuccess: (b) => {
      resetKey();
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast(t('Đã đặt sân {c}', { c: b.code }));
      onClose();
      onCreated(b);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Đặt sân')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!name.trim()}>
            {t('Đặt sân')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Sân')} className="sm:col-span-2">
          <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
            {cal.courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.typeName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Bắt đầu ({d})', { d: fmtDate(cal.day) })}>
          <Select value={start} onChange={(e) => setStart(Number(e.target.value))}>
            {opts.map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Thời lượng')}>
          <Select value={mins} onChange={(e) => setMins(Number(e.target.value))}>
            {durations(cal.slotMinutes).map((m) => (
              <option key={m} value={m}>
                {fmtDuration(m * 60_000, false)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Tên khách')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label={t('Điện thoại')}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        </Field>
        <Field label={t('Hội viên')} className="sm:col-span-2">
          <MemberSelect value={memberId} onChange={setMemberId} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {can('booking.override') && (
          <div className="sm:col-span-2">
            <div className="flex items-center gap-2 text-sm text-slate-700"><Switch checked={confirm} onChange={setConfirm} label={t('Xác nhận luôn, không cần cọc (khách quen)')} /><span>{t('Xác nhận luôn, không cần cọc (khách quen)')}</span></div>
          </div>
        )}
        <div className="sm:col-span-2">
          <QuoteBox tableId={tableId} start={start} end={end} />
        </div>
      </div>
    </Modal>
  );
}

// ---------- chi tiết lượt đặt + thao tác
type Action = '' | 'deposit' | 'reschedule' | 'extend' | 'move' | 'cancel' | 'noshow';

export function BookingModal({ id, cal, onClose }: { id: string; cal?: CalendarDto; onClose: () => void }) {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['booking', id], queryFn: () => api.get<BookingDto>(`/bookings/${id}`) });
  const [act, setAct] = useState<Action>('');
  const [key, resetKey] = useStableKey();
  const done = (msg: string) => {
    resetKey();
    setAct('');
    void qc.invalidateQueries({ queryKey: ['calendar'] });
    void qc.invalidateQueries({ queryKey: ['booking', id] });
    void qc.invalidateQueries({ queryKey: ['bookings'] });
    toast(msg);
  };
  const post = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api.post(`/bookings/${id}/${path}`, body ?? {}),
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const checkin = useMutation({
    mutationFn: () => api.post<SessionDto>(`/bookings/${id}/checkin`, { clientKey: key() }),
    onSuccess: (s) => {
      resetKey();
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      nav(`/session/${s.sessionId}`);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const b = q.data;
  const run = (path: string, body: unknown, msg: string) => post.mutate({ path, body }, { onSuccess: () => done(msg) });
  const waiting = b && (b.view === 'hold' || b.view === 'confirmed' || b.view === 'expired');
  return (
    <Modal open onClose={onClose} wide title={b ? `${b.code} · ${b.customerName}` : t('Lượt đặt sân')}>
      {!b ? (
        <Loading />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge color={VIEW[b.view].color}>{t(VIEW[b.view].label)}</Badge>
            {b.seriesCode && (
              <Badge color="violet">
                <Repeat size={11} className="mr-1 inline" />
                {b.seriesCode}
              </Badge>
            )}
            <span className="text-sm text-slate-600">
              {b.tableName} · {b.typeName} · {fmtDateTime(b.start)} → {fmtDateTime(b.end)} ({fmtDuration(b.end - b.start, false)})
            </span>
          </div>
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <Info label={t('Khách')}>
              {b.customerName} {b.phone && `· ${b.phone}`} {b.memberName && `· ${b.memberName}`}
            </Info>
            <Info label={t('Nguồn')}>{t(SOURCE[b.source] ?? b.source)}</Info>
            <Info label={t('Giá dự kiến')}>{fmtVnd(b.quoteAmount)}</Info>
            <Info label={t('Cọc')}>
              {fmtVnd(b.depositPaid)} / {fmtVnd(b.depositRequired)}
            </Info>
            {b.view === 'hold' && b.holdUntil && <Info label={t('Giữ chỗ đến')}>{fmtDateTime(b.holdUntil)}</Info>}
            {b.note && <Info label={t('Ghi chú')}>{b.note}</Info>}
            {b.cancelReason && <Info label={t('Lý do hủy')}>{b.cancelReason}</Info>}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {waiting && can('table.manage') && (
              <Button onClick={() => checkin.mutate()} loading={checkin.isPending}>
                <CalendarClock size={16} /> {t('Nhận sân')}
              </Button>
            )}
            {b.sessionId && b.view === 'checked_in' && <Button onClick={() => nav(`/session/${b.sessionId}`)}>{t('Mở phiên chơi')}</Button>}
            {waiting && b.view !== 'expired' && can('payment.process') && (
              <Button variant="outline" onClick={() => setAct('deposit')}>
                {t('Thu cọc')}
              </Button>
            )}
            {(b.view === 'hold' || b.view === 'expired') && can('booking.override') && (
              <Button variant="outline" onClick={() => run('confirm', {}, t('Đã xác nhận'))}>
                {t('Xác nhận không cọc')}
              </Button>
            )}
            {(waiting || b.view === 'checked_in') && can('booking.edit') && (
              <>
                {b.view !== 'checked_in' && (
                  <Button variant="outline" onClick={() => setAct('reschedule')}>
                    {t('Đổi giờ')}
                  </Button>
                )}
                <Button variant="outline" onClick={() => setAct('move')}>
                  {t('Đổi sân')}
                </Button>
                <Button variant="outline" onClick={() => setAct('extend')}>
                  {t('Gia hạn')}
                </Button>
              </>
            )}
            {waiting && can('booking.cancel') && (
              <>
                <Button variant="outline" onClick={() => setAct('noshow')}>
                  {t('Không đến')}
                </Button>
                <Button variant="danger" onClick={() => setAct('cancel')}>
                  {t('Hủy đặt')}
                </Button>
              </>
            )}
          </div>
          {act && <ActionForm act={act} b={b} cal={cal} pending={post.isPending} onRun={(path, body, msg) => run(path, { clientKey: key(), ...body }, msg)} />}
        </div>
      )}
    </Modal>
  );
}

const SOURCE: Record<string, string> = { phone: 'Điện thoại', online: 'Trực tuyến', walk_in: 'Vãng lai', recurring: 'Định kỳ' };

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="font-medium text-slate-800">{children}</div>
    </div>
  );
}

function ActionForm({ act, b, cal, pending, onRun }: { act: Action; b: BookingDto; cal?: CalendarDto; pending: boolean; onRun: (path: string, body: Record<string, unknown>, msg: string) => void }) {
  const courts = useQuery({ queryKey: ['tables'], queryFn: () => api.get<{ id: string; name: string; active: boolean }[]>('/tables') });
  const policy = useQuery({ queryKey: ['policy'], queryFn: () => api.get<{ slotMinutes: number; freeCancelHours: number; lateCancelRefundPct: number; noShowRefundPct: number }>('/policy') });
  const slot = policy.data?.slotMinutes ?? cal?.slotMinutes ?? 30;
  const [amount, setAmount] = useState(Math.max(0, b.depositRequired - b.depositPaid));
  const [method, setMethod] = useState<PayMethod>('cash');
  const [reason, setReason] = useState('');
  const [tableId, setTableId] = useState(b.tableId);
  const [kind, setKind] = useState<'customer' | 'venue'>('customer');
  const [mins, setMins] = useState(slot);
  const [date, setDate] = useState(() => new Date(b.start).toISOString().slice(0, 10));
  const [startHHMM, setStartHHMM] = useState(() => hhmmLocal(b.start));
  const [dur, setDur] = useState(Math.round((b.end - b.start) / 60_000));
  const newStart = useMemo(() => {
    const [h, m] = startHHMM.split(':').map(Number);
    const d = new Date(`${date}T00:00:00`);
    d.setHours(h ?? 0, m ?? 0, 0, 0);
    return d.getTime();
  }, [date, startHHMM]);
  const hoursLeft = (b.start - serverNow()) / 3_600_000;
  const p = policy.data;
  const box = 'space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3';
  const methodSel = (
    <Field label={t('Hình thức')}>
      <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
        {PAY_METHODS.map((m) => (
          <option key={m} value={m}>
            {t(PAY_METHOD_LABELS[m])}
          </option>
        ))}
      </Select>
    </Field>
  );
  const reasonIn = (
    <Field label={t('Lý do')}>
      <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
    </Field>
  );
  const courtSel = (
    <Field label={t('Sân')}>
      <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
        {(courts.data ?? [])
          .filter((c) => c.active)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
      </Select>
    </Field>
  );
  if (act === 'deposit')
    return (
      <div className={box}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Số tiền cọc')}>
            <Input type="number" min={0} step={1000} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          </Field>
          {methodSel}
        </div>
        <Button loading={pending} disabled={amount <= 0} onClick={() => onRun('deposit', { amount, method }, t('Đã thu cọc'))}>
          {t('Thu cọc')}
        </Button>
      </div>
    );
  if (act === 'reschedule')
    return (
      <div className={box}>
        <div className="grid gap-3 sm:grid-cols-4">
          {courtSel}
          <Field label={t('Ngày')}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={t('Bắt đầu')}>
            <Input type="time" step={slot * 60} value={startHHMM} onChange={(e) => setStartHHMM(e.target.value)} />
          </Field>
          <Field label={t('Thời lượng')}>
            <Select value={dur} onChange={(e) => setDur(Number(e.target.value))}>
              {durations(slot).map((m) => (
                <option key={m} value={m}>
                  {fmtDuration(m * 60_000, false)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <QuoteBox tableId={tableId} start={newStart} end={newStart + dur * 60_000} excludeId={b.id} />
        {reasonIn}
        <Button loading={pending} disabled={reason.trim().length < 3} onClick={() => onRun('reschedule', { tableId, start: newStart, end: newStart + dur * 60_000, reason }, t('Đã đổi lịch'))}>
          {t('Lưu đổi lịch')}
        </Button>
      </div>
    );
  if (act === 'move')
    return (
      <div className={box}>
        {courtSel}
        {reasonIn}
        <Button loading={pending} disabled={reason.trim().length < 3 || tableId === b.tableId} onClick={() => onRun('move', { tableId, reason }, t('Đã đổi sân'))}>
          {t('Đổi sân')}
        </Button>
      </div>
    );
  if (act === 'extend')
    return (
      <div className={box}>
        <Field label={t('Thêm')}>
          <Select value={mins} onChange={(e) => setMins(Number(e.target.value))}>
            {durations(slot)
              .slice(0, 6)
              .map((m) => (
                <option key={m} value={m}>
                  {fmtDuration(m * 60_000, false)}
                </option>
              ))}
          </Select>
        </Field>
        <p className="text-xs text-slate-500">{t('Chỉ gia hạn được khi khung kế tiếp trên sân còn trống.')}</p>
        <Button loading={pending} onClick={() => onRun('extend', { minutes: mins }, t('Đã gia hạn'))}>
          {t('Gia hạn')}
        </Button>
      </div>
    );
  if (act === 'cancel')
    return (
      <div className={box}>
        <Field label={t('Bên hủy')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value as 'customer' | 'venue')}>
            <option value="customer">{t('Khách hủy')}</option>
            <option value="venue">{t('Sân hủy (mưa, sân hỏng) — hoàn toàn bộ cọc')}</option>
          </Select>
        </Field>
        {p && b.depositPaid > 0 && (
          <p className="text-sm text-slate-600">
            {kind === 'venue' || hoursLeft >= p.freeCancelHours
              ? t('Hoàn toàn bộ cọc {v}', { v: fmtVnd(b.depositPaid) })
              : t('Hủy trong vòng {h} giờ trước giờ chơi: hoàn {p}% cọc, phần còn lại thành phí hủy', { h: p.freeCancelHours, p: p.lateCancelRefundPct })}
          </p>
        )}
        {b.depositPaid > 0 && methodSel}
        {reasonIn}
        <Button variant="danger" loading={pending} disabled={reason.trim().length < 3} onClick={() => onRun('cancel', { kind, reason, method }, t('Đã hủy lượt đặt'))}>
          {t('Xác nhận hủy')}
        </Button>
      </div>
    );
  if (act === 'noshow')
    return (
      <div className={box}>
        {p && b.depositPaid > 0 && <p className="text-sm text-slate-600">{t('Khách không đến: hoàn {p}% cọc', { p: p.noShowRefundPct })}</p>}
        {b.depositPaid > 0 && methodSel}
        {reasonIn}
        <Button variant="danger" loading={pending} onClick={() => onRun('no-show', { reason, method }, t('Đã ghi nhận khách không đến'))}>
          {t('Đánh dấu không đến')}
        </Button>
      </div>
    );
  return null;
}

const hhmmLocal = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// ---------- đặt định kỳ
function SeriesModal({ cal, onClose }: { cal: CalendarDto; onClose: () => void }) {
  const qc = useQueryClient();
  const [tableId, setTableId] = useState(cal.courts[0]?.id ?? '');
  const [dow, setDow] = useState(new Date(cal.day + 'T12:00:00Z').getUTCDay());
  const [startMin, setStartMin] = useState(19 * 60);
  const [dur, setDur] = useState(90);
  const [fromDay, setFromDay] = useState(cal.day);
  const [toDay, setToDay] = useState(addDays(cal.day, 7 * 8));
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [memberId, setMemberId] = useState('');
  const [note, setNote] = useState('');
  const [skip, setSkip] = useState(false);
  const [preview, setPreview] = useState<SeriesPreviewDto | null>(null);
  const [key, resetKey] = useStableKey();
  const body = () => ({ clientKey: key(), tableId, dow, startMin, durationMin: dur, fromDay, toDay, customerName: name || '—', phone, memberId: memberId || null, note, skipConflicts: skip });
  const pv = useMutation({ mutationFn: () => api.post<SeriesPreviewDto>('/series/preview', body()), onSuccess: setPreview, onError: (e) => toast(errMsg(e), 'error') });
  const save = useMutation({
    mutationFn: () => api.post<{ code: string; created: number }>('/series', body()),
    onSuccess: (s) => {
      resetKey();
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast(t('Đã tạo lịch định kỳ {c}: {n} buổi', { c: s.code, n: s.created }));
      onClose();
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const startOpts = useMemo(() => {
    const out: number[] = [];
    const openMin = Math.round((cal.from - cal.dayStart) / 60_000);
    const closeMin = Math.round((cal.to - cal.dayStart) / 60_000);
    for (let m = openMin; m < Math.min(1440, closeMin); m += cal.slotMinutes) out.push(m);
    return out;
  }, [cal]);
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('Đặt định kỳ hàng tuần')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button variant="outline" onClick={() => pv.mutate()} loading={pv.isPending}>
            {t('Xem trước')}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!name.trim() || !preview}>
            {t('Tạo lịch')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Sân')}>
          <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
            {cal.courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Thứ')}>
          <Select value={dow} onChange={(e) => setDow(Number(e.target.value))}>
            {DOW_LABELS.map((l, i) => (
              <option key={i} value={i}>
                {t(l)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Giờ bắt đầu')}>
          <Select value={startMin} onChange={(e) => setStartMin(Number(e.target.value))}>
            {startOpts.map((m) => (
              <option key={m} value={m}>
                {minToHHMM(m)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Thời lượng')}>
          <Select value={dur} onChange={(e) => setDur(Number(e.target.value))}>
            {durations(cal.slotMinutes).map((m) => (
              <option key={m} value={m}>
                {fmtDuration(m * 60_000, false)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Từ ngày')}>
          <Input type="date" value={fromDay} onChange={(e) => setFromDay(e.target.value)} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={toDay} onChange={(e) => setToDay(e.target.value)} />
        </Field>
        <Field label={t('Tên khách / đội')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('Điện thoại')}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label={t('Hội viên')}>
          <MemberSelect value={memberId} onChange={setMemberId} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-3">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="sm:col-span-3">
          <div className="flex items-center gap-2 text-sm text-slate-700"><Switch checked={skip} onChange={setSkip} label={t('Bỏ qua các buổi trùng lịch (tạo các buổi còn lại)')} /><span>{t('Bỏ qua các buổi trùng lịch (tạo các buổi còn lại)')}</span></div>
        </div>
      </div>
      {preview && (
        <div className="mt-4">
          <div className="mb-2 text-sm font-semibold">
            {t('{n} buổi · {c} buổi trùng · tổng dự kiến {v}', { n: preview.occurrences.length, c: preview.conflicts, v: fmtVnd(preview.total) })}
          </div>
          <div className="max-h-60 overflow-y-auto rounded border border-slate-200">
            <table className="w-full text-sm">
              <tbody>
                {preview.occurrences.map((o) => (
                  <tr key={o.day} className={cx('border-t border-slate-100', o.conflict && 'bg-red-50 text-red-700')}>
                    <td className="px-2 py-1">{fmtDate(o.day)}</td>
                    <td className="px-2 tabular-nums">{fmtVnd(o.amount)}</td>
                    <td className="px-2">{o.conflict ? t('Trùng: {c}', { c: o.conflict }) : t('Trống')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------- khóa sân bảo trì
function BlockModal({ cal, onClose }: { cal: CalendarDto; onClose: () => void }) {
  const qc = useQueryClient();
  const opts = useSlotOptions(cal);
  const [tableId, setTableId] = useState(cal.courts[0]?.id ?? '');
  const [start, setStart] = useState(opts[0]?.v ?? cal.from);
  const [end, setEnd] = useState(cal.to);
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: (force: boolean) => api.post<{ affected: string[] }>('/blocks', { tableId, start, end, reason, force }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      toast(r.affected.length ? t('Đã khóa sân. Cần xử lý {n} lượt đặt: {c}', { n: r.affected.length, c: r.affected.join(', ') }) : t('Đã khóa sân'));
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'COURT_BOOKED' && window.confirm(`${errMsg(e)}\n\n${t('Vẫn khóa sân?')}`)) save.mutate(true);
      else toast(errMsg(e), 'error');
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Khóa sân bảo trì ({d})', { d: fmtDate(cal.day) })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => save.mutate(false)} loading={save.isPending} disabled={reason.trim().length < 3 || end <= start}>
            {t('Khóa sân')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Sân')}>
          <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
            {cal.courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Từ')}>
          <Select value={start} onChange={(e) => setStart(Number(e.target.value))}>
            {opts.map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Đến')}>
          <Select value={end} onChange={(e) => setEnd(Number(e.target.value))}>
            {[...opts.slice(1), { v: cal.to, label: hhmm(cal.dayStart, cal.to) }].map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Lý do (bảo trì, mưa, sân hỏng…)')} className="sm:col-span-3">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
