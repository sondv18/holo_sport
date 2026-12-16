// SPDX-License-Identifier: GPL-3.0-or-later
// LÕI LỊCH ĐẶT SÂN — hàm thuần (không phụ thuộc cơ sở dữ liệu), dùng chung cho máy chủ và giao diện.
// Đặt lẻ / đặt định kỳ hàng tuần, kiểm tra khung giờ hợp lệ, báo giá theo bảng giá khung giờ (timing.ts),
// tính các đoạn tính tiền khi khách đến muộn / về sớm / chơi vượt giờ, chính sách hủy & hoàn cọc.
// Quy tắc: docs/02-dac-ta.md mục 3–4 (BR-B.., BR-X..).
import { computeTimeCharge, localClock, localDayStart, MINUTE, nextDay, type PlayInterval, type RatePlan, type TimeCharge } from './timing.ts';

/** Chính sách đặt sân (Cài đặt → Chính sách đặt sân). Được CHỐT vào từng lượt đặt lúc tạo. */
export interface BookingPolicy {
  /** Bước của lưới lịch và bội số thời lượng đặt (phút). */
  slotMinutes: number;
  /** Giữ chỗ chưa cọc tối đa bao lâu (phút); hết hạn thì tự nhả sân. */
  holdMinutes: number;
  /** Cọc yêu cầu theo % giá dự kiến (0 = không bắt buộc cọc, đặt là xác nhận luôn). */
  depositPct: number;
  /** Hủy trước giờ chơi ít nhất N giờ: hoàn 100% cọc. */
  freeCancelHours: number;
  /** Hủy muộn hơn mốc trên: hoàn bấy nhiêu % cọc, phần còn lại thành phí hủy. */
  lateCancelRefundPct: number;
  /** Quá giờ bắt đầu N phút mà khách chưa đến thì được đánh dấu "không đến". */
  noShowAfterMinutes: number;
  /** Khách không đến: hoàn bấy nhiêu % cọc (thường 0). */
  noShowRefundPct: number;
  /** Chơi quá giờ đặt dưới N phút thì bỏ qua, không tính thêm. */
  overtimeGraceMinutes: number;
  /** Đổi giờ / đổi sân trước giờ chơi ít nhất N giờ; muộn hơn cần quyền booking.override. */
  rescheduleHours: number;
  /** Nhận sân sớm tối đa N phút trước giờ đặt (nếu sân đang trống). */
  earlyCheckinMinutes: number;
  /** Đặt định kỳ tối đa bao nhiêu tuần một lần tạo. */
  maxRecurringWeeks: number;
}

export const DEFAULT_POLICY: BookingPolicy = {
  slotMinutes: 30,
  holdMinutes: 30,
  depositPct: 30,
  freeCancelHours: 24,
  lateCancelRefundPct: 50,
  noShowAfterMinutes: 15,
  noShowRefundPct: 0,
  overtimeGraceMinutes: 5,
  rescheduleHours: 6,
  earlyCheckinMinutes: 15,
  maxRecurringWeeks: 26,
};

export type BookingStatus = 'hold' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';
/** Trạng thái hiển thị: thêm 'expired' (giữ chỗ quá hạn, đã nhả sân) — suy ra, không lưu. */
export type BookingView = BookingStatus | 'expired';

/** Lượt đặt đang chiếm sân (BR-B03): đã xác nhận, đang chơi, hoặc giữ chỗ còn hạn. */
export function isActive(status: BookingStatus, holdUntil: number | null, now: number): boolean {
  return status === 'confirmed' || status === 'checked_in' || (status === 'hold' && (holdUntil ?? 0) > now);
}

export function viewStatus(status: BookingStatus, holdUntil: number | null, now: number): BookingView {
  return status === 'hold' && (holdUntil ?? 0) <= now ? 'expired' : status;
}

/** Hai khoảng [a1,a2) và [b1,b2) giao nhau (nối tiếp đúng giờ thì không giao). */
export const overlaps = (a1: number, a2: number, b1: number, b2: number) => a1 < b2 && b1 < a2;

/**
 * Kiểm tra khung giờ đặt (BR-B01): kết thúc sau bắt đầu; giờ bắt đầu nằm trên lưới bước slotMinutes
 * (giờ địa phương); thời lượng là bội số của bước và không ngắn hơn thời lượng tối thiểu của bảng giá.
 * Trả về câu lỗi hoặc ''. `walkIn` = khách vãng lai vào ngay: bỏ qua yêu cầu bắt đầu trên lưới.
 */
export function validateWindow(start: number, end: number, plan: Pick<RatePlan, 'minMinutes'>, policy: Pick<BookingPolicy, 'slotMinutes'>, tz?: string, walkIn = false): string {
  if (!(end > start)) return 'Giờ kết thúc phải sau giờ bắt đầu';
  const step = Math.max(1, policy.slotMinutes);
  const minutes = (end - start) / MINUTE;
  if (!walkIn) {
    const lc = localClock(start, tz);
    if (lc.msInMinute !== 0 || lc.minute % step !== 0) return `Giờ bắt đầu phải theo bước ${step} phút`;
  }
  if (Math.abs(minutes - Math.round(minutes)) > 1e-9 || Math.round(minutes) % step !== 0) return `Thời lượng phải là bội số của ${step} phút`;
  if (minutes < plan.minMinutes) return `Thời lượng tối thiểu ${plan.minMinutes} phút`;
  if (minutes > 24 * 60) return 'Một lượt đặt tối đa 24 giờ';
  return '';
}

/** Báo giá một lượt đặt theo bảng giá khung giờ của sân (BR-B02): ngày thường / cuối tuần / cao điểm. */
export function quote(plan: RatePlan, courtId: string, courtName: string, start: number, end: number, tz?: string): TimeCharge {
  return computeTimeCharge([{ from: start, to: end, tableId: courtId, tableName: courtName, plan }], tz);
}

/** Tiền cọc yêu cầu: % giá dự kiến, làm tròn lên tới 1.000đ. */
export function depositRequired(quoteAmount: number, policy: Pick<BookingPolicy, 'depositPct'>): number {
  if (policy.depositPct <= 0 || quoteAmount <= 0) return 0;
  return Math.ceil((quoteAmount * policy.depositPct) / 100 / 1000) * 1000;
}

export interface BillingInfo {
  intervals: PlayInterval[];
  /** Khách đến muộn so với giờ đặt (ms) — vẫn tính tiền phần đã giữ sân. */
  lateMs: number;
  /** Khách về sớm so với giờ đặt (ms) — vẫn tính tiền phần đã giữ sân. */
  earlyLeaveMs: number;
  /** Chơi vượt giờ đặt (ms, thực tế). */
  overtimeMs: number;
  /** Phần vượt nằm trong ân hạn nên không tính. */
  overtimeWaived: boolean;
}

/**
 * Các đoạn TÍNH TIỀN của một lượt chơi có đặt trước (BR-X01..X03):
 * - Khung đã đặt [start, end) luôn được tính (sân đã giữ cho khách): đến muộn, về sớm hay khoảng trống
 *   giữa các đoạn trong khung đều tính theo sân / bảng giá của đoạn liền trước (hoặc đoạn đầu).
 * - Ngoài khung chỉ tính phần chơi thực tế: nhận sân sớm tính từ lúc vào; chơi vượt giờ tính theo giờ
 *   thực tế, nhưng nếu phần vượt ≤ ân hạn thì bỏ qua.
 * Không có đặt trước (booking = null) → giữ nguyên các đoạn chơi thực tế.
 */
export function billingIntervals(booking: { start: number; end: number } | null, played: PlayInterval[], policy: Pick<BookingPolicy, 'overtimeGraceMinutes'>): BillingInfo {
  const ivs = played.filter((i) => i.to > i.from).sort((a, b) => a.from - b.from);
  const info: BillingInfo = { intervals: ivs, lateMs: 0, earlyLeaveMs: 0, overtimeMs: 0, overtimeWaived: false };
  if (!booking || !ivs.length) return info;
  const { start, end } = booking;
  const first = ivs[0]!;
  const lastTo = Math.max(...ivs.map((i) => i.to));
  info.lateMs = Math.max(0, Math.min(first.from, end) - start);
  info.earlyLeaveMs = Math.max(0, end - Math.max(lastTo, start));
  info.overtimeMs = Math.max(0, lastTo - end);
  info.overtimeWaived = info.overtimeMs > 0 && info.overtimeMs <= policy.overtimeGraceMinutes * MINUTE;
  const cap = info.overtimeWaived ? end : Infinity;
  const out: PlayInterval[] = [];
  // phần đã chơi: bỏ phần nhận sân sớm trước giờ bắt đầu (miễn phí, đã giới hạn bởi earlyCheckinMinutes),
  // cắt phần vượt trong ân hạn
  for (const iv of ivs) {
    const from = Math.max(iv.from, start);
    const to = Math.min(iv.to, cap);
    if (to > from) out.push({ ...iv, from, to });
  }
  // lấp các khoảng trống trong khung đã đặt
  const fill: PlayInterval[] = [];
  let cursor = start;
  let ref: PlayInterval = first;
  for (const iv of out) {
    if (iv.from > cursor && cursor < end) fill.push({ ...ref, from: cursor, to: Math.min(iv.from, end) });
    cursor = Math.max(cursor, iv.to);
    ref = iv;
  }
  if (cursor < end) fill.push({ ...ref, from: cursor, to: end });
  info.intervals = [...out, ...fill].sort((a, b) => a.from - b.from);
  return info;
}

export type CancelRule = 'venue' | 'free' | 'late' | 'no_show';
export interface CancelOutcome {
  rule: CancelRule;
  refund: number;
  forfeit: number;
}

/**
 * Hủy / không đến (BR-B07, BR-B08): sân hủy (mưa, sân hỏng) → hoàn 100% cọc; khách hủy trước giờ chơi
 * ≥ freeCancelHours → hoàn 100%; hủy muộn hơn → hoàn lateCancelRefundPct %; không đến → hoàn
 * noShowRefundPct %. Phần không hoàn là phí hủy (thành hóa đơn phí hủy). Làm tròn hoàn xuống 1.000đ.
 */
export function cancelOutcome(policy: BookingPolicy, start: number, deposit: number, now: number, kind: 'customer' | 'venue' | 'no_show'): CancelOutcome {
  const pct = (p: number) => Math.min(deposit, Math.floor((deposit * Math.max(0, Math.min(100, p))) / 100 / 1000) * 1000);
  let rule: CancelRule;
  let refund: number;
  if (kind === 'venue') {
    rule = 'venue';
    refund = deposit;
  } else if (kind === 'no_show') {
    rule = 'no_show';
    refund = pct(policy.noShowRefundPct);
  } else if (start - now >= policy.freeCancelHours * 3_600_000) {
    rule = 'free';
    refund = deposit;
  } else {
    rule = 'late';
    refund = pct(policy.lateCancelRefundPct);
  }
  return { rule, refund, forfeit: deposit - refund };
}

/** Các buổi của lịch định kỳ hàng tuần (BR-B09): mỗi `dow` (0 = CN) từ fromDay đến toDay (gồm cả hai đầu). */
export function weeklyOccurrences(fromDay: string, toDay: string, dow: number, startMin: number, durationMin: number, tz?: string): { day: string; start: number; end: number }[] {
  const out: { day: string; start: number; end: number }[] = [];
  let day = fromDay;
  for (let guard = 0; day <= toDay && guard < 800; guard++, day = nextDay(day)) {
    const d0 = localDayStart(day, tz);
    if (localClock(d0 + 12 * 3_600_000, tz).dow !== dow) continue;
    const start = d0 + startMin * MINUTE;
    out.push({ day, start, end: start + durationMin * MINUTE });
  }
  return out;
}

/** Ngày cộng thêm n ngày (yyyy-mm-dd). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + n)).toISOString().slice(0, 10);
}

export const DOW_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
