// SPDX-License-Identifier: GPL-3.0-or-later
// Nước uống, đồ cho thuê (vợt, bóng), dịch vụ thêm: nhóm món (giá, trạm chế biến, tùy chọn, còn/hết).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { ITEM_KIND_LABELS, ITEM_KINDS, STATIONS, STATION_LABELS, type CategoryDto, type ItemKind, type MenuItemDto } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Switch, Tabs, Textarea } from '../components/ui.tsx';

export default function Menu() {
  const [tab, setTab] = useState<'items' | 'categories'>('items');
  return (
    <div>
      <PageHeader title={t('Nước & dụng cụ')} />
      <Tabs tour="menu-tabs" value={tab} onChange={setTab} items={[{ id: 'items', label: t('Mặt hàng') }, { id: 'categories', label: t('Nhóm hàng') }]} />
      {tab === 'items' ? <Items /> : <Categories />}
    </div>
  );
}

type CatForm = { id: string | null; name: string; sort: number; active: boolean };

function Categories() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['menu-categories'], queryFn: () => api.get<CategoryDto[]>('/menu/categories') });
  const [f, setF] = useState<CatForm | null>(null);
  const save = useMutation({
    mutationFn: (x: CatForm) => (x.id ? api.put(`/menu/categories/${x.id}`, x) : api.post('/menu/categories', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['menu-categories'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Card title={t('Nhóm hàng')} actions={<Button size="sm" onClick={() => setF({ id: null, name: '', sort: 0, active: true })}><Plus size={16} /> {t('Thêm nhóm')}</Button>}>
      {!q.data ? <Loading /> : q.data.length === 0 ? <Empty title={t('Chưa có nhóm hàng')} /> : (
        <div className="divide-y divide-slate-100">
          {q.data.map((c) => (
            <div key={c.id} className="flex items-center gap-2 py-2">
              <span className="font-medium">{c.name}</span>
              {!c.active && <Badge color="slate">{t('Ẩn')}</Badge>}
              <Button className="ml-auto" size="xs" variant="outline" onClick={() => setF({ id: c.id, name: c.name, sort: c.sort, active: c.active })}>{t('Sửa')}</Button>
            </div>
          ))}
        </div>
      )}
      {f && (
        <Modal open onClose={() => setF(null)} title={f.id ? t('Sửa nhóm') : t('Thêm nhóm')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name}>{t('Lưu')}</Button></>}>
          <div className="space-y-3">
            <Field label={t('Tên nhóm')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Khai vị, Món chính, Đồ uống…" /></Field>
            <Field label={t('Thứ tự hiển thị')}><Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}</label>
          </div>
        </Modal>
      )}
    </Card>
  );
}

type ItemForm = {
  id: string | null;
  categoryId: string;
  name: string;
  kind: ItemKind;
  unit: string;
  price: number;
  station: string;
  noCook: boolean;
  available: boolean;
  prepMinutes: number;
  note: string;
  sort: number;
  active: boolean;
  options: { groupName: string; name: string; priceDelta: number; sort: number }[];
};

function Items() {
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ['menu-categories'], queryFn: () => api.get<CategoryDto[]>('/menu/categories') });
  const q = useQuery({ queryKey: ['menu-items'], queryFn: () => api.get<MenuItemDto[]>('/menu/items') });
  const [f, setF] = useState<ItemForm | null>(null);
  // Gom món theo nhóm, giữ thứ tự nhóm; món thuộc nhóm đã xóa dồn vào "Khác".
  const groups: { id: string; name: string; items: MenuItemDto[] }[] = [];
  if (q.data && cats.data) {
    for (const c of cats.data) {
      const items = q.data.filter((it) => it.categoryId === c.id);
      if (items.length) groups.push({ id: c.id, name: c.name, items });
    }
    const known = new Set(cats.data.map((c) => c.id));
    const orphan = q.data.filter((it) => !known.has(it.categoryId));
    if (orphan.length) groups.push({ id: '__other', name: t('Khác'), items: orphan });
  }
  const refresh = () => void qc.invalidateQueries({ queryKey: ['menu-items'] });
  const save = useMutation({
    mutationFn: (x: ItemForm) => (x.id ? api.put(`/menu/items/${x.id}`, x) : api.post('/menu/items', x)),
    onSuccess: () => {
      refresh();
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const avail = useMutation({
    mutationFn: ({ id, available }: { id: string; available: boolean }) => api.post(`/menu/items/${id}/availability`, { available }),
    onSuccess: refresh,
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const firstCat = cats.data?.[0]?.id ?? '';
  const openNew = () => setF({ id: null, categoryId: firstCat, name: '', kind: 'drink', unit: '', price: 0, station: 'quay', noCook: false, available: true, prepMinutes: 0, note: '', sort: 0, active: true, options: [] });
  return (
    <Card tour="menu-items" title={t('Mặt hàng')} actions={<Button size="sm" disabled={!firstCat} onClick={openNew}><Plus size={16} /> {t('Thêm mặt hàng')}</Button>}>
      {!q.data || !cats.data ? <Loading /> : !firstCat ? <Empty title={t('Hãy tạo nhóm hàng trước')} /> : q.data.length === 0 ? <Empty title={t('Chưa có mặt hàng')} /> : (
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={g.id}>
              <h3 className="mb-2 flex items-baseline gap-2 font-semibold text-slate-700">
                {g.name} <span className="text-xs font-normal text-slate-400">{g.items.length} {t('mặt hàng')}</span>
              </h3>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-slate-500"><tr><th className="px-3 py-2 font-medium">{t('Mặt hàng')}</th><th className="px-3 py-2 text-right font-medium">{t('Giá')}</th><th className="px-3 py-2 font-medium">{t('Còn hàng')}</th><th className="px-3 py-2" /></tr></thead>
                  <tbody>
                    {g.items.map((it) => (
                      <tr key={it.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-medium">{it.name} {it.kind === 'rental' && <Badge color="violet">{t('Thuê dụng cụ')}</Badge>} {it.noCook && <Badge color="blue">{t('Không chế biến')}</Badge>} {!it.active && <Badge color="slate">{t('Ẩn')}</Badge>}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmtVnd(it.price)}</td>
                        <td className="px-3 py-2"><Switch checked={it.available} onChange={(v) => avail.mutate({ id: it.id, available: v })} /></td>
                        <td className="px-3 py-2 text-right"><Button size="xs" variant="outline" onClick={() => setF({ ...it, options: it.options.map((o) => ({ groupName: o.groupName, name: o.name, priceDelta: o.priceDelta, sort: o.sort })) })}>{t('Sửa')}</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
      {f && (
        <Modal open wide onClose={() => setF(null)} title={f.id ? t('Sửa mặt hàng') : t('Thêm mặt hàng')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name || !f.categoryId}>{t('Lưu')}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Tên mặt hàng')} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label={t('Nhóm')}><Select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label={t('Loại')}><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ItemKind, ...(e.target.value === 'rental' ? { noCook: true } : {}) })}>{ITEM_KINDS.map((k) => <option key={k} value={k}>{t(ITEM_KIND_LABELS[k])}</option>)}</Select></Field>
            <Field label={t('Đơn vị')}><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="lon, chai, ly, lượt…" /></Field>
            <Field label={t('Giá (đồng)')}><Input type="number" value={f.price} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} /></Field>
            <Field label={t('Trạm chế biến')}><Select value={f.station} onChange={(e) => setF({ ...f, station: e.target.value })}>{STATIONS.map((s) => <option key={s} value={s}>{t(STATION_LABELS[s]!)}</option>)}</Select></Field>
            <Field label={t('Thời gian làm (phút)')}><Input type="number" value={f.prepMinutes} onChange={(e) => setF({ ...f, prepMinutes: Number(e.target.value) })} /></Field>
            <Field label={t('Thứ tự')}><Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></Field>
            <Field label={t('Ghi chú')} className="sm:col-span-2"><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.noCook} onChange={(e) => setF({ ...f, noCook: e.target.checked })} /> {t('Không cần pha chế (bia, nước đóng chai, đồ cho thuê)')}</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang bán')}</label>
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">{t('Tùy chọn (topping, mức cay, size…)')}</span>
                <Button size="xs" variant="outline" onClick={() => setF({ ...f, options: [...f.options, { groupName: '', name: '', priceDelta: 0, sort: f.options.length }] })}><Plus size={14} /> {t('Thêm')}</Button>
              </div>
              <div className="space-y-2">
                {f.options.map((o, idx) => (
                  <div key={idx} className="flex gap-2">
                    <Input className="w-28" placeholder={t('Nhóm')} value={o.groupName} onChange={(e) => setF({ ...f, options: f.options.map((x, i) => (i === idx ? { ...x, groupName: e.target.value } : x)) })} />
                    <Input className="flex-1" placeholder={t('Tên tùy chọn')} value={o.name} onChange={(e) => setF({ ...f, options: f.options.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)) })} />
                    <Input className="w-28" type="number" placeholder={t('+ giá')} value={o.priceDelta} onChange={(e) => setF({ ...f, options: f.options.map((x, i) => (i === idx ? { ...x, priceDelta: Number(e.target.value) } : x)) })} />
                    <Button size="sm" variant="ghost" onClick={() => setF({ ...f, options: f.options.filter((_, i) => i !== idx) })}><Trash2 size={16} /></Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}
