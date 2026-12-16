# Bảo mật — HOLO Sport

## Báo lỗ hổng bảo mật

Nếu phát hiện lỗ hổng (vượt quyền, lộ dữ liệu, đăng nhập không cần mật khẩu, truy cập API từ trang web khác…), xin **đừng mở issue công khai**. Hãy báo riêng qua tính năng "Report a vulnerability" (GitHub Security Advisories) của kho mã:

https://github.com/sondv18/holo_sport/security/advisories/new

Xin mô tả cách tái hiện, phiên bản đang dùng và mức ảnh hưởng. Nhóm phát triển sẽ phản hồi trong khả năng của mình và ghi công người báo khi phát hành bản sửa (nếu bạn muốn). Chỉ bản phát hành mới nhất được sửa lỗi bảo mật.

## Cơ chế bảo mật có sẵn

Nguyên tắc: **mã nguồn mở công khai, nên an toàn không được dựa vào việc giấu mã**. Không có mật khẩu, khóa bí mật hay tài khoản mặc định nào nằm trong mã nguồn. Mỗi máy cài đặt tự sinh bí mật riêng, nên lộ dữ liệu của một nơi không mở được nơi khác.

- Mật khẩu được băm bằng scrypt với muối ngẫu nhiên riêng cho từng tài khoản; không ai, kể cả tác giả, đọc ngược ra được mật khẩu.
- Không có tài khoản mặc định: người cài đặt tự tạo tài khoản chủ ở lần chạy đầu. Khi chạy trên máy chủ, việc tạo tài khoản chủ cần mã khởi tạo sinh ngẫu nhiên, chỉ in ra trên máy chủ.
- Phiên đăng nhập dùng cookie `HttpOnly`, `SameSite`, chỉ gửi qua HTTPS khi chạy trên máy chủ; mỗi phiên có mã chống giả mạo yêu cầu (CSRF).
- Đăng nhập sai nhiều lần thì bị tạm khóa, chống dò mật khẩu.
- Phân quyền theo vai trò được kiểm tra ở máy chủ cho từng thao tác, không chỉ ẩn nút trên giao diện.
- Kiểm tra Host và Origin của yêu cầu; tiêu đề Content-Security-Policy, X-Frame-Options chống chèn mã và nhúng trang.
- Bản chạy trên máy tính chỉ mở cho máy khác trong mạng nội bộ khi người dùng bật; bản máy chủ chỉ nhận tên miền đã khai báo (`SP_PUBLIC_HOSTS`).
- Mỗi cơ sở sân chạy trên máy hoặc máy chủ riêng; không có máy chủ trung tâm giữ dữ liệu của mọi người dùng. Bản 0.1 không có trang đặt sân công khai cho khách: mọi thao tác đặt sân đều cần đăng nhập nhân viên.
- Các thao tác có rủi ro tiền bạc cần quyền riêng và lý do: xác nhận không cọc, đổi giờ sát giờ chơi (`booking.override`), ghi nợ (`payment.debt`), giảm giá, hủy lượt đặt / hoàn cọc, điều chỉnh hóa đơn; tất cả ghi nhật ký ai / lúc nào / lý do.
- Chống trùng lịch và chống gửi trùng (`clientKey`) được kiểm ở máy chủ trong cùng giao dịch ghi, không dựa vào giao diện.
- Nhật ký thao tác ghi lại các thay đổi quan trọng.
- Thông tin nhạy cảm được mã hóa AES-256-GCM. Khóa chính nằm trong file `secret.key` (tự sinh ngẫu nhiên khi chạy lần đầu, riêng cho từng máy) hoặc biến môi trường `SP_SECRET`, **không nằm trong mã nguồn**.

## Khuyến nghị cho người dùng

- Dùng mật khẩu dài, không dùng lại mật khẩu của dịch vụ khác; mỗi người một tài khoản, đúng vai trò.
- Giữ kín: file `secret.key` hoặc biến `SP_SECRET`, mã khởi tạo `SP_SETUP_TOKEN`.
- Khi chạy trên VPS: dùng HTTPS (bộ cài đã kèm Caddy), đặt `SP_SECRET`, cập nhật hệ điều hành, chỉ mở cổng 80/443.
- Tên và số điện thoại khách đặt sân là dữ liệu cá nhân: chỉ cấp quyền xem lịch / công nợ cho người cần, không xuất Excel ra máy lạ.
- Sao lưu định kỳ, cất bản sao lưu ở nơi khác; đặt mật khẩu cho bản sao lưu khi chép lên đám mây.
- Khóa máy tính khi rời quầy lễ tân; cập nhật lên bản mới nhất.
- Chỉ tải Phần mềm từ https://github.com/sondv18/holo_sport.

## Dành cho người sửa đổi và phân phối lại

Bạn có quyền sửa đổi theo GPL-3, nhưng **bạn chịu trách nhiệm hoàn toàn** về bảo mật của bản mình phát hành (`MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`). Tối thiểu:

- Không đưa mật khẩu, khóa API, `secret.key`, cơ sở dữ liệu hay bản sao lưu thật vào kho mã.
- Không nhúng khóa bí mật dùng chung cho mọi bản cài; không tạo tài khoản hay mật khẩu mặc định.
- Không gỡ bỏ hay làm yếu các cơ chế ở trên (băm mật khẩu, CSRF, chống dò mật khẩu, kiểm tra quyền ở máy chủ, kiểm tra Host/Origin).
- Nếu thêm tính năng tự cập nhật, bản cập nhật phải được ký số và kiểm tra chữ ký trước khi cài.
- Đổi tên sản phẩm và ghi rõ là bản sửa đổi.

---

**English:** Report vulnerabilities privately via https://github.com/sondv18/holo_sport/security/advisories/new — please do not open public issues. No passwords, keys or default accounts ship in the source; each installation generates its own secrets. Forks are solely responsible for the security of their versions.
