// SPDX-License-Identifier: GPL-3.0-or-later
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import type { MeDto } from '@sport/shared';
import { api, ApiError, setCsrf, setUnauthorizedHandler } from './lib/api.ts';
import { useApp } from './lib/store.ts';
import { t } from './lib/i18n.ts';
import { Layout } from './components/Layout.tsx';
import { Loading } from './components/ui.tsx';
import { Toasts } from './components/Toasts.tsx';
import { LoginPage } from './pages/Login.tsx';
import { useLive } from './lib/live.ts';
import { SetupPage } from './pages/Setup.tsx';
import { OnboardingProvider } from './onboarding/index.ts';

const Dashboard = lazy(() => import('./pages/Dashboard.tsx'));
const TableMap = lazy(() => import('./pages/TableMap.tsx'));
const Schedule = lazy(() => import('./pages/Schedule.tsx'));
const Bookings = lazy(() => import('./pages/Bookings.tsx'));
const Debts = lazy(() => import('./pages/Debts.tsx'));
const Session = lazy(() => import('./pages/Order.tsx'));
const Kitchen = lazy(() => import('./pages/Kitchen.tsx'));
const Serving = lazy(() => import('./pages/Serving.tsx'));
const Payment = lazy(() => import('./pages/Payment.tsx'));
const MenuPage = lazy(() => import('./pages/Menu.tsx'));
const Venue = lazy(() => import('./pages/Venue.tsx'));
const Users = lazy(() => import('./pages/Users.tsx'));
const Members = lazy(() => import('./pages/Members.tsx'));
const Shifts = lazy(() => import('./pages/Shifts.tsx'));
const Invoices = lazy(() => import('./pages/Invoices.tsx'));
const Reports = lazy(() => import('./pages/Reports.tsx'));
const Audit = lazy(() => import('./pages/Audit.tsx'));
const Settings = lazy(() => import('./pages/Settings.tsx'));
const Guide = lazy(() => import('./onboarding/components.tsx'));

type Boot = 'loading' | 'setup' | 'login' | 'ready' | 'offline';

export function App() {
  const [boot, setBoot] = useState<Boot>('loading');
  const [needsToken, setNeedsToken] = useState(false);
  const setMe = useApp((s) => s.setMe);
  const setMode = useApp((s) => s.setMode);
  const setVersion = useApp((s) => s.setVersion);
  const me = useApp((s) => s.me);
  const can = useApp((s) => s.can);

  const load = async () => {
    try {
      const st = await api.get<{ setup: boolean; mode: 'desktop' | 'server'; needsToken: boolean; version: string }>('/setup/status');
      setMode(st.mode);
      setVersion(st.version);
      setNeedsToken(st.needsToken);
      if (!st.setup) return setBoot('setup');
      try {
        const m = await api.get<MeDto>('/auth/me');
        setCsrf(m.csrfToken);
        setMe(m);
        setBoot('ready');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) setBoot('login');
        else throw e;
      }
    } catch {
      setBoot('offline');
    }
  };

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setMe(null);
      setBoot('login');
    });
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (boot === 'loading') return <Loading />;
  if (boot === 'offline')
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div>
          <div className="text-lg font-semibold">{t('Không kết nối được máy chủ HOLO Sport')}</div>
          <button className="mt-4 rounded bg-brand-600 px-4 py-2 text-white" onClick={() => void load()}>
            {t('Thử lại')}
          </button>
        </div>
      </div>
    );
  if (boot === 'setup')
    return (
      <>
        <SetupPage needsToken={needsToken} onDone={() => setBoot('login')} />
        <Toasts />
      </>
    );
  if (boot === 'login' || !me)
    return (
      <>
        <LoginPage onLogin={() => void load()} />
        <Toasts />
      </>
    );

  // Vào phần mềm: lễ tân / nhân viên sân tới Lịch sân; quầy tới màn Quầy; còn lại Tổng quan
  const home = can('booking.view') ? '/schedule' : can('table.view') ? '/map' : can('bar.view') ? '/kitchen' : '/dashboard';
  // Hướng dẫn / product tour (module độc lập, xem docs/onboarding.md)
  return (
    <OnboardingProvider>
      <Live />
      <Layout>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Navigate to={home} replace />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/bookings" element={<Bookings />} />
            <Route path="/debts" element={<Debts />} />
            <Route path="/map" element={<TableMap />} />
            <Route path="/session/:sessionId" element={<Session />} />
            <Route path="/kitchen" element={<Kitchen />} />
            <Route path="/serving" element={<Serving />} />
            <Route path="/pay/:sessionId" element={<Payment />} />
            <Route path="/menu" element={<MenuPage />} />
            <Route path="/venue" element={<Venue />} />
            <Route path="/users" element={<Users />} />
            <Route path="/members" element={<Members />} />
            <Route path="/shifts" element={<Shifts />} />
            <Route path="/invoices" element={<Invoices />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/audit" element={<Audit />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
      <Toasts />
    </OnboardingProvider>
  );
}

/** Nhận thông báo dữ liệu đổi từ máy chủ để các màn hình đang mở tự cập nhật. */
function Live() {
  useLive();
  return null;
}
