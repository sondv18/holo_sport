// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền trong cụm sân thể thao (docs/02-dac-ta.md mục 9 Phân quyền).

export type SystemRole = 'owner' | 'manager' | 'cashier' | 'waiter' | 'bar';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'cashier', 'waiter', 'bar'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ sân',
  manager: 'Quản lý',
  cashier: 'Lễ tân thu ngân',
  waiter: 'Nhân viên sân',
  bar: 'Quầy nước',
};

/** Quyền trong cụm sân. Giao diện ẩn/hiện theo quyền; máy chủ luôn kiểm lại. */
export type Permission =
  | 'table.view' // xem sơ đồ sân, đồng hồ
  | 'table.manage' // nhận sân, mở sân vãng lai, dừng giờ, chơi tiếp
  | 'booking.view' // xem lịch đặt sân
  | 'booking.create' // đặt sân lẻ / định kỳ, thu cọc giữ chỗ
  | 'booking.edit' // đổi giờ, đổi sân, gia hạn
  | 'booking.cancel' // hủy lượt đặt, đánh dấu không đến (hoàn cọc theo chính sách)
  | 'booking.override' // xác nhận không cọc, đổi giờ sát giờ chơi
  | 'court.maintain' // khóa sân bảo trì theo khung giờ
  | 'payment.debt' // ghi nợ khi thanh toán
  | 'time.pause' // tạm dừng / tiếp tục đồng hồ (theo chính sách bảng giá)
  | 'time.adjust' // chỉnh giờ bắt đầu / kết thúc (bắt buộc lý do)
  | 'order.create' // gọi đồ, thuê vợt / bóng
  | 'order.edit' // sửa số lượng, hủy món chưa làm
  | 'order.void' // hủy món đã làm
  | 'order.price' // giảm giá trên hóa đơn
  | 'bar.view' // màn quầy
  | 'bar.update' // đánh dấu làm xong
  | 'serve.confirm' // xác nhận mang ra sân
  | 'payment.process' // thu cọc, thanh toán, in hóa đơn
  | 'invoice.adjust' // chứng từ điều chỉnh cho hóa đơn đã chốt
  | 'shift.own' // mở / đóng ca của mình
  | 'shift.all' // xem / đóng ca mọi thu ngân
  | 'clean.confirm' // xác nhận dọn sân
  | 'member.manage' // hội viên
  | 'report.view' // báo cáo, xuất Excel
  | 'audit.view' // nhật ký thao tác
  | 'menu.manage' // thực đơn, đồ cho thuê (vợt, bóng)
  | 'venue.manage' // cụm sân, loại sân, sân, bảng giá
  | 'backup.manage' // sao lưu
  | 'settings.manage' // cài đặt cơ sở
  | 'users.manage'; // tài khoản đăng nhập

const ALL: Permission[] = [
  'table.view',
  'table.manage',
  'booking.view',
  'booking.create',
  'booking.edit',
  'booking.cancel',
  'booking.override',
  'court.maintain',
  'payment.debt',
  'time.pause',
  'time.adjust',
  'order.create',
  'order.edit',
  'order.void',
  'order.price',
  'bar.view',
  'bar.update',
  'serve.confirm',
  'payment.process',
  'invoice.adjust',
  'shift.own',
  'shift.all',
  'clean.confirm',
  'member.manage',
  'report.view',
  'audit.view',
  'menu.manage',
  'venue.manage',
  'backup.manage',
  'settings.manage',
  'users.manage',
];

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: ALL,
  manager: ALL.filter((p) => p !== 'settings.manage' && p !== 'users.manage' && p !== 'backup.manage'),
  cashier: ['table.view', 'table.manage', 'booking.view', 'booking.create', 'booking.edit', 'booking.cancel', 'time.pause', 'order.create', 'order.edit', 'order.price', 'serve.confirm', 'payment.process', 'shift.own', 'clean.confirm', 'member.manage'],
  waiter: ['table.view', 'table.manage', 'booking.view', 'time.pause', 'order.create', 'order.edit', 'serve.confirm', 'clean.confirm'],
  bar: ['bar.view', 'bar.update', 'serve.confirm'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
