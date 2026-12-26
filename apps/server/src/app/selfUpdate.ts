// SPDX-License-Identifier: GPL-3.0-or-later
// Cập nhật ngay trong phần mềm (bản cài Windows): tải bộ cài từ trang phát hành GitHub, đối chiếu mã SHA-256
// do GitHub công bố, sao lưu dữ liệu, rồi nhờ launcher mở bộ cài. Không chạy với bản portable và bản máy chủ.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Actor, AppContext } from '../core/context.ts';
import { AppError, conflict } from '../core/errors.ts';
import { backupOptions, createBackup } from '../core/backup.ts';
import { UPDATE_REPO, compareVersions } from './updateCheck.ts';

/** Mã thoát báo launcher mở bộ cài ghi trong updates/ready.txt (khớp launcher/SportHoloAI.cs). */
export const EXIT_INSTALL_UPDATE = 10;
const MAX_SIZE = 300 * 1024 * 1024;

export interface SetupAsset {
  version: string;
  name: string;
  url: string;
  size: number;
  sha256: string;
}

export interface UpdateState {
  phase: 'idle' | 'downloading' | 'ready' | 'installing' | 'error';
  version?: string;
  received: number;
  total: number;
  error?: string;
}

interface Job {
  state: UpdateState;
  file?: string;
}
const jobs = new WeakMap<AppContext, Job>();
const jobOf = (ctx: AppContext): Job => {
  let j = jobs.get(ctx);
  if (!j) jobs.set(ctx, (j = { state: { phase: 'idle', received: 0, total: 0 } }));
  return j;
};
export const updateDir = (ctx: AppContext) => path.join(ctx.opts.dataDir, 'updates');
export const updateState = (ctx: AppContext): UpdateState => jobOf(ctx).state;

/** Chọn đúng bộ cài trong dữ liệu phát hành của GitHub; thiếu mã SHA-256 hoặc địa chỉ lạ thì bỏ qua. */
export function pickSetup(release: any): SetupAsset | null {
  const version = String(release?.tag_name ?? '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
  const name = `SportHoloAI-${version}-Setup.exe`;
  const a = (Array.isArray(release.assets) ? release.assets : []).find((x: any) => x?.name === name);
  const sha256 = /^sha256:([0-9a-f]{64})$/i.exec(String(a?.digest ?? ''))?.[1]?.toLowerCase();
  const size = Number(a?.size);
  const url = String(a?.browser_download_url ?? '');
  if (!sha256 || !(size > 0 && size <= MAX_SIZE)) return null;
  if (url !== `https://github.com/${UPDATE_REPO}/releases/download/v${version}/${name}`) return null;
  return { version, name, url, size, sha256 };
}

/** Xóa bộ cài đã tải ở lần cập nhật trước (gọi khi khởi động). */
export function cleanUpdates(ctx: AppContext): void {
  try {
    fs.rmSync(updateDir(ctx), { recursive: true, force: true });
  } catch {
    /* bộ cài còn đang mở: lần khởi động sau xóa */
  }
}

function requireSelfUpdate(ctx: AppContext): void {
  if (!ctx.opts.selfUpdate) throw conflict('UPDATE_UNSUPPORTED', 'Bản đang chạy không tự cập nhật được. Hãy tải bộ cài từ trang phát hành.');
}

/** Bắt đầu tải ở nền; tiến độ xem qua updateState. Đang tải hoặc đã tải xong thì giữ nguyên. */
export async function startUpdate(ctx: AppContext): Promise<UpdateState> {
  requireSelfUpdate(ctx);
  const job = jobOf(ctx);
  if (['downloading', 'ready', 'installing'].includes(job.state.phase)) return job.state;
  job.state = { phase: 'downloading', received: 0, total: 0 };
  let asset: SetupAsset | null;
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'holo-sport-update-check' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    asset = pickSetup(await res.json());
  } catch {
    job.state = { phase: 'idle', received: 0, total: 0 };
    throw new AppError(502, 'UPDATE_FETCH_FAILED', 'Không lấy được thông tin bản mới. Hãy kiểm tra kết nối mạng rồi thử lại.');
  }
  if (!asset || compareVersions(asset.version, ctx.opts.version) <= 0) {
    job.state = { phase: 'idle', received: 0, total: 0 };
    throw conflict('UPDATE_NOT_FOUND', 'Chưa có bộ cài mới để cập nhật.');
  }
  job.state = { phase: 'downloading', version: asset.version, received: 0, total: asset.size };
  void download(ctx, job, asset);
  return job.state;
}

async function download(ctx: AppContext, job: Job, asset: SetupAsset): Promise<void> {
  const dir = updateDir(ctx);
  const part = path.join(dir, 'setup.part');
  let fd: number | null = null;
  try {
    fs.mkdirSync(dir, { recursive: true });
    // Ngắt khi mạng đứng quá 60 giây, không giới hạn tổng thời gian (mạng chậm vẫn tải được)
    const ac = new AbortController();
    let idle = setTimeout(() => ac.abort(), 60_000);
    const hash = createHash('sha256');
    let received = 0;
    try {
      const res = await fetch(asset.url, { headers: { 'User-Agent': 'holo-sport-update-check' }, signal: ac.signal });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      fd = fs.openSync(part, 'w');
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        clearTimeout(idle);
        idle = setTimeout(() => ac.abort(), 60_000);
        received += chunk.length;
        if (received > asset.size) break;
        hash.update(chunk);
        fs.writeSync(fd, chunk);
        job.state = { ...job.state, received };
      }
    } finally {
      clearTimeout(idle);
      if (fd !== null) fs.closeSync(fd);
    }
    if (received !== asset.size || hash.digest('hex') !== asset.sha256) {
      fs.rmSync(part, { force: true });
      job.state = { ...job.state, phase: 'error', error: 'File tải về không đúng với bản phát hành nên đã bị xóa. Hãy thử lại.' };
      return;
    }
    const file = path.join(dir, asset.name);
    fs.renameSync(part, file);
    job.file = file;
    job.state = { ...job.state, phase: 'ready' };
  } catch {
    try {
      fs.rmSync(part, { force: true });
    } catch {
      /* dọn ở lần khởi động sau */
    }
    job.state = { ...job.state, phase: 'error', error: 'Không tải được bản mới. Hãy kiểm tra kết nối mạng và dung lượng ổ đĩa rồi thử lại.' };
  }
}

/** Sao lưu rồi giao bộ cài cho launcher. Sao lưu lỗi thì dừng, phần mềm vẫn chạy bản cũ. */
export async function prepareInstall(ctx: AppContext, actor: Actor): Promise<{ version: string }> {
  requireSelfUpdate(ctx);
  const job = jobOf(ctx);
  if (job.state.phase !== 'ready' || !job.file) throw conflict('UPDATE_NOT_READY', 'Bản mới chưa tải xong.');
  const version = job.state.version!;
  job.state = { ...job.state, phase: 'installing' };
  try {
    createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'truoc-nang-cap');
    fs.writeFileSync(path.join(updateDir(ctx), 'ready.txt'), path.basename(job.file));
    ctx.audit(actor, 'system.update', 'system', null, { from: ctx.opts.version, to: version });
  } catch (e) {
    job.state = { ...job.state, phase: 'ready' };
    throw e;
  }
  return { version };
}
