// SPDX-License-Identifier: GPL-3.0-or-later
// Lưu trạng thái hướng dẫn trên máy (localStorage), khóa theo ứng dụng + cửa hàng + tài khoản.
// Không gọi server. Mọi lỗi đọc/ghi (chế độ ẩn danh, hết dung lượng, JSON hỏng) đều bị bỏ qua.
import type { OnbState } from './types.ts';

/** Phần tối thiểu của localStorage cần dùng (để test bằng bộ nhớ tạm). */
export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export const PREFIX = 'holo.onb.v1';

export const defaultState = (): OnbState => ({
  enabled: true,
  seen: {},
  events: {},
  checklist: { hidden: false, collapsed: false },
  lastVersion: null,
  resume: null,
});

export function storageKey(appId: string, storeId: string, userId: string): string {
  return `${PREFIX}:${appId}:${storeId}:${userId}`;
}

function memoryKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

function browserKV(): KV {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* bị chặn */
  }
  return memoryKV();
}

/** Ghép trạng thái đọc được với mặc định (chịu được dữ liệu cũ thiếu trường / sai kiểu). */
export function normalize(raw: unknown): OnbState {
  const d = defaultState();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<OnbState>;
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});
  const seen: OnbState['seen'] = {};
  for (const [k, v] of Object.entries(obj(r.seen))) {
    if (v && typeof v === 'object' && typeof v.at === 'number') seen[k] = { at: v.at, v: typeof v.v === 'number' ? v.v : 1, completed: !!v.completed };
  }
  const events: OnbState['events'] = {};
  for (const [k, v] of Object.entries(obj(r.events))) if (typeof v === 'number') events[k] = v;
  const cl = obj(r.checklist);
  const rs = obj(r.resume);
  const resume =
    typeof rs.journeyId === 'string' && typeof rs.tourId === 'string' && typeof rs.step === 'number' && rs.step >= 0
      ? { journeyId: rs.journeyId, tourId: rs.tourId, step: Math.floor(rs.step), at: typeof rs.at === 'number' ? rs.at : 0 }
      : null;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : d.enabled,
    seen,
    events,
    checklist: { hidden: !!cl.hidden, collapsed: !!cl.collapsed },
    lastVersion: typeof r.lastVersion === 'string' ? r.lastVersion : null,
    resume,
  };
}

export class OnbStorage {
  private readonly kv: KV;
  private readonly key: string;
  private cache: OnbState | null = null;
  private listeners = new Set<() => void>();

  constructor(appId: string, storeId: string, userId: string, kv: KV = browserKV()) {
    this.kv = kv;
    this.key = storageKey(appId, storeId, userId);
  }

  get(): OnbState {
    if (this.cache) return this.cache;
    let raw: unknown = null;
    try {
      const s = this.kv.getItem(this.key);
      raw = s ? JSON.parse(s) : null;
    } catch {
      raw = null;
    }
    this.cache = normalize(raw);
    return this.cache;
  }

  update(fn: (s: OnbState) => OnbState | void): OnbState {
    const cur = structuredClone(this.get());
    const next = fn(cur) ?? cur;
    this.cache = next;
    try {
      this.kv.setItem(this.key, JSON.stringify(next));
    } catch {
      /* bỏ qua: vẫn giữ trong bộ nhớ cho phiên này */
    }
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {
        /* bỏ qua */
      }
    });
    return next;
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  setEnabled(v: boolean) {
    this.update((s) => void (s.enabled = v));
  }

  markSeen(tourId: string, version = 1, completed = false, now = Date.now()) {
    this.update((s) => {
      const prev = s.seen[tourId];
      s.seen[tourId] = { at: now, v: version, completed: completed || !!prev?.completed };
    });
  }

  isSeen(tourId: string, version = 1): boolean {
    const x = this.get().seen[tourId];
    return !!x && x.v >= version;
  }

  /** Ghi một sự kiện điều hướng (chỉ lần đầu, không đếm lượt). */
  recordEvent(name: string, now = Date.now()) {
    if (this.get().events[name]) return;
    this.update((s) => void (s.events[name] = now));
  }

  setChecklist(patch: Partial<OnbState['checklist']>) {
    this.update((s) => void (s.checklist = { ...s.checklist, ...patch }));
  }

  setLastVersion(v: string) {
    if (this.get().lastVersion === v) return;
    this.update((s) => void (s.lastVersion = v));
  }

  setResume(r: OnbState['resume']) {
    this.update((s) => void (s.resume = r));
  }

  /** "Hiện lại hướng dẫn cho người mới": xóa đã xem, sự kiện, hiện lại checklist; giữ công tắc bật/tắt và phiên bản. */
  reset() {
    this.update((s) => ({ ...defaultState(), enabled: true, lastVersion: s.lastVersion }));
  }
}
