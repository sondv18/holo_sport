// SPDX-License-Identifier: GPL-3.0-or-later
// Thanh toán phiên chơi: tiền giờ từng đoạn giá + đồ + thuê dụng cụ − ưu đãi hội viên − giảm giá (có lý
// do) − cọc; chia tiền nhóm (chia đều hoặc mỗi người một khoản), nhiều hình thức; in hóa đơn.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Printer, Trash2, Users } from 'lucide-react';
import { fmtDuration, PAY_METHOD_LABELS, PAY_METHODS, REPORT_LABELS, type BillDto, type InvoiceDto, type PayMethod } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { useStableKey } from '../lib/live.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, PageHeader, Select, Switch } from '../components/ui.tsx';

type Pay = { method: PayMethod; amount: number; payer: string };

/** Chia đều số tiền cho n người, làm tròn lên bội 1.000đ, người cuối trả phần còn lại. */
export function splitEven(total: number, n: number): number[] {
  if (n <= 1) return [total];
  const each = Math.ceil(total / n / 1000) * 1000;
  const out = Array.from({ length: n }, () => each);
  out[n - 1] = Math.max(0, total - each * (n - 1));
  return out;
}

export default function Payment() {
  const { sessionId } = useParams();
  const nav = useNavigate();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['bill', sessionId], queryFn: () => api.get<BillDto>(`/sessions/${sessionId}/bill`), enabled: !!sessionId, refetchInterval: 15_000 });
  const [discount, setDiscount] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [note, setNote] = useState('');
  const [rawPays, setRawPays] = useState<Pay[]>([{ method: 'cash', amount: 0, payer: '' }]);
  // Chưa sửa gì: một người trả, số tiền tự bằng số còn phải thu.
  const [auto, setAuto] = useState(true);
  const [done, setDone] = useState<InvoiceDto | null>(null);
  const [debt, setDebt] = useState(false);
  const [debtReason, setDebtReason] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [key, resetKey] = useStableKey();

  const subtotal = q.data?.subtotal ?? 0;
  const total = Math.max(0, subtotal - discount);
  const due = Math.max(0, total - (q.data?.depositTotal ?? 0));
  const pays: Pay[] = auto && rawPays.length === 1 ? [{ ...rawPays[0]!, amount: due }] : rawPays;
  const setPays = (f: Pay[] | ((p: Pay[]) => Pay[])) => {
    setAuto(false);
    setRawPays(typeof f === 'function' ? f(pays) : f);
  };
  const paid = pays.reduce((n, p) => n + (p.amount || 0), 0);
  const change = Math.max(0, paid + (q.data?.depositTotal ?? 0) - total);

  const pay = useMutation({
    mutationFn: () => api.post<InvoiceDto>('/pay', { sessionId, clientKey: key(), discount, discountReason, note, payments: pays.filter((p) => p.amount > 0), allowDebt: debt, debtReason, customerName }),
    onSuccess: (inv) => {
      resetKey();
      setDone(inv);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });

  const split = (n: number) => setPays(splitEven(due, n).map((amount, i) => ({ method: 'cash', amount, payer: n > 1 ? t('Người {n}', { n: i + 1 }) : '' })));

  if (done) return <InvoiceView inv={done} onBack={() => nav('/map')} />;
  if (!q.data) return <Loading />;
  const b = q.data;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title={t('Thanh toán {code}', { code: b.code })}
        subtitle={`${b.tableName} · ${fmtDateTime(b.openedAt)} → ${fmtDateTime(b.closedAt)}`}
        back={
          <Button variant="ghost" size="sm" onClick={() => nav(`/session/${sessionId}`)}>
            ← {t('Về phiên chơi')}
          </Button>
        }
      />
      {b.timerState !== 'stopped' && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">{t('Đồng hồ vẫn đang chạy; khi xác nhận thu tiền sẽ tự dừng giờ và tính lại theo giờ máy chủ.')}</div>}
      {b.booking && (
        <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
          {t('Lượt đặt {c} · {n} · {a} → {b}', { c: b.booking.code, n: b.booking.customerName, a: fmtDateTime(b.booking.start), b: fmtDateTime(b.booking.end) })}
          {b.booking.lateMs > 0 && <div>{t('Đến muộn {m} phút: vẫn tính trọn khung đã đặt', { m: Math.round(b.booking.lateMs / 60_000) })}</div>}
          {b.booking.earlyLeaveMs > 0 && <div>{t('Về sớm {m} phút: vẫn tính trọn khung đã đặt', { m: Math.round(b.booking.earlyLeaveMs / 60_000) })}</div>}
          {b.booking.overtimeMs > 0 && (
            <div>
              {b.booking.overtimeWaived
                ? t('Chơi quá {m} phút, trong ân hạn: không tính thêm', { m: Math.round(b.booking.overtimeMs / 60_000) })
                : t('Chơi quá {m} phút: tính theo giờ thực tế', { m: Math.round(b.booking.overtimeMs / 60_000) })}
            </div>
          )}
        </div>
      )}
      {b.pendingCount > 0 && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">{t('Còn {n} suất chưa mang ra sân.', { n: b.pendingCount })}</div>}
      <Card title={t('Tiền giờ · {d}', { d: fmtDuration(b.playMs, false) })}>
        <div className="space-y-1 text-sm">
          {b.timeLines.map((l, i) => (
            <div key={i} className="flex justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
              <span>
                {l.tableName} · {t(l.label)} {l.peak && <Badge color="red">{t('Cao điểm')}</Badge>}
                <span className="block text-xs text-slate-500">
                  {fmtDuration(l.billedMs, false)} × {fmtVnd(l.pricePerHour)}/{t('giờ')}
                </span>
              </span>
              <span className="tabular-nums">{fmtVnd(l.amount)}</span>
            </div>
          ))}
          {b.timeRounding !== 0 && <Row label={t('Làm tròn tiền giờ')} value={fmtVnd(b.timeRounding)} />}
          {b.timeRule === 'minimum' && <div className="text-xs text-amber-600">{t('Áp dụng thời gian tính tối thiểu')}</div>}
          {b.timeRule === 'grace' && <div className="text-xs text-emerald-600">{t('Chơi dưới thời gian miễn phí, không tính tiền giờ')}</div>}
          <Row label={t('Cộng tiền giờ')} value={fmtVnd(b.timeAmount)} bold />
        </div>
      </Card>
      {b.lines.length > 0 && (
        <Card title={t(REPORT_LABELS.goodsAndRental)}>
          <div className="space-y-1 text-sm">
            {b.lines.map((l, i) => (
              <div key={i} className="flex justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
                <span>
                  {l.name} <span className="text-slate-400">× {l.qty}</span>
                </span>
                <span className="tabular-nums">{fmtVnd(l.amount)}</span>
              </div>
            ))}
            <Row label={t('Cộng tiền đồ')} value={fmtVnd(b.itemsAmount)} bold />
          </div>
        </Card>
      )}
      <Card title={t('Thu tiền')}>
        <div className="space-y-3">
          {b.memberDiscount > 0 && <Row label={t('Ưu đãi hội viên {name}', { name: b.memberName })} value={`−${fmtVnd(b.memberDiscount)}`} />}
          <Row label={t('Tạm tính')} value={fmtVnd(subtotal)} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Giảm giá (đồng)')}>
              <Input type="number" min={0} value={discount} disabled={!can('order.price')} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))} />
            </Field>
            <Field label={t('Lý do giảm giá')}>
              <Input value={discountReason} disabled={!can('order.price') || discount <= 0} onChange={(e) => setDiscountReason(e.target.value)} placeholder={t('bắt buộc khi có giảm giá')} />
            </Field>
          </div>
          <div className="flex items-center justify-between text-lg font-bold">
            <span>{t('Tổng thanh toán')}</span>
            <span className="tabular-nums text-brand-700">{fmtVnd(total)}</span>
          </div>
          {b.depositTotal > 0 && <Row label={t('Trừ tiền cọc')} value={`−${fmtVnd(b.depositTotal)}`} />}
          <div className="flex items-center justify-between font-semibold">
            <span>{t('Còn phải thu')}</span>
            <span className="tabular-nums">{fmtVnd(due)}</span>
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-sm font-medium text-slate-700">
                <Users size={16} /> {t('Chia tiền nhóm')}
              </span>
              <div className="flex flex-wrap gap-1">
                {[1, 2, 3, 4].map((n) => (
                  <Button key={n} size="xs" variant="outline" onClick={() => split(n)}>
                    {n === 1 ? t('Một người trả') : t('Chia {n}', { n })}
                  </Button>
                ))}
                <Button size="xs" variant="outline" onClick={() => setPays((p) => [...p, { method: 'transfer', amount: 0, payer: '' }])}>
                  <Plus size={14} />
                </Button>
              </div>
            </div>
            {pays.map((p, idx) => (
              <div key={idx} className="flex gap-2">
                <Input className="w-32" value={p.payer} placeholder={t('Người trả')} onChange={(e) => setPays((ps) => ps.map((x, i) => (i === idx ? { ...x, payer: e.target.value } : x)))} />
                <Select className="w-36" value={p.method} onChange={(e) => setPays((ps) => ps.map((x, i) => (i === idx ? { ...x, method: e.target.value as PayMethod } : x)))}>
                  {PAY_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {t(PAY_METHOD_LABELS[m])}
                    </option>
                  ))}
                </Select>
                <Input type="number" min={0} value={p.amount} onChange={(e) => setPays((ps) => ps.map((x, i) => (i === idx ? { ...x, amount: Math.max(0, Number(e.target.value)) } : x)))} />
                {pays.length > 1 && (
                  <Button size="sm" variant="ghost" onClick={() => setPays((ps) => ps.filter((_, i) => i !== idx))}>
                    <Trash2 size={16} />
                  </Button>
                )}
              </div>
            ))}
          </div>
          <Field label={t('Ghi chú hóa đơn')}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('không bắt buộc')} />
          </Field>
          <Row label={t('Khách trả')} value={fmtVnd(paid)} />
          {change > 0 && (
            <div className="flex items-center justify-between text-sm font-semibold text-emerald-600">
              <span>{t('Tiền thối / hoàn cọc')}</span>
              <span className="tabular-nums">{fmtVnd(change)}</span>
            </div>
          )}
          {paid < due && <Badge color="amber">{t('Còn thiếu {v}', { v: fmtVnd(due - paid) })}</Badge>}
          {paid < due && can('payment.debt') && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <div className="flex items-center gap-2 text-sm text-slate-700"><Switch checked={debt} onChange={setDebt} label={t('Ghi nợ phần còn thiếu')} /><span>{t('Ghi nợ phần còn thiếu')}</span></div>
              {debt && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label={t('Tên khách nợ')}>
                    <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={b.booking?.customerName || b.memberName} />
                  </Field>
                  <Field label={t('Lý do ghi nợ')}>
                    <Input value={debtReason} onChange={(e) => setDebtReason(e.target.value)} />
                  </Field>
                </div>
              )}
            </div>
          )}
          <Button className="w-full" onClick={() => pay.mutate()} loading={pay.isPending} disabled={(paid < due && !(debt && debtReason.trim().length >= 3)) || (discount > 0 && discountReason.trim().length < 3)}>
            {debt && paid < due ? t('Xác nhận thu {v}, ghi nợ {d}', { v: fmtVnd(paid), d: fmtVnd(due - paid) }) : t('Xác nhận thu {v}', { v: fmtVnd(due) })}
          </Button>
        </div>
      </Card>
    </div>
  );
}

export function InvoiceView({ inv, onBack }: { inv: InvoiceDto; onBack?: () => void }) {
  const b = inv.bill;
  return (
    <div className="mx-auto max-w-md">
      <PageHeader title={inv.kind === 'adjust' ? t('Chứng từ điều chỉnh {code}', { code: inv.code }) : inv.kind === 'forfeit' ? t('Phí hủy sân {code}', { code: inv.code }) : t('Hóa đơn {code}', { code: inv.code })} subtitle={`${b?.tableName ?? ''} · ${fmtDateTime(inv.createdAt)}`} />
      <Card>
        <div className="space-y-1 text-sm">
          {inv.refCode && <Row label={t('Điều chỉnh cho hóa đơn')} value={inv.refCode} />}
          {b && <Row label={t('Giờ chơi')} value={fmtDuration(b.playMs, false)} />}
          {b?.timeLines.map((l, i) => <Row key={i} label={`${l.tableName} · ${t(l.label)}`} value={fmtVnd(l.amount)} />)}
          {inv.timeAmount > 0 && <Row label={t('Tiền giờ')} value={fmtVnd(inv.timeAmount)} />}
          {b?.lines.map((l, i) => <Row key={`i${i}`} label={`${l.name} × ${l.qty}`} value={fmtVnd(l.amount)} />)}
          {inv.memberDiscount > 0 && <Row label={t('Ưu đãi hội viên')} value={`−${fmtVnd(inv.memberDiscount)}`} />}
          {inv.discount > 0 && <Row label={`${t('Giảm giá')} (${inv.discountReason})`} value={`−${fmtVnd(inv.discount)}`} />}
          <Row label={t('Tổng thanh toán')} value={fmtVnd(inv.total)} bold />
          {inv.debt > 0 && <Row label={t('Ghi nợ · {n}', { n: inv.customerName })} value={`${fmtVnd(inv.debt - inv.debtCollected)} / ${fmtVnd(inv.debt)}`} />}
          {inv.depositApplied > 0 && <Row label={t('Đã cọc')} value={fmtVnd(inv.depositApplied)} />}
          {inv.payments
            .filter((p) => p.kind === 'payment' || p.kind === 'adjust')
            .map((p, i) => (
              <Row key={`p${i}`} label={`${p.payer || t(PAY_METHOD_LABELS[p.method])}${p.payer ? ' · ' + t(PAY_METHOD_LABELS[p.method]) : ''}`} value={fmtVnd(p.amount)} />
            ))}
          {inv.change > 0 && <Row label={t('Tiền thối / hoàn cọc')} value={fmtVnd(inv.change)} bold />}
          {inv.note && <div className="pt-2 text-xs text-slate-500">{inv.note}</div>}
          {inv.adjustments.map((a) => (
            <div key={a.id} className="text-xs text-amber-700">
              {a.code}: {fmtVnd(a.total)} · {a.note}
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2 print:hidden">
          <Button variant="outline" className="flex-1" onClick={() => window.print()}>
            <Printer size={16} /> {t('In')}
          </Button>
          {onBack && (
            <Button className="flex-1" onClick={onBack}>
              {t('Về sơ đồ sân')}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
