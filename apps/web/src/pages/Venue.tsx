// SPDX-License-Identifier: GPL-3.0-or-later
// Sân & bảng giá: cụm sân, bảng giá giờ (giá thường + khung cao điểm theo thứ, làm tròn, tối thiểu,
// chính sách tạm dừng), loại sân (gắn bảng giá), sân.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { hhmmToMin, minToHHMM, type AreaDto, type PausePolicy, type RateBandDto, type RatePlanDto, type RoundingMode, type TableDto, type TableTypeDto } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs } from '../components/ui.tsx';

type Tab = 'tables' | 'types' | 'rates' | 'areas';

export default function Venue() {
  const [tab, setTab] = useState<Tab>('tables');
  return (
    <div>
      <PageHeader title={t('Sân & bảng giá')} />
      <Tabs
        tour="venue-tabs"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'tables', label: t('Sân') },
          { id: 'types', label: t('Loại sân') },
          { id: 'rates', label: t('Bảng giá giờ') },
          { id: 'areas', label: t('Cụm sân') },
        ]}
      />
      {tab === 'areas' && <Areas />}
      {tab === 'rates' && <Rates />}
      {tab === 'types' && <Types />}
      {tab === 'tables' && <Tables />}
    </div>
  );
}

type AreaForm = { id: string | null; name: string; sort: number; active: boolean };

function Areas() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['areas'], queryFn: () => api.get<AreaDto[]>('/areas') });
  const [f, setF] = useState<AreaForm | null>(null);
  const save = useMutation({
    mutationFn: (x: AreaForm) => (x.id ? api.put(`/areas/${x.id}`, x) : api.post('/areas', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['areas'] });
      void qc.invalidateQueries({ queryKey: ['map'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Card title={t('Danh sách cụm sân')} actions={<Button size="sm" onClick={() => setF({ id: null, name: '', sort: 0, active: true })}><Plus size={16} /> {t('Thêm cụm sân')}</Button>}>
      {!q.data ? <Loading /> : q.data.length === 0 ? <Empty title={t('Chưa có cụm sân')} /> : (
        <div className="divide-y divide-slate-100">
          {q.data.map((a) => (
            <div key={a.id} className="flex items-center gap-2 py-2">
              <span className="font-medium">{a.name}</span>
              {!a.active && <Badge color="slate">{t('Ẩn')}</Badge>}
              <Button className="ml-auto" size="xs" variant="outline" onClick={() => setF({ id: a.id, name: a.name, sort: a.sort, active: a.active })}>{t('Sửa')}</Button>
            </div>
          ))}
        </div>
      )}
      {f && (
        <Modal open onClose={() => setF(null)} title={f.id ? t('Sửa cụm sân') : t('Thêm cụm sân')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name}>{t('Lưu')}</Button></>}>
          <div className="space-y-3">
            <Field label={t('Tên cụm sân')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Tầng 1, Sân vườn…" /></Field>
            <Field label={t('Thứ tự hiển thị')}><Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}</label>
          </div>
        </Modal>
      )}
    </Card>
  );
}

// ---------- bảng giá
const DAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const ROUND_LABELS: Record<RoundingMode, string> = { up: 'Làm tròn lên', nearest: 'Làm tròn gần nhất', down: 'Làm tròn xuống' };
const PAUSE_LABELS: Record<PausePolicy, string> = { none: 'Không cho tạm dừng', free: 'Cho tạm dừng (không giới hạn)', limited: 'Cho tạm dừng tối đa N phút / phiên' };
type PlanForm = Omit<RatePlanDto, 'id'> & { id: string | null };
const emptyPlan = (): PlanForm => ({
  id: null,
  name: '',
  basePricePerHour: 50_000,
  bands: [],
  roundingMinutes: 5,
  roundingMode: 'up',
  minMinutes: 30,
  graceMinutes: 0,
  pausePolicy: 'none',
  maxPauseMinutes: 0,
  amountRound: 1000,
  active: true,
});

function daysText(d: number): string {
  if (d === 127) return t('Mọi ngày');
  return DAY_LABELS.filter((_, i) => d & (1 << i)).join(', ');
}

function Rates() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['rate-plans'], queryFn: () => api.get<RatePlanDto[]>('/rate-plans') });
  const [f, setF] = useState<PlanForm | null>(null);
  const save = useMutation({
    mutationFn: (x: PlanForm) => (x.id ? api.put(`/rate-plans/${x.id}`, x) : api.post('/rate-plans', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['rate-plans'] });
      void qc.invalidateQueries({ queryKey: ['map'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const setBand = (i: number, patch: Partial<RateBandDto>) => f && setF({ ...f, bands: f.bands.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  return (
    <Card tour="venue-rates" title={t('Bảng giá giờ')} actions={<Button size="sm" onClick={() => setF(emptyPlan())}><Plus size={16} /> {t('Thêm bảng giá')}</Button>}>
      <p className="mb-3 text-sm text-slate-500">{t('Đổi bảng giá chỉ áp cho các đoạn chơi bắt đầu sau khi lưu; sân đang chơi giữ giá đã chốt lúc mở.')}</p>
      {!q.data ? <Loading /> : q.data.length === 0 ? <Empty title={t('Chưa có bảng giá')} /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {q.data.map((p) => (
            <div key={p.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-semibold">{p.name}</span>
                {!p.active && <Badge>{t('Ẩn')}</Badge>}
                <Button className="ml-auto" size="xs" variant="outline" onClick={() => setF({ ...p })}>{t('Sửa')}</Button>
              </div>
              <div className="mt-1 text-slate-600">{t('Giờ thường')}: <b>{fmtVnd(p.basePricePerHour)}</b>/{t('giờ')}</div>
              {p.bands.map((b, i) => (
                <div key={i} className="text-slate-600">
                  {b.label} {b.peak && <Badge color="red">{t('Cao điểm')}</Badge>} · {minToHHMM(b.startMin)}–{minToHHMM(b.endMin)} · {daysText(b.days)}: <b>{fmtVnd(b.pricePerHour)}</b>
                </div>
              ))}
              <div className="mt-1 text-xs text-slate-500">
                {t(ROUND_LABELS[p.roundingMode])} {p.roundingMinutes} {t('phút')} · {t('tối thiểu')} {p.minMinutes} {t('phút')}
                {p.graceMinutes > 0 && ` · ${t('miễn phí dưới')} ${p.graceMinutes} ${t('phút')}`} · {t(PAUSE_LABELS[p.pausePolicy]).replace('N', String(p.maxPauseMinutes))}
              </div>
            </div>
          ))}
        </div>
      )}
      {f && (
        <Modal open wide onClose={() => setF(null)} title={f.id ? t('Sửa bảng giá') : t('Thêm bảng giá')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name}>{t('Lưu')}</Button></>}>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Tên bảng giá')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Sân 5 người, Cầu lông giờ vàng…" /></Field>
              <Field label={t('Giá giờ thường (đồng/giờ)')}><Input type="number" min={0} step={1000} value={f.basePricePerHour} onChange={(e) => setF({ ...f, basePricePerHour: Number(e.target.value) })} /></Field>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">{t('Khung giờ có giá riêng')}</span>
                <Button size="xs" variant="outline" onClick={() => setF({ ...f, bands: [...f.bands, { label: t('Cao điểm'), days: 127, startMin: 18 * 60, endMin: 23 * 60, pricePerHour: f.basePricePerHour, peak: true }] })}><Plus size={14} /> {t('Thêm khung')}</Button>
              </div>
              {f.bands.length === 0 && <div className="text-sm text-slate-500">{t('Không có khung riêng: mọi giờ tính giá thường.')}</div>}
              <div className="space-y-2">
                {f.bands.map((b, i) => (
                  <div key={i} className="rounded-md border border-slate-200 p-2">
                    <div className="flex flex-wrap items-end gap-2">
                      <Field label={t('Tên khung')} className="w-36"><Input value={b.label} onChange={(e) => setBand(i, { label: e.target.value })} /></Field>
                      <Field label={t('Từ')} className="w-24"><Input type="time" value={minToHHMM(b.startMin)} onChange={(e) => setBand(i, { startMin: hhmmToMin(e.target.value) || 0 })} /></Field>
                      <Field label={t('Đến')} className="w-24"><Input value={minToHHMM(b.endMin)} onChange={(e) => { const v = hhmmToMin(e.target.value); if (!Number.isNaN(v)) setBand(i, { endMin: v }); }} placeholder="24:00" /></Field>
                      <Field label={t('Giá (đồng/giờ)')} className="w-32"><Input type="number" min={0} step={1000} value={b.pricePerHour} onChange={(e) => setBand(i, { pricePerHour: Number(e.target.value) })} /></Field>
                      <label className="flex h-10 items-center gap-1 text-sm"><input type="checkbox" checked={b.peak} onChange={(e) => setBand(i, { peak: e.target.checked })} /> {t('Cao điểm')}</label>
                      <Button size="sm" variant="ghost" onClick={() => setF({ ...f, bands: f.bands.filter((_, j) => j !== i) })}><Trash2 size={16} /></Button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {DAY_LABELS.map((d, di) => (
                        <button key={d} type="button" onClick={() => setBand(i, { days: b.days ^ (1 << di) })}
                          className={`rounded px-2 py-0.5 text-xs ${b.days & (1 << di) ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{d}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-1 text-xs text-slate-500">{t('Khung qua nửa đêm (ví dụ 22:00–02:00) thì tách hai dòng: 22:00–24:00 và 00:00–02:00.')}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t('Làm tròn thời gian')}><Select value={f.roundingMode} onChange={(e) => setF({ ...f, roundingMode: e.target.value as RoundingMode })}>{(Object.keys(ROUND_LABELS) as RoundingMode[]).map((k) => <option key={k} value={k}>{t(ROUND_LABELS[k])}</option>)}</Select></Field>
              <Field label={t('Bội số làm tròn (phút)')}><Input type="number" min={1} value={f.roundingMinutes} onChange={(e) => setF({ ...f, roundingMinutes: Number(e.target.value) })} /></Field>
              <Field label={t('Thời gian tối thiểu (phút)')}><Input type="number" min={0} value={f.minMinutes} onChange={(e) => setF({ ...f, minMinutes: Number(e.target.value) })} /></Field>
              <Field label={t('Miễn phí nếu chơi dưới (phút)')} hint={t('mở nhầm sân; 0 = tắt')}><Input type="number" min={0} value={f.graceMinutes} onChange={(e) => setF({ ...f, graceMinutes: Number(e.target.value) })} /></Field>
              <Field label={t('Làm tròn tiền giờ tới (đồng)')}><Input type="number" min={0} step={500} value={f.amountRound} onChange={(e) => setF({ ...f, amountRound: Number(e.target.value) })} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('Tạm dừng đồng hồ')}><Select value={f.pausePolicy} onChange={(e) => setF({ ...f, pausePolicy: e.target.value as PausePolicy })}>{(Object.keys(PAUSE_LABELS) as PausePolicy[]).map((k) => <option key={k} value={k}>{t(PAUSE_LABELS[k])}</option>)}</Select></Field>
              {f.pausePolicy === 'limited' && <Field label={t('Tạm dừng tối đa (phút / phiên)')} hint={t('quá thời gian này tính tiền như đang chơi')}><Input type="number" min={1} value={f.maxPauseMinutes} onChange={(e) => setF({ ...f, maxPauseMinutes: Number(e.target.value) })} /></Field>}
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}</label>
          </div>
        </Modal>
      )}
    </Card>
  );
}

// ---------- loại sân
type TypeForm = { id: string | null; name: string; ratePlanId: string; sort: number; active: boolean };
function Types() {
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ['rate-plans'], queryFn: () => api.get<RatePlanDto[]>('/rate-plans') });
  const q = useQuery({ queryKey: ['table-types'], queryFn: () => api.get<TableTypeDto[]>('/table-types') });
  const [f, setF] = useState<TypeForm | null>(null);
  const save = useMutation({
    mutationFn: (x: TypeForm) => (x.id ? api.put(`/table-types/${x.id}`, x) : api.post('/table-types', x)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['table-types'] });
      void qc.invalidateQueries({ queryKey: ['map'] });
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const firstPlan = plans.data?.[0]?.id ?? '';
  return (
    <Card title={t('Loại sân')} actions={<Button size="sm" disabled={!firstPlan} onClick={() => setF({ id: null, name: '', ratePlanId: firstPlan, sort: 0, active: true })}><Plus size={16} /> {t('Thêm loại sân')}</Button>}>
      {!q.data || !plans.data ? <Loading /> : !firstPlan ? <Empty title={t('Hãy tạo bảng giá trước')} /> : q.data.length === 0 ? <Empty title={t('Chưa có loại sân')} /> : (
        <div className="divide-y divide-slate-100">
          {q.data.map((x) => (
            <div key={x.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="font-medium">{x.name}</span>
              <span className="text-slate-500">· {plans.data.find((p) => p.id === x.ratePlanId)?.name}</span>
              {!x.active && <Badge>{t('Ẩn')}</Badge>}
              <Button className="ml-auto" size="xs" variant="outline" onClick={() => setF({ ...x })}>{t('Sửa')}</Button>
            </div>
          ))}
        </div>
      )}
      {f && (
        <Modal open onClose={() => setF(null)} title={f.id ? t('Sửa loại sân') : t('Thêm loại sân')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name}>{t('Lưu')}</Button></>}>
          <div className="space-y-3">
            <Field label={t('Tên loại sân')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Lỗ, Phăng, Snooker…" /></Field>
            <Field label={t('Bảng giá')}><Select value={f.ratePlanId} onChange={(e) => setF({ ...f, ratePlanId: e.target.value })}>{plans.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label={t('Thứ tự hiển thị')}><Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}</label>
          </div>
        </Modal>
      )}
    </Card>
  );
}

// ---------- sân
type TableForm = { id: string | null; areaId: string; typeId: string; name: string; sort: number; active: boolean };

function Tables() {
  const qc = useQueryClient();
  const areas = useQuery({ queryKey: ['areas'], queryFn: () => api.get<AreaDto[]>('/areas') });
  const types = useQuery({ queryKey: ['table-types'], queryFn: () => api.get<TableTypeDto[]>('/table-types') });
  const q = useQuery({ queryKey: ['tables'], queryFn: () => api.get<TableDto[]>('/tables') });
  const [f, setF] = useState<TableForm | null>(null);
  const areaName = (id: string) => areas.data?.find((a) => a.id === id)?.name ?? '';
  const typeName = (id: string) => types.data?.find((a) => a.id === id)?.name ?? '';
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['tables'] });
    void qc.invalidateQueries({ queryKey: ['map'] });
  };
  const save = useMutation({
    mutationFn: (x: TableForm) => (x.id ? api.put(`/tables/${x.id}`, x) : api.post('/tables', x)),
    onSuccess: () => {
      refresh();
      setF(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const lock = useMutation({
    mutationFn: ({ id, locked }: { id: string; locked: boolean }) => api.post(`/tables/${id}/lock`, { locked }),
    onSuccess: refresh,
    onError: (e) => toast(errMsg(e), 'error'),
  });
  const firstArea = areas.data?.[0]?.id ?? '';
  const firstType = types.data?.[0]?.id ?? '';
  return (
    <Card tour="venue-courts" title={t('Danh sách sân')} actions={<Button size="sm" disabled={!firstArea || !firstType} onClick={() => setF({ id: null, areaId: firstArea, typeId: firstType, name: '', sort: 0, active: true })}><Plus size={16} /> {t('Thêm sân')}</Button>}>
      {!q.data || !areas.data || !types.data ? <Loading /> : !firstArea || !firstType ? <Empty title={t('Hãy tạo cụm sân và loại sân trước')} /> : q.data.length === 0 ? <Empty title={t('Chưa có sân')} /> : (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-500"><tr><th className="px-3 py-2 font-medium">{t('Sân')}</th><th className="px-3 py-2 font-medium">{t('Loại sân')}</th><th className="px-3 py-2 font-medium">{t('Cụm sân')}</th><th className="px-3 py-2" /></tr></thead>
            <tbody>
              {q.data.map((tb) => (
                <tr key={tb.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium">{tb.name} {tb.locked && <Badge color="amber">{t('Tạm khóa')}</Badge>} {!tb.active && <Badge color="slate">{t('Ẩn')}</Badge>}</td>
                  <td className="px-3 py-2 text-slate-600">{typeName(tb.typeId)}</td>
                  <td className="px-3 py-2 text-slate-600">{areaName(tb.areaId)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="xs" variant="ghost" onClick={() => lock.mutate({ id: tb.id, locked: !tb.locked })}>{tb.locked ? t('Mở khóa') : t('Khóa')}</Button>
                    <Button size="xs" variant="outline" onClick={() => setF({ id: tb.id, areaId: tb.areaId, typeId: tb.typeId, name: tb.name, sort: tb.sort, active: tb.active })}>{t('Sửa')}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {f && (
        <Modal open onClose={() => setF(null)} title={f.id ? t('Sửa sân') : t('Thêm sân')}
          footer={<><Button variant="ghost" onClick={() => setF(null)}>{t('Hủy')}</Button><Button onClick={() => save.mutate(f)} loading={save.isPending} disabled={!f.name || !f.areaId || !f.typeId}>{t('Lưu')}</Button></>}>
          <div className="space-y-3">
            <Field label={t('Cụm sân')}><Select value={f.areaId} onChange={(e) => setF({ ...f, areaId: e.target.value })}>{areas.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
            <Field label={t('Loại sân')}><Select value={f.typeId} onChange={(e) => setF({ ...f, typeId: e.target.value })}>{types.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
            <Field label={t('Tên sân')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Lỗ 01" /></Field>
            <Field label={t('Thứ tự hiển thị')}><Input type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: Number(e.target.value) })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang dùng')}</label>
          </div>
        </Modal>
      )}
    </Card>
  );
}
