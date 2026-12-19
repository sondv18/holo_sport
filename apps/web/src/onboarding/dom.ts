// SPDX-License-Identifier: GPL-3.0-or-later
// Tìm phần tử theo data-tour (chỉ phần tử đang hiện) và chờ phần tử render.

export const sel = (name: string) => `[data-tour="${name.replace(/"/g, '')}"]`;

export function isVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && st.display !== 'none';
}

/** Phần tử đang hiện đầu tiên khớp một trong các tên data-tour (theo thứ tự ưu tiên). */
export function findTarget(names: string | string[] | undefined): HTMLElement | null {
  if (!names) return null;
  for (const n of Array.isArray(names) ? names : [names]) {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel(n)))) {
      if (isVisible(el)) return el;
    }
  }
  return null;
}

/** Chờ phần tử hiện (trang tải lười, dữ liệu chưa về...). Hết giờ hoặc bị hủy => null. */
export function waitForTarget(names: string | string[], timeoutMs: number, signal?: AbortSignal): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const first = findTarget(names);
    if (first) return resolve(first);
    let done = false;
    const finish = (v: HTMLElement | null) => {
      if (done) return;
      done = true;
      clearInterval(iv);
      clearTimeout(to);
      obs.disconnect();
      resolve(v);
    };
    const check = () => {
      if (signal?.aborted) return finish(null);
      const el = findTarget(names);
      if (el) finish(el);
    };
    const obs = new MutationObserver(check);
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'data-tour'] });
    const iv = setInterval(check, 200);
    const to = setTimeout(() => finish(null), timeoutMs);
    signal?.addEventListener('abort', () => finish(null));
  });
}

export const isDesktop = () => {
  try {
    return window.matchMedia('(min-width: 1024px)').matches;
  } catch {
    return true;
  }
};
