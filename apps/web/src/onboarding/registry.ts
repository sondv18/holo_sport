// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách tour + lọc theo vai trò/quyền/màn. Hàm thuần, không phụ thuộc giao diện.
import type { ChecklistItemDef, ChecklistRow, Facts, JourneyDef, OnbState, ResumePoint, TourDef, TourStep, Viewer } from './types.ts';

/** Người dùng có được xem tour này không (vai trò + đủ quyền, giống cách lọc menu). */
export function canView(tour: TourDef, v: Viewer | null | undefined): boolean {
  if (!v) return false;
  if (tour.roles?.length && !tour.roles.includes(v.role)) return false;
  if (tour.perms?.length && !tour.perms.every((p) => v.permissions.includes(p))) return false;
  return true;
}

export function visibleTours(tours: readonly TourDef[], v: Viewer | null | undefined): TourDef[] {
  return tours.filter((t) => canView(t, v));
}

/** Màn khớp mẫu: '/' chỉ khớp đúng '/', còn lại khớp tiền tố theo từng đoạn ('/sales' không khớp '/sales-x'). */
export function routeMatches(pattern: string, path: string): boolean {
  if (pattern === '/') return path === '/' || path === '';
  return path === pattern || path.startsWith(pattern.endsWith('/') ? pattern : pattern + '/');
}

/** Các tour của màn hiện tại (nút ❓). Tour "Có gì mới" và tour ẩn không tính. */
export function toursForRoute(tours: readonly TourDef[], path: string, v: Viewer | null | undefined): TourDef[] {
  return visibleTours(tours, v).filter((t) => !t.hidden && !t.whatsNewVersion && t.routes?.some((r) => routeMatches(r, path)));
}

/** Tour tự hiện lần đầu (chưa xem) cho vai trò hiện tại. */
export function autoStartTour(tours: readonly TourDef[], v: Viewer | null | undefined, state: OnbState): TourDef | null {
  if (!v || !state.enabled) return null;
  return visibleTours(tours, v).find((t) => t.autoStartRoles?.includes(v.role) && !state.seen[t.id]) ?? null;
}

export function tourStatus(tour: TourDef, state: OnbState): 'new' | 'seen' | 'updated' {
  const s = state.seen[tour.id];
  if (!s) return 'new';
  return s.v < (tour.version ?? 1) ? 'updated' : 'seen';
}

/**
 * Checklist người mới: mỗi việc "xong" khi dữ kiện từ dữ liệu thật là true; việc không suy ra được từ dữ liệu
 * thì xong khi đã xem tour của việc đó (hoặc đã quan sát sự kiện điều hướng tương ứng).
 */
export function computeChecklist(items: readonly ChecklistItemDef[], facts: Facts, state: OnbState): ChecklistRow[] {
  return items.map((it) => {
    if (it.fact && facts[it.fact] === true) return { id: it.id, title: it.title, tourId: it.tourId, done: true, source: 'data' };
    if (it.events?.some((e) => !!state.events[e])) return { id: it.id, title: it.title, tourId: it.tourId, done: true, source: 'event' };
    if (!it.fact && state.seen[it.tourId]) return { id: it.id, title: it.title, tourId: it.tourId, done: true, source: 'tour' };
    return { id: it.id, title: it.title, tourId: it.tourId, done: false, source: 'none' };
  });
}

export function checklistProgress(rows: readonly ChecklistRow[]): { done: number; total: number; complete: boolean } {
  const done = rows.filter((r) => r.done).length;
  return { done, total: rows.length, complete: rows.length > 0 && done === rows.length };
}

/** Các bước của tour trên thiết bị hiện tại (bỏ bước chỉ có ở bố cục khác). */
export function stepsForDevice(tour: TourDef, desktop: boolean): TourStep[] {
  return tour.steps.filter((s) => !s.device || s.device === (desktop ? 'desktop' : 'mobile'));
}

// ---------------- Hành trình (chuỗi màn liền mạch)

/** Các màn (tour) của hành trình mà người dùng được xem, đúng thứ tự; tour không có / không đủ quyền thì bỏ qua. */
export function journeySegments(j: JourneyDef, tours: readonly TourDef[], v: Viewer | null | undefined): TourDef[] {
  const out: TourDef[] = [];
  for (const id of j.tourIds) {
    const t = tours.find((x) => x.id === id);
    if (t && canView(t, v)) out.push(t);
  }
  return out;
}

/** Màn (route) mà bước k đang đứng: route gần nhất khai báo ở bước k hoặc trước đó, mặc định màn đầu của tour. */
export function routeAt(tour: TourDef, steps: readonly TourStep[], k: number): string | undefined {
  for (let i = Math.min(k, steps.length - 1); i >= 0; i--) if (steps[i]!.route) return steps[i]!.route;
  return tour.routes?.[0];
}

/** Màn nào của hành trình chứa đường dẫn hiện tại (-1 = không có). */
export function segmentForRoute(segs: readonly TourDef[], path: string): number {
  return segs.findIndex((t) => (t.routes ?? []).some((r) => routeMatches(r, path)) || t.steps.some((s) => s.route && routeMatches(s.route, path)));
}

/** Bước đầu tiên của tour nằm ở màn hiện tại (vd. đang ở /inventory thì bỏ qua các bước của /receipts). */
export function startStepForRoute(tour: TourDef, steps: readonly TourStep[], path: string): number {
  for (let k = 0; k < steps.length; k++) {
    const r = routeAt(tour, steps, k);
    if (r && routeMatches(r, path)) return k;
  }
  return 0;
}

export interface PlanPos {
  seg: number;
  step: number;
}

/** Vị trí tiếp tục: tìm màn đã dừng, quy chỉ số bước gốc về danh sách bước theo thiết bị. Không còn màn đó => null. */
export function resumePosition(segs: readonly TourDef[], resume: ResumePoint | null, desktop: boolean, journeyId: string): PlanPos | null {
  if (!resume || resume.journeyId !== journeyId) return null;
  const seg = segs.findIndex((t) => t.id === resume.tourId);
  if (seg < 0) return null;
  const tour = segs[seg]!;
  const steps = stepsForDevice(tour, desktop);
  const k = steps.findIndex((s) => tour.steps.indexOf(s) >= resume.step);
  if (k >= 0) return { seg, step: k };
  return seg + 1 < segs.length ? { seg: seg + 1, step: 0 } : null;
}

/** Hành trình tự hiện lần đầu cho vai trò hiện tại. */
export function autoStartJourney(journeys: readonly JourneyDef[], tours: readonly TourDef[], v: Viewer | null | undefined, state: OnbState): JourneyDef | null {
  if (!v || !state.enabled) return null;
  return journeys.find((j) => j.autoStartRoles?.includes(v.role) && !state.seen[j.id] && journeySegments(j, tours, v).length > 0) ?? null;
}

/** Bước sau / trước trong chuỗi màn (lens = số bước của từng màn). null = hết. */
export function nextPos(lens: readonly number[], p: PlanPos): PlanPos | null {
  if (p.step + 1 < (lens[p.seg] ?? 0)) return { seg: p.seg, step: p.step + 1 };
  for (let s = p.seg + 1; s < lens.length; s++) if (lens[s]! > 0) return { seg: s, step: 0 };
  return null;
}
export function prevPos(lens: readonly number[], p: PlanPos): PlanPos | null {
  if (p.step > 0) return { seg: p.seg, step: p.step - 1 };
  for (let s = p.seg - 1; s >= 0; s--) if (lens[s]! > 0) return { seg: s, step: lens[s]! - 1 };
  return null;
}

/**
 * Bước "chờ mở bản ghi": các bước có điều kiện (hoặc ở màn chi tiết, đường dẫn kết thúc '/') đứng ngay sau
 * một bước có advanceWhen (vd. "Bấm vào một phòng"). Lúc vào màn chúng chưa có trên màn hình nhưng vẫn tính
 * vào tổng "Bước x/y" để bộ đếm không tăng dần khi người dùng mở bản ghi; chỉ bỏ khỏi tổng khi người dùng
 * bấm "Tiếp" mà không mở.
 */
export function gatedSteps(tour: TourDef, steps: readonly TourStep[]): Set<number> {
  const out = new Set<number>();
  let gate = false;
  steps.forEach((s, i) => {
    const r = routeAt(tour, steps, i);
    const detail = !!r && r.length > 1 && r.endsWith('/');
    if (gate && (s.optional || detail) && !s.advanceWhen) out.add(i);
    else gate = false;
    if (s.advanceWhen) gate = true;
  });
  return out;
}

/** "Bước x/y" không tính các bước bị bỏ qua (excluded = chỉ số bước đã/sẽ bỏ qua của màn). */
export function stepCounter(len: number, excluded: ReadonlySet<number>, k: number): { current: number; total: number } {
  let current = 0;
  for (let i = 0; i <= k && i < len; i++) if (!excluded.has(i)) current++;
  let total = 0;
  for (let i = 0; i < len; i++) if (!excluded.has(i)) total++;
  return { current, total: Math.max(total, current) };
}
