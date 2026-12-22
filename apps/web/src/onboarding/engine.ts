// SPDX-License-Identifier: GPL-3.0-or-later
// Bộ chạy hướng dẫn trên nền Driver.js (MIT, đóng gói cùng app, chạy offline).
// Chạy một "kế hoạch" = chuỗi màn (mỗi màn là một tour); một tour đơn lẻ là kế hoạch một màn.
// - Mỗi bước tự chuyển tới màn của bước (routeAt), chờ màn vẽ xong, chờ phần tử (có hạn giờ); thiếu thì bỏ qua bước.
// - Hết bước của màn này: nút "Tiếp: <màn kế> →" chuyển sang màn kế; "Trước" ở bước đầu màn quay về màn trước.
// - Màn lỗi hoặc thiếu hết phần tử: bỏ qua sang màn kế, không dừng cả hành trình.
// - advanceWhen: tự sang bước sau khi người dùng làm xong thao tác (đổi màn / phần tử xuất hiện).
// - Đóng / Bỏ qua: dừng cả hành trình, báo vị trí dừng để "Tiếp tục từ chỗ dừng".
import { driver, type Driver } from 'driver.js';
import type { TourDef, TourStep } from './types.ts';
import { findTarget, isDesktop, waitForTarget } from './dom.ts';
import { gatedSteps, nextPos, prevPos, routeAt, routeMatches, segmentForRoute, stepCounter, stepsForDevice, type PlanPos } from './registry.ts';
import { ot } from './i18n.ts';

export interface Plan {
  /** Có = hành trình (lưu chỗ dừng, đánh dấu đã xem hành trình). */
  journeyId?: string;
  segments: TourDef[];
  start?: PlanPos;
}

export interface EndInfo {
  completed: boolean;
  journeyId?: string;
  /** Các tour (màn) đã hiện ít nhất một bước. */
  shownTours: string[];
  /** Vị trí đang đứng khi dừng (chỉ số bước gốc trong tour.steps). */
  stoppedAt: { tourId: string; step: number } | null;
}

export interface EngineDeps {
  navigate: (path: string) => void;
  getPath: () => string;
  onEnd: (r: EndInfo) => void;
}

const WAIT_MS = 5000;
const WAIT_OPTIONAL_MS = 1200;
const CENTER_CLASS = 'holo-tour-center';

/** Tên ngắn của màn (nút "Tiếp: ..."). */
export const screenName = (t: TourDef) => t.screen ?? t.title;

export class TourEngine {
  private drv: Driver | null = null;
  private plan: Plan | null = null;
  private steps: TourStep[][] = [];
  private excluded: Set<number>[] = [];
  /** Bước chờ mở bản ghi của từng màn (xem gatedSteps). */
  private gated: Set<number>[] = [];
  /** Bước có điều kiện bị bỏ khỏi tổng lúc vào màn vì phần tử chưa vẽ (màn còn đang tải): hiện ra sau thì tính lại. */
  private late: Set<number>[] = [];
  /** Ô "Bước x/y" và nút Tiếp của bước đang hiện, để cập nhật khi tổng đổi. */
  private pop: { progress: HTMLElement; next: HTMLElement } | null = null;
  private pos: PlanPos | null = null;
  private shownTours = new Set<string>();
  private ctrl: AbortController | null = null;
  private watch: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<() => void>();
  private readonly deps: EngineDeps;

  constructor(deps: EngineDeps) {
    this.deps = deps;
  }

  get running(): boolean {
    return !!this.plan;
  }

  subscribe(l: () => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  private emit() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {
        /* bỏ qua */
      }
    });
  }

  start(plan: Plan): boolean {
    try {
      this.stop(false);
      const desktop = isDesktop();
      const steps = plan.segments.map((t) => stepsForDevice(t, desktop));
      if (!steps.some((s) => s.length)) return false;
      this.plan = plan;
      this.steps = steps;
      this.excluded = steps.map(() => new Set<number>());
      this.gated = steps.map((s, i) => gatedSteps(plan.segments[i]!, s));
      this.late = steps.map(() => new Set<number>());
      this.pop = null;
      this.pos = null;
      this.shownTours = new Set();
      this.drv = driver({
        animate: true,
        smoothScroll: true,
        allowClose: true,
        overlayOpacity: 0.55,
        stagePadding: 6,
        stageRadius: 8,
        popoverClass: 'holo-tour',
        showButtons: ['next', 'previous', 'close'],
        // Đang chờ phần tử của bước sau thì bỏ qua bấm thêm (tránh nhảy cóc)
        onNextClick: () => {
          if (!this.ctrl && this.pos) void this.go(this.nextShown(this.pos, true), 1);
        },
        onPrevClick: () => {
          if (!this.ctrl && this.pos) void this.go(prevPos(this.lens(), this.pos), -1);
        },
        onCloseClick: () => this.stop(false),
        // Esc / bấm ra ngoài: Driver gọi hook này thay vì tự hủy
        onDestroyStarted: () => this.stop(false),
      });
      this.emit();
      let first: PlanPos | null = plan.start ?? { seg: 0, step: 0 };
      if (!this.steps[first.seg]?.[first.step]) first = nextPos(this.lens(), { seg: first.seg, step: -1 });
      // Bắt đầu giữa màn (nút ❓ ở màn chi tiết): các bước trước đó thuộc màn khác không tính vào "Bước x/y" (HOLO Eat)
      if (first && first.step > 0) {
        const fs = this.steps[first.seg]!;
        const r0 = routeAt(plan.segments[first.seg]!, fs, first.step);
        for (let k = 0; k < first.step; k++) if (routeAt(plan.segments[first.seg]!, fs, k) !== r0) this.excluded[first.seg]!.add(k);
      }
      void this.go(first, 1);
      return true;
    } catch (e) {
      console.warn('[onboarding] không mở được hướng dẫn', e);
      this.stop(false);
      return false;
    }
  }

  private lens(): number[] {
    return this.steps.map((s) => s.length);
  }

  /** Dừng. completed = đã đi hết. */
  stop(completed: boolean) {
    const plan = this.plan;
    const pos = this.pos;
    this.ctrl?.abort();
    this.ctrl = null;
    this.clearWatch();
    const d = this.drv;
    this.drv = null;
    this.plan = null;
    this.pos = null;
    document.body.classList.remove(CENTER_CLASS);
    try {
      if (d?.isActive()) d.destroy();
    } catch {
      /* bỏ qua */
    }
    if (plan) {
      let stoppedAt: EndInfo['stoppedAt'] = null;
      if (pos && !completed) {
        const tour = plan.segments[pos.seg];
        const step = this.steps[pos.seg]?.[pos.step];
        if (tour && step) stoppedAt = { tourId: tour.id, step: tour.steps.indexOf(step) };
      }
      try {
        this.deps.onEnd({ completed, journeyId: plan.journeyId, shownTours: [...this.shownTours], stoppedAt });
      } catch {
        /* bỏ qua */
      }
      this.emit();
    }
  }

  private clearWatch() {
    if (this.watch) clearInterval(this.watch);
    this.watch = null;
  }

  private settleRoute(route: string, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const end = Date.now() + 3000;
      const tick = () => {
        if (signal.aborted) return resolve();
        if (routeMatches(route, this.deps.getPath()) || Date.now() > end) return void setTimeout(resolve, 150);
        setTimeout(tick, 50);
      };
      tick();
    });
  }

  /** Bước có điều kiện ở cùng màn mà lúc vào màn không có phần tử: không tính vào "Bước x/y" (hiện ra sau thì tính lại). */
  private probe(seg: number, route: string | undefined) {
    const tour = this.plan!.segments[seg]!;
    const steps = this.steps[seg]!;
    const path = this.deps.getPath();
    steps.forEach((s, i) => {
      const r = routeAt(tour, steps, i);
      if (this.gated[seg]!.has(i)) return; // chờ mở bản ghi: vẫn tính vào tổng
      if (s.optional && s.target && r === route && !findTarget(s.target)) {
        this.excluded[seg]!.add(i);
        this.late[seg]!.add(i);
      }
      // Bước ở màn chi tiết chưa mở (route kết thúc '/'): chưa tính, nút ghi đúng "Tiếp: <màn kế> →" / "Xong" (HOLO Eat)
      else if (r && r.length > 1 && r !== route && r.endsWith('/') && !routeMatches(r, path)) this.excluded[seg]!.add(i);
    });
  }

  private async go(target: PlanPos | null, dir: 1 | -1): Promise<void> {
    const plan = this.plan;
    if (!plan || !this.drv) return;
    this.ctrl?.abort();
    this.clearWatch();
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    let cur = target;
    for (let guard = 0; guard < 200; guard++) {
      if (!cur) {
        if (dir > 0) return this.stop(true);
        // Lùi quá bước đầu: đứng lại ở bước hiện có đầu tiên
        dir = 1;
        cur = nextPos(this.lens(), { seg: 0, step: -1 });
        continue;
      }
      const at: PlanPos = cur;
      try {
        const tour = plan.segments[at.seg]!;
        const steps = this.steps[at.seg]!;
        const step = steps[at.step]!;
        const entering = !this.pos || this.pos.seg !== at.seg;
        const route = routeAt(tour, steps, at.step);
        // Vào màn mới mà đường dẫn hiện tại thuộc màn khác của hành trình thì vẫn chuyển trang:
        // khớp theo tiền tố nên '/rentals' cũng khớp '/rentals/new' (holo_carrental: màn Tạo đơn thuê đứng trước).
        const path = this.deps.getPath();
        const elsewhere = entering && plan.segments.length > 1 && segmentForRoute(plan.segments, path) !== at.seg;
        // Màn chi tiết (đường dẫn kết thúc bằng '/', trừ '/' gốc; vd. '/order/' của một bàn): không tự mở được vì cần một bản ghi cụ thể.
        // Người dùng chưa mở bản ghi (bấm "Tiếp" thay vì bấm vào bản ghi) thì bỏ qua bước, không chuyển trang (holo_eat).
        if (route && route.length > 1 && route.endsWith('/') && !routeMatches(route, path)) {
          this.excluded[at.seg]!.add(at.step);
          cur = dir > 0 ? nextPos(this.lens(), at) : prevPos(this.lens(), at);
          continue;
        }
        if (route && (!routeMatches(route, path) || elsewhere)) {
          this.deps.navigate(route);
          // Chờ màn mới vẽ xong, tránh bắt nhầm phần tử cùng tên còn ở màn cũ
          await this.settleRoute(route, ctrl.signal);
          if (ctrl.signal.aborted || this.plan !== plan) return;
        }
        let el: HTMLElement | null = null;
        if (step.target) {
          el = await waitForTarget(step.target, step.optional ? WAIT_OPTIONAL_MS : WAIT_MS, ctrl.signal);
          if (ctrl.signal.aborted || this.plan !== plan) return;
        }
        if (entering && (el || !step.target)) this.probe(at.seg, route);
        if (step.target && !el) {
          // không thấy phần tử: bỏ qua bước (không tính vào bộ đếm)
          this.excluded[at.seg]!.add(at.step);
          cur = dir > 0 ? nextPos(this.lens(), at) : prevPos(this.lens(), at);
          continue;
        }
        this.ctrl = null;
        this.show(at, step, el);
        return;
      } catch (e) {
        // Màn lỗi: bỏ qua cả màn, đi tiếp màn kế
        console.warn('[onboarding] lỗi ở màn, bỏ qua', e);
        if (ctrl.signal.aborted || this.plan !== plan) return;
        cur = nextPos(this.lens(), { seg: at.seg, step: (this.steps[at.seg]?.length ?? 1) - 1 });
        dir = 1;
      }
    }
    this.stop(false);
  }

  /** Bước kế "thật": bỏ qua bước có điều kiện chưa xuất hiện ở cùng màn (nút ghi đúng "Tiếp: <màn kế> →" / "Xong"). */
  /** commit = người dùng bấm "Tiếp": bước chờ mở bản ghi bị bỏ qua thì bỏ khỏi tổng "Bước x/y". */
  private nextShown(at: PlanPos, commit = false): PlanPos | null {
    const lens = this.lens();
    const tour = this.plan!.segments[at.seg]!;
    const steps = this.steps[at.seg]!;
    const path = this.deps.getPath();
    const skipped: number[] = [];
    let nx = nextPos(lens, at);
    while (nx && nx.seg === at.seg) {
      const s = steps[nx.step]!;
      const gated = this.gated[at.seg]!.has(nx.step);
      if (!this.excluded[at.seg]!.has(nx.step) && !gated) break;
      if (s.target && findTarget(s.target)) break; // đã hiện ra thì vẫn đi vào
      if (gated && !s.target && routeMatches(routeAt(tour, steps, nx.step) ?? '', path)) break;
      if (gated) skipped.push(nx.step);
      nx = nextPos(lens, nx);
    }
    if (commit) for (const k of skipped) this.excluded[at.seg]!.add(k);
    return nx;
  }

  /** Chữ "Bước x/y" và nút Tiếp của bước đang đứng (tính theo các bước đang được tính vào tổng). */
  private labels(at: PlanPos): { nextLabel: string; progress: string } {
    const plan = this.plan!;
    const lens = this.lens();
    const nx = this.nextShown(at);
    const nextLabel = !nx ? ot('Xong') : nx.seg !== at.seg ? ot('Tiếp: {screen} →', { screen: ot(screenName(plan.segments[nx.seg]!)) }) : ot('Tiếp');
    const c = stepCounter(lens[at.seg]!, this.excluded[at.seg]!, at.step);
    const progress =
      plan.segments.length > 1
        ? ot('Màn {screen}/{screens} · Bước {current}/{total}', { screen: at.seg + 1, screens: plan.segments.length, current: c.current, total: c.total })
        : ot('Bước {current}/{total}', c);
    return { nextLabel, progress };
  }

  private show(at: PlanPos, step: TourStep, el: HTMLElement | null, again = false) {
    const d = this.drv;
    const plan = this.plan;
    if (!d || !plan) return;
    this.pos = at;
    const tour = plan.segments[at.seg]!;
    this.excluded[at.seg]!.delete(at.step);
    // Quay lại bước mở bản ghi: các bước chờ mở bản ghi sau nó lại tính vào tổng
    if (step.advanceWhen) for (let i = at.step + 1; this.gated[at.seg]!.has(i); i++) this.excluded[at.seg]!.delete(i);
    // Đã vào màn chi tiết (vd. người dùng vừa bấm vào bàn): các bước sau ở màn này tính lại vào "Bước x/y" (HOLO Eat)
    const here = this.deps.getPath();
    this.steps[at.seg]!.forEach((_, i) => {
      const r = routeAt(tour, this.steps[at.seg]!, i);
      if (i > at.step && r && r.length > 1 && r.endsWith('/') && routeMatches(r, here)) this.excluded[at.seg]!.delete(i);
    });
    if (!again) this.shownTours.add(tour.id);
    const lens = this.lens();
    const pv = prevPos(lens, at);
    const { nextLabel, progress } = this.labels(at);
    document.body.classList.toggle(CENTER_CLASS, !el);
    d.highlight({
      element: el ?? undefined,
      popover: {
        title: ot(step.title),
        description: ot(step.body),
        side: step.side,
        align: 'start',
        showButtons: ['next', 'previous', 'close'],
        onPopoverRender: (p) => {
          try {
            p.nextButton.textContent = nextLabel;
            p.previousButton.textContent = ot('Trước');
            p.previousButton.style.display = pv ? '' : 'none';
            p.previousButton.disabled = false;
            p.nextButton.disabled = false;
            p.closeButton.setAttribute('aria-label', ot('Đóng'));
            p.progress.textContent = progress;
            p.progress.style.display = 'block';
            this.pop = { progress: p.progress, next: p.nextButton };
            p.wrapper.dataset.tourStep = `${tour.id}:${at.step}`;
            p.wrapper.dataset.tourScreen = `${at.seg + 1}/${plan.segments.length}`;
            if (!p.footer.querySelector('.holo-tour-skip')) {
              const skip = document.createElement('button');
              skip.type = 'button';
              skip.className = 'holo-tour-skip';
              skip.textContent = ot('Bỏ qua');
              skip.title = ot('Dừng hướng dẫn');
              skip.addEventListener('click', () => this.stop(false));
              p.footer.insertBefore(skip, p.footerButtons);
            }
          } catch {
            /* bỏ qua */
          }
        },
      },
    });
    // Theo dõi trong lúc bước đang hiện:
    // - advanceWhen: người dùng làm xong thao tác => sang bước sau;
    // - phần tử bị vẽ lại (React thay nút DOM) => tìm lại và khoanh lại.
    const adv = step.advanceWhen;
    this.clearWatch();
    this.watch = setInterval(() => {
      try {
        if (this.pos !== at || this.ctrl) return;
        if (adv && ((adv.route && routeMatches(adv.route, this.deps.getPath())) || (adv.appear && !!findTarget(adv.appear)))) return void this.go(nextPos(this.lens(), at), 1);
        // Màn vừa tải xong: bước có điều kiện đã hiện ra thì tính lại vào "Bước x/y" (bấm ❓ khi màn còn đang tải)
        const late = this.late[at.seg]!;
        if (late.size) {
          let changed = false;
          for (const i of [...late]) {
            const t = this.steps[at.seg]![i]?.target;
            if (i > at.step && t && findTarget(t)) {
              late.delete(i);
              this.excluded[at.seg]!.delete(i);
              changed = true;
            }
          }
          if (changed && this.pop?.progress.isConnected) {
            const l = this.labels(at);
            this.pop.progress.textContent = l.progress;
            this.pop.next.textContent = l.nextLabel;
          }
        }
        if (el && !el.isConnected && step.target) {
          const again = findTarget(step.target);
          if (again) this.show(at, step, again, true);
        }
      } catch {
        this.clearWatch();
      }
    }, 300);
  }
}
