# 03 · Kế hoạch xây dựng — HOLO Sport

Nguyên tắc:
- **Dựng từ khuôn tính giờ HOLO Bida** (`D:/ai_code/holo_bida`): giữ đăng nhập, phân quyền, i18n, giao
  diện sáng / tối, launcher Windows, bộ cài, Docker, CI, sao lưu và **lõi tính giờ** `timing.ts`; thêm
  **lõi đặt sân chống trùng** (tham khảo lõi đặt phòng của HOLO Hotel).
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.**
- Quy tắc nghiệp vụ theo mã trong `02-dac-ta.md`; test đặt tên theo mã (ví dụ `BR-B03 chống trùng khoảng giờ: …`).
- Giấy phép & miễn trừ bắt buộc theo khuôn (mục 9 `KHUON-DU-AN.md`): `MIEN-TRU-TRACH-NHIEM.md`,
  `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý ở màn Thiết lập lần đầu.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Sport |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `SportHoloAI` |
| Repo | GitHub `sondv18/holo_sport` (chưa tạo) — thư mục máy `D:/ai_code/holo_sport` |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\SportHoloAI\data` |
| Tiền tố biến môi trường | `SP_` (`SP_DATA_DIR`, `SP_WEB_DIR`, `SP_PORT`, `SP_MODE`, `SP_ALLOW_LAN`, `SP_PUBLIC_HOSTS`) |
| Khóa localStorage | `sp.` |
| Gói | `@sport/shared`, `@sport/web`, `@sport/server` |
| Cổng mặc định | 48060 |
| Ảnh Docker | `ghcr.io/sondv18/holo_sport` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry) — máy đã cài sẽ mất dữ
> liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung ✅
- Sao chép HOLO Bida (bỏ node_modules, release, .git, .devdata) → đổi tên theo bảng trên, phiên bản 0.1.0,
  cookie phiên `spsid`, biểu tượng sân, quét chữ của ngành cũ.
- Vai trò Chủ sân / Quản lý / Lễ tân thu ngân / Nhân viên sân / Quầy nước, thêm quyền đặt sân (mục 10
  `02-dac-ta.md`).
- Migration `0006_bookings`; các migration trước sửa tại chỗ vì chưa phát hành.

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được.

## Giai đoạn 1 — Lịch đặt sân + tính tiền theo lượt đặt → bản 0.1 ✅

| STT | Màn hình | Ghi chú |
|---|---|---|
| 1 | Lịch sân | lưới sân × khung giờ theo ngày, vạch giờ hiện tại, đặt sân, khóa bảo trì, đặt định kỳ (BR-B01..B11) |
| 2 | Lượt đặt sân | thu cọc, xác nhận, nhận sân, đổi giờ, đổi sân, gia hạn, hủy, không đến (BR-B04..B08, X01) |
| 3 | Đặt sân | danh sách tìm / lọc, xuất Excel; tab Khách định kỳ (BR-B09) |
| 4 | Sân đang chơi | đồng hồ, mở sân vãng lai (BR-B10, T01, T08) |
| 5 | Phiên chơi | gọi nước / thuê dụng cụ, tạm dừng, đổi sân, chỉnh giờ, gia hạn (BR-T03..T10, X04) |
| 6 | Thanh toán | trọn khung đặt, vượt giờ, trừ cọc, hội viên, giảm giá, chia tiền, ghi nợ (BR-X01..X05, M01..M08) |
| 7 | Công nợ | khoản còn nợ, thu nợ (BR-M08) |
| 8 | Quầy nước / Ra đồ | giữ từ khuôn |
| 9 | Nước & dụng cụ | nước uống, đồ cho thuê (vợt, bóng, áo bib), dịch vụ (trọng tài, phụ thu đèn) |
| 10 | Sân & bảng giá | cụm sân, loại sân, sân, bảng giá ngày thường / cao điểm / cuối tuần, tối thiểu (BR-T02) |
| 11 | Hội viên, Ca thu ngân, Hóa đơn, Báo cáo, Nhật ký | giữ từ khuôn (BR-C, K, R); hóa đơn thêm loại phí hủy |
| 12 | Cài đặt | thông tin cơ sở, giờ mở cửa, **chính sách đặt sân**, sao lưu, dữ liệu mẫu |

**Xong khi:** typecheck, lint, test, build qua; chạy thử trên cổng 48060 với dữ liệu mẫu.

## Giai đoạn 2
Báo cáo riêng về đặt sân (tỷ lệ hủy / không đến, khách định kỳ, doanh thu theo nguồn) và lượt đặt hôm
nay trên Tổng quan; khách tự đặt sân trực tuyến (trang công khai, thanh toán cọc QR); nhắn tin / Zalo nhắc
lịch; gói giờ trả trước; danh sách chờ khi sân kín; in hóa đơn khổ 58 / 80 mm; kho nước uống & giá vốn.

## Giai đoạn 3
Nhiều chi nhánh; điều khiển đèn sân qua relay / IoT; giải đấu, xếp lịch thi đấu.

## Đổi tên khi sao chép tiếp

Bản sao **phải đổi tên cookie phiên** `SESSION_COOKIE` ở `apps/server/src/http/app.ts` (HOLO Sport dùng
`spsid`; ví dụ Karaoke `krsid`): cookie không phân biệt cổng, hai phần mềm chạy cùng `127.0.0.1` mà trùng
tên cookie sẽ đăng xuất lẫn nhau. Đổi cùng lúc với tên kỹ thuật, tiền tố biến môi trường, khóa
localStorage và cổng.
