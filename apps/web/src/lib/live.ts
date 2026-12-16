// SPDX-License-Identifier: GPL-3.0-or-later
// Cập nhật tức thời: máy chủ báo "dữ liệu nào vừa đổi" qua SSE, màn hình tự tải lại phần đó.
// Mất kết nối thì EventSource tự nối lại; các truy vấn quan trọng vẫn tự tải lại mỗi 30 giây.
import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApp } from './store.ts';

const KEYS: Record<string, string[][]> = {
  tables: [['map'], ['tables'], ['order'], ['dashboard'], ['shift']],
  orders: [['order'], ['map'], ['serving'], ['bill'], ['dashboard'], ['shift']],
  kitchen: [['kitchen'], ['serving'], ['order'], ['map'], ['dashboard']],
  menu: [['menu-items'], ['menu-categories']],
  bookings: [['calendar'], ['booking'], ['bookings'], ['series'], ['debts'], ['map'], ['order'], ['dashboard']],
};

export function useLive(): void {
  const qc = useQueryClient();
  const setOnline = useApp((s) => s.setOnline);
  useEffect(() => {
    const es = new EventSource('/api/v1/events');
    es.addEventListener('hello', () => {
      setOnline(true);
      // vừa nối lại: tải lại hết phòng khi lỡ sự kiện lúc mất mạng
      for (const ks of Object.values(KEYS)) for (const k of ks) void qc.invalidateQueries({ queryKey: k });
    });
    es.addEventListener('change', (e) => {
      try {
        const { kind } = JSON.parse((e as MessageEvent).data) as { kind: string };
        for (const k of KEYS[kind] ?? []) void qc.invalidateQueries({ queryKey: k });
      } catch {
        /* bỏ qua */
      }
    });
    es.onerror = () => setOnline(false);
    return () => es.close();
  }, [qc, setOnline]);
}

/** Mã ngẫu nhiên chống lưu trùng phiếu (PH-07). */
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Mã chống gửi trùng GIỮ NGUYÊN cho tới khi thao tác thành công: mất mạng rồi bấm lại thì máy chủ nhận
 * ra là cùng một yêu cầu (BR-K04). Gọi reset() sau khi thành công.
 */
export function useStableKey(): [() => string, () => void] {
  const ref = useRef<string>('');
  const get = useCallback(() => {
    if (!ref.current) ref.current = newKey();
    return ref.current;
  }, []);
  const reset = useCallback(() => {
    ref.current = '';
  }, []);
  return [get, reset];
}
