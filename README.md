# HOLO Sport

Phần mềm quản lý **sân thể thao cho thuê theo giờ** (bóng đá, cầu lông, pickleball, tennis): lịch sân dạng lưới sân × khung giờ, đặt sân lẻ và **khách định kỳ hàng tuần**, giữ chỗ có hạn, cọc, chống trùng giờ trong giao dịch, đổi giờ / đổi sân / gia hạn, hủy và không đến theo chính sách hoàn cọc, khóa sân bảo trì (mưa, sân hỏng), tính trọn khung đã đặt và tính thêm khi vượt giờ, nước uống & thuê vợt bóng, ghi nợ & thu nợ, ca thu ngân, báo cáo công suất sân. Chạy trên máy Windows không cần mạng (điện thoại, máy tính bảng ở sân vào qua Wi-Fi) hoặc trên VPS gắn tên miền.

Giấy phép: GPL-3.0-or-later. Dựng từ khuôn tính giờ HOLO Bida.

## Cách cơ sở dùng

```
Đặt sân (giữ chỗ) → thu cọc (xác nhận) → khách đến: nhận sân → gọi nước / thuê vợt / gia hạn → thanh toán (trừ cọc, chia người trả, ghi nợ)
Khách vãng lai: Sân đang chơi → mở sân ngay → thanh toán theo giờ thực tế
```

Lõi đặt sân: [packages/shared/src/booking.ts](packages/shared/src/booking.ts); lõi tính giờ: [packages/shared/src/timing.ts](packages/shared/src/timing.ts). Đặc tả: [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1: lịch sân, đặt sân lẻ / định kỳ, cọc & hoàn cọc, khóa bảo trì, khách vãng lai, phiên chơi, nước & dụng cụ thuê, màn quầy, thanh toán, công nợ, hóa đơn + chứng từ điều chỉnh, ca thu ngân & đối soát, báo cáo + Excel, nhật ký thao tác, sao lưu, dữ liệu mẫu; vai trò Chủ sân / Quản lý / Lễ tân thu ngân / Nhân viên sân / Quầy nước; giao diện sáng/tối, tiếng Việt/English; bản Windows và VPS. Đặt sân trực tuyến cho khách, nhắc lịch, báo cáo riêng về đặt sân: giai đoạn 2.

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48060 (tsx watch) + giao diện Vite :5180
pnpm typecheck && pnpm lint && pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
SP_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ sân.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_sport/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `SP_DATA_DIR` | Thư mục dữ liệu (`sport.db`, `secret.key`, log) | `%LOCALAPPDATA%\SportHoloAI\data` hoặc `~/.local/share/SportHoloAI/data` |
| `SP_PORT` | Cổng | 48060 (chế độ máy tự tìm cổng trống) |
| `SP_WEB_DIR` | Thư mục giao diện đã build | — |
| `SP_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `SP_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `SP_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `SP_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `SP_HOST`, `SP_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `SP_SECURE_COOKIE`, `SP_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `SP_BACKUP_DIR`, `SP_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, bản dịch
tests           Test API bằng vitest
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Sport được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
