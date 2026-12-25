// SPDX-License-Identifier: GPL-3.0-or-later
// Quên mật khẩu: chỉ hướng dẫn. Việc đặt lại phải làm ngay trên máy cài phần mềm, không làm qua web.
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';

export function ForgotPassword() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'desktop' | 'server' | null>(null);
  const toggle = () => {
    setOpen(!open);
    if (mode) return;
    api
      .get<{ mode?: 'desktop' | 'server' }>('/setup/status')
      .then((s) => setMode(s.mode ?? 'desktop'))
      .catch(() => setMode('desktop'));
  };
  return (
    <div className="text-center text-sm">
      <button type="button" className="text-brand-700 underline-offset-2 hover:underline" aria-expanded={open} onClick={toggle}>
        {t('Quên mật khẩu?')}
      </button>
      {open && mode && (
        <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-slate-700">
          <p>{t('Tài khoản nhân viên: nhờ chủ hoặc người quản trị đặt mật khẩu mới trong phần quản lý tài khoản.')}</p>
          {mode === 'desktop' ? (
            <p>{t('Tài khoản chủ hoặc quản trị: trên máy cài {app}, bấm chuột phải biểu tượng {app} cạnh đồng hồ Windows, chọn Đặt lại mật khẩu.', { app: 'HOLO Sport' })}</p>
          ) : (
            <>
              <p>{t('Tài khoản chủ hoặc quản trị: trên máy chủ, vào thư mục cài đặt rồi chạy lệnh:')}</p>
              <code className="block break-all rounded bg-slate-200 px-2 py-1 text-xs text-slate-900">docker compose exec app node server/main.cjs reset-password</code>
            </>
          )}
          <p>{t('Dữ liệu giữ nguyên, không cần cài lại phần mềm.')}</p>
        </div>
      )}
    </div>
  );
}
