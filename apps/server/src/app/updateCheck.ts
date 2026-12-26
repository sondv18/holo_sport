// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm tra bản mới trên trang phát hành GitHub (chỉ hỏi số phiên bản, không gửi dữ liệu). Tải và cài khi người dùng bấm: selfUpdate.ts.
import type { AppContext } from '../core/context.ts';
import { pickSetup } from './selfUpdate.ts';

/** Kho mã để kiểm tra bản mới, dạng "owner/repo". Đặt SP_UPDATE_REPO rỗng để tắt. */
export const UPDATE_REPO = process.env.SP_UPDATE_REPO ?? 'sondv18/holo_sport';

export interface UpdateInfo {
  enabled: boolean;
  current: string;
  latest?: string;
  url?: string;
  newer: boolean;
  /** Bấm Cập nhật ngay được (bản cài Windows và bản phát hành có bộ cài hợp lệ). */
  canInstall?: boolean;
}

const OK_MS = 6 * 3600_000;
const FAIL_MS = 30 * 60_000; // mất mạng: 30 phút sau mới hỏi lại
let cache: { until: number; data: UpdateInfo } | null = null;

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => Number(x) || 0);
  const pb = b.split(/[.-]/).map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export async function checkForUpdate(ctx: Pick<AppContext, 'opts'>, force = false): Promise<UpdateInfo> {
  const current = ctx.opts.version;
  if (!UPDATE_REPO) return { enabled: false, current, newer: false };
  if (!force && cache && Date.now() < cache.until) return cache.data;
  let data: UpdateInfo = { enabled: true, current, newer: false };
  let ttl = FAIL_MS;
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'holo-sport-update-check' },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const rel = (await res.json()) as { tag_name: string; assets?: unknown };
      const latest = rel.tag_name.replace(/^v/, '');
      data = { ...data, latest, url: `https://github.com/${UPDATE_REPO}/releases/latest`, newer: compareVersions(latest, current) > 0, canInstall: !!ctx.opts.selfUpdate && !!pickSetup(rel) };
      ttl = OK_MS;
    }
  } catch {
    /* không có mạng: im lặng, phần mềm vẫn chạy bình thường */
  }
  cache = { until: Date.now() + ttl, data };
  return data;
}
