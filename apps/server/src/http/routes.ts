// SPDX-License-Identifier: GPL-3.0-or-later
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import {
  AddItemsInput,
  BlockInput,
  BookingDepositInput,
  BookingInput,
  BookingQuery,
  CancelInput,
  CheckinInput,
  DebtCollectInput,
  ExtendInput,
  MoveCourtInput,
  NoShowInput,
  PolicyInput,
  QuoteQuery,
  RescheduleInput,
  SeriesCancelInput,
  SeriesInput,
  WalkinInput,
  AdjustTimeInput,
  AreaInput,
  AuditQuery,
  AvailabilityInput,
  CategoryInput,
  ChangePasswordInput,
  CloseShiftInput,
  DepositInput,
  EditItemInput,
  InvoiceAdjustInput,
  InvoiceQuery,
  LoginInput,
  MarkDoneInput,
  MemberInput,
  MenuItemInput,
  MoveSessionInput,
  OpenShiftInput,
  PauseInput,
  PayInput,
  RatePlanInput,
  ReportQuery,
  ServeInput,
  SessionMemberInput,
  SetupInput,
  ShopInput,
  TableInput,
  TableLockInput,
  TableTypeInput,
  UserInput,
  VoidItemInput,
  permissionsOf,
  type MeDto,
} from '@sport/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { forbidden, unauthorized } from '../core/errors.ts';
import * as auth from '../app/auth.ts';
import { resetTopPassword, topAccounts } from '../app/recovery.ts';
import * as users from '../app/users.ts';
import * as shop from '../app/shop.ts';
import * as venue from '../app/venue.ts';
import * as menu from '../app/menu.ts';
import * as orders from '../app/orders.ts';
import * as kitchen from '../app/kitchen.ts';
import * as play from '../app/play.ts';
import * as bookings from '../app/bookings.ts';
import * as money from '../app/money.ts';
import * as members from '../app/members.ts';
import * as audit from '../app/audit.ts';
import * as demo from '../app/demo.ts';
import * as reports from '../app/reports.ts';
import { requirePerm } from '../app/perm.ts';
import { reqLang, SESSION_COOKIE } from './app.ts';
import { backupOptions, createBackup, listBackups } from '../core/backup.ts';
import * as ordersExcel from '../app/ordersExcel.ts';
import { checkForUpdate } from '../app/updateCheck.ts';
import { EXIT_INSTALL_UPDATE, prepareInstall, startUpdate, updateState } from '../app/selfUpdate.ts';

const actorOf = (req: FastifyRequest): Actor => {
  if (!req.actor) throw unauthorized();
  return req.actor;
};
const Id = z.object({ id: z.string().min(1).max(64) });

export async function registerRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Đóng máy chủ sau khi trả lời xong; launcher đọc mã thoát để biết việc tiếp theo. */
  const exitSoon = (code: number) => {
    if (ctx.opts.exit) return ctx.opts.exit(code);
    setTimeout(() => {
      app.close().finally(() => {
        ctx.db.close();
        process.exit(code);
      });
    }, 100);
  };
  /** Máy khác trong mạng LAN không được đóng phần mềm và mở bộ cài trên máy này. */
  const onThisPc = (req: FastifyRequest) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip);
  const ownerHere = (req: FastifyRequest) => {
    if (actorOf(req).role !== 'owner') throw forbidden();
    if (!onThisPc(req)) throw forbidden('Chỉ cập nhật được trên chính máy cài phần mềm');
  };
  const P = '/api/v1';
  const xlsx = (reply: FastifyReply, name: string, buf: Buffer) =>
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
      .send(buf);

  // ---------- hệ thống / xác thực
  app.get(`${P}/health`, async () => ({ ok: true, version: ctx.opts.version }));

  // ---------- launcher bản Windows (xác thực bằng token trong file cục bộ, xem app.ts)
  app.post(`${P}/launcher/backup`, async () => {
    if (!auth.isSetupDone(ctx)) return { ok: false };
    return { ok: true, file: path.basename(createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thu-cong')) };
  });
  // Đặt lại mật khẩu khi chủ quên (biểu tượng cạnh đồng hồ). Danh sách dạng văn bản: mỗi dòng tên đăng nhập<TAB>họ tên.
  app.get(`${P}/launcher/accounts`, async (_req, reply) => {
    const list = auth.isSetupDone(ctx) ? topAccounts(ctx) : [];
    return reply.type('text/plain; charset=utf-8').send(list.map((a) => `${a.username}\t${a.fullName.replace(/\s+/g, ' ')}\n`).join(''));
  });
  app.post(`${P}/launcher/reset-password`, async (req) => {
    const b = (req.body ?? {}) as { username?: unknown; password?: unknown };
    resetTopPassword(ctx, String(b.username ?? ''), String(b.password ?? ''), 'launcher');
    return { ok: true };
  });
  app.post(`${P}/launcher/shutdown`, async (_req, reply) => {
    if (auth.isSetupDone(ctx)) {
      try {
        createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thoat');
      } catch (e) {
        app.log.error(e);
      }
    }
    reply.send({ ok: true });
    exitSoon(0);
    return reply;
  });
  // Có bản phát hành mới hơn không (chỉ báo, không tự tải).
  // Cập nhật ngay (bản cài Windows): tải, sao lưu, rồi thoát để launcher mở bộ cài
  app.post(`${P}/system/update/start`, async (req) => {
    ownerHere(req);
    return startUpdate(ctx);
  });
  app.get(`${P}/system/update/status`, async (req) => {
    ownerHere(req);
    return updateState(ctx);
  });
  app.post(`${P}/system/update/install`, async (req, reply) => {
    ownerHere(req);
    const r = await prepareInstall(ctx, actorOf(req));
    reply.send({ ok: true, ...r });
    exitSoon(EXIT_INSTALL_UPDATE);
    return reply;
  });
  app.get(`${P}/system/update-check`, async (req) => {
    actorOf(req);
    const u = await checkForUpdate(ctx);
    return onThisPc(req) ? u : { ...u, canInstall: false };
  });
  // Mở trang hiện tại trong trình duyệt mặc định (chỉ bản chạy trên máy, chỉ từ chính máy đó).
  app.post(`${P}/system/open-browser`, async (req) => {
    if (ctx.isServer) throw forbidden('Chức năng này chỉ dùng khi chạy trên một máy');
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip)) throw forbidden('Chỉ mở được trình duyệt trên chính máy chạy HOLO Sport');
    const b = z.object({ path: z.string().max(500).regex(/^\/[\w\-/?=&.%]*$/) }).parse(req.body);
    const url = `http://${req.headers.host ?? '127.0.0.1'}${b.path}`;
    if (process.env.SP_NO_OPEN !== '1') {
      if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
    return { ok: true, url };
  });

  app.get(`${P}/setup/status`, async () => ({
    setup: auth.isSetupDone(ctx),
    mode: ctx.isServer ? 'server' : 'desktop',
    needsToken: !!ctx.opts.server?.setupToken,
    version: ctx.opts.version,
  }));
  app.post(`${P}/setup`, async (req) => {
    auth.setup(ctx, SetupInput.parse(req.body));
    return { ok: true };
  });
  app.post(`${P}/auth/login`, async (req, reply) => {
    const r = auth.login(ctx, LoginInput.parse(req.body), req.ip, String(req.headers['user-agent'] ?? ''));
    reply.setCookie(SESSION_COOKIE, r.token, { path: '/', httpOnly: true, sameSite: 'lax', secure: !!ctx.opts.server?.secureCookie, maxAge: 30 * 24 * 3600 });
    return r.me;
  });
  app.post(`${P}/auth/logout`, async (req, reply) => {
    auth.logout(ctx, actorOf(req));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
  app.get(`${P}/auth/me`, async (req) => {
    const a = actorOf(req);
    const me: MeDto = { id: a.userId, username: a.username, fullName: a.fullName, role: a.role, permissions: permissionsOf(a.role), csrfToken: req.csrf ?? '' };
    return me;
  });
  app.post(`${P}/auth/password`, async (req) => {
    auth.changePassword(ctx, actorOf(req), ChangePasswordInput.parse(req.body));
    return { ok: true };
  });

  // ---------- thông tin cơ sở
  app.get(`${P}/shop`, async (req) => {
    actorOf(req);
    return shop.getShop(ctx);
  });
  app.put(`${P}/shop`, async (req) => shop.saveShop(ctx, actorOf(req), ShopInput.parse(req.body)));

  // ---------- tài khoản
  app.get(`${P}/users`, async (req) => users.listUsers(ctx, actorOf(req)));
  app.post(`${P}/users`, async (req) => users.saveUser(ctx, actorOf(req), null, UserInput.parse(req.body)));
  app.put(`${P}/users/:id`, async (req) => users.saveUser(ctx, actorOf(req), Id.parse(req.params).id, UserInput.parse(req.body)));

  // ---------- khu vực, bảng giá, loại bàn, bàn
  app.get(`${P}/areas`, async (req) => {
    actorOf(req);
    return venue.listAreas(ctx);
  });
  app.post(`${P}/areas`, async (req) => venue.saveArea(ctx, actorOf(req), null, AreaInput.parse(req.body)));
  app.put(`${P}/areas/:id`, async (req) => venue.saveArea(ctx, actorOf(req), Id.parse(req.params).id, AreaInput.parse(req.body)));
  app.get(`${P}/rate-plans`, async (req) => {
    actorOf(req);
    return venue.listPlans(ctx);
  });
  app.post(`${P}/rate-plans`, async (req) => venue.savePlan(ctx, actorOf(req), null, RatePlanInput.parse(req.body)));
  app.put(`${P}/rate-plans/:id`, async (req) => venue.savePlan(ctx, actorOf(req), Id.parse(req.params).id, RatePlanInput.parse(req.body)));
  app.get(`${P}/table-types`, async (req) => {
    actorOf(req);
    return venue.listTypes(ctx);
  });
  app.post(`${P}/table-types`, async (req) => venue.saveType(ctx, actorOf(req), null, TableTypeInput.parse(req.body)));
  app.put(`${P}/table-types/:id`, async (req) => venue.saveType(ctx, actorOf(req), Id.parse(req.params).id, TableTypeInput.parse(req.body)));
  app.get(`${P}/tables`, async (req) => {
    actorOf(req);
    return venue.listTables(ctx);
  });
  app.post(`${P}/tables`, async (req) => venue.saveTable(ctx, actorOf(req), null, TableInput.parse(req.body)));
  app.put(`${P}/tables/:id`, async (req) => venue.saveTable(ctx, actorOf(req), Id.parse(req.params).id, TableInput.parse(req.body)));
  app.post(`${P}/tables/:id/lock`, async (req) => venue.setLock(ctx, actorOf(req), Id.parse(req.params).id, TableLockInput.parse(req.body)));
  app.post(`${P}/tables/:id/clean`, async (req) => venue.cleanTable(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/demo/seed`, async (req) => demo.seedDemo(ctx, actorOf(req)));

  // ---------- sơ đồ bàn (kèm serverNow để đồng hồ chạy theo giờ máy chủ)
  app.get(`${P}/map`, async (req) => {
    requirePerm(actorOf(req), 'table.view');
    return venue.tableMap(ctx);
  });
  app.get(`${P}/time`, async () => ({ serverNow: ctx.now() }));

  // ---------- thực đơn
  app.get(`${P}/menu/categories`, async (req) => {
    actorOf(req);
    return menu.listCategories(ctx);
  });
  app.post(`${P}/menu/categories`, async (req) => menu.saveCategory(ctx, actorOf(req), null, CategoryInput.parse(req.body)));
  app.put(`${P}/menu/categories/:id`, async (req) => menu.saveCategory(ctx, actorOf(req), Id.parse(req.params).id, CategoryInput.parse(req.body)));
  app.get(`${P}/menu/items`, async (req) => {
    actorOf(req);
    return menu.listItems(ctx);
  });
  app.post(`${P}/menu/items`, async (req) => menu.saveItem(ctx, actorOf(req), null, MenuItemInput.parse(req.body)));
  app.put(`${P}/menu/items/:id`, async (req) => menu.saveItem(ctx, actorOf(req), Id.parse(req.params).id, MenuItemInput.parse(req.body)));
  app.post(`${P}/menu/items/:id/availability`, async (req) => menu.setAvailability(ctx, actorOf(req), Id.parse(req.params).id, AvailabilityInput.parse(req.body)));

  // ---------- hội viên
  app.get(`${P}/members`, async (req) => {
    actorOf(req);
    return members.listMembers(ctx, z.object({ q: z.string().max(60).default('') }).parse(req.query).q);
  });
  app.post(`${P}/members`, async (req) => members.saveMember(ctx, actorOf(req), null, MemberInput.parse(req.body)));
  app.put(`${P}/members/:id`, async (req) => members.saveMember(ctx, actorOf(req), Id.parse(req.params).id, MemberInput.parse(req.body)));

  // ---------- PHIÊN TÍNH GIỜ
  // Mở sân cho khách vãng lai = tạo lượt đặt bắt đầu ngay + nhận sân (chống trùng lịch sau)
  app.post(`${P}/sessions`, async (req) => bookings.walkIn(ctx, actorOf(req), WalkinInput.parse(req.body)));
  app.get(`${P}/sessions/:id`, async (req) => {
    requirePerm(actorOf(req), 'table.view');
    return play.getSession(ctx, Id.parse(req.params).id);
  });
  app.post(`${P}/sessions/:id/pause`, async (req) => play.pause(ctx, actorOf(req), Id.parse(req.params).id, PauseInput.parse(req.body).reason));
  app.post(`${P}/sessions/:id/resume`, async (req) => play.resume(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/sessions/:id/stop`, async (req) => play.stop(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/sessions/:id/continue`, async (req) => play.continuePlay(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/sessions/:id/move`, async (req) => bookings.moveSessionCourt(ctx, actorOf(req), Id.parse(req.params).id, MoveSessionInput.parse(req.body).tableId));
  app.post(`${P}/sessions/:id/adjust-time`, async (req) => play.adjustTime(ctx, actorOf(req), Id.parse(req.params).id, AdjustTimeInput.parse(req.body)));
  app.post(`${P}/sessions/:id/member`, async (req) => play.setMember(ctx, actorOf(req), Id.parse(req.params).id, SessionMemberInput.parse(req.body).memberId));

  // ---------- LỊCH ĐẶT SÂN
  app.get(`${P}/policy`, async (req) => {
    actorOf(req);
    return bookings.getPolicy(ctx);
  });
  app.put(`${P}/policy`, async (req) => bookings.savePolicy(ctx, actorOf(req), PolicyInput.parse(req.body)));
  app.get(`${P}/calendar`, async (req) => bookings.calendar(ctx, actorOf(req), z.object({ day: z.string().max(10) }).parse(req.query).day));
  app.get(`${P}/bookings/quote`, async (req) => bookings.quoteFor(ctx, actorOf(req), QuoteQuery.parse(req.query)));
  app.get(`${P}/bookings`, async (req) => bookings.listBookings(ctx, actorOf(req), BookingQuery.parse(req.query)));
  app.get(`${P}/bookings/export`, async (req, reply) => {
    const q = BookingQuery.parse(req.query);
    return xlsx(reply, `lich-dat-san_${q.from || 'all'}_${q.to || 'all'}.xlsx`, await bookings.bookingsXlsx(ctx, actorOf(req), q, reqLang(req)));
  });
  app.post(`${P}/bookings`, async (req) => bookings.createBooking(ctx, actorOf(req), BookingInput.parse(req.body)));
  app.get(`${P}/bookings/:id`, async (req) => bookings.getBooking(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/bookings/:id/deposit`, async (req) => bookings.addBookingDeposit(ctx, actorOf(req), Id.parse(req.params).id, BookingDepositInput.parse(req.body)));
  app.post(`${P}/bookings/:id/confirm`, async (req) => bookings.confirmBooking(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/bookings/:id/reschedule`, async (req) => bookings.reschedule(ctx, actorOf(req), Id.parse(req.params).id, RescheduleInput.parse(req.body)));
  app.post(`${P}/bookings/:id/extend`, async (req) => bookings.extend(ctx, actorOf(req), Id.parse(req.params).id, ExtendInput.parse(req.body).minutes));
  app.post(`${P}/bookings/:id/move`, async (req) => bookings.moveCourt(ctx, actorOf(req), Id.parse(req.params).id, MoveCourtInput.parse(req.body)));
  app.post(`${P}/bookings/:id/cancel`, async (req) => bookings.cancelBooking(ctx, actorOf(req), Id.parse(req.params).id, CancelInput.parse(req.body)));
  app.post(`${P}/bookings/:id/no-show`, async (req) => bookings.noShow(ctx, actorOf(req), Id.parse(req.params).id, NoShowInput.parse(req.body)));
  app.post(`${P}/bookings/:id/checkin`, async (req) => bookings.checkIn(ctx, actorOf(req), Id.parse(req.params).id, CheckinInput.parse(req.body)));
  app.get(`${P}/series`, async (req) => bookings.listSeries(ctx, actorOf(req)));
  app.post(`${P}/series/preview`, async (req) => bookings.previewSeries(ctx, actorOf(req), SeriesInput.parse(req.body)));
  app.post(`${P}/series`, async (req) => bookings.createSeries(ctx, actorOf(req), SeriesInput.parse(req.body)));
  app.post(`${P}/series/:id/cancel`, async (req) => bookings.cancelSeries(ctx, actorOf(req), Id.parse(req.params).id, SeriesCancelInput.parse(req.body)));
  app.post(`${P}/blocks`, async (req) => bookings.createBlock(ctx, actorOf(req), BlockInput.parse(req.body)));
  app.delete(`${P}/blocks/:id`, async (req) => bookings.removeBlock(ctx, actorOf(req), Id.parse(req.params).id));
  app.get(`${P}/debts`, async (req) => money.listDebts(ctx, actorOf(req), z.object({ all: z.string().optional() }).parse(req.query).all === '1'));
  app.post(`${P}/debts/:id/collect`, async (req) => money.collectDebt(ctx, actorOf(req), Id.parse(req.params).id, DebtCollectInput.parse(req.body)));

  // ---------- gọi đồ / thuê dụng cụ
  app.post(`${P}/orders/items`, async (req) => orders.addItems(ctx, actorOf(req), AddItemsInput.parse(req.body)));
  app.put(`${P}/orders/items/:id`, async (req) => orders.editItem(ctx, actorOf(req), Id.parse(req.params).id, EditItemInput.parse(req.body)));
  app.post(`${P}/orders/items/:id/void`, async (req) => orders.voidItem(ctx, actorOf(req), Id.parse(req.params).id, VoidItemInput.parse(req.body)));

  // ---------- quầy & ra đồ
  app.get(`${P}/kitchen`, async (req) => {
    requirePerm(actorOf(req), 'bar.view');
    const q = z.object({ station: z.string().max(20).optional() }).parse(req.query);
    return kitchen.kds(ctx, q.station);
  });
  app.post(`${P}/kitchen/done`, async (req) => kitchen.markDone(ctx, actorOf(req), MarkDoneInput.parse(req.body)));
  app.get(`${P}/serving`, async (req) => {
    requirePerm(actorOf(req), 'serve.confirm');
    return kitchen.readyList(ctx);
  });
  app.post(`${P}/serving/serve`, async (req) => kitchen.serve(ctx, actorOf(req), ServeInput.parse(req.body)));

  // ---------- cọc, thanh toán, hóa đơn
  app.post(`${P}/deposits`, async (req) => money.addDeposit(ctx, actorOf(req), DepositInput.parse(req.body)));
  app.get(`${P}/sessions/:id/bill`, async (req) => money.billPreview(ctx, actorOf(req), Id.parse(req.params).id));
  app.post(`${P}/pay`, async (req) => money.pay(ctx, actorOf(req), PayInput.parse(req.body)));
  app.get(`${P}/invoices`, async (req) => money.listInvoices(ctx, actorOf(req), InvoiceQuery.parse(req.query)));
  app.get(`${P}/invoices/:id`, async (req) => {
    const a = actorOf(req);
    if (!permissionsOf(a.role).some((p) => p === 'payment.process' || p === 'report.view')) throw forbidden();
    return money.getInvoice(ctx, Id.parse(req.params).id);
  });
  app.post(`${P}/invoices/:id/adjust`, async (req) => money.adjustInvoice(ctx, actorOf(req), Id.parse(req.params).id, InvoiceAdjustInput.parse(req.body)));

  // ---------- ca thu ngân
  app.get(`${P}/shifts/current`, async (req) => ({ shift: money.myShift(ctx, actorOf(req)) }));
  app.get(`${P}/shifts`, async (req) => {
    const r = ReportQuery.parse(req.query);
    return money.listShifts(ctx, actorOf(req), r.from, r.to);
  });
  app.post(`${P}/shifts`, async (req) => money.openShift(ctx, actorOf(req), OpenShiftInput.parse(req.body)));
  app.post(`${P}/shifts/:id/close`, async (req) => money.closeShift(ctx, actorOf(req), Id.parse(req.params).id, CloseShiftInput.parse(req.body)));

  // ---------- báo cáo, xuất Excel, nhật ký, sao lưu
  app.get(`${P}/dashboard`, async (req) => reports.dashboard(ctx, actorOf(req)));
  app.get(`${P}/reports`, async (req) => {
    const r = ReportQuery.parse(req.query);
    return reports.report(ctx, actorOf(req), r.from, r.to);
  });
  app.get(`${P}/reports/export`, async (req, reply) => {
    const r = ReportQuery.parse(req.query);
    return xlsx(reply, `bao-cao-san_${r.from}_${r.to}.xlsx`, await reports.reportXlsx(ctx, actorOf(req), r.from, r.to, reqLang(req)));
  });
  app.get(`${P}/audit`, async (req) => audit.listAudit(ctx, actorOf(req), AuditQuery.parse(req.query)));
  app.get(`${P}/backups`, async (req) => {
    requirePerm(actorOf(req), 'backup.manage');
    return listBackups(backupOptions(ctx.opts.dataDir));
  });
  app.post(`${P}/backups`, async (req) => {
    const a = actorOf(req);
    requirePerm(a, 'backup.manage');
    const file = path.basename(createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thu-cong'));
    ctx.audit(a, 'backup.create', null, null, { file });
    return { file };
  });
  // Excel đơn hàng hằng ngày (giữ 5 bản cạnh bản sao lưu)
  app.get(`${P}/orders-excel`, async (req) => {
    requirePerm(actorOf(req), 'backup.manage');
    return { enabled: ordersExcel.ordersExcelEnabled(ctx), keep: ordersExcel.ORDERS_EXCEL_KEEP, items: ordersExcel.listOrdersExcel(ctx) };
  });
  app.put(`${P}/orders-excel`, async (req) => {
    const a = actorOf(req);
    requirePerm(a, 'backup.manage');
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    ordersExcel.setOrdersExcelEnabled(ctx, enabled);
    ctx.audit(a, 'settings.orders_excel', null, null, { enabled });
    return { enabled };
  });
  app.get(`${P}/orders-excel/:name/download`, async (req, reply) => {
    requirePerm(actorOf(req), 'backup.manage');
    const { name } = z.object({ name: z.string().max(64) }).parse(req.params);
    return xlsx(reply, name, ordersExcel.readOrdersExcel(ctx, name));
  });

  // ---------- cập nhật tức thời cho các màn hình đang mở (sơ đồ bàn, màn bếp, màn gọi món)
  const streams = new Set<() => void>();
  app.addHook('onClose', async () => {
    for (const end of [...streams]) end();
  });
  app.get(`${P}/events`, async (req, reply) => {
    actorOf(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('event: hello\ndata: {}\n\n');
    const onChange = (kind: string) => res.write(`event: change\ndata: ${JSON.stringify({ kind })}\n\n`);
    ctx.events.on('change', onChange);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    const stop = () => {
      clearInterval(ping);
      ctx.events.off('change', onChange);
      streams.delete(end);
    };
    const end = () => {
      stop();
      res.end();
    };
    streams.add(end);
    req.raw.on('close', stop);
  });
}
