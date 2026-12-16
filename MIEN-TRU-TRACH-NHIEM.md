# Miễn trừ trách nhiệm — HOLO Sport

Văn bản này áp dụng cho **mọi người** tải về, cài đặt, sử dụng, sao chép, sửa đổi hoặc phân phối lại HOLO Sport (phần mềm quản lý sân thể thao cho thuê theo giờ: sân bóng đá, cầu lông, pickleball, tennis, sau đây gọi là "Phần mềm"). Cài đặt hoặc sử dụng Phần mềm nghĩa là bạn đồng ý với các điều dưới đây. Nếu không đồng ý, xin đừng cài đặt và sử dụng.

Phần mềm phát hành theo giấy phép GNU GPL phiên bản 3 hoặc mới hơn (file `LICENSE`). Văn bản này nhắc lại, làm rõ Điều 15 và 16 của giấy phép đó, và là điều khoản bổ sung theo Điều 7 (xem `DIEU-KHOAN-BO-SUNG.md`). Không có gì ở đây giới hạn các quyền mà GPL-3 trao cho bạn.

## 1. Cung cấp nguyên trạng, không bảo hành

Phần mềm được cung cấp **"nguyên trạng" (as is)**, không có bất kỳ bảo hành nào, dù rõ ràng hay ngụ ý, bao gồm nhưng không giới hạn: bảo đảm không có lỗi, chạy liên tục, phù hợp với một mục đích cụ thể, số liệu chính xác, an toàn tuyệt đối trước tấn công. Toàn bộ rủi ro về chất lượng và hiệu năng của Phần mềm thuộc về người sử dụng.

## 2. Giới hạn trách nhiệm

Trong phạm vi tối đa pháp luật cho phép, tác giả và những người đóng góp **không chịu trách nhiệm** về bất kỳ thiệt hại trực tiếp, gián tiếp, ngẫu nhiên hay hệ quả nào phát sinh từ việc sử dụng hoặc không thể sử dụng Phần mềm, bao gồm: mất hoặc hỏng dữ liệu; sai lệch số liệu tiền, hàng, lương, thuế; mất doanh thu, lợi nhuận; gián đoạn kinh doanh; lộ lọt dữ liệu; bị truy cập trái phép; tranh chấp với khách hàng, nhân viên hay cơ quan nhà nước — kể cả khi đã được báo trước về khả năng xảy ra thiệt hại đó.

## 3. Bản sửa đổi và bản do bên khác phân phối

- Tác giả chỉ phát hành Phần mềm tại kho mã chính thức: https://github.com/sondv18/holo_sport (và các bản cài đặt đính kèm trong mục Releases của kho mã đó).
- Bất kỳ ai cũng có quyền sửa đổi và phân phối lại Phần mềm theo GPL-3. Khi đó, **người sửa đổi, đóng gói lại hoặc phân phối hoàn toàn chịu trách nhiệm** về bản của mình và với người nhận bản đó.
- Tác giả **không chịu trách nhiệm** về bất kỳ bản nào đã bị sửa đổi, biên dịch lại, đóng gói lại hoặc tải từ nguồn khác ngoài kho mã chính thức, bao gồm: lỗ hổng bảo mật, mã độc, cửa hậu, việc gỡ bỏ hay làm yếu cơ chế bảo mật (mã hóa mật khẩu, khóa bí mật riêng từng máy, chống dò mật khẩu, chống giả mạo yêu cầu…), thu thập dữ liệu trái phép, hay mọi thiệt hại do các thay đổi đó gây ra.
- Bản sửa đổi không được mang tên, thương hiệu của Phần mềm và phải ghi rõ là bản sửa đổi (`DIEU-KHOAN-BO-SUNG.md`). Nếu bạn nhận được một bản mang tên HOLO Sport từ nguồn không chính thức, hãy coi đó là bản không do tác giả phát hành.

## 4. Trách nhiệm của người sử dụng

Người cài đặt và vận hành Phần mềm (chủ sân, quản trị máy chủ) tự chịu trách nhiệm:

- Đặt mật khẩu mạnh, không dùng chung tài khoản, phân quyền đúng người, khóa tài khoản của người đã nghỉ việc.
- Giữ kín các thông tin bí mật: file `secret.key` hoặc biến `SP_SECRET`, mã khởi tạo `SP_SETUP_TOKEN`. Không đưa các thông tin này lên kho mã, mạng xã hội hay gửi cho người khác.
- Bảo vệ máy tính hoặc máy chủ chạy Phần mềm: cập nhật hệ điều hành, phần mềm diệt virus, tường lửa, dùng HTTPS khi mở ra Internet, không cài phần mềm không rõ nguồn gốc.
- **Sao lưu dữ liệu định kỳ**, cất bản sao lưu ở nơi khác máy đang chạy, và thử khôi phục để chắc bản sao lưu dùng được.
- Cập nhật lên bản phát hành mới nhất để nhận các bản sửa lỗi, kể cả lỗi bảo mật.
- Kiểm tra lại số liệu trước khi dùng cho kế toán, thuế, trả lương hay giao dịch với khách hàng.
- Tuân thủ pháp luật về bảo vệ dữ liệu cá nhân đối với dữ liệu của khách hàng, nhân viên lưu trong Phần mềm. Dữ liệu nằm trên máy hoặc máy chủ của bạn; tác giả không thu thập, không lưu giữ và không truy cập được dữ liệu đó.

## 5. Lưu ý riêng của HOLO Sport

- Phiếu thanh toán, phiếu phí hủy in từ Phần mềm là chứng từ nội bộ, **không phải hóa đơn điện tử** theo quy định về thuế. Báo cáo doanh thu, công nợ, đối soát ca là số liệu tham khảo; chủ sân phải đối chiếu trước khi kê khai thuế hay đòi nợ.
- **Chính sách đặt sân** (tỷ lệ cọc, thời hạn hủy miễn phí, mức hoàn cọc khi hủy muộn hoặc không đến, ân hạn vượt giờ) do chủ sân tự đặt. Chủ sân chịu trách nhiệm thông báo rõ chính sách cho khách và giải quyết tranh chấp về cọc, hoàn cọc, phí hủy, lịch đặt; Phần mềm chỉ tính theo chính sách đã cài.
- Chống trùng lịch chỉ có tác dụng với lượt đặt được nhập vào Phần mềm. Lượt hẹn ghi ngoài Phần mềm (sổ tay, tin nhắn) hoặc giờ máy chủ bị sai có thể dẫn tới trùng sân; hãy giữ đồng hồ máy chủ đúng giờ.
- Tên, số điện thoại của khách đặt sân, khách nợ là dữ liệu cá nhân: chỉ thu thập khi cần, chỉ cấp quyền xem cho người cần dùng, và xóa khi không còn cần.

## 6. Dịch vụ của bên thứ ba

Phần mềm có thể kết nối hoặc tạo dữ liệu cho dịch vụ của bên thứ ba (mã VietQR và ngân hàng, máy in nhiệt, dịch vụ lưu trữ đám mây nơi bạn chép bản sao lưu). Tác giả không kiểm soát và không chịu trách nhiệm về các dịch vụ đó, chi phí, điều khoản, sự cố hay dữ liệu của chúng.

## 7. Không phải tư vấn chuyên môn

Phần mềm và tài liệu đi kèm không phải là tư vấn pháp lý, thuế, kế toán hay an ninh mạng. Khi cần, hãy hỏi người có chuyên môn.

## 8. Hiệu lực từng phần

Nếu một phần của văn bản này không có hiệu lực theo pháp luật nơi bạn sử dụng, các phần còn lại vẫn có hiệu lực; phần không có hiệu lực được hiểu theo nghĩa gần nhất với ý định ban đầu mà pháp luật cho phép.

---

## English summary

HOLO Sport is free software licensed under the GNU GPL v3 or later. It is provided **"as is", without warranty of any kind**. To the maximum extent permitted by law, the authors and contributors are not liable for any damages arising from its use, including data loss, incorrect figures, business interruption, data breaches or unauthorized access. The authors are responsible only for releases published at https://github.com/sondv18/holo_sport. **Anyone who modifies, repackages or redistributes the software is solely responsible for their version**, including any security vulnerabilities, malware or weakened security they introduce. Booking policies (deposits, cancellation and no-show refunds) are set by the venue owner, who is responsible for communicating them and settling disputes. Operators are responsible for strong passwords, keeping secrets private, securing their machines, regular backups, updates and checking figures before relying on them. See `DIEU-KHOAN-BO-SUNG.md` for the additional terms under GPLv3 section 7.
