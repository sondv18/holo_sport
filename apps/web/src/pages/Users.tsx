// SPDX-License-Identifier: GPL-3.0-or-later
// Nhân viên: tài khoản đăng nhập cho quản lý, thu ngân, phục vụ, bếp, dọn sân.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { ROLE_LABELS, type SystemRole, type UserDto } from '@sport/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Empty, Field, Input, Loading, Modal, PageHeader, Select } from '../components/ui.tsx';

const EDITABLE_ROLES: SystemRole[] = ['manager', 'cashier', 'waiter', 'bar'];
type Form = { id: string | null; username: string; fullName: string; role: SystemRole; password: string; active: boolean };
const empty = (): Form => ({ id: null, username: '', fullName: '', role: 'waiter', password: '', active: true });

export default function Users() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserDto[]>('/users') });
  const [form, setForm] = useState<Form | null>(null);
  const save = useMutation({
    mutationFn: (f: Form) => {
      const body = { username: f.username, fullName: f.fullName, role: f.role, active: f.active, ...(f.password ? { password: f.password } : {}) };
      return f.id ? api.put(`/users/${f.id}`, body) : api.post('/users', body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      setForm(null);
      toast(t('Đã lưu'));
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <div>
      <PageHeader title={t('Nhân viên')} actions={<Button onClick={() => setForm(empty())}><Plus size={16} /> {t('Thêm tài khoản')}</Button>} />
      {!q.data ? (
        <Loading />
      ) : q.data.length === 0 ? (
        <Empty title={t('Chưa có tài khoản nào')} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">{t('Họ tên')}</th>
                <th className="px-4 py-2 font-medium">{t('Đăng nhập')}</th>
                <th className="px-4 py-2 font-medium">{t('Vai trò')}</th>
                <th className="px-4 py-2 font-medium">{t('Đăng nhập gần nhất')}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {q.data.map((u) => (
                <tr key={u.id} className="border-t border-slate-100">
                  <td className="px-4 py-2 font-medium">{u.fullName} {!u.active && <Badge color="slate">{t('Đã khóa')}</Badge>}</td>
                  <td className="px-4 py-2 text-slate-600">@{u.username}</td>
                  <td className="px-4 py-2">{t(ROLE_LABELS[u.role])}</td>
                  <td className="px-4 py-2 text-slate-500">{fmtDateTime(u.lastLoginAt)}</td>
                  <td className="px-4 py-2 text-right">
                    <Button size="xs" variant="outline" onClick={() => setForm({ id: u.id, username: u.username, fullName: u.fullName, role: u.role, password: '', active: u.active })}>
                      {t('Sửa')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && (
        <Modal
          open
          onClose={() => setForm(null)}
          title={form.id ? t('Sửa tài khoản') : t('Thêm tài khoản')}
          footer={
            <>
              <Button variant="ghost" onClick={() => setForm(null)}>{t('Hủy')}</Button>
              <Button onClick={() => save.mutate(form)} loading={save.isPending} disabled={!form.username || !form.fullName || (!form.id && form.password.length < 8)}>
                {t('Lưu')}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label={t('Họ tên')}>
              <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </Field>
            <Field label={t('Tên đăng nhập')}>
              <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            </Field>
            <Field label={t('Vai trò')}>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as SystemRole })}>
                {EDITABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {t(ROLE_LABELS[r])}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={form.id ? t('Mật khẩu mới (để trống nếu không đổi)') : t('Mật khẩu')}>
              <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> {t('Đang hoạt động')}
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
