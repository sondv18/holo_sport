// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { Trophy } from 'lucide-react';
import type { MeDto } from '@sport/shared';
import { api, errMsg, setCsrf } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { Button, Field, Input } from '../components/ui.tsx';
import { LangSwitch } from '../components/LangSwitch.tsx';
import { ForgotPassword } from '../components/ForgotPassword.tsx';

export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-full items-center justify-center bg-gradient-to-br from-menu-950 via-menu-900 to-menu-700 p-4 max-sm:pt-16">
      {/* Bọc riêng: LangSwitch tự mang class relative, gộp absolute vào sẽ để nó nằm trong luồng flex và đẩy lệch thẻ đăng nhập. */}
      <div data-auth="lang" className="absolute right-3 top-3">
        <LangSwitch dark />
      </div>
      <div data-auth="card" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Trophy size={22} />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900">HOLO Sport</div>
            <div className="text-sm text-slate-500">{title}</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function LoginPage({ onLogin }: { onLogin: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const me = await api.post<MeDto>('/auth/login', { username, password });
      setCsrf(me.csrfToken);
      onLogin();
    } catch (e2) {
      setErr(errMsg(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title={t('Đăng nhập')}>
      <form onSubmit={submit} className="space-y-3">
        <Field label={t('Tên đăng nhập')}>
          <Input autoFocus value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </Field>
        <Field label={t('Mật khẩu')}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </Field>
        {err && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
        <Button type="submit" className="w-full" loading={busy}>
          {t('Đăng nhập')}
        </Button>
        <ForgotPassword />
      </form>
    </AuthShell>
  );
}
