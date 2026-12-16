// SPDX-License-Identifier: GPL-3.0-or-later
// LÕI PHIÊN TÍNH GIỜ — hàm thuần, không phụ thuộc cơ sở dữ liệu, dùng chung cho máy chủ và giao diện.
// Đây là phần khuôn cho cả nhóm "tính giờ" (Bida, Karaoke, Gaming, Sport, Parking…; ở đây dùng cho sân thể thao): chỉ cần đổi tên
// "bàn" thành "phòng/máy/sân/chỗ", còn bảng giá theo khung giờ, làm tròn, tối thiểu, tách đoạn giá
// khi qua khung / qua ngày / đổi chỗ giữ nguyên. Quy tắc ở docs/02-dac-ta.md mục 3 (BR-T..).
//
// Thời gian vào/ra là mili-giây UTC; khung giờ của bảng giá là giờ ĐỊA PHƯƠNG của quán (múi giờ cơ sở).

/** Một khung giá trong ngày. days: bit 0 = Chủ nhật … bit 6 = Thứ bảy (127 = mọi ngày). Phút trong ngày [startMin, endMin). */
export interface RateBand {
  label: string;
  days: number;
  startMin: number;
  endMin: number;
  pricePerHour: number;
  peak: boolean;
}

export type RoundingMode = 'up' | 'nearest' | 'down';
/** Chính sách tạm dừng: không cho / cho tự do / cho tối đa maxPauseMinutes mỗi phiên (quá thì tính tiền). */
export type PausePolicy = 'none' | 'free' | 'limited';

export interface RatePlan {
  id: string;
  name: string;
  /** Giá giờ ngoài mọi khung (giờ thường). */
  basePricePerHour: number;
  bands: RateBand[];
  /** Làm tròn thời gian theo bội số phút (1 = không làm tròn). */
  roundingMinutes: number;
  roundingMode: RoundingMode;
  /** Thời gian tính tối thiểu mỗi phiên (phút). */
  minMinutes: number;
  /** Chơi dưới số phút này thì không tính tiền giờ (mở nhầm bàn). 0 = tắt. */
  graceMinutes: number;
  pausePolicy: PausePolicy;
  maxPauseMinutes: number;
  /** Làm tròn tiền giờ của phiên tới bội số này (đồng), ví dụ 1000. 0/1 = không làm tròn. */
  amountRound: number;
}

/** Một đoạn chơi liên tục trên một bàn với một bảng giá (đã chốt lúc bắt đầu đoạn). */
export interface PlayInterval {
  from: number;
  to: number;
  tableId: string;
  tableName: string;
  plan: RatePlan;
}

/** Một lát giá: phần của đoạn chơi nằm trọn trong một khung giá, một ngày, một bàn. */
export interface TimeSlice {
  from: number;
  to: number;
  tableId: string;
  tableName: string;
  planName: string;
  label: string;
  peak: boolean;
  pricePerHour: number;
  /** Ngày địa phương yyyy-mm-dd. */
  day: string;
  /** Thời gian thực (ms). */
  rawMs: number;
  /** Thời gian tính tiền sau làm tròn / tối thiểu (ms). */
  billedMs: number;
  amount: number;
}

export interface TimeCharge {
  slices: TimeSlice[];
  rawMs: number;
  billedMs: number;
  /** Tiền giờ trước làm tròn tiền. */
  subtotal: number;
  /** Chênh lệch do làm tròn tiền (có thể âm). */
  roundingAdjust: number;
  amount: number;
  /** Lý do áp dụng: 'grace' miễn phí, 'minimum' tính tối thiểu, '' bình thường. */
  rule: '' | 'grace' | 'minimum';
}

export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const ALL_DAYS = 127;

// ---------- giờ địa phương theo múi giờ của cơ sở
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string | undefined): Intl.DateTimeFormat {
  const key = tz || '';
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz || undefined,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    fmtCache.set(key, f);
  }
  return f;
}
const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export interface LocalClock {
  day: string;
  dow: number;
  /** Phút trong ngày 0..1439 */
  minute: number;
  /** ms đã trôi qua kể từ đầu phút hiện tại */
  msInMinute: number;
}

/** Giờ địa phương của một thời điểm (múi giờ trống = múi giờ máy chạy phần mềm). */
export function localClock(ms: number, tz?: string): LocalClock {
  const parts: Record<string, string> = {};
  for (const p of fmt(tz).formatToParts(new Date(ms))) parts[p.type] = p.value;
  const h = Number(parts.hour) % 24;
  const m = Number(parts.minute);
  const s = Number(parts.second);
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    dow: DOW[parts.weekday ?? 'Sun'] ?? 0,
    minute: h * 60 + m,
    msInMinute: s * 1000 + (((ms % 1000) + 1000) % 1000),
  };
}

/** Khung giá áp dụng tại (thứ, phút); không có khung nào thì dùng giá thường của bảng giá. */
export function bandAt(plan: RatePlan, dow: number, minute: number): RateBand {
  for (const b of plan.bands) {
    if ((b.days & (1 << dow)) !== 0 && minute >= b.startMin && minute < b.endMin) return b;
  }
  return { label: 'Giờ thường', days: ALL_DAYS, startMin: 0, endMin: 1440, pricePerHour: plan.basePricePerHour, peak: false };
}

/** Mốc phút kế tiếp trong ngày mà giá có thể đổi (đầu/cuối một khung, hoặc nửa đêm). */
function nextEdge(plan: RatePlan, minute: number): number {
  let e = 1440;
  for (const b of plan.bands) {
    if (b.startMin > minute && b.startMin < e) e = b.startMin;
    if (b.endMin > minute && b.endMin < e) e = b.endMin;
  }
  return e;
}

/** Kiểm tra bảng giá: khung trong một ngày, không chồng lấn trong cùng thứ (BR-T02). Trả về câu lỗi hoặc ''. */
export function validatePlan(plan: Pick<RatePlan, 'bands' | 'roundingMinutes' | 'minMinutes'>): string {
  if (plan.roundingMinutes < 1) return 'Bội số làm tròn tối thiểu 1 phút';
  for (const b of plan.bands) {
    if (b.startMin < 0 || b.endMin > 1440 || b.startMin >= b.endMin) return 'Khung giờ không hợp lệ (giờ bắt đầu phải trước giờ kết thúc, khung qua nửa đêm thì tách hai dòng)';
    if (b.days <= 0 || b.days > ALL_DAYS) return 'Chọn ít nhất một ngày cho khung giờ';
  }
  for (let i = 0; i < plan.bands.length; i++) {
    for (let j = i + 1; j < plan.bands.length; j++) {
      const a = plan.bands[i]!;
      const b = plan.bands[j]!;
      if ((a.days & b.days) !== 0 && a.startMin < b.endMin && b.startMin < a.endMin) return 'Hai khung giờ chồng lên nhau';
    }
  }
  return '';
}

/** Tách một đoạn chơi thành các lát theo khung giá và theo ngày địa phương (BR-T03). */
export function sliceInterval(iv: PlayInterval, tz?: string): Omit<TimeSlice, 'billedMs' | 'amount'>[] {
  const out: Omit<TimeSlice, 'billedMs' | 'amount'>[] = [];
  let cur = iv.from;
  let guard = 0;
  while (cur < iv.to && guard++ < 100_000) {
    const lc = localClock(cur, tz);
    const band = bandAt(iv.plan, lc.dow, lc.minute);
    const edge = nextEdge(iv.plan, lc.minute);
    const edgeMs = cur - lc.msInMinute + (edge - lc.minute) * MINUTE;
    const to = Math.min(iv.to, Math.max(edgeMs, cur + 1));
    const prev = out[out.length - 1];
    // Gộp lát liền kề cùng ngày, cùng khung (có thể sinh ra do đổi giờ mùa hè hoặc mốc trùng)
    if (prev && prev.to === cur && prev.day === lc.day && prev.label === band.label && prev.pricePerHour === band.pricePerHour && prev.tableId === iv.tableId) {
      prev.to = to;
      prev.rawMs = prev.to - prev.from;
    } else {
      out.push({
        from: cur,
        to,
        tableId: iv.tableId,
        tableName: iv.tableName,
        planName: iv.plan.name,
        label: band.label,
        peak: band.peak,
        pricePerHour: band.pricePerHour,
        day: lc.day,
        rawMs: to - cur,
      });
    }
    cur = to;
  }
  return out;
}

/** Số phút tính tiền sau làm tròn + tối thiểu + miễn phí (BR-T04, BR-T05). */
export function billedMinutes(rawMs: number, plan: RatePlan): { minutes: number; rule: TimeCharge['rule'] } {
  const exact = rawMs / MINUTE;
  if (plan.graceMinutes > 0 && exact < plan.graceMinutes) return { minutes: 0, rule: 'grace' };
  const step = Math.max(1, Math.floor(plan.roundingMinutes));
  // Sai số dấu phẩy động: 30.0000001 phút vẫn coi là 30
  const units = exact / step;
  const eps = 1e-9;
  const n = plan.roundingMode === 'up' ? Math.ceil(units - eps) : plan.roundingMode === 'down' ? Math.floor(units + eps) : Math.round(units);
  let minutes = n * step;
  let rule: TimeCharge['rule'] = '';
  if (rawMs > 0 && minutes < plan.minMinutes) {
    minutes = plan.minMinutes;
    rule = 'minimum';
  }
  return { minutes, rule };
}

/**
 * Tính tiền giờ của cả phiên (BR-T03..T07):
 * 1. Tách mọi đoạn chơi thành lát theo khung giá / ngày / bàn.
 * 2. Làm tròn và tối thiểu áp cho TỔNG thời gian phiên (không làm tròn từng lát, tránh khách bị cộng
 *    dồn tiền làm tròn khi qua nhiều khung hay đổi bàn), theo bảng giá của đoạn CUỐI.
 * 3. Phần chênh (thêm do làm tròn lên / tối thiểu, hoặc bớt do làm tròn xuống) dồn vào lát cuối —
 *    tức tính theo giá của lúc khách dừng chơi; bớt thì trừ ngược từ lát cuối.
 * 4. Tiền mỗi lát = giá giờ × thời gian tính / 1 giờ, làm tròn tới đồng; tổng làm tròn tới amountRound.
 */
export function computeTimeCharge(intervals: PlayInterval[], tz?: string): TimeCharge {
  const ivs = intervals.filter((i) => i.to > i.from).sort((a, b) => a.from - b.from);
  const raw = ivs.flatMap((iv) => sliceInterval(iv, tz));
  const rawMs = raw.reduce((n, s) => n + s.rawMs, 0);
  const last = ivs[ivs.length - 1];
  if (!last) return { slices: [], rawMs: 0, billedMs: 0, subtotal: 0, roundingAdjust: 0, amount: 0, rule: '' };
  const { minutes, rule } = billedMinutes(rawMs, last.plan);
  const billedTotal = minutes * MINUTE;
  const billed = raw.map((s) => s.rawMs);
  let delta = billedTotal - rawMs;
  if (delta > 0) billed[billed.length - 1]! += delta;
  for (let i = billed.length - 1; i >= 0 && delta < 0; i--) {
    const take = Math.min(billed[i]!, -delta);
    billed[i]! -= take;
    delta += take;
  }
  const slices: TimeSlice[] = raw.map((s, i) => ({ ...s, billedMs: billed[i]!, amount: Math.round((s.pricePerHour * billed[i]!) / HOUR) }));
  const subtotal = slices.reduce((n, s) => n + s.amount, 0);
  const step = last.plan.amountRound > 1 ? last.plan.amountRound : 1;
  const amount = Math.round(subtotal / step) * step;
  return { slices, rawMs, billedMs: billedTotal, subtotal, roundingAdjust: amount - subtotal, amount, rule };
}

/** Gộp các lát thành dòng hóa đơn: cùng bàn + khung + đơn giá (giữ thứ tự xuất hiện). */
export function groupSlices(slices: TimeSlice[]): { tableName: string; label: string; peak: boolean; pricePerHour: number; billedMs: number; amount: number; from: number; to: number }[] {
  const out: ReturnType<typeof groupSlices> = [];
  for (const s of slices) {
    const g = out.find((x) => x.tableName === s.tableName && x.label === s.label && x.pricePerHour === s.pricePerHour);
    if (g) {
      g.billedMs += s.billedMs;
      g.amount += s.amount;
      g.from = Math.min(g.from, s.from);
      g.to = Math.max(g.to, s.to);
    } else out.push({ tableName: s.tableName, label: s.label, peak: s.peak, pricePerHour: s.pricePerHour, billedMs: s.billedMs, amount: s.amount, from: s.from, to: s.to });
  }
  return out;
}

/** "1:05:09" — hiển thị đồng hồ. */
export function fmtDuration(ms: number, withSeconds = true): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  return withSeconds ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${h}:${mm}`;
}

/** "HH:MM" từ phút trong ngày. */
export const minToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Phút trong ngày từ "HH:MM" (24:00 = 1440). */
export function hhmmToMin(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return NaN;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v <= 1440 ? v : NaN;
}

/**
 * Đồng hồ theo giờ MÁY CHỦ (BR-T08): mỗi phản hồi API mang serverNow; giao diện tính độ lệch
 * offset = serverNow − giờ máy lúc nhận, rồi đếm bằng Date.now() + offset. Mất kết nối vẫn đếm tiếp
 * vì mốc bắt đầu đã lưu ở máy chủ; nối lại thì tải lại và tự khớp.
 */
export function clockOffset(serverNow: number, localAtReceive: number): number {
  return serverNow - localAtReceive;
}

const dayIndex = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y!, (m ?? 1) - 1, d ?? 1) / 86_400_000);
};

/** Mốc nửa đêm (ms UTC) của một ngày địa phương yyyy-mm-dd theo múi giờ của cơ sở. */
export function localDayStart(day: string, tz?: string): number {
  let t = dayIndex(day) * 86_400_000;
  for (let k = 0; k < 3; k++) {
    const lc = localClock(t, tz);
    const diff = (dayIndex(lc.day) - dayIndex(day)) * 1440 * MINUTE + lc.minute * MINUTE + lc.msInMinute;
    if (diff === 0) break;
    t -= diff;
  }
  return t;
}

/** Ngày địa phương kế tiếp. */
export function nextDay(day: string): string {
  return new Date((dayIndex(day) + 1) * 86_400_000).toISOString().slice(0, 10);
}
