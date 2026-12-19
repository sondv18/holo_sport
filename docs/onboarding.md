# Hướng dẫn trong ứng dụng (Product Tour / Onboarding)

Module `apps/web/src/onboarding/` chỉ khách từng bước ngay trên màn hình: tour Chào mừng, checklist người mới,
tour theo từng màn, trang **Hướng dẫn** để xem lại, khung **Có gì mới** theo số phiên bản. Chép từ HOLO POS
(`D:/ai_code/pos_local`, bản gốc của module; bản trung gian HOLO Karaoke), chỉ sửa phần riêng của cơ sở cho thuê sân.

## Nguyên tắc

- **Không đụng luồng nghiệp vụ**: không sửa server, API, service, DB. Trong giao diện chỉ thêm thuộc tính
  `data-tour="..."` vào JSX, bọc `OnboardingProvider` một lần ở `App.tsx`, thêm mục menu **Hướng dẫn**,
  nút ❓, thẻ bật/tắt trong Cài đặt và checklist ở Tổng quan.
- **Lỗi không lan ra app**: mọi thành phần của module nằm trong ranh giới lỗi riêng (`Boundary.tsx`),
  bộ chạy tour bọc `try/catch`. Không tìm thấy phần tử của một bước (sau khi chờ tối đa 5 giây, bước có
  điều kiện 1,2 giây) thì bỏ qua bước đó; lỗi khác thì dừng tour. App vẫn chạy bình thường.
- **Chạy offline**: Driver.js (MIT) cài qua npm, đóng gói cùng app, không dùng CDN.
- **Lưu trên máy**: trạng thái (đã xem, sự kiện, checklist thu gọn/ẩn, công tắc, phiên bản đã thấy) lưu
  `localStorage`, khóa `holo.onb.v1:<appId>:<storeId>:<userId>`. Không lưu gì trên server.
- **Lọc theo vai trò**: tour khai báo `perms` (giống quyền của menu) và/hoặc `roles`. Mỗi vai trò chỉ thấy
  tour màn mình được dùng (quầy nước: Bắt đầu, Quầy nước, Ra đồ). Checklist chỉ hiện cho người có `settings.manage`
  (chủ sân). Màn Thiết lập lần đầu và Đăng nhập nằm ngoài Provider nên không bao giờ có tour.
- **Tắt được**: Cài đặt > Hướng dẫn (hoặc trang Hướng dẫn) có công tắc, lưu theo tài khoản trên máy đó.
  Tắt hẳn khi build: `VITE_HOLO_ONBOARDING=off pnpm build` (trang Hướng dẫn vẫn còn phần chữ).

## Thành phần

| File | Vai trò |
| --- | --- |
| `adapter.ts` | **Chỗ nối duy nhất với app**: mã app (`sport`), tên, số phiên bản, tài khoản đang đăng nhập (`useAccount`; HOLO Sport một cơ sở mỗi máy chủ nên mã cơ sở cố định `main`), gọi API (`apiGet`), ngôn ngữ, màn không hiện gì (`/print/`), màn có nút ❓ đặt sẵn, đường dẫn trang Hướng dẫn, văn bản hướng dẫn nhanh. |
| `tours/index.ts` | **Nội dung**: danh sách tour (`TOURS`), hành trình (`JOURNEYS`), checklist (`CHECKLIST`), quyền thấy checklist. Chỉ là dữ liệu. |
| `facts.ts` | Dữ kiện cho checklist, đọc từ API GET có sẵn. |
| `i18n.en.ts`, `i18n.ts` | Bản dịch tiếng Anh của module (khóa = câu tiếng Việt gốc, như i18n của app); thiếu thì dùng từ điển chung, cuối cùng giữ tiếng Việt. |
| `types.ts` | Kiểu `TourDef`, `TourStep`, `JourneyDef`, `ResumePoint`, `ChecklistItemDef`, `OnbState`. |
| `storage.ts` | Đọc/ghi localStorage, chịu được dữ liệu hỏng, hết dung lượng. |
| `registry.ts` | Hàm thuần: lọc vai trò/quyền, tour của màn, tour/hành trình tự hiện, tính checklist, bước theo thiết bị; logic hành trình (màn của hành trình theo quyền, bước kế/trước qua màn, bắt đầu từ màn hiện tại, tiếp tục từ chỗ dừng, bộ đếm bước). |
| `version.ts` | So sánh phiên bản, chọn tour "Có gì mới" cần hiện. |
| `dom.ts` | Tìm phần tử `data-tour` **đang hiện** (bỏ phần tử bị ẩn theo bố cục), chờ phần tử render. |
| `engine.ts` | Bộ chạy trên Driver.js, chạy một tour hoặc một chuỗi màn: chuyển màn khi bước có `route`, chờ phần tử, bỏ bước thiếu / bỏ cả màn lỗi, tự sang bước khi người dùng làm xong (`advanceWhen`), nút "Tiếp: <màn> →", "Bỏ qua", bộ đếm "Màn x/y · Bước a/b". |
| `Provider.tsx` | Tự hiện hành trình đầy đủ / Có gì mới, lưu chỗ dừng, theo dõi đổi màn cho checklist, nút ❓ nổi. |
| `components.tsx` | Nút ❓, checklist, thẻ bật/tắt trong Cài đặt, trang Hướng dẫn. |
| `Boundary.tsx`, `context.ts`, `index.ts`, `onboarding.css` | Ranh giới lỗi, context (dùng ngoài Provider vẫn an toàn), API công khai, giao diện popover theo màu chủ đạo + chế độ tối. |
| `onboarding.test.ts` | Unit test + kiểm tra tĩnh mọi `data-tour` của tour có trong mã nguồn. |
| `scripts/tour-e2e.ts` | Playwright: kiểm tra selector trên màn hình thật (máy tính + điện thoại), chạy hết từng tour, chạy hành trình từ đầu / từ màn giữa / tiếp tục từ chỗ dừng, chụp ảnh. |

## Hoạt động

- **Hành trình liền mạch** (`JOURNEYS`, hiện có `journey-full` "Hướng dẫn đầy đủ"): chuỗi tour theo thứ tự
  nghiệp vụ cơ sở cho thuê sân — Tổng quan → Cài đặt → Sân & bảng giá → Nước & dụng cụ → Lịch sân → Đặt sân
  → Sân đang chơi (nhận sân, vãng lai, tính giờ) → Quầy nước → Ra đồ → Ca thu ngân → Thanh toán → Công nợ → Báo cáo.
  Mỗi tour là một "màn"; tour vẫn chạy lẻ được.
  - Bước cuối của mỗi màn có nút **"Tiếp: <màn kế> →"** (chuyển màn, chờ vẽ xong rồi chạy tiếp); **"Trước"** ở bước
    đầu màn quay về bước cuối màn trước; **"Bỏ qua"** hoặc ✕ dừng cả hành trình.
  - Bộ đếm **"Màn 3/13 · Bước 2/4"**. Bước bị bỏ (vd. ô sân đang chơi khi không sân nào có khách, danh sách ra đồ
    khi quầy chưa làm xong món nào) **không tính** vào bộ đếm,
    và nút ở bước trước nó ghi đúng "Tiếp: <màn kế> →" / "Xong".
  - Màn tài khoản không có quyền bị bỏ khỏi chuỗi. Thứ tự theo vai trò:

    | Vai trò | Các màn |
    | --- | --- |
    | Chủ sân | Tổng quan → Cài đặt → Sân & bảng giá → Nước & dụng cụ → Lịch sân → Đặt sân → Sân đang chơi → Quầy nước → Ra đồ → Ca thu ngân → Thanh toán → Công nợ → Báo cáo |
    | Quản lý | Tổng quan → Sân & bảng giá → Nước & dụng cụ → Lịch sân → Đặt sân → Sân đang chơi → Quầy nước → Ra đồ → Ca thu ngân → Thanh toán → Công nợ → Báo cáo |
    | Lễ tân thu ngân | Bắt đầu (ở Lịch sân) → Lịch sân → Đặt sân → Sân đang chơi → Ra đồ → Ca thu ngân → Thanh toán → Công nợ |
    | Nhân viên sân | Bắt đầu (ở Lịch sân) → Lịch sân → Đặt sân → Sân đang chơi → Ra đồ |
    | Quầy nước | Bắt đầu (ở Quầy nước) → Quầy nước → Ra đồ |

    Màn lỗi hoặc thiếu hết phần tử
    được bỏ qua, hành trình đi tiếp màn kế, không dừng.
  - Tự hiện ~1 giây sau khi chủ sân (`autoStartRoles: ['owner']` của hành trình) đăng nhập lần đầu. Đóng
    giữa chừng cũng tính là đã xem (không tự hiện lại) nhưng **lưu chỗ dừng** (màn + bước, `state.resume`).
  - Trang Hướng dẫn: **"Xem toàn bộ từ đầu"** và **"Tiếp tục từ chỗ dừng"** (hiện khi có chỗ dừng, ghi "Đang dừng ở:
    <màn>"). Xem hết thì xóa chỗ dừng. Bước đã lưu không còn trên thiết bị này (vd. bước chỉ có trên máy tính) thì
    tiếp ở bước sau đó; màn không còn quyền thì chạy từ đầu.
- **Nút ❓** trên màn thuộc hành trình mở menu: **"Từ màn này đến hết"** (chạy hành trình từ màn đang xem; màn chi tiết
  như `/session/<mã>` không thuộc màn nào nên mở trang Hướng dẫn). Lễ tân / nhân viên sân ở Lịch sân và quầy nước ở
  Quầy nước bắt đầu từ tour Bắt đầu, vì tour đó cũng ở màn này, **"Chỉ màn này"**, "Tất cả hướng dẫn".
  Màn không thuộc hành trình mà có tour thì chạy tour đó; không có tour thì mở trang Hướng dẫn.
- Hộp giữa màn hình (bước không có `target`) có nền mờ phía sau (`body.holo-tour-center`).
- **Checklist 6 việc** (Tổng quan + trang Hướng dẫn), đều **tính từ dữ liệu thật**, không đếm lượt bấm:
  thông tin cơ sở (đã có SĐT hoặc địa chỉ — `GET /shop`), sân đầu tiên (`GET /tables`), nước / dụng cụ đầu tiên
  (`GET /menu/items`), lượt đặt sân đầu tiên (`GET /bookings?limit=1`), hóa đơn đầu tiên = đã nhận sân và thanh toán
  (`GET /invoices?kind=sale&limit=1`); việc thứ sáu "Xem báo cáo doanh thu" xong khi đã mở màn Báo cáo. Dữ kiện chỉ đọc khi tài khoản
  có quyền của API đó. Đọc lại khi đổi màn (tối đa 4 giây/lần) và khi quay lại cửa sổ.
  Bấm một việc chạy tour của việc đó. Thu gọn / ẩn được; mở lại ở trang Hướng dẫn.
- **Xem lại**: (a) nút ❓ — nổi ở góc dưới phải mọi màn; (b) trang **Hướng dẫn** (menu, sau Cài đặt): thẻ hành trình như trên, rồi
  từng màn riêng lẻ mà tài khoản được xem, ✓ Đã xem / Mới / Có cập nhật, nút Xem / Xem lại, nút "Hiện lại hướng dẫn cho
  người mới" (xóa trạng thái đã xem, hiện lại checklist), công tắc bật/tắt, và nội dung
  `docs/HUONG-DAN-NHANH.txt`; (c) bấm việc trong checklist.
- **Có gì mới**: tour có `whatsNewVersion` (bản 0.1.0 chưa có tour nào loại này). Lần đầu mở app sau khi số phiên bản (`package.json`) tăng qua mốc đó,
  tour hiện một lần. Người dùng mới (chưa từng mở app) không thấy — họ xem hành trình đầy đủ.
- **Tour nhiều màn**: bước có `route` khác màn hiện tại thì chuyển màn rồi chờ phần tử.
- **Chuyển bước theo thao tác**: `advanceWhen: { appear: 'ten-data-tour' }` (phần tử xuất hiện) hoặc
  `{ route: '/map' }` (đã sang màn). Bộ chạy tự kiểm tra mỗi 300 ms, không chèn lệnh vào hàm nghiệp vụ.

## Thêm một tour

1. Gắn `data-tour="ten-moi"` vào phần tử trong JSX (phần tử có khung hiển thị). `Button` chuyển tiếp thuộc tính
   lạ nên gắn thẳng được; `Card` và `Tabs` (`components/ui.tsx`) nhận `tour="ten-moi"`; component khác thì bọc một
   `<div data-tour="...">`; `PageHeader` cũng nhận `tour`. Cùng tên có thể gắn ở cả bố cục máy tính và điện thoại:
   bộ chạy lấy phần tử **đang hiện** đầu tiên. `target` cũng nhận mảng tên để dự phòng
   (vd. `['nav-main', 'nav-mobile-menu']`).
2. Thêm `TourDef` vào `tours/index.ts`:

   ```ts
   const members: TourDef = {
     id: 'members',
     title: 'Hội viên',
     summary: 'Thẻ hội viên, ưu đãi giá giờ.',
     routes: ['/members'],            // nút ❓ ở màn này chạy tour
     perms: ['member.manage'],        // ai được thấy (theo packages/shared/src/roles.ts)
     steps: [
       { target: 'members-new', route: '/members', title: 'Thêm hội viên', body: '...', side: 'bottom' },
       { target: 'members-list', optional: true, title: '...', body: '...' },
     ],
   };
   ```

   Trường của bước: `target`, `route`, `title`, `body`, `side`, `optional` (bước có điều kiện, thiếu không
   báo lỗi), `device: 'desktop' | 'mobile'`, `advanceWhen`. Sửa nội dung lớn: tăng `version` của tour để người
   đã xem thấy nhãn "Có cập nhật".
3. Thêm bản dịch tiếng Anh cho mọi câu vào `i18n.en.ts` (test báo câu thiếu).
4. Muốn tour nằm trong hành trình: đặt `screen: 'Tên màn ngắn'` (hiện ở nút "Tiếp: Tên màn →"; thiếu thì dùng
   `title`) và thêm `id` vào `tourIds` của hành trình trong `tours/index.ts`, đúng vị trí theo thứ tự nghiệp vụ:

   ```ts
   export const FULL_JOURNEY: JourneyDef = {
     id: 'journey-full',
     title: 'Hướng dẫn đầy đủ',
     summary: '...',
     tourIds: ['welcome', 'welcome-floor', 'welcome-bar', 'shop-info', 'venue', 'menu', 'schedule', 'bookings', 'map', 'members', ...],
     autoStartRoles: ['owner'],
   };
   ```

   Hành trình khác (vd. riêng cho quầy nước) là một `JourneyDef` nữa trong `JOURNEYS`. Bước đầu của tour nên có `route`
   (để chạy từ màn khác thì chuyển màn được); tour trong hành trình không cần `autoStartRoles` riêng.
5. `TZ=UTC pnpm test` (kiểm tra tĩnh selector + bản dịch), rồi chạy `scripts/tour-e2e.ts` trên app đang chạy.

**Tour Có gì mới** cho bản mới: thêm `TourDef` với `whatsNewVersion: 'x.y.z'` (bằng số phiên bản sẽ phát hành),
bước đầu không có `target` (hộp giữa màn hình), các bước sau chỉ vào tính năng mới.

## Kiểm thử

```bash
TZ=UTC pnpm test        # gồm apps/web/src/onboarding/onboarding.test.ts
pnpm typecheck && pnpm lint && pnpm build

# Trên app đang chạy (Edge hoặc Chrome có sẵn trên máy; tài khoản thử, không dùng dữ liệu thật):
SP_E2E_URL=http://127.0.0.1:48060 SP_E2E_USER=<chủ> SP_E2E_PASS=<mk> \
SP_E2E_USER2=<nhân viên> SP_E2E_PASS2=<mk> SP_E2E_SHOTS=./tour-shots node scripts/tour-e2e.ts
```

Kịch bản e2e báo lỗi (thoát mã 1) nếu phần tử `data-tour` của một bước không có trên màn hình tương ứng
(trừ bước `optional`), nếu tour không hiện popover, hoặc còn lớp phủ sau bước cuối. Với hành trình, nó báo lỗi
nếu thứ tự màn khác `journeySegments` theo quyền, số "Màn x/y" sai, bộ đếm bước vượt tổng, "Trước" ở đầu màn 2
không về cuối màn 1, "Bỏ qua" không dừng, "Tiếp tục từ chỗ dừng" mở sai bước, hoặc ❓ > "Từ màn này đến hết" ở màn
giữa không đi đúng tới hết. Kịch bản chỉ đọc, không ghi dữ liệu. Nên chạy trên dữ liệu mẫu
(Cài đặt › Dữ liệu & sao lưu › Dữ liệu mẫu, hoặc `POST /api/v1/demo/seed`), mở ca và mở một sân vãng lai để các bước
có điều kiện (ô sân trống / đang chơi) có phần tử. Đã chạy cho cả năm vai trò, máy tính và điện thoại.

## Chép sang app HOLO khác

Làm như khi chép từ HOLO POS sang đây:

**Chép nguyên**: cả thư mục `apps/web/src/onboarding/` (sửa phần test riêng: tour theo vai trò, 6 việc checklist,
thứ tự hành trình) và `scripts/tour-e2e.ts` (sửa khóa localStorage `holo.onb.v1:sport:`, tiền tố biến `SP_E2E_`).

**Sửa theo app**: `adapter.ts` (`APP_ID`, `APP_NAME`, `useAccount`, đường dẫn hướng dẫn nhanh), `tours/index.ts`,
`facts.ts`, `i18n.en.ts` (giữ "Giao diện chung" + "Checklist"), `Provider.tsx` › `routeEvent`.

**Gắn vào app** (mỗi chỗ vài dòng, đã làm ở HOLO Sport):

1. `pnpm --filter <web> add driver.js`; gốc: `pnpm add -Dw playwright-core` (cho e2e).
2. `apps/web/vite.config.ts`: `define: { __APP_VERSION__: ... }` đọc số phiên bản từ `package.json` gốc.
3. `App.tsx`: bọc phần đã đăng nhập (cả nhánh trang in) bằng `<OnboardingProvider>`; route `/guide`.
4. `components/Layout.tsx`: mục menu Hướng dẫn; `data-tour="nav-main"` cho menu dọc và ngang, `nav-mobile-menu`
   cho nút menu điện thoại. `'Hướng dẫn': 'Guide'` trong `packages/shared/src/i18n/en.ts`.
5. `components/ui.tsx`: thuộc tính `tour` của `Card`, `Tabs`, `PageHeader`.
6. Tổng quan: `<OnboardingChecklist />`. Cài đặt › Tài khoản: `<OnboardingSettingsCard />`.
7. `LangSwitch.tsx`: `data-tour="lang-switch"`; `Appearance.tsx`: `data-tour="settings-appearance"`.
8. `data-tour` cho các màn có tour.

## Giới hạn hiện tại

- Trạng thái lưu theo máy: đổi máy/trình duyệt thì hành trình hiện lại và mất chỗ dừng (chấp nhận được, không sửa server).
- Chưa có tour cho Hội viên, Nhân viên, Nhật ký, màn chi tiết phiên chơi (`/session/<mã>`) và màn thanh toán (`/pay/<mã>`); nút ❓ ở các màn đó mở trang Hướng dẫn.
- Bước Cài đặt › Chính sách đặt sân chỉ trỏ vào thanh thẻ, không tự mở thẻ.
- Hướng dẫn dạng chữ chỉ có tiếng Việt.
