// SPDX-License-Identifier: GPL-3.0-or-later
import { createContext, useContext } from 'react';
import type { ChecklistRow, OnbState, TourDef, Viewer } from './types.ts';

export interface JourneyInfo {
  id: string;
  title: string;
  summary: string;
  /** Số màn người dùng này đi qua (đã lọc quyền). */
  screens: number;
  status: 'new' | 'seen';
  /** Tên màn đang dừng giữa chừng (có thì hiện "Tiếp tục từ chỗ dừng"). */
  resumeScreen: string | null;
}

export interface OnbApi {
  /** Module hoạt động (không bị tắt khi build, đã đăng nhập). */
  available: boolean;
  /** Người dùng bật hướng dẫn (Cài đặt). */
  enabled: boolean;
  state: OnbState;
  viewer: Viewer | null;
  /** Tour người dùng được xem (đã lọc vai trò/quyền). */
  tours: TourDef[];
  /** Tour của màn hiện tại (nút ❓). */
  routeTours: TourDef[];
  /** Màn hiện tại thuộc hành trình đầy đủ (nút ❓ cho chọn "Từ màn này đến hết" / "Chỉ màn này"). */
  inJourney: boolean;
  journeys: JourneyInfo[];
  running: boolean;
  /** Chạy một tour (một màn). */
  start: (tourId: string) => boolean;
  /** Chạy hành trình từ đầu hoặc từ chỗ dừng. */
  startJourney: (journeyId: string, from: 'begin' | 'resume') => boolean;
  /** Nút ❓: chạy từ màn hiện tại tới hết hành trình, hoặc chỉ màn này. */
  startHere: (only: boolean) => boolean;
  setEnabled: (v: boolean) => void;
  reset: () => void;
  setChecklist: (patch: Partial<OnbState['checklist']>) => void;
  /** null = người dùng không thấy checklist (không phải chủ cửa hàng). */
  checklist: ChecklistRow[] | null;
}

const noop: OnbApi = {
  available: false,
  enabled: false,
  state: { enabled: false, seen: {}, events: {}, checklist: { hidden: true, collapsed: false }, lastVersion: null, resume: null },
  viewer: null,
  tours: [],
  routeTours: [],
  inJourney: false,
  journeys: [],
  running: false,
  start: () => false,
  startJourney: () => false,
  startHere: () => false,
  setEnabled: () => {},
  reset: () => {},
  setChecklist: () => {},
  checklist: null,
};

export const OnbContext = createContext<OnbApi>(noop);
/** Dùng ngoài Provider vẫn an toàn: trả về bản "không làm gì". */
export const useOnboarding = () => useContext(OnbContext);
