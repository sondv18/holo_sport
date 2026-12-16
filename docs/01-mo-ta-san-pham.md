# 01 · Mô tả sản phẩm — HOLO Sport

**HOLO Sport** là phần mềm quản lý sân thể thao cho thuê theo giờ: sân bóng đá (5, 7 người), cầu lông,
pickleball, tennis. Một cơ sở có nhiều **cụm sân**, mỗi cụm nhiều **sân**; mỗi **loại sân** có **bảng giá
giờ** riêng (ngày thường / cao điểm / cuối tuần, thời lượng tối thiểu, làm tròn).

Chạy trên một máy tính tại cơ sở (Windows, bộ cài một tệp) hoặc VPS (Docker); lễ tân, nhân viên sân,
quầy nước dùng chung qua trình duyệt trên máy tính, điện thoại, máy tính bảng.

## Ai dùng
| Vai trò | Việc chính |
|---|---|
| Chủ sân | bảng giá, chính sách đặt sân, tài khoản, báo cáo, sao lưu |
| Quản lý | duyệt ngoại lệ (xác nhận không cọc, đổi giờ sát giờ, ghi nợ), khóa sân bảo trì, điều chỉnh hóa đơn |
| Lễ tân thu ngân | nhận đặt sân qua điện thoại, thu cọc, nhận sân, thanh toán, ca thu ngân |
| Nhân viên sân | xem lịch, mở sân cho khách vãng lai, gọi nước / thuê vợt bóng |
| Quầy nước | màn quầy, đánh dấu ra đồ |

## Luồng chính
1. **Đặt sân** trên lưới *Lịch sân* (sân × khung giờ): chọn ô trống → nhập khách, thời lượng → báo giá
   theo bảng giá → thu cọc (theo % chính sách). Chưa cọc thì là *giữ chỗ* có hạn, hết hạn tự nhả sân.
2. **Khách định kỳ**: đặt cố định hàng tuần (ví dụ thứ Tư 19:00, 90 phút, 8 tuần): xem trước các buổi
   trùng, chặn cả lịch hoặc bỏ qua buổi trùng; ngưng lịch từ một ngày.
3. **Nhận sân** khi khách đến → mở phiên chơi, đồng hồ chạy theo giờ máy chủ; gọi nước, thuê vợt / bóng /
   áo bib; gia hạn nếu khung sau còn trống; đổi sân nếu sân hỏng.
4. **Thanh toán**: tính trọn khung đã đặt (đến muộn / về sớm vẫn tính), chơi vượt giờ quá ân hạn tính
   theo giờ thực tế; trừ cọc; hội viên, giảm giá có lý do, chia tiền nhóm, **ghi nợ** cho khách quen.
5. **Hủy / không đến**: hoàn cọc theo chính sách (hủy sớm hoàn hết, hủy muộn hoàn một phần, sân hủy do
   mưa / sân hỏng hoàn hết); phần giữ lại thành hóa đơn *phí hủy*.
6. **Khách vãng lai**: mở sân ngay từ *Sân đang chơi*, giữ sân theo thời lượng dự kiến để không trùng
   lịch đặt sau; tính theo giờ thực tế.
7. **Bảo trì**: khóa một sân trong một khoảng giờ; trùng lượt đặt thì báo danh sách cần xử lý.
8. Cuối ca: đối soát tiền mặt. Báo cáo công suất sân, doanh thu, ca; xuất Excel.

## Khác biệt so với khuôn tính giờ (HOLO Bida)
| Nghiệp vụ | Bida | Sân thể thao |
|---|---|---|
| Nguồn khách | vãng lai là chính | **đặt trước** là chính, khách định kỳ hàng tuần |
| Tiền giờ | theo giờ chơi thực tế | theo **khung đã đặt**, vượt giờ tính thêm |
| Cọc | tùy | theo chính sách, hoàn / mất cọc khi hủy / không đến |
| Sau khi chơi | bàn chờ dọn | sân trống ngay |
| Sự cố | — | mưa, sân hỏng, bảo trì → khóa sân, hoàn cọc |

Lõi tính giờ (`packages/shared/src/timing.ts`) giữ nguyên từ khuôn; lõi đặt sân là hàm thuần ở
`packages/shared/src/booking.ts`, máy chủ `apps/server/src/app/bookings.ts`.

## Bản 0.1 gồm
Lịch sân (lưới sân × khung giờ), đặt sân lẻ + định kỳ, giữ chỗ có hạn, cọc, đổi giờ / đổi sân / gia
hạn, hủy theo chính sách, không đến, khóa sân bảo trì, khách vãng lai, phiên chơi (tạm dừng, đổi sân,
chỉnh giờ), nước uống & thuê dụng cụ, quầy nước, thanh toán (trừ cọc, hội viên, giảm giá, chia tiền,
ghi nợ), công nợ & thu nợ, hóa đơn & chứng từ điều chỉnh, ca thu ngân, báo cáo, nhật ký, phân quyền,
xuất Excel, sao lưu, giao diện Việt / Anh, sáng / tối.

Chưa có (giai đoạn 2): đặt sân trực tuyến cho khách, nhắn tin nhắc lịch, báo cáo riêng về đặt sân /
khách định kỳ, gói giờ trả trước, giải đấu, in hóa đơn khổ nhỏ.
