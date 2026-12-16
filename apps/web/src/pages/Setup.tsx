// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { Button, Field, Input } from '../components/ui.tsx';
import { AuthShell } from './Login.tsx';
import { AcceptTerms } from '../components/Terms.tsx';

export function SetupPage({ needsToken, onDone }: { needsToken: boolean; onDone: () => void }) {
  const [f, setF] = useState({ fullName: '', username: '', password: '', password2: '', setupToken: '' });
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agree) return setErr(t('Cần đồng ý điều khoản sử dụng để tiếp tục'));
    if (f.password !== f.password2) return setErr(t('Hai mật khẩu không khớp'));
    setBusy(true);
    setErr('');
    try {
      await api.post('/setup', { fullName: f.fullName, username: f.username, password: f.password, setupToken: f.setupToken || undefined });
      toast(t('Đã tạo tài khoản chủ. Hãy đăng nhập.'));
      onDone();
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title={t('Thiết lập lần đầu')}>
      <p className="mb-4 text-sm text-slate-600">{t('Tạo tài khoản chủ sân. Tài khoản này quản lý bảng giá giờ, sân, tài khoản nhân viên và cài đặt.')}</p>
      <form onSubmit={submit} className="space-y-3">
        {needsToken && (
          <Field label={t('Mã khởi tạo')} hint={t('In trong nhật ký máy chủ hoặc file setup-token.txt')}>
            <Input value={f.setupToken} onChange={set('setupToken')} />
          </Field>
        )}
        <Field label={t('Họ tên')}>
          <Input autoFocus value={f.fullName} onChange={set('fullName')} />
        </Field>
        <Field label={t('Tên đăng nhập')}>
          <Input value={f.username} onChange={set('username')} autoComplete="username" />
        </Field>
        <Field label={t('Mật khẩu (tối thiểu 8 ký tự)')}>
          <Input type="password" value={f.password} onChange={set('password')} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu')}>
          <Input type="password" value={f.password2} onChange={set('password2')} autoComplete="new-password" />
        </Field>
        <AcceptTerms checked={agree} onChange={setAgree} />
        {err && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
        <Button type="submit" className="w-full" loading={busy} disabled={!agree}>
          {t('Tạo tài khoản')}
        </Button>
      </form>
    </AuthShell>
  );
}
