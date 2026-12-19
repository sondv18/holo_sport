// SPDX-License-Identifier: GPL-3.0-or-later
// So sánh số phiên bản (dạng 2.0.10) cho khung "Có gì mới".
import type { TourDef } from './types.ts';

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * Tour "Có gì mới" cần hiện sau khi cập nhật: phiên bản của tour nằm trong (lastVersion, current].
 * lastVersion = null (người dùng mới, chưa từng chạy) => không hiện (họ xem tour Chào mừng).
 * Nhiều bản cùng chờ thì lấy bản mới nhất.
 */
export function pendingWhatsNew(tours: readonly TourDef[], lastVersion: string | null, current: string): TourDef | null {
  if (!lastVersion || compareVersions(lastVersion, current) >= 0) return null;
  const list = tours
    .filter((t) => t.whatsNewVersion && compareVersions(t.whatsNewVersion, lastVersion) > 0 && compareVersions(t.whatsNewVersion, current) <= 0)
    .sort((x, y) => compareVersions(y.whatsNewVersion!, x.whatsNewVersion!));
  return list[0] ?? null;
}
