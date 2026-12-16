// SPDX-License-Identifier: GPL-3.0-or-later
import type { ApiErrorDto } from '@sport/shared';
import { getLang, tMsg } from './i18n.ts';
import { syncServerClock } from './clock.ts';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: any,
  ) {
    super(message);
  }
}

let csrfToken = '';
export const setCsrf = (t: string) => {
  csrfToken = t;
};
let unauthorizedHandler: (() => void) | null = null;
export const setUnauthorizedHandler = (h: () => void) => {
  unauthorizedHandler = h;
};

export function apiHeaders(json = true): Record<string, string> {
  const h: Record<string, string> = { 'X-CSRF-Token': csrfToken, 'X-Lang': getLang() };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

async function doFetch(method: string, url: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { 'X-Lang': getLang() };
  if (method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    return await fetch('/api/v1' + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Không kết nối được máy chủ. Kiểm tra ứng dụng còn chạy không.');
  }
}

export async function toError(res: Response): Promise<ApiError> {
  let j: ApiErrorDto | null = null;
  try {
    j = (await res.json()) as ApiErrorDto;
  } catch {
    /* không phải JSON */
  }
  return new ApiError(res.status, j?.code ?? 'HTTP_' + res.status, j?.message ?? `Lỗi máy chủ (${res.status})`, j?.details);
}

export async function request<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await doFetch(method, url, body);
  if (!res.ok) {
    const err = await toError(res);
    if (err.code === 'UNAUTHORIZED' && unauthorizedHandler) unauthorizedHandler();
    throw err;
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json()) as T;
  // Phản hồi có serverNow (sơ đồ bàn, phiên chơi, hóa đơn): khớp đồng hồ theo giờ máy chủ
  if (data && typeof data === 'object' && 'serverNow' in data) syncServerClock((data as { serverNow?: number }).serverNow);
  return data;
}

export const api = {
  get: <T = any>(url: string) => request<T>('GET', url),
  post: <T = any>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T = any>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T = any>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T = any>(url: string) => request<T>('DELETE', url),
};

/** Tải file từ API về máy. */
export async function download(url: string, fallbackName: string): Promise<void> {
  const res = await doFetch('GET', url);
  if (!res.ok) throw await toError(res);
  const cd = res.headers.get('content-disposition') ?? '';
  const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
  const name = m ? decodeURIComponent(m[1]!) : fallbackName;
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function errMsg(e: unknown): string {
  if (e instanceof Error) return tMsg(e.message);
  return tMsg(String(e));
}
