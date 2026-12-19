// SPDX-License-Identifier: GPL-3.0-or-later
// Công nợ khách: hóa đơn ghi nợ còn phải thu; thu nợ (không vượt số còn nợ, ghi vào ca đang mở) (BR-M08).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PAY_METHOD_LABELS, PAY_METHODS, type DebtRowDto, type PayMethod } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { useStableKey } from '../lib/live.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Switch } from '../components/ui.tsx';

export default function Debts() {
  const can = useApp((s) => s.can);
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const list = useQuery({ queryKey: ['debts', all], queryFn: () => api.get<DebtRowDto[]>(`/debts${all ? '?all=1' : ''}`) });
  const [row, setRow] = useState<DebtRowDto | null>(null);
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [key, resetKey] = useStableKey();
  const collect = useMutation({
    mutationFn: () => api.post<DebtRowDto>(`/debts/${row!.invoiceId}/collect`, { clientKey: key(), method, amount }),
    onSuccess: () => {
      resetKey();
      void qc.invalidateQueries({ queryKey: ['debts'] });
      toast(t('Đã thu nợ'));
      setRow(null);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const total = (list.data ?? []).reduce((n, d) => n + d.remaining, 0);
  return (
    <div>
      <PageHeader title={t('Công nợ')} subtitle={list.data ? t('{n} khoản · còn phải thu {v}', { n: list.data.filter((d) => d.remaining > 0).length, v: fmtVnd(total) }) : undefined} actions={<Switch checked={all} onChange={setAll} label={t('Hiện cả khoản đã thu đủ')} />} />
      <Card tour="debts-list">
        {!list.data ? (
          <Loading />
        ) : list.data.length === 0 ? (
          <Empty title={t('Không có khoản nợ')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-2">{t('Hóa đơn')}</th>
                  <th>{t('Thời điểm')}</th>
                  <th>{t('Khách')}</th>
                  <th>{t('Lý do')}</th>
                  <th className="text-right">{t('Ghi nợ')}</th>
                  <th className="text-right">{t('Đã thu')}</th>
                  <th className="text-right">{t('Còn nợ')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.data.map((d) => (
                  <tr key={d.invoiceId} className="border-t border-slate-100">
                    <td className="py-2 font-medium">{d.code}</td>
                    <td>{fmtDateTime(d.createdAt)}</td>
                    <td>
                      {d.customerName} <span className="text-slate-500">{d.phone}</span>
                    </td>
                    <td>{d.reason}</td>
                    <td className="text-right tabular-nums">{fmtVnd(d.debt)}</td>
                    <td className="text-right tabular-nums">{fmtVnd(d.collected)}</td>
                    <td className="text-right font-semibold tabular-nums">{fmtVnd(d.remaining)}</td>
                    <td className="text-right">
                      {d.remaining > 0 && can('payment.process') && (
                        <Button
                          size="xs"
                          onClick={() => {
                            setRow(d);
                            setAmount(d.remaining);
                          }}
                        >
                          {t('Thu nợ')}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {row && (
        <Modal
          open
          onClose={() => setRow(null)}
          title={t('Thu nợ {c} · {n}', { c: row.code, n: row.customerName })}
          footer={
            <Button onClick={() => collect.mutate()} loading={collect.isPending} disabled={amount <= 0 || amount > row.remaining}>
              {t('Thu nợ')}
            </Button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Số tiền')} hint={t('Còn nợ {v}', { v: fmtVnd(row.remaining) })}>
              <Input type="number" min={0} step={1000} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
            </Field>
            <Field label={t('Hình thức')}>
              <Select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                {PAY_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {t(PAY_METHOD_LABELS[m])}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
