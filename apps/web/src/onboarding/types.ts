// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểu dữ liệu của module Hướng dẫn (Product Tour / Onboarding). Không phụ thuộc React hay Driver.js
// để chạy được trong unit test (Node) và trong kịch bản kiểm thử selector.

/** Vai trò + quyền của người đang đăng nhập (lấy từ tài khoản, xem adapter.ts). */
export interface Viewer {
  role: string;
  permissions: readonly string[];
}

/** Điều kiện để một bước tự chuyển sang bước sau khi người dùng thao tác xong. */
export interface AdvanceWhen {
  /** Đường dẫn hiện tại bắt đầu bằng chuỗi này (vd. người dùng đã bấm sang /products). */
  route?: string;
  /** Phần tử data-tour này đã xuất hiện (vd. người dùng bấm "Thêm sản phẩm" làm hiện form). */
  appear?: string;
}

export interface TourStep {
  /**
   * Tên data-tour của phần tử cần chỉ vào; mảng = lấy phần tử đầu tiên đang hiện (vd. menu máy tính / nút menu điện thoại).
   * Bỏ trống = hộp thoại giữa màn hình.
   */
  target?: string | string[];
  /** Màn cần mở trước khi hiện bước này (tour đi qua nhiều màn). Bỏ trống = giữ màn hiện tại. */
  route?: string;
  /** Tiêu đề + nội dung: câu tiếng Việt gốc, dịch qua i18n (xem i18n.ts). */
  title: string;
  body: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  /**
   * Bước có điều kiện: phần tử chỉ có trong một trạng thái (vd. "Mở ca" khi chưa mở ca, form sau khi bấm nút).
   * Không thấy thì lặng lẽ bỏ qua; kiểm thử selector cũng không báo lỗi.
   */
  optional?: boolean;
  /** Chỉ có trên máy tính / điện thoại (bố cục khác nhau). Bỏ qua ở thiết bị còn lại. */
  device?: 'desktop' | 'mobile';
  /** Tự chuyển bước khi người dùng làm xong thao tác (theo dõi đổi màn / phần tử xuất hiện). */
  advanceWhen?: AdvanceWhen;
}

export interface TourDef {
  id: string;
  /** Tên tour (câu tiếng Việt gốc). */
  title: string;
  /** Tên ngắn của màn, dùng trên nút "Tiếp: <màn> →" của hành trình (mặc định = title). */
  screen?: string;
  /** Mô tả ngắn trên trang Hướng dẫn. */
  summary: string;
  /** Màn của tour: nút ❓ trên các màn này chạy tour; tour bắt đầu từ màn đầu tiên. */
  routes?: string[];
  /** Chỉ hiện cho các vai trò này (bỏ trống = mọi vai trò). */
  roles?: string[];
  /** Cần đủ các quyền này (lọc như menu: thu ngân chỉ thấy tour màn mình được dùng). */
  perms?: string[];
  /** Tự hiện lần đầu cho các vai trò này. */
  autoStartRoles?: string[];
  /** Tour "Có gì mới" gắn với số phiên bản (package.json). */
  whatsNewVersion?: string;
  /** Tăng số này khi sửa nội dung lớn: người đã xem bản cũ sẽ thấy "Có cập nhật". */
  version?: number;
  /** Không liệt kê trên trang Hướng dẫn (vd. tour con chỉ chạy từ checklist). */
  hidden?: boolean;
  steps: TourStep[];
}

/**
 * Hành trình: chuỗi tour có thứ tự (mỗi tour = một màn). Chạy liền mạch từ màn đầu (hoặc màn đang đứng)
 * tới màn cuối; màn người dùng không có quyền thì bỏ qua.
 */
export interface JourneyDef {
  id: string;
  title: string;
  summary: string;
  /** Các tour theo thứ tự nghiệp vụ. */
  tourIds: string[];
  /** Tự hiện lần đầu cho các vai trò này. */
  autoStartRoles?: string[];
  version?: number;
}

/** Vị trí dừng giữa chừng để "Tiếp tục từ chỗ dừng". step = chỉ số trong tour.steps (không phụ thuộc thiết bị). */
export interface ResumePoint {
  journeyId: string;
  tourId: string;
  step: number;
  at: number;
}

/** Các dữ kiện suy từ dữ liệu thật (API đọc có sẵn) dùng cho checklist. undefined = chưa biết / không đọc được. */
export type Facts = Record<string, boolean | undefined>;

export interface ChecklistItemDef {
  id: string;
  title: string;
  /** Tour chạy khi bấm vào việc này. */
  tourId: string;
  /** Tên dữ kiện (Facts) quyết định "đã xong". Bỏ trống = không suy ra được từ dữ liệu: xong khi đã xem tour. */
  fact?: string;
  /** Thêm: các sự kiện điều hướng (Storage.events) cũng tính là xong, vd. đã mở màn Báo cáo. */
  events?: string[];
}

export interface ChecklistRow {
  id: string;
  title: string;
  tourId: string;
  done: boolean;
  /** 'data' = tính từ dữ liệu, 'tour' = đánh dấu khi xem tour, 'event' = theo dõi điều hướng. */
  source: 'data' | 'tour' | 'event' | 'none';
}

/** Trạng thái lưu localStorage cho một tài khoản ở một cửa hàng. */
export interface OnbState {
  /** Bật/tắt toàn bộ hướng dẫn (Cài đặt > Hướng dẫn). */
  enabled: boolean;
  /** tourId -> lần xem cuối (ms) + phiên bản nội dung đã xem. */
  seen: Record<string, { at: number; v: number; completed?: boolean }>;
  /** Sự kiện điều hướng đã quan sát (vd. 'visit:/reports', 'print:sale'). */
  events: Record<string, number>;
  checklist: { hidden: boolean; collapsed: boolean };
  /** Số phiên bản ứng dụng lần cuối người dùng đã thấy (cho What's New). */
  lastVersion: string | null;
  /** Chỗ dừng của hành trình đang xem dở (null = không có). */
  resume: ResumePoint | null;
}
