// SPDX-License-Identifier: GPL-3.0-or-later
// Bọc một lần quanh phần đã đăng nhập của app (App.tsx). Tự hiện hành trình hướng dẫn lần đầu, What's New sau
// cập nhật, theo dõi đổi màn cho checklist, vẽ nút ❓ nổi. Lỗi trong module không ảnh hưởng app.
import 'driver.js/dist/driver.css';
import './onboarding.css';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { APP_ID, APP_VERSION, BUILD_DISABLED, INLINE_HELP_ROUTES, isQuietRoute, useAccount } from './adapter.ts';
import { OnbBoundary } from './Boundary.tsx';
import { OnbContext, type JourneyInfo, type OnbApi } from './context.ts';
import { isDesktop } from './dom.ts';
import { screenName, TourEngine, type EndInfo, type Plan } from './engine.ts';
import { loadFacts } from './facts.ts';
import {
  autoStartJourney,
  computeChecklist,
  journeySegments,
  resumePosition,
  routeMatches,
  segmentForRoute,
  startStepForRoute,
  stepsForDevice,
  toursForRoute,
  visibleTours,
} from './registry.ts';
import { OnbStorage } from './storage.ts';
import { CHECKLIST, CHECKLIST_PERM, FULL_JOURNEY, JOURNEYS, TOURS } from './tours/index.ts';
import { pendingWhatsNew } from './version.ts';
import { HelpButton } from './components.tsx';
import type { Facts, Viewer } from './types.ts';

/** Sự kiện điều hướng dùng cho checklist (không đếm lượt bấm, chỉ ghi lần đầu). */
function routeEvent(path: string): string | null {
  if (routeMatches('/reports', path)) return 'visit:/reports';
  return null;
}

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const acc = useAccount();
  if (BUILD_DISABLED || !acc) return <>{children}</>;
  // Đổi tài khoản/cửa hàng => trạng thái mới
  return (
    <Inner key={`${acc.storeId}:${acc.userId}`} storeId={acc.storeId} userId={acc.userId} viewer={acc.viewer}>
      {children}
    </Inner>
  );
}

function Inner({ storeId, userId, viewer, children }: { storeId: string; userId: string; viewer: Viewer; children: ReactNode }) {
  const nav = useNavigate();
  const loc = useLocation();
  const path = loc.pathname;
  const pathRef = useRef(path);
  pathRef.current = path;
  const navRef = useRef(nav);
  navRef.current = nav;

  const storage = useMemo(() => new OnbStorage(APP_ID, storeId, userId), [storeId, userId]);
  const state = useSyncExternalStore(
    (l) => storage.subscribe(l),
    () => storage.get(),
  );

  const tours = useMemo(() => {
    try {
      return visibleTours(TOURS, viewer);
    } catch {
      return [];
    }
  }, [viewer]);

  const engine = useMemo(
    () =>
      new TourEngine({
        navigate: (p) => navRef.current(p),
        getPath: () => pathRef.current,
        onEnd: (r: EndInfo) => {
          for (const id of r.shownTours) {
            const t = TOURS.find((x) => x.id === id);
            storage.markSeen(id, t?.version ?? 1, r.completed);
          }
          if (!r.journeyId || !r.shownTours.length) return;
          const j = JOURNEYS.find((x) => x.id === r.journeyId);
          storage.markSeen(r.journeyId, j?.version ?? 1, r.completed);
          storage.setResume(!r.completed && r.stoppedAt ? { journeyId: r.journeyId, ...r.stoppedAt, at: Date.now() } : null);
        },
      }),
    [storage],
  );
  const [running, setRunning] = useState(false);
  useEffect(() => engine.subscribe(() => setRunning(engine.running)), [engine]);
  useEffect(() => () => engine.stop(false), [engine]);

  const start = useCallback(
    (id: string) => {
      const t = tours.find((x) => x.id === id);
      return t ? engine.start({ segments: [t] }) : false;
    },
    [tours, engine],
  );

  const startJourney = useCallback(
    (id: string, from: 'begin' | 'resume') => {
      const j = JOURNEYS.find((x) => x.id === id);
      if (!j) return false;
      const segments = journeySegments(j, tours, viewer);
      if (!segments.length) return false;
      const plan: Plan = { journeyId: j.id, segments };
      if (from === 'resume') plan.start = resumePosition(segments, storage.get().resume, isDesktop(), j.id) ?? undefined;
      return engine.start(plan);
    },
    [tours, viewer, engine, storage],
  );

  /** ❓: từ màn hiện tại tới hết hành trình (only = chỉ màn này). Màn ngoài hành trình: chạy tour của màn. */
  const startHere = useCallback(
    (only: boolean) => {
      const p = pathRef.current;
      const desktop = isDesktop();
      const segments = journeySegments(FULL_JOURNEY, tours, viewer);
      const s = segmentForRoute(segments, p);
      if (s >= 0) {
        const t = segments[s]!;
        const step = startStepForRoute(t, stepsForDevice(t, desktop), p);
        return only ? engine.start({ segments: [t], start: { seg: 0, step } }) : engine.start({ journeyId: FULL_JOURNEY.id, segments, start: { seg: s, step } });
      }
      const t = toursForRoute(tours, p, viewer)[0];
      if (!t) return false;
      return engine.start({ segments: [t], start: { seg: 0, step: startStepForRoute(t, stepsForDevice(t, desktop), p) } });
    },
    [tours, viewer, engine],
  );

  // Checklist: dữ kiện từ dữ liệu thật, đọc lại khi đổi màn (tối đa mỗi 4 giây) và khi quay lại cửa sổ
  const showChecklist = viewer.permissions.includes(CHECKLIST_PERM);
  const [facts, setFacts] = useState<Facts>({});
  const lastLoad = useRef(0);
  const refresh = useCallback(
    (force = false) => {
      if (!showChecklist || !storage.get().enabled) return;
      const now = Date.now();
      if (!force && now - lastLoad.current < 4000) return;
      lastLoad.current = now;
      loadFacts(viewer)
        .then(setFacts)
        .catch(() => {});
    },
    [showChecklist, storage, viewer],
  );
  useEffect(() => {
    try {
      const ev = routeEvent(path);
      if (ev) storage.recordEvent(ev);
    } catch {
      /* bỏ qua */
    }
    refresh();
  }, [path, refresh, storage]);
  useEffect(() => {
    const f = () => refresh(true);
    window.addEventListener('focus', f);
    return () => window.removeEventListener('focus', f);
  }, [refresh]);
  useEffect(() => {
    if (state.enabled) refresh(true);
  }, [state.enabled, refresh]);

  // Tự hiện: hành trình hướng dẫn lần đầu, hoặc What's New một lần sau khi cập nhật phiên bản
  const autoDone = useRef(false);
  useEffect(() => {
    if (autoDone.current || isQuietRoute(path)) return;
    autoDone.current = true;
    const tm = setTimeout(() => {
      try {
        const st = storage.get();
        const last = st.lastVersion;
        storage.setLastVersion(APP_VERSION);
        if (!st.enabled || engine.running) return;
        const j = autoStartJourney(JOURNEYS, tours, viewer, st);
        if (j) return void startJourney(j.id, 'begin');
        const wn = pendingWhatsNew(tours, last, APP_VERSION);
        if (wn && !st.seen[wn.id]) engine.start({ segments: [wn] });
      } catch (e) {
        console.warn('[onboarding] tự hiện hướng dẫn lỗi', e);
      }
    }, 900);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const api = useMemo<OnbApi>(() => {
    let routeTours: OnbApi['routeTours'] = [];
    let checklist: OnbApi['checklist'] = null;
    let journeys: JourneyInfo[] = [];
    let inJourney = false;
    try {
      routeTours = toursForRoute(tours, path, viewer);
      checklist = showChecklist ? computeChecklist(CHECKLIST, facts, state) : null;
      journeys = JOURNEYS.map((j): JourneyInfo => {
        const segs = journeySegments(j, tours, viewer);
        const r = state.resume?.journeyId === j.id ? segs.find((t) => t.id === state.resume!.tourId) : undefined;
        return { id: j.id, title: j.title, summary: j.summary, screens: segs.length, status: state.seen[j.id] ? 'seen' : 'new', resumeScreen: r ? screenName(r) : null };
      }).filter((j) => j.screens > 0);
      inJourney = segmentForRoute(journeySegments(FULL_JOURNEY, tours, viewer), path) >= 0;
    } catch {
      /* bỏ qua */
    }
    return {
      available: true,
      enabled: state.enabled,
      state,
      viewer,
      tours,
      routeTours,
      inJourney,
      journeys,
      running,
      start,
      startJourney,
      startHere,
      setEnabled: (v) => {
        if (!v) engine.stop(false);
        storage.setEnabled(v);
      },
      reset: () => {
        storage.reset();
        refresh(true);
      },
      setChecklist: (p) => storage.setChecklist(p),
      checklist,
    };
  }, [tours, path, viewer, showChecklist, facts, state, running, start, startJourney, startHere, engine, storage, refresh]);

  const floating = state.enabled && !isQuietRoute(path) && !INLINE_HELP_ROUTES.some((r) => routeMatches(r, path));
  return (
    <OnbContext.Provider value={api}>
      {children}
      {floating && (
        <OnbBoundary>
          <HelpButton floating />
        </OnbBoundary>
      )}
    </OnbContext.Provider>
  );
}
