# HOLO Sport — ghi chú cho Claude

- Phần mềm quản lý sân thể thao cho thuê theo giờ (bóng đá, cầu lông, pickleball, tennis), dựng từ khuôn
  tính giờ HOLO Bida. Nghiệp vụ và mã quy tắc (BR-B đặt sân, BR-X tính tiền theo lượt đặt, BR-T tính giờ,
  BR-M tiền, BR-C ca, BR-K kiểm soát, BR-R báo cáo) ở `docs/02-dac-ta.md`. Test đặt tên theo mã.
- **Lõi đặt sân** là hàm thuần ở `packages/shared/src/booking.ts` (khung giờ, chống trùng, cọc, chính
  sách hủy / không đến, khoảng tính tiền theo lượt đặt, lịch hàng tuần). Máy chủ: `apps/server/src/app/bookings.ts`.
  Kiểm tra trùng (`assertFree`) luôn chạy **trong** `ctx.db.tx` cùng lệnh ghi.
- **Lõi tính giờ** `packages/shared/src/timing.ts` giữ nguyên từ khuôn. `play.ts` (phiên, đoạn chơi,
  `billingOf` = khoảng tính tiền theo lượt đặt), `money.ts` (cọc, thanh toán, ghi nợ, hóa đơn, ca).
- Tên bảng cơ sở dữ liệu giữ từ khuôn: `dining_tables` = sân, `table_types` = loại sân, `areas` = cụm
  sân, `dining_sessions` / `play_segments` = phiên chơi. Lượt đặt: `bookings`, `booking_series`, `court_blocks`.
- Mọi phiên chơi mở qua lượt đặt (nhận sân) hoặc khách vãng lai (`walkIn` tạo lượt đặt từ bây giờ).
  Sân không có bước dọn.
- Đồng hồ **không** có bộ đếm trong bộ nhớ: thời gian luôn suy ra từ mốc lưu. Mốc do máy chủ ghi
  (`ctx.now()`); giao diện bù lệch giờ bằng `serverNow` (`apps/web/src/lib/clock.ts`). "Hết hạn giữ
  chỗ" là trạng thái suy ra, không có tiến trình nền.
- Lượt đặt chụp bảng giá (`plan_json`) và chính sách (`policy_json`) lúc tạo; đoạn chơi chụp bảng giá;
  hóa đơn chụp `bill_json` — không đọc lại cấu hình hiện tại cho dữ liệu cũ.
- Thao tác tạo dữ liệu mang `clientKey` (web: `useStableKey`).
- Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite 7 + Tailwind 4),
  `packages/shared` (alias `@sport/shared`).
- Tên kỹ thuật `SportHoloAI`; tiền tố biến `SP_`; cổng 48060; localStorage `sp.`; cookie phiên `spsid`.
  Xem `docs/03-ke-hoach.md`.
- Node 26 portable trên máy dev: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"` (dạng `D:/` không
  chạy trong Git Bash). `npx` không chạy với node portable: dùng `pnpm exec vitest run <file>`.
- Kiểm tra trước khi commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- Giao diện tiếng Việt qua `t()`; câu mới phải có bản tiếng Anh: `node scripts/i18n.mjs missing f.json` rồi `merge f.json`.
- Mọi route API ở `apps/server/src/http/routes.ts`; kiểm quyền bằng `requirePerm` theo `packages/shared/src/roles.ts`.
- Tiền lưu số nguyên đồng. Thời gian lưu mili-giây UTC; khung giờ bảng giá, ngày của lịch sân theo múi giờ cơ sở.
- Migration chỉ thêm mới trong `db/migrations.ts`, không sửa migration đã phát hành (bản 0.1 chưa phát hành).
- Máy chủ đọc `index.html` một lần lúc khởi động: build lại web thì phải khởi động lại máy chủ.
- Không font-weight 800 (dùng 700). Không nhúng khóa / mật khẩu mặc định vào mã. Giấy phép & miễn trừ
  bắt buộc (MIEN-TRU-TRACH-NHIEM / DIEU-KHOAN-BO-SUNG / SECURITY + ô đồng ý Thiết lập lần đầu).
