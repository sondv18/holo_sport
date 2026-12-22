// SPDX-License-Identifier: GPL-3.0-or-later
// Hội viên: ưu đãi % tiền giờ và % tiền đồ; tìm theo tên, số điện thoại, mã.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { MemberDto } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader } from '../components/ui.tsx';

type Form = Omit<MemberDto, 'id' | 'visits' | 'createdAt'> & { id: string | null };
const empty = (): Form => ({ id: null, name: '', phone: '', code: '', timeDiscountPct: 0, itemDiscountPct: 0, note: '', active: true });

export default function Members() {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['members', q], queryFn: () => api.get<MemberDto[]>(`/members?q=${encodeURIComponent(q)}`) });
  const [f, setF] = useState<Form | null>(null);
  const save = useMutation({
    mutationFn: (x: Form) => (x.id ? api.put(`/members/${x.id}`, x) : api.post('/members', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['members'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <div>
      <PageHeader title={t('Hội viên')} actions={can('member.manage') && <Button data-tour="members-add" onClick={() => setF(empty())}><Plus size={16} /> {t('Thêm hội viên')}</Button>} />
      <Card>
        <Input placeholder={t('Tìm tên, số điện thoại, mã…')} value={q} onChange={(e) => setQ(e.target.value)} className="mb-3 max-w-sm" data-tour="members-search" />
        {!list.data ? <Loading /> : list.data.length === 0 ? <Empty title={t('Chưa có hội viên')} /> : (
          <table className="w-full text-sm" data-tour="members-list">
            <thead className="text-left text-slate-500"><tr><th className="py-2">{t('Tên')}</th><th>{t('Điện thoại')}</th><th>{t('Mã')}</th><th>{t('Ưu đãi giờ')}</th><th>{t('Ưu đãi đồ')}</th><th>{t('Lượt chơi')}</th><th /></tr></thead>
            <tbody>
              {list.data.map((m) => (
                <tr key={m.id} className="border-t border-slate-100">
                  <td className="py-2 font-medium">{m.name} {!m.active && <Badge>{t('Ngừng')}</Badge>}</td>
                  <td>{m.phone}</td>
                  <td>{m.code}</td>
                  <td>{m.timeDiscountPct}%</td>
                  <td>{m.itemDiscountPct}%</td>
                  <td>{m.visits}</td>
                  <td className="text-right">{can('member.manage') && <Button size="xs" variant="outline" onClick={() => setF({ ...m })}>{t('Sửa')}</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {f && (
        <Modal open onClose={() => setF(null)} title={f.id ? t('Sửa hội viên') : t('Thêm hội viên')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name}>{t('Lưu')}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên')} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label={t('Điện thoại')}><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label={t('Mã thẻ')}><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
            <Field label={t('Giảm tiền giờ (%)')}><Input type="number" min={0} max={100} value={f.timeDiscountPct} onChange={(e) => setF({ ...f, timeDiscountPct: Number(e.target.value) })} /></Field>
            <Field label={t('Giảm tiền đồ (%)')}><Input type="number" min={0} max={100} value={f.itemDiscountPct} onChange={(e) => setF({ ...f, itemDiscountPct: Number(e.target.value) })} /></Field>
            <Field label={t('Ghi chú')} className="sm:col-span-2"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang hoạt động')}</label>
          </div>
        </Modal>
      )}
    </div>
  );
}
