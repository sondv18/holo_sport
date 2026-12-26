// SPDX-License-Identifier: GPL-3.0-or-later
// Nút "Cập nhật ngay" (bản cài Windows): tải bộ cài, sao lưu, đóng phần mềm và mở bộ cài.
import { useEffect, useState } from 'react';
import { api, errMsg } from '../lib/api.ts';
import { t, tMsg } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { Button, Modal } from './ui.tsx';

export interface UpdateCheck {
  latest?: string;
  url?: string;
  newer?: boolean;
  canInstall?: boolean;
  error?: string;
}
interface UpdateState {
  phase: 'idle' | 'downloading' | 'ready' | 'installing' | 'error';
  received: number;
  total: number;
  error?: string;
}
const mb = (n: number) => Math.round(n / 1048576);

export function UpdateButton({ info }: { info: UpdateCheck }) {
  const owner = useApp((s) => s.me?.role === 'owner');
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<UpdateState | null>(null);
  const [step, setStep] = useState<'ask' | 'download' | 'closing' | 'closed'>('ask');
  const [error, setError] = useState('');

  const fail = (e: unknown) => {
    setError(errMsg(e));
    setStep('ask');
  };
  const install = async () => {
    setStep('closing');
    try {
      await api.post('/system/update/install', {});
      setStep('closed');
    } catch (e) {
      fail(e);
    }
  };
  const start = async () => {
    setError('');
    setState(null);
    setStep('download');
    try {
      setState(await api.post<UpdateState>('/system/update/start', {}));
    } catch (e) {
      fail(e);
    }
  };

  // Theo dõi tiến độ tải; tải xong thì cài luôn (chỉ khi hộp thoại còn mở)
  const loading = open && step === 'download' && state !== null;
  useEffect(() => {
    if (!loading) return;
    if (state.phase === 'ready') {
      void install();
      return;
    }
    if (state.phase === 'error') {
      setError(tMsg(state.error ?? ''));
      setStep('ask');
      return;
    }
    const timer = setTimeout(() => {
      api.get<UpdateState>('/system/update/status').then(setState).catch(fail);
    }, 700);
    return () => clearTimeout(timer);
  }, [loading, state]);

  // Phần mềm đã đóng: chờ mở lại rồi tải lại trang để dùng giao diện mới
  useEffect(() => {
    if (step !== 'closed') return;
    let down = false;
    const timer = setInterval(() => {
      fetch('/api/v1/health/ready')
        .then((r) => {
          if (r.ok && down) window.location.reload();
        })
        .catch(() => {
          down = true;
        });
    }, 1500);
    return () => clearInterval(timer);
  }, [step]);

  if (!info.newer || !info.canInstall || !owner) return null;
  const busy = step === 'closing' || step === 'closed';
  const pct = state?.total ? Math.min(100, Math.floor((state.received / state.total) * 100)) : 0;
  return (
    <>
      <Button size="sm" className="ml-2" onClick={() => setOpen(true)}>
        {t('Cập nhật ngay')}
      </Button>
      <Modal
        open={open}
        onClose={() => {
          if (busy) return;
          setOpen(false);
          setStep('ask');
        }}
        title={t('Cập nhật lên bản {version}', { version: info.latest ?? '' })}
        footer={
          step === 'ask' ? (
            <>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {t('Để sau')}
              </Button>
              <Button onClick={() => void start()}>{error ? t('Thử lại') : t('Tải và cài đặt')}</Button>
            </>
          ) : undefined
        }
      >
        <div className="space-y-3 text-sm text-slate-700">
          {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">{error}</div>}
          {step === 'ask' && (
            <>
              <p>{t('Phần mềm sẽ tải bản mới, sao lưu dữ liệu, rồi tự đóng và mở bộ cài. Bấm Tiếp theo trong bộ cài cho tới khi xong.')}</p>
              <p>{t('Dữ liệu được giữ nguyên. Trong lúc cài (khoảng một phút) phần mềm tạm không dùng được, nên cập nhật khi vắng việc.')}</p>
              <p>{t('Nếu Windows hiện cảnh báo, hãy kiểm tra tên file là {file} rồi mới cho chạy.', { file: `SportHoloAI-${info.latest}-Setup.exe` })}</p>
            </>
          )}
          {step === 'download' && (
            <div role="status">
              <div className="mb-1">{state?.total ? t('Đang tải bản mới: {done}/{total} MB', { done: mb(state.received), total: mb(state.total) }) : t('Đang tìm bản mới…')}</div>
              <div className="h-2 overflow-hidden rounded bg-slate-200">
                <div className="h-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
          {step === 'closing' && <p role="status">{t('Đang sao lưu dữ liệu…')}</p>}
          {step === 'closed' && (
            <div role="status" className="space-y-2">
              <p>{t('Phần mềm đã đóng, bộ cài đang mở. Hãy làm theo bộ cài rồi mở lại phần mềm.')}</p>
              <p>{t('Bạn có thể đóng cửa sổ này.')}</p>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
