# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Sport

Tiền lưu **số nguyên đồng**. Thời gian lưu **mili-giây UTC**; khung giờ của bảng giá, "ngày", giờ mở
cửa tính theo **múi giờ của cơ sở** (cài đặt). Máy chủ luôn tự tính lại tiền, không tin số do giao diện
gửi lên. Test đặt tên theo mã quy tắc (`tests/*.test.ts`, `packages/shared/src/*.test.ts`).

---

## 1. Cụm sân, loại sân, sân
- Cụm sân (`areas`): tên, thứ tự. Loại sân (`table_types`): tên (Sân 5, Sân 7, Cầu lông, Pickleball,
  Tennis…) + **bảng giá**. Sân (`dining_tables`): cụm, loại, tên, thứ tự, `active`, `locked`.
  (Tên bảng trong cơ sở dữ liệu giữ từ khuôn tính giờ.)
- Trạng thái sân trên *Sân đang chơi* **suy ra**: có đoạn chơi đang chạy → *Đang chơi*; tạm dừng →
  *Tạm dừng*; đã dừng giờ → *Đã dừng giờ*; `locked` → *Tạm khóa*; còn lại *Trống*.
- **BR-P06** Sân không có bước dọn: thanh toán xong hoặc đổi sân thì sân cũ *Trống* ngay.

## 2. Bảng giá giờ (`rate_plans`)
| Trường | Ý nghĩa |
|---|---|
| `basePricePerHour` | Giá giờ thường (ngoài mọi khung) |
| `bands[]` | Khung giá: tên, ngày áp dụng (bit 0 = CN … bit 6 = T7), `startMin`–`endMin` (phút trong ngày, giờ địa phương), giá / giờ, cờ cao điểm |
| `roundingMinutes`, `roundingMode` | Làm tròn tổng thời gian theo bội số phút: `up` / `nearest` / `down` |
| `minMinutes` | Thời gian tính tối thiểu mỗi phiên |
| `graceMinutes` | Chơi dưới số phút này không tính tiền giờ (mở nhầm sân); 0 = tắt |
| `pausePolicy`, `maxPauseMinutes` | `none` không cho tạm dừng · `free` tự do · `limited` tối đa N phút / phiên |
| `amountRound` | Làm tròn tiền giờ của phiên tới bội số (ví dụ 1.000đ) |

- **BR-T02** Khung giá trong cùng một ngày không được chồng lấn; `startMin < endMin`; khung qua nửa
  đêm khai báo thành hai dòng. Bảng giá sai bị từ chối khi lưu.
- Sửa bảng giá **không** ảnh hưởng đoạn chơi đang chạy: mỗi đoạn chụp (snapshot) bảng giá lúc bắt đầu
  vào `play_segments.plan_json`. Mọi lần sửa ghi nhật ký giá trị trước / sau.

## 3. Đặt sân (`bookings`, `booking_series`, `court_blocks`)
Lõi thuần: `packages/shared/src/booking.ts`; máy chủ: `apps/server/src/app/bookings.ts`. Mỗi lượt đặt
chụp bảng giá (`plan_json`) và chính sách (`policy_json`) lúc tạo — sửa bảng giá / chính sách không
ảnh hưởng lượt đã đặt. Mã lượt đặt `DS…`, lịch định kỳ `DK…`.

**Chính sách** (Cài đặt › Chính sách đặt sân): bước lịch (15 / 30 / 60 phút), giữ chỗ chưa cọc (phút),
cọc yêu cầu (% giá dự kiến, làm tròn lên 1.000đ), hủy miễn phí trước giờ chơi (giờ), hủy muộn hoàn (%),
không đến sau (phút), không đến hoàn (%), ân hạn vượt giờ (phút), đổi lịch trước giờ chơi (giờ), nhận sân
sớm tối đa (phút), đặt định kỳ tối đa (tuần).

Trạng thái: `hold` giữ chỗ → `confirmed` → `checked_in` đang chơi → `completed`; hoặc `cancelled`,
`no_show`. *Hết hạn giữ chỗ* là trạng thái **suy ra** (`hold` và `hold_until` ≤ bây giờ), không cần
tiến trình chạy nền.

- **BR-B01 Khung giờ.** Giờ bắt đầu theo bước lịch, thời lượng là bội số bước, ≥ tối thiểu của bảng
  giá, ≤ 24 giờ; không đặt khung đã qua.
- **BR-B02 Báo giá** bằng lõi tính giờ trên khung đặt: tự tách ngày thường / cao điểm / cuối tuần.
- **BR-B03 Chống trùng.** Kiểm tra giao nhau `[bắt đầu, kết thúc)` với lượt đặt đang chiếm sân (giữ chỗ
  còn hạn, đã xác nhận, đang chơi — lượt đang chơi chiếm tới `max(kết thúc, bây giờ)`) và khung khóa
  bảo trì, **trong cùng giao dịch ghi** (`BEGIN IMMEDIATE`) nên hai máy đặt cùng lúc chỉ một bên được;
  bên kia nhận `COURT_BOOKED` kèm mã lượt trùng. Khung nối tiếp nhau được. `clientKey` duy nhất: gửi
  lại trả lượt cũ.
- **BR-B04 Giữ chỗ & cọc.** Lượt mới là *giữ chỗ* tới `hold_until`; thu đủ cọc yêu cầu → tự *đã xác
  nhận*. Cọc yêu cầu 0đ → xác nhận luôn. Xác nhận không cọc (khách quen) cần `booking.override`.
- **BR-B05 Đổi giờ / đổi sân.** Chống trùng trừ chính nó, báo giá lại; sát giờ chơi hơn mốc chính
  sách cần `booking.override`. Ghi nhật ký giờ cũ / mới, lý do.
- **BR-B06 Gia hạn** theo bội số bước lịch, chỉ khi khung kế tiếp trên sân còn trống.
- **BR-B07 Hủy theo chính sách.** Khách hủy trước mốc miễn phí → hoàn toàn bộ cọc; sau mốc → hoàn %
  chính sách (làm tròn xuống 1.000đ), phần còn lại thành hóa đơn **phí hủy** (`invoices.kind = forfeit`,
  mã `PH…`). Sân hủy (mưa, sân hỏng) → hoàn toàn bộ. Hoàn cọc là bản ghi `payments` âm trong ca hiện
  tại; cần lý do.
- **BR-B08 Không đến.** Chỉ đánh dấu được sau giờ bắt đầu + N phút; hoàn % chính sách (thường 0).
- **BR-B09 Đặt định kỳ hàng tuần.** Chọn thứ, giờ, thời lượng, từ ngày – đến ngày (≤ số tuần tối đa).
  Xem trước từng buổi và buổi trùng; trùng thì chặn cả lịch, hoặc chọn *bỏ qua buổi trùng*. Các buổi là
  lượt đặt riêng (đã xác nhận, nguồn *định kỳ*), sửa / hủy từng buổi được. Ngưng lịch hủy các buổi từ
  một ngày trở đi.
- **BR-B10 Khách vãng lai.** Mở sân ngay: tạo lượt đặt nguồn *vãng lai* từ bây giờ theo thời lượng dự
  kiến (không theo bước lịch) để chặn đặt trùng; lượt đặt sắp tới chặn mở sân vãng lai trùng giờ. Tiền
  tính theo giờ chơi thực tế (BR-X05).
- **BR-B11 Khóa sân bảo trì** (`court.maintain`): khóa một sân trong khoảng giờ, có lý do. Trùng lượt
  đặt thì báo danh sách và phải xác nhận lại; khung bị khóa không đặt được.

## 3b. Nhận sân & tính tiền theo lượt đặt
- **BR-X01 Đến muộn** vẫn tính trọn khung đã đặt. Nhận sân sớm trong N phút được, phần trước giờ bắt đầu không tính tiền (BR-X01b); sớm hơn bị chặn (`TOO_EARLY`); quá
  giờ kết thúc thì không nhận được (`TOO_LATE`). Nhận sân mở phiên chơi, cọc của lượt đặt chuyển sang phiên.
- **BR-X02 Về sớm** vẫn tính trọn khung đã đặt; khoảng trống trong khung (tạm dừng, đổi sân) tính theo
  giá đoạn trước.
- **BR-X03 Vượt giờ.** Chơi quá giờ kết thúc dưới ân hạn → không tính thêm; quá ân hạn → tính thêm theo
  giờ thực tế. Hóa đơn ghi số phút đến muộn / về sớm / vượt giờ.
- **BR-X04 Đổi sân khi đang chơi:** sân mới phải trống tới hết giờ đặt; giờ đã chơi giữ giá sân cũ.
- **BR-X05** Không có lượt đặt hoặc lượt vãng lai → tính theo giờ chơi thực tế (lõi tính giờ).

## 4. Phiên tính giờ (lõi khuôn nhóm tính giờ)
Dữ liệu: `dining_sessions` (phiên, `timer_state` running / paused / stopped, `client_key`, `member_id`),
`play_segments` (sân, `started_at`, `ended_at`, `end_reason` pause / move / stop, `plan_json`),
`play_pauses` (`started_at`, `ended_at`, lý do), `time_adjustments` (đoạn, trường, cũ, mới, lý do, người).

- **BR-T01 Chống mở trùng sân.** Chỉ mở được sân trống. Cơ sở dữ liệu có chỉ mục duy nhất: mỗi sân tối
  đa một đoạn đang chạy, mỗi phiên tối đa một đoạn đang chạy — hai máy bấm cùng lúc thì một bên nhận lỗi
  `TABLE_BUSY` (hoặc `COURT_BOOKED` nếu trùng lượt đặt). Gửi lại cùng `clientKey` (mất mạng, bấm hai lần) trả lại phiên đã mở, không mở phiên mới.
- **BR-T03 Tách đoạn giá.** Tiền giờ tính bằng cách cắt mỗi đoạn chơi thành các **lát**: cắt tại mép
  khung giá, tại **nửa đêm địa phương** (qua ngày áp khung của ngày mới, theo thứ trong tuần) và tại lúc
  **đổi sân**. Mỗi lát một đơn giá. Hóa đơn gộp lát cùng sân + khung + đơn giá thành một dòng.
- **BR-T04 Làm tròn.** Làm tròn áp trên **tổng thời gian cả phiên** (không làm tròn từng lát, tránh cộng
  dồn tiền làm tròn), theo bảng giá của đoạn **cuối**. Phần chênh dồn vào lát cuối (giá lúc khách dừng
  chơi); bớt thì trừ ngược từ lát cuối. Tiền mỗi lát = giá giờ × thời gian / 1 giờ, làm tròn tới đồng;
  tổng làm tròn tới `amountRound`.
- **BR-T05 Tối thiểu và miễn phí.** Tổng < `graceMinutes` → 0đ. Ngược lại tổng < `minMinutes` → tính
  bằng `minMinutes`. Hóa đơn ghi rõ quy tắc đã áp.
- **BR-T06 Tạm dừng.** Đóng đoạn đang chạy (`end_reason = pause`), mở bản ghi tạm dừng. `none` → chặn
  (`PAUSE_NOT_ALLOWED`); `free` → không giới hạn; `limited` → mỗi phiên được tạm dừng tối đa
  `maxPauseMinutes`, phần vượt **tính tiền như đang chơi** (khi tiếp tục, đoạn mới bắt đầu từ
  `lúc tạm dừng + phần miễn phí còn lại`; trong lúc đang tạm dừng, phần vượt hiện như một đoạn ảo để tiền
  tạm tính đúng). Hết hạn mức thì không tạm dừng được nữa. Dừng giờ khi đang tạm dừng: tự tiếp tục rồi dừng.
- **BR-T07 Đổi sân.** Đóng đoạn ở sân cũ (`end_reason = move`), mở đoạn mới ở sân mới với bảng giá của
  sân mới; sân cũ trống lại. Giờ đã chơi ở sân cũ giữ giá cũ. Phải tiếp tục đồng hồ trước khi đổi.
  Làm tròn / tối thiểu vẫn tính trên **tổng** phiên.
- **BR-T08 Đồng hồ theo giờ máy chủ.** Mọi mốc do máy chủ ghi (`ctx.now()`), giao diện không gửi giờ.
  Sơ đồ sân và phiên trả `serverNow`; giao diện tính độ lệch đồng hồ máy khách và tự đếm giây từ mốc đã
  lưu, nên đồng hồ trên mọi máy như nhau dù máy khách sai giờ.
- **BR-T09 Khôi phục đồng hồ.** Không có bộ đếm trong bộ nhớ: thời gian chơi luôn = Σ(kết thúc hoặc
  bây giờ − bắt đầu) của các đoạn. Máy chủ khởi động lại / máy trạm mất mạng: đồng hồ tiếp tục đúng.
  Giao diện báo mất kết nối, thao tác gửi lại an toàn nhờ `clientKey`.
- **BR-T10 Chỉnh giờ.** Cần quyền `time.adjust` và lý do (≥ 3 ký tự). Chỉnh giờ bắt đầu / kết thúc của
  một đoạn; không vượt quá hiện tại, không chồng đoạn trước / sau, không chỉnh giờ kết thúc của đoạn
  đang chạy. Lưu `time_adjustments` (cũ, mới, người, lý do) và nhật ký thao tác.
- Dừng giờ (`stop`) là thao tác lặp lại an toàn (gọi hai lần không lỗi). *Chơi tiếp* mở đoạn mới.

## 5. Nước uống, thuê dụng cụ & quầy
- Món (`menu_items`): nhóm, giá, đơn vị, trạm, `kind` = `drink` / `food` / `rental` (thuê vợt, bóng, áo bib…) /
  `other`, `no_prep` (bia, nước chai, đồ cho thuê không cần pha chế), còn / hết.
- **BR-O01** Gọi đồ thêm một **đợt** (`order_rounds`) có `clientKey` chống gửi trùng; chỉ phần mới gửi
  xuống quầy. Giá chốt lúc gọi.
- **BR-O02** Mỗi dòng theo dõi số lượng theo trạng thái `qty` / `done_qty` / `served_qty` / `void_qty`.
  Giảm số lượng / hủy phần chưa làm cần `order.edit`; hủy phần đã làm cần `order.void` + lý do (hao hụt).
- **KDS-04/05/07** (giữ từ HOLO Eat) Quầy đánh dấu làm xong từng phần; nhân viên xác nhận đã mang ra.

## 6. Tiền
- **BR-M01** Bill = tiền giờ (BR-T03..T07) + tiền đồ − ưu đãi hội viên − giảm giá − cọc. Thanh toán khi
  đồng hồ còn chạy thì máy chủ tự dừng giờ và tính theo giờ máy chủ.
- **BR-M02 Cọc.** Thu cọc trong phiên (cần ca thu ngân, BR-C01), mỗi lần một bản ghi `payments` kind
  `deposit`. Khi thanh toán cọc được trừ vào bill; cọc lớn hơn tiền phải trả thì **hoàn phần thừa bằng
  tiền mặt** (bản ghi `refund`).
- **BR-M03 Giảm giá.** Giảm giá tay cần quyền `order.price` và **lý do**; lưu nhật ký.
- **BR-M04 Chia tiền nhóm.** Một hóa đơn nhiều dòng thanh toán, mỗi dòng có người trả, hình thức
  (tiền mặt / chuyển khoản / QR / thẻ), số tiền. Tổng phải ≥ số còn phải thu; tiền mặt thừa là tiền thối.
- **BR-M05 Hóa đơn bất biến.** Thanh toán chốt hóa đơn (`invoices`, ảnh chụp `bill_json`); về sau đổi
  bảng giá, giá món hay thời gian trôi không làm đổi hóa đơn.
- **BR-M06 Chống thu hai lần.** Thanh toán mang `clientKey`; gửi lại trả về hóa đơn cũ.
- **BR-M07 Hội viên.** Hội viên có % giảm tiền giờ và % giảm tiền đồ, áp tự động khi phiên có gắn hội
  viên; tìm theo tên / số điện thoại / mã thẻ.
- **BR-M08 Ghi nợ.** Còn thiếu khi thanh toán có thể ghi nợ: cần `payment.debt`, tên khách (không phải
  khách vãng lai) và lý do. Màn *Công nợ* liệt kê hóa đơn còn nợ; thu nợ là bản ghi `payments` kind
  `debt` trong ca hiện tại, không vượt số còn nợ, có `clientKey`.
- Sau thanh toán phiên đóng, lượt đặt *hoàn thành*, sân trống (BR-P06).

## 7. Ca thu ngân
- **BR-C01** Khi bật *Bắt buộc mở ca* (mặc định), chưa mở ca thì không thu cọc / thanh toán được
  (`NO_SHIFT`). Mỗi người tối đa một ca mở.
- **BR-C02 Đối soát cuối ca.** Tiền mặt phải có = tiền đầu ca + Σ tiền mặt của ca (cọc, thu, trừ tiền
  thối / hoàn). Đóng ca nhập tiền đếm được → chênh lệch; lưu ghi chú. Ca ghi số hóa đơn, tiền theo hình
  thức. `shift.all` xem và đóng ca của người khác.

## 8. Kiểm soát chung
- **BR-K01 Nhật ký thao tác.** Ai, lúc nào, thao tác, đối tượng, giá trị cũ / mới, lý do — cho sửa bảng
  giá, chỉnh giờ, hủy món, giảm giá, điều chỉnh hóa đơn, đóng ca, đổi sân… Màn *Nhật ký* lọc theo từ
  khóa, thời gian.
- **BR-K02 Phân quyền** theo vai trò (mục 10); giao diện ẩn theo quyền, máy chủ luôn kiểm lại.
- **BR-K03 Chứng từ điều chỉnh.** Hóa đơn đã chốt không sửa / xóa. Muốn hoàn hay thu thêm thì lập chứng
  từ điều chỉnh (`invoices.kind = adjust`, mã `DC…`, `ref_invoice_id`) — cần quyền `invoice.adjust`, lý
  do, không hoàn quá tổng hóa đơn; tạo bản ghi `payments` âm / dương trong ca hiện tại.
- **BR-K04 Chống gửi trùng.** Mọi thao tác tạo dữ liệu (mở sân, gọi đồ, cọc, thanh toán, điều chỉnh)
  mang `clientKey` giữ nguyên tới khi thành công (`useStableKey`); máy chủ có ràng buộc duy nhất.
- Tìm kiếm & lọc hóa đơn theo ngày / mã / sân / hội viên; xuất Excel báo cáo; sao lưu tự động hằng
  ngày + sao lưu ngay.

## 9. Báo cáo
- **BR-R01 Công suất sân** = giờ chơi / (số giờ mở cửa × số sân) trong kỳ, theo từng sân và tổng.
  Giờ mở / đóng cửa ở cài đặt (đóng < mở nghĩa là qua đêm).
- **BR-R02 Giờ chơi** theo khung giờ trong ngày và theo loại sân.
- **BR-R03 Doanh thu** tách tiền giờ / tiền đồ / giảm giá / điều chỉnh, theo ngày; nước & dụng cụ bán chạy.
- **BR-R04 Ca thu ngân** trong kỳ; xuất Excel nhiều trang tính.
- **BR-R05 Nhãn đúng ngành** trên màn Báo cáo và file Excel (`REPORT_LABELS` ở `packages/shared/src/sport.ts`):
  "Nước & hàng bán" (không gồm thuê dụng cụ), "Nước & dụng cụ" (gồm thuê), "Sân", "Loại sân" — không dùng
  chữ của khuôn quán ("đồ ăn uống", "bàn", "món").

## 10. Phân quyền
| Quyền | Chủ sân | Quản lý | Lễ tân thu ngân | Nhân viên sân | Quầy nước |
|---|---|---|---|---|---|
| Xem lịch sân (`booking.view`) | ✓ | ✓ | ✓ | ✓ | |
| Đặt sân, thu cọc giữ chỗ (`booking.create`) | ✓ | ✓ | ✓ | | |
| Đổi giờ / đổi sân / gia hạn (`booking.edit`) | ✓ | ✓ | ✓ | | |
| Hủy, không đến (`booking.cancel`) | ✓ | ✓ | ✓ | | |
| Xác nhận không cọc, đổi giờ sát giờ (`booking.override`) | ✓ | ✓ | | | |
| Khóa sân bảo trì (`court.maintain`) | ✓ | ✓ | | | |
| Sân đang chơi, nhận sân, vãng lai (`table.*`) | ✓ | ✓ | ✓ | ✓ | |
| Tạm dừng (`time.pause`) | ✓ | ✓ | ✓ | ✓ | |
| Chỉnh giờ (`time.adjust`) | ✓ | ✓ | | | |
| Gọi nước, thuê dụng cụ (`order.create/edit`) | ✓ | ✓ | ✓ | ✓ | |
| Hủy món đã làm (`order.void`) | ✓ | ✓ | | | |
| Giảm giá (`order.price`) | ✓ | ✓ | ✓ | | |
| Màn quầy (`bar.*`) | ✓ | ✓ | | | ✓ |
| Xác nhận mang ra (`serve.confirm`) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Thu cọc, thanh toán (`payment.process`) | ✓ | ✓ | ✓ | | |
| Ghi nợ (`payment.debt`) | ✓ | ✓ | | | |
| Điều chỉnh hóa đơn (`invoice.adjust`) | ✓ | ✓ | | | |
| Ca của mình / mọi ca (`shift.own/all`) | ✓/✓ | ✓/✓ | ✓/ | | |
| Hội viên (`member.manage`) | ✓ | ✓ | ✓ | | |
| Báo cáo, nhật ký (`report.view`, `audit.view`) | ✓ | ✓ | | | |
| Nước & dụng cụ, sân & bảng giá (`menu/venue.manage`) | ✓ | ✓ | | | |
| Sao lưu, cài đặt, tài khoản | ✓ | | | | |

## 11. Dữ liệu (migration `apps/server/src/db/migrations.ts`)
`0001_init` (tài khoản, phiên đăng nhập, cài đặt, nhật ký) · `0002_venue` (areas, rate_plans,
table_types, dining_tables) · `0003_menu` (menu_categories, menu_items.kind, members) · `0004_sessions`
(dining_sessions, session_tables, play_segments, play_pauses, time_adjustments, order_rounds,
order_items, kitchen_item_events) · `0005_money` (shifts, invoices, payments; cột `booking_id`, công nợ, `kind` forfeit / debt) ·
`0006_bookings` (booking_series, bookings, court_blocks). Migration đã phát hành
chỉ thêm mới, không sửa.

## 12. API đặt sân (`apps/server/src/http/routes.ts`)
`GET/PUT /policy` · `GET /calendar?day` · `GET /bookings/quote` · `GET /bookings`, `/bookings/export` ·
`POST /bookings` · `POST /bookings/:id/{deposit,confirm,reschedule,extend,move,cancel,no-show,checkin}` ·
`GET/POST /series`, `POST /series/preview`, `POST /series/:id/cancel` · `POST /blocks`, `DELETE /blocks/:id` ·
`GET /debts`, `POST /debts/:id/collect` · `POST /sessions` (khách vãng lai).
