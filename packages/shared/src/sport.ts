// SPDX-License-Identifier: GPL-3.0-or-later
// Schema dữ liệu vào (Zod) và DTO trả về cho nghiệp vụ sân thể thao: cụm sân, loại sân, bảng giá giờ,
// sân, lịch đặt sân, phiên chơi (tính giờ), nước uống / thuê dụng cụ, quầy, cọc, thanh toán, công nợ, ca, hội viên, báo cáo.
// Tiền là số nguyên đồng; thời gian là mili-giây UTC.
import { z } from 'zod';
import type { PausePolicy, RoundingMode, TimeCharge } from './timing.ts';
import type { BookingStatus, BookingView } from './booking.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.coerce.number().int().min(0).max(1_000_000_000);
const qty = z.coerce.number().int().min(1).max(999);
const reason = str(200).min(3, 'Nhập lý do (tối thiểu 3 ký tự)');
export const PAY_METHODS = ['cash', 'transfer', 'card'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', card: 'Thẻ' };

// ---------- trạm chế biến (quầy pha chế, bếp) — mặc định 'quay'
export const STATIONS = ['quay', 'bep'] as const;
export const STATION_LABELS: Record<string, string> = { quay: 'Quầy', bep: 'Bếp' };

// ---------- loại món: đồ uống, đồ ăn, thuê dụng cụ (cơ, găng…), khác
export const ITEM_KINDS = ['drink', 'food', 'rental', 'other'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const ITEM_KIND_LABELS: Record<ItemKind, string> = { drink: 'Đồ uống', food: 'Đồ ăn', rental: 'Thuê dụng cụ', other: 'Khác' };

/** Nhãn theo ngành cho thuê sân (màn Báo cáo, Thanh toán, file Excel). Không dùng chữ của khuôn quán: "đồ ăn uống", "bàn", "món". */
export const REPORT_LABELS = {
  /** revenue.items: nước, đồ ăn, hàng bán lẻ — không gồm thuê dụng cụ */
  goods: 'Nước & hàng bán',
  /** items_amount của hóa đơn / theo ngày: gồm cả thuê dụng cụ */
  goodsAndRental: 'Nước & dụng cụ',
  court: 'Sân',
  courtType: 'Loại sân',
  utilization: 'Công suất sân',
  playByType: 'Giờ chơi theo loại sân',
  topItems: 'Nước & dụng cụ bán chạy',
  item: 'Mặt hàng',
} as const;

// ---------- khu vực
export const AreaInput = z.object({ name: str(80).min(1, 'Nhập tên khu vực'), sort: z.coerce.number().int().default(0), active: z.boolean().default(true) });
export interface AreaDto {
  id: string;
  name: string;
  sort: number;
  active: boolean;
}

// ---------- bảng giá giờ
export const RateBandInput = z.object({
  label: str(40).min(1, 'Nhập tên khung giờ'),
  days: z.coerce.number().int().min(1).max(127).default(127),
  startMin: z.coerce.number().int().min(0).max(1440),
  endMin: z.coerce.number().int().min(0).max(1440),
  pricePerHour: money,
  peak: z.boolean().default(false),
});
export const RatePlanInput = z.object({
  name: str(80).min(1, 'Nhập tên bảng giá'),
  basePricePerHour: money,
  bands: z.array(RateBandInput).max(30).default([]),
  roundingMinutes: z.coerce.number().int().min(1).max(120).default(1),
  roundingMode: z.enum(['up', 'nearest', 'down']).default('up'),
  minMinutes: z.coerce.number().int().min(0).max(600).default(0),
  graceMinutes: z.coerce.number().int().min(0).max(60).default(0),
  pausePolicy: z.enum(['none', 'free', 'limited']).default('none'),
  maxPauseMinutes: z.coerce.number().int().min(0).max(600).default(0),
  amountRound: z.coerce.number().int().min(0).max(100_000).default(1000),
  active: z.boolean().default(true),
});
export interface RateBandDto {
  label: string;
  days: number;
  startMin: number;
  endMin: number;
  pricePerHour: number;
  peak: boolean;
}
export interface RatePlanDto {
  id: string;
  name: string;
  basePricePerHour: number;
  bands: RateBandDto[];
  roundingMinutes: number;
  roundingMode: RoundingMode;
  minMinutes: number;
  graceMinutes: number;
  pausePolicy: PausePolicy;
  maxPauseMinutes: number;
  amountRound: number;
  active: boolean;
}

// ---------- loại bàn (Lỗ, Phăng, Snooker, VIP…) gắn bảng giá
export const TableTypeInput = z.object({ name: str(60).min(1, 'Nhập tên loại bàn'), ratePlanId: str(64).min(1, 'Chọn bảng giá'), sort: z.coerce.number().int().default(0), active: z.boolean().default(true) });
export interface TableTypeDto {
  id: string;
  name: string;
  ratePlanId: string;
  sort: number;
  active: boolean;
}

// ---------- bàn
export const TableInput = z.object({
  areaId: str(64).min(1, 'Chọn khu vực'),
  typeId: str(64).min(1, 'Chọn loại bàn'),
  name: str(40).min(1, 'Nhập tên bàn'),
  sort: z.coerce.number().int().default(0),
  active: z.boolean().default(true),
});
export const TableLockInput = z.object({ locked: z.boolean() });
export interface TableDto {
  id: string;
  areaId: string;
  typeId: string;
  name: string;
  sort: number;
  active: boolean;
  locked: boolean;
  needsCleaning: boolean;
}

// ---------- thực đơn
export const CategoryInput = z.object({ name: str(80).min(1, 'Nhập tên nhóm'), sort: z.coerce.number().int().default(0), active: z.boolean().default(true) });
export interface CategoryDto {
  id: string;
  name: string;
  sort: number;
  active: boolean;
}

export const MenuOptionInput = z.object({ groupName: str(40).default(''), name: str(60).min(1), priceDelta: z.coerce.number().int().min(-1_000_000).max(1_000_000).default(0), sort: z.coerce.number().int().default(0) });
export const MenuItemInput = z.object({
  categoryId: str(64).min(1, 'Chọn nhóm món'),
  name: str(120).min(1, 'Nhập tên món'),
  kind: z.enum(ITEM_KINDS).default('drink'),
  unit: str(20).default(''),
  price: money,
  station: str(20).default('quay'),
  noCook: z.boolean().default(false),
  available: z.boolean().default(true),
  prepMinutes: z.coerce.number().int().min(0).max(600).default(0),
  imageUrl: str(500).default(''),
  note: str(300).default(''),
  sort: z.coerce.number().int().default(0),
  active: z.boolean().default(true),
  options: z.array(MenuOptionInput).max(50).default([]),
});
export const AvailabilityInput = z.object({ available: z.boolean() });
export interface MenuOptionDto {
  id: string;
  groupName: string;
  name: string;
  priceDelta: number;
  sort: number;
}
export interface MenuItemDto {
  id: string;
  categoryId: string;
  name: string;
  kind: ItemKind;
  unit: string;
  price: number;
  station: string;
  noCook: boolean;
  available: boolean;
  prepMinutes: number;
  imageUrl: string;
  note: string;
  sort: number;
  active: boolean;
  options: MenuOptionDto[];
}

// ---------- hội viên
export const MemberInput = z.object({
  name: str(100).min(1, 'Nhập tên hội viên'),
  phone: str(20).default(''),
  code: str(30).default(''),
  timeDiscountPct: z.coerce.number().int().min(0).max(100).default(0),
  itemDiscountPct: z.coerce.number().int().min(0).max(100).default(0),
  note: str(200).default(''),
  active: z.boolean().default(true),
});
export interface MemberDto {
  id: string;
  name: string;
  phone: string;
  code: string;
  timeDiscountPct: number;
  itemDiscountPct: number;
  note: string;
  active: boolean;
  visits: number;
  createdAt: number;
}

// ---------- sơ đồ bàn
export type TableStatus = 'free' | 'playing' | 'paused' | 'stopped' | 'cleaning' | 'locked';
export interface MapTableDto {
  id: string;
  name: string;
  typeName: string;
  status: TableStatus;
  sessionId: string | null;
  code: string;
  guests: number;
  memberName: string;
  /** Giờ mở phiên (đoạn đầu tiên). */
  openedAt: number | null;
  /** Mốc bắt đầu đoạn đang chạy (null nếu tạm dừng / đã dừng). */
  runningSince: number | null;
  /** Thời gian chơi đã tính tới serverNow (ms, không tính lúc tạm dừng). */
  playMs: number;
  timeAmount: number;
  itemsTotal: number;
  deposit: number;
  pending: number;
  /** Giá giờ hiện hành của bàn (khung giá lúc này). */
  priceNow: number;
  bandNow: string;
  peakNow: boolean;
}
export interface MapAreaDto {
  id: string;
  name: string;
  tables: MapTableDto[];
}
export interface TableMapDto {
  serverNow: number;
  areas: MapAreaDto[];
}

// ---------- phiên chơi + gọi đồ
export const OpenSessionInput = z.object({
  tableId: str(64).min(1),
  clientKey: str(64).min(1),
  guests: z.coerce.number().int().min(0).max(100).default(0),
  memberId: str(64).optional(),
  note: str(200).default(''),
});
export const PauseInput = z.object({ reason: str(200).default('') });
export const AdjustTimeInput = z.object({
  segmentId: str(64).min(1),
  field: z.enum(['start', 'end']),
  at: z.coerce.number().int().min(0),
  reason,
});
export const MoveSessionInput = z.object({ tableId: str(64).min(1) });
export const SessionMemberInput = z.object({ memberId: str(64).nullable() });
export const SelectedOptionInput = z.object({ name: str(60).min(1), priceDelta: z.coerce.number().int().min(-1_000_000).max(1_000_000).default(0) });
export const AddItemsInput = z.object({
  sessionId: str(64).min(1),
  clientKey: str(64).min(1),
  items: z
    .array(
      z.object({
        itemId: str(64).min(1),
        qty,
        note: str(200).default(''),
        options: z.array(SelectedOptionInput).max(20).default([]),
      }),
    )
    .min(1, 'Chưa chọn món'),
});
export const EditItemInput = z.object({ qty: z.coerce.number().int().min(0).max(999).optional(), note: str(200).optional() });
export const VoidItemInput = z.object({ qty, reason: str(200).default('') });

export type TimerState = 'running' | 'paused' | 'stopped';
export type OrderItemStatus = 'void' | 'served' | 'ready' | 'cooking' | 'queued';
export interface SelectedOptionDto {
  name: string;
  priceDelta: number;
}
export interface OrderItemDto {
  id: string;
  roundNo: number;
  itemId: string;
  name: string;
  kind: ItemKind;
  unitPrice: number;
  options: SelectedOptionDto[];
  optionsPrice: number;
  qty: number;
  note: string;
  station: string;
  noCook: boolean;
  doneQty: number;
  servedQty: number;
  voidQty: number;
  status: OrderItemStatus;
  lineTotal: number;
  createdAt: number;
}
export interface SegmentDto {
  id: string;
  tableId: string;
  tableName: string;
  planName: string;
  startedAt: number;
  endedAt: number | null;
  endReason: string;
}
export interface PauseDto {
  id: string;
  startedAt: number;
  endedAt: number | null;
  reason: string;
}
export interface TimeAdjustmentDto {
  id: string;
  segmentId: string;
  field: 'start' | 'end';
  oldValue: number | null;
  newValue: number;
  reason: string;
  userName: string;
  createdAt: number;
}
export interface DepositDto {
  id: string;
  method: PayMethod;
  amount: number;
  note: string;
  createdAt: number;
}
export interface SessionDto {
  sessionId: string;
  code: string;
  status: 'open' | 'paying' | 'closed';
  timerState: TimerState;
  guests: number;
  note: string;
  table: { id: string; name: string; typeName: string };
  member: { id: string; name: string; timeDiscountPct: number; itemDiscountPct: number } | null;
  openedAt: number;
  pausePolicy: PausePolicy;
  pauseLeftMs: number | null;
  segments: SegmentDto[];
  pauses: PauseDto[];
  adjustments: TimeAdjustmentDto[];
  time: TimeCharge;
  rounds: number;
  items: OrderItemDto[];
  itemsTotal: number;
  deposits: DepositDto[];
  depositTotal: number;
  booking: SessionBookingDto | null;
  serverNow: number;
}
export interface SessionBookingDto {
  id: string;
  code: string;
  /** Khách vãng lai: tiền theo giờ chơi thực tế; còn lại tính trọn khung đặt (BR-X01..X05). */
  walkIn: boolean;
  start: number;
  end: number;
  customerName: string;
  phone: string;
}

// ---------- quầy (màn chế biến)
export interface KdsTableRef {
  sessionId: string;
  orderItemId: string;
  tableName: string;
  pending: number;
  note: string;
}
export interface KdsDishDto {
  key: string;
  name: string;
  station: string;
  options: SelectedOptionDto[];
  totalPending: number;
  tables: KdsTableRef[];
}
export interface KdsItemDto {
  orderItemId: string;
  name: string;
  station: string;
  options: SelectedOptionDto[];
  note: string;
  qty: number;
  doneQty: number;
  pending: number;
  waitingMs: number;
}
export interface KdsTableGroupDto {
  sessionId: string;
  tableName: string;
  openedAt: number;
  items: KdsItemDto[];
}
export interface KdsDto {
  totalPending: number;
  dishes: KdsDishDto[];
  tables: KdsTableGroupDto[];
}
export const MarkDoneInput = z.object({ orderItemId: str(64).min(1), qty });
export const ServeInput = z.object({ orderItemId: str(64).min(1), qty });
export interface ReadyItemDto {
  orderItemId: string;
  sessionId: string;
  tableName: string;
  name: string;
  station: string;
  options: SelectedOptionDto[];
  note: string;
  readyQty: number;
}

// ---------- cọc
export const DepositInput = z.object({
  sessionId: str(64).min(1),
  clientKey: str(64).min(1),
  method: z.enum(PAY_METHODS),
  amount: money.refine((v) => v > 0, 'Nhập số tiền cọc'),
  note: str(200).default(''),
});

// ---------- thanh toán
export const PayInput = z.object({
  sessionId: str(64).min(1),
  clientKey: str(64).min(1),
  discount: money.default(0),
  discountReason: str(200).default(''),
  note: str(200).default(''),
  payments: z.array(z.object({ method: z.enum(PAY_METHODS), amount: money, payer: str(60).default('') })).default([]),
  /** Ghi nợ phần còn thiếu (cần quyền payment.debt + tên khách + lý do). */
  allowDebt: z.boolean().default(false),
  debtReason: str(200).default(''),
  customerName: str(100).default(''),
  customerPhone: str(20).default(''),
});
export interface BillTimeLineDto {
  tableName: string;
  label: string;
  peak: boolean;
  pricePerHour: number;
  billedMs: number;
  amount: number;
  from: number;
  to: number;
}
export interface BillLineDto {
  name: string;
  kind: ItemKind;
  options: SelectedOptionDto[];
  qty: number;
  unitPrice: number;
  amount: number;
}
export interface BillDto {
  sessionId: string;
  code: string;
  tableName: string;
  guests: number;
  memberName: string;
  timerState: TimerState;
  openedAt: number;
  closedAt: number;
  playMs: number;
  billedMs: number;
  timeRule: TimeCharge['rule'];
  timeLines: BillTimeLineDto[];
  timeRounding: number;
  timeAmount: number;
  lines: BillLineDto[];
  itemsAmount: number;
  memberDiscount: number;
  /** Tiền trước giảm giá tay = giờ + đồ − ưu đãi hội viên */
  subtotal: number;
  depositTotal: number;
  pendingCount: number;
  booking: (SessionBookingDto & { lateMs: number; earlyLeaveMs: number; overtimeMs: number; overtimeWaived: boolean }) | null;
  serverNow: number;
}
export interface InvoicePaymentDto {
  kind: 'deposit' | 'payment' | 'refund' | 'adjust' | 'debt';
  method: PayMethod;
  amount: number;
  payer: string;
  createdAt: number;
}
export interface InvoiceDto {
  id: string;
  code: string;
  kind: 'sale' | 'adjust' | 'forfeit';
  refInvoiceId: string | null;
  refCode: string;
  sessionId: string | null;
  status: 'paid' | 'void';
  bill: BillDto | null;
  timeAmount: number;
  itemsAmount: number;
  memberDiscount: number;
  discount: number;
  discountReason: string;
  depositApplied: number;
  total: number;
  debt: number;
  debtCollected: number;
  customerName: string;
  paid: number;
  change: number;
  payments: InvoicePaymentDto[];
  adjustments: { id: string; code: string; total: number; note: string; createdAt: number }[];
  note: string;
  cashierName: string;
  createdAt: number;
}
export const InvoiceAdjustInput = z.object({
  clientKey: str(64).min(1),
  amount: z.coerce.number().int().min(-1_000_000_000).max(1_000_000_000).refine((v) => v !== 0, 'Số tiền điều chỉnh khác 0'),
  method: z.enum(PAY_METHODS),
  reason,
});
export const InvoiceQuery = z.object({
  q: str(60).default(''),
  from: str(10).default(''),
  to: str(10).default(''),
  kind: z.enum(['', 'sale', 'adjust', 'forfeit']).default(''),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export interface InvoiceRowDto {
  id: string;
  code: string;
  kind: 'sale' | 'adjust' | 'forfeit';
  refCode: string;
  tableName: string;
  memberName: string;
  playMs: number;
  timeAmount: number;
  itemsAmount: number;
  discount: number;
  total: number;
  cashierName: string;
  createdAt: number;
}

// ---------- ca thu ngân
export const OpenShiftInput = z.object({ openingCash: money.default(0), note: str(200).default('') });
export const CloseShiftInput = z.object({ countedCash: money, note: str(200).default('') });
export interface ShiftDto {
  id: string;
  userId: string;
  userName: string;
  status: 'open' | 'closed';
  openedAt: number;
  closedAt: number | null;
  openingCash: number;
  /** Thu theo hình thức (đã trừ tiền thối / hoàn). */
  byMethod: Record<PayMethod, number>;
  deposits: number;
  invoices: number;
  expectedCash: number;
  countedCash: number | null;
  diff: number | null;
  note: string;
  /** Phiên còn đang mở lúc đóng ca (cảnh báo). */
  openSessions: number;
}

// ---------- báo cáo
export const ReportQuery = z.object({ from: str(10).min(10), to: str(10).min(10) });
export interface ReportDto {
  from: string;
  to: string;
  revenue: { time: number; items: number; rental: number; memberDiscount: number; discount: number; adjust: number; total: number; invoices: number };
  byDay: { day: string; time: number; items: number; total: number }[];
  utilization: { tableId: string; tableName: string; typeName: string; playMs: number; sessions: number; availableMs: number; pct: number }[];
  playByHour: { hour: number; playMs: number }[];
  playByType: { typeName: string; playMs: number; amount: number }[];
  topItems: { name: string; kind: ItemKind; qty: number; amount: number }[];
  shifts: ShiftDto[];
}
export interface DashboardDto {
  serverNow: number;
  revenueToday: number;
  timeRevenueToday: number;
  itemRevenueToday: number;
  sessionsToday: number;
  playMsToday: number;
  tablesPlaying: number;
  tablesTotal: number;
  pendingBar: number;
  byHour: { hour: number; revenue: number }[];
  topItems: { name: string; qty: number; amount: number }[];
}

// ---------- nhật ký thao tác
export const AuditQuery = z.object({ q: str(60).default(''), action: str(40).default(''), from: str(10).default(''), to: str(10).default(''), limit: z.coerce.number().int().min(1).max(500).default(200) });
export interface AuditRowDto {
  id: string;
  userName: string;
  action: string;
  entityType: string;
  entityId: string;
  meta: unknown;
  createdAt: number;
}

// ---------- LỊCH ĐẶT SÂN (docs/02-dac-ta.md mục 3–4)
const ms = z.coerce.number().int().min(0);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');
export const PolicyInput = z.object({
  slotMinutes: z.coerce.number().int().refine((v) => [15, 30, 60].includes(v), 'Bước lịch 15, 30 hoặc 60 phút'),
  holdMinutes: z.coerce.number().int().min(5).max(24 * 60),
  depositPct: z.coerce.number().int().min(0).max(100),
  freeCancelHours: z.coerce.number().int().min(0).max(24 * 14),
  lateCancelRefundPct: z.coerce.number().int().min(0).max(100),
  noShowAfterMinutes: z.coerce.number().int().min(0).max(240),
  noShowRefundPct: z.coerce.number().int().min(0).max(100),
  overtimeGraceMinutes: z.coerce.number().int().min(0).max(60),
  rescheduleHours: z.coerce.number().int().min(0).max(24 * 14),
  earlyCheckinMinutes: z.coerce.number().int().min(0).max(120),
  maxRecurringWeeks: z.coerce.number().int().min(1).max(52),
});
export const BOOKING_SOURCES = ['phone', 'walk_in', 'online', 'recurring'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];
const customer = {
  customerName: str(100).min(1, 'Nhập tên khách'),
  phone: str(20).default(''),
  memberId: str(64).nullish(),
  note: str(300).default(''),
};
export const BookingInput = z.object({
  clientKey: str(64).min(1),
  tableId: str(64).min(1, 'Chọn sân'),
  start: ms,
  end: ms,
  source: z.enum(['phone', 'online']).default('phone'),
  /** Xác nhận luôn không cần cọc (khách quen) — cần quyền booking.override. */
  confirm: z.boolean().default(false),
  ...customer,
});
export const QuoteQuery = z.object({ tableId: str(64).min(1), start: ms, end: ms, excludeId: str(64).default('') });
export const BookingDepositInput = z.object({ clientKey: str(64).min(1), method: z.enum(PAY_METHODS), amount: money.refine((v) => v > 0, 'Nhập số tiền cọc'), note: str(200).default('') });
export const RescheduleInput = z.object({ tableId: str(64).min(1), start: ms, end: ms, reason });
export const ExtendInput = z.object({ minutes: z.coerce.number().int().min(1).max(600) });
export const MoveCourtInput = z.object({ tableId: str(64).min(1), reason });
export const CancelInput = z.object({ clientKey: str(64).min(1), kind: z.enum(['customer', 'venue']), reason, method: z.enum(PAY_METHODS).default('cash') });
export const NoShowInput = z.object({ clientKey: str(64).min(1), reason: str(200).default(''), method: z.enum(PAY_METHODS).default('cash') });
export const CheckinInput = z.object({ clientKey: str(64).min(1), guests: z.coerce.number().int().min(0).max(100).default(0) });
export const WalkinInput = z.object({
  clientKey: str(64).min(1),
  tableId: str(64).min(1, 'Chọn sân'),
  minutes: z.coerce.number().int().min(1).max(24 * 60).default(60),
  guests: z.coerce.number().int().min(0).max(100).default(0),
  customerName: str(100).default(''),
  phone: str(20).default(''),
  memberId: str(64).nullish(),
  note: str(300).default(''),
});
export const SeriesInput = z.object({
  clientKey: str(64).min(1),
  tableId: str(64).min(1, 'Chọn sân'),
  dow: z.coerce.number().int().min(0).max(6),
  startMin: z.coerce.number().int().min(0).max(1439),
  durationMin: z.coerce.number().int().min(1).max(24 * 60),
  fromDay: day,
  toDay: day,
  /** Bỏ qua các buổi bị trùng (tạo các buổi còn lại); false = trùng một buổi thì không tạo gì. */
  skipConflicts: z.boolean().default(false),
  ...customer,
});
export const SeriesCancelInput = z.object({ fromDay: day, reason });
export const BlockInput = z.object({ tableId: str(64).min(1, 'Chọn sân'), start: ms, end: ms, reason, force: z.boolean().default(false) });
export const BookingQuery = z.object({
  q: str(60).default(''),
  from: str(10).default(''),
  to: str(10).default(''),
  status: z.enum(['', 'hold', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show', 'expired']).default(''),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});
export const DebtCollectInput = z.object({ clientKey: str(64).min(1), method: z.enum(PAY_METHODS), amount: money.refine((v) => v > 0, 'Nhập số tiền') });

export interface BookingDto {
  id: string;
  code: string;
  seriesId: string | null;
  seriesCode: string;
  tableId: string;
  tableName: string;
  typeName: string;
  start: number;
  end: number;
  status: BookingStatus;
  view: BookingView;
  holdUntil: number | null;
  source: BookingSource;
  customerName: string;
  phone: string;
  memberId: string | null;
  memberName: string;
  planName: string;
  quote: TimeCharge;
  quoteAmount: number;
  depositRequired: number;
  depositPaid: number;
  sessionId: string | null;
  checkedInAt: number | null;
  cancelKind: string;
  cancelReason: string;
  note: string;
  invoiceId: string | null;
  createdAt: number;
  serverNow: number;
}
export interface CalendarCourtDto {
  id: string;
  name: string;
  typeName: string;
  areaName: string;
  locked: boolean;
  /** Phiên đang chơi trên sân (nếu có) */
  sessionId: string | null;
}
export interface CalendarItemDto {
  id: string;
  code: string;
  tableId: string;
  start: number;
  end: number;
  view: BookingView;
  customerName: string;
  phone: string;
  recurring: boolean;
  depositPaid: number;
  depositRequired: number;
  quoteAmount: number;
  sessionId: string | null;
}
export interface CalendarBlockDto {
  id: string;
  tableId: string;
  start: number;
  end: number;
  reason: string;
}
export interface CalendarDto {
  day: string;
  serverNow: number;
  /** Nửa đêm đầu ngày (giờ địa phương của cơ sở), ms UTC — đổi giờ HH:MM ↔ ms theo múi giờ cơ sở */
  dayStart: number;
  /** Mốc bắt đầu / kết thúc của lưới trong ngày (giờ mở cửa → đóng cửa), ms UTC */
  from: number;
  to: number;
  slotMinutes: number;
  courts: CalendarCourtDto[];
  items: CalendarItemDto[];
  blocks: CalendarBlockDto[];
}
export interface QuoteDto {
  quote: TimeCharge;
  depositRequired: number;
  /** Câu lỗi khung giờ ('' = hợp lệ) */
  error: string;
  /** Mã lượt đặt / khóa sân bị trùng */
  conflicts: string[];
}
export interface SeriesPreviewDto {
  occurrences: { day: string; start: number; end: number; amount: number; conflict: string }[];
  total: number;
  conflicts: number;
}
export interface SeriesDto {
  id: string;
  code: string;
  tableName: string;
  dow: number;
  startMin: number;
  durationMin: number;
  fromDay: string;
  toDay: string;
  customerName: string;
  phone: string;
  status: 'active' | 'cancelled';
  created: number;
  upcoming: number;
  completed: number;
  cancelled: number;
}
export interface DebtRowDto {
  invoiceId: string;
  code: string;
  customerName: string;
  phone: string;
  total: number;
  debt: number;
  collected: number;
  remaining: number;
  reason: string;
  createdAt: number;
}
