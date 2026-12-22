// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Sport. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Quyền (perms) lấy theo menu ở components/Layout.tsx và ROLE_PERMISSIONS ở packages/shared/src/roles.ts.
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

/** Chào mừng cho chủ sân / quản lý: mở ở Tổng quan (có checklist). */
const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Sport',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, ngôn ngữ và danh sách việc cần làm.',
  routes: ['/dashboard'],
  perms: ['report.view'],
  steps: [
    {
      route: '/dashboard',
      title: 'Chào mừng đến HOLO Sport',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn chính của cơ sở, theo đúng thứ tự làm việc: cài đặt, sân và giá giờ, nước và dụng cụ, lịch sân và đặt sân, nhận sân tính giờ, thanh toán, báo cáo. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Lịch sân, đặt sân, sân đang chơi, quầy nước, ca thu ngân, báo cáo... Mỗi nhân viên chỉ thấy các màn mà vai trò của mình được dùng.',
      side: 'right',
    },
    {
      target: 'lang-switch',
      optional: true,
      title: 'Tiếng Việt / English',
      body: 'Đổi ngôn ngữ giao diện ngay tại đây. Lưu riêng trên từng máy.',
      side: 'top',
    },
    {
      target: 'onb-checklist',
      route: '/dashboard',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu của cơ sở). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

/** Chào mừng cho nhân viên: không có Tổng quan, mở ngay ở màn làm việc của vai trò. */
function staffWelcome(id: string, roles: string[], route: string): TourDef {
  return {
    id,
    title: 'Bắt đầu làm việc',
    screen: 'Bắt đầu',
    summary: 'Làm quen menu và nút trợ giúp.',
    roles,
    routes: [route],
    steps: [
      {
        route,
        title: 'Chào mừng đến HOLO Sport',
        body: 'Hướng dẫn ngắn đi qua các màn bạn dùng hằng ngày. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại bất cứ lúc nào ở mục Hướng dẫn.',
      },
      {
        target: ['nav-main', 'nav-mobile-menu'],
        title: 'Menu của bạn',
        body: 'Chỉ có các màn vai trò của bạn được dùng. Quản lý duyệt các thao tác như hủy món đã làm, chỉnh giờ.',
        side: 'right',
      },
      {
        target: 'onb-help',
        title: 'Cần trợ giúp?',
        body: 'Nút ❓ ở góc màn hình mở hướng dẫn của màn đang xem.',
        side: 'left',
      },
    ],
  };
}
/** Lễ tân thu ngân, nhân viên sân: bắt đầu ở Lịch sân (màn chính của vai trò). */
const welcomeFloor = staffWelcome('welcome-floor', ['cashier', 'waiter'], '/schedule');
/** Quầy nước: bắt đầu ở màn Quầy nước. */
const welcomeBar = staffWelcome('welcome-bar', ['bar'], '/kitchen');

const shopInfo: TourDef = {
  id: 'shop-info',
  title: 'Thông tin cơ sở',
  screen: 'Cài đặt',
  summary: 'Tên, địa chỉ, số điện thoại, giờ mở cửa, chính sách đặt sân, tài khoản nhận chuyển khoản.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin cơ sở',
      body: 'Điền tên, địa chỉ, số điện thoại. Các thông tin này hiện trên giao diện và in trên hóa đơn.',
      side: 'bottom',
    },
    {
      target: 'settings-ops',
      optional: true,
      title: 'Vận hành',
      body: 'Giờ mở cửa, giờ đóng cửa (dùng vẽ lịch sân và tính công suất sân) và có bắt buộc mở ca thu ngân trước khi thu tiền hay không.',
      side: 'top',
    },
    {
      target: 'settings-bank',
      optional: true,
      title: 'Tài khoản nhận chuyển khoản',
      body: 'Điền ngân hàng và số tài khoản để in trên hóa đơn cho khách chuyển khoản.',
      side: 'top',
    },
    {
      target: 'settings-tabs',
      optional: true,
      title: 'Chính sách đặt sân',
      body: 'Thẻ "Chính sách đặt sân" đặt mức cọc giữ chỗ, thời gian giữ chỗ chưa cọc, phí hủy sát giờ và xử lý khách không đến.',
      side: 'bottom',
    },
    {
      target: 'settings-save',
      title: 'Lưu thay đổi',
      body: 'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const venue: TourDef = {
  id: 'venue',
  title: 'Sân và bảng giá giờ',
  screen: 'Sân & bảng giá',
  summary: 'Khai báo cụm sân, bảng giá giờ (giờ cao điểm, cuối tuần), loại sân và từng sân.',
  routes: ['/venue'],
  perms: ['venue.manage'],
  steps: [
    {
      target: 'venue-tabs',
      route: '/venue',
      title: 'Sân, loại sân, bảng giá, cụm sân',
      body: 'Làm theo thứ tự: cụm sân (Khu A, Khu B...), bảng giá giờ (giá thường, khung giờ cao điểm, cuối tuần, bước đặt sân), loại sân (Bóng đá 7, Cầu lông, Pickleball, Tennis) gắn bảng giá, rồi tới từng sân.',
      side: 'bottom',
    },
    {
      target: 'venue-courts',
      optional: true,
      title: 'Danh sách sân',
      body: 'Bấm "+ Thêm sân": chọn cụm sân và loại sân. Sân tạm nghỉ thì tắt, không cần xóa; sửa chữa theo giờ thì khóa sân bảo trì ở Lịch sân.',
      side: 'top',
    },
  ],
};

const menu: TourDef = {
  id: 'menu',
  title: 'Nước uống và dụng cụ',
  screen: 'Nước & dụng cụ',
  summary: 'Nhóm hàng, nước uống, đồ ăn nhẹ, cho thuê vợt, bóng, áo bib.',
  routes: ['/menu'],
  perms: ['menu.manage'],
  steps: [
    {
      target: 'menu-tabs',
      route: '/menu',
      title: 'Mặt hàng và nhóm hàng',
      body: 'Tạo nhóm trước (Nước uống, Đồ ăn nhẹ, Thuê dụng cụ), rồi thêm mặt hàng vào từng nhóm.',
      side: 'bottom',
    },
    {
      target: 'menu-items',
      optional: true,
      title: 'Danh sách mặt hàng',
      body: 'Bấm "+ Thêm mặt hàng": tên, đơn vị (chai, thùng, lượt), giá. Đồ cho thuê (vợt, bóng) tính riêng trong báo cáo. Hàng tạm hết thì tắt, không cần xóa.',
      side: 'top',
    },
  ],
};

const schedule: TourDef = {
  id: 'schedule',
  title: 'Lịch sân',
  screen: 'Lịch sân',
  summary: 'Xem lịch cả ngày theo từng sân, đặt sân vào khung trống, khách định kỳ, khóa sân bảo trì.',
  routes: ['/schedule'],
  perms: ['booking.view'],
  steps: [
    {
      target: 'schedule-header',
      route: '/schedule',
      title: 'Lịch theo sân và giờ',
      body: 'Mỗi hàng là một sân, mỗi ô màu là một lượt đặt: giữ chỗ (chưa cọc), đã xác nhận, đang chơi, hoàn thành; ô gạch chéo là giờ khóa bảo trì. Vạch đỏ là giờ hiện tại.',
      side: 'bottom',
    },
    {
      target: 'schedule-date',
      optional: true,
      title: 'Chọn ngày',
      body: 'Lùi, tới hoặc chọn ngày để xem lịch. Khách gọi hỏi sân trống, xem ngay ở đây.',
      side: 'bottom',
    },
    {
      target: 'schedule-grid',
      optional: true,
      title: 'Đặt sân vào khung trống',
      body: 'Bấm vào khoảng trống của một sân để đặt: tên khách, số điện thoại, giờ chơi, tiền cọc. Máy chặn nếu trùng lượt đặt hoặc giờ khóa bảo trì. Bấm vào lượt đặt có sẵn để nhận sân, đổi giờ, hủy.',
      side: 'top',
    },
  ],
};

const bookings: TourDef = {
  id: 'bookings',
  title: 'Đặt sân và khách định kỳ',
  screen: 'Đặt sân',
  summary: 'Danh sách lượt đặt, cọc, nhận sân, hủy / không đến; khách đặt định kỳ hằng tuần.',
  routes: ['/bookings'],
  perms: ['booking.view'],
  steps: [
    {
      target: 'bookings-tabs',
      route: '/bookings',
      title: 'Lượt đặt và khách định kỳ',
      body: '"Danh sách đặt sân" là từng lượt; "Khách định kỳ" là đội chơi cố định hằng tuần, tạo ở Lịch sân → "Đặt định kỳ" (máy tự tạo lượt đặt cho các tuần).',
      side: 'bottom',
    },
    {
      target: 'bookings-list',
      title: 'Danh sách đặt sân',
      body: 'Tìm theo mã, tên, số điện thoại, lọc theo ngày và trạng thái. Bấm vào một lượt để thu cọc, đổi giờ, đổi sân; khách tới bấm "Nhận sân" là bắt đầu tính giờ; khách hủy hoặc không đến thì máy xử lý cọc theo chính sách.',
      side: 'top',
    },
  ],
};

const map: TourDef = {
  id: 'map',
  title: 'Sân đang chơi và tính giờ',
  screen: 'Sân đang chơi',
  summary: 'Trạng thái từng sân, khách vãng lai, đồng hồ tính giờ, gọi nước, thuê dụng cụ.',
  routes: ['/map'],
  perms: ['table.view'],
  steps: [
    {
      target: 'map-header',
      route: '/map',
      title: 'Trạng thái sân',
      body: 'Màu ô sân: trống, đang chơi, tạm dừng, chờ thanh toán. Mọi máy thấy cùng một đồng hồ theo giờ máy chủ, mất mạng vẫn không mất giờ.',
      side: 'bottom',
    },
    {
      target: 'map-court-free',
      optional: true,
      title: 'Khách vãng lai',
      body: 'Bấm vào sân trống để mở sân cho khách không đặt trước: máy tạo lượt đặt từ bây giờ và bắt đầu tính giờ. Sân có lượt đặt sắp tới, máy nhắc giờ phải trả sân.',
      side: 'bottom',
    },
    {
      target: 'map-court-busy',
      optional: true,
      title: 'Sân đang chơi',
      body: 'Bấm vào sân đang chơi để gọi nước, thuê vợt / bóng (gửi quầy), gia hạn, đổi sân, dừng giờ và thanh toán. Sắp hết giờ đặt hoặc quá giờ đặt thì ô sân báo ngay.',
      side: 'bottom',
    },
  ],
};

const kitchen: TourDef = {
  id: 'kitchen',
  title: 'Quầy nước',
  screen: 'Quầy nước',
  summary: 'Nhận món các sân gọi, chuẩn bị xong báo ra đồ.',
  routes: ['/kitchen'],
  perms: ['bar.view'],
  steps: [
    {
      target: 'kitchen-view',
      route: '/kitchen',
      title: 'Món chờ chuẩn bị',
      body: 'Xem theo món (gom cùng món của nhiều sân) hoặc theo sân. Bấm "Xong" khi chuẩn bị xong, hoặc "Ra 1" nếu ra từng phần.',
      side: 'bottom',
    },
  ],
};

const serving: TourDef = {
  id: 'serving',
  title: 'Ra đồ',
  screen: 'Ra đồ',
  summary: 'Mang nước, dụng cụ quầy đã chuẩn bị ra đúng sân.',
  routes: ['/serving'],
  perms: ['serve.confirm'],
  steps: [
    {
      target: 'serving-header',
      route: '/serving',
      title: 'Món sẵn sàng mang ra',
      body: 'Quầy chuẩn bị xong món nào, món đó hiện ở đây kèm tên sân. Mang ra sân rồi bấm "Đã mang ra".',
      side: 'bottom',
    },
    {
      target: 'serving-list',
      optional: true,
      title: 'Danh sách theo sân',
      body: 'Mỗi thẻ là một món của một sân, có số lượng sẵn sàng.',
      side: 'top',
    },
  ],
};

const shifts: TourDef = {
  id: 'shifts',
  title: 'Ca thu ngân',
  screen: 'Ca thu ngân',
  summary: 'Mở ca với tiền đầu ca, đóng ca và đối soát tiền mặt.',
  routes: ['/shifts'],
  perms: ['shift.own'],
  steps: [
    {
      target: 'shifts-mine',
      route: '/shifts',
      title: 'Ca của tôi',
      body: 'Đầu ca nhập tiền mặt trong két rồi bấm "Mở ca". Cuối ca bấm "Đóng ca & đối soát", đếm tiền mặt: máy so với số phải có (gồm cả tiền cọc đã thu) và ghi chênh lệch.',
      side: 'bottom',
    },
    {
      target: 'shifts-history',
      optional: true,
      title: 'Lịch sử ca',
      body: 'Xem các ca đã đóng: tiền mặt, chuyển khoản, thẻ, chênh lệch. Quản lý đóng hộ được ca của thu ngân khác.',
      side: 'top',
    },
  ],
};

const invoices: TourDef = {
  id: 'invoices',
  title: 'Thanh toán và hóa đơn',
  screen: 'Thanh toán',
  summary: 'Thanh toán khi trả sân, xem lại và điều chỉnh hóa đơn.',
  routes: ['/invoices'],
  perms: ['payment.process'],
  steps: [
    {
      route: '/invoices',
      title: 'Thanh toán một sân',
      body: 'Ở Sân đang chơi, bấm vào sân rồi "Thanh toán": máy tính tiền giờ theo lượt đặt và bảng giá, tiền nước, thuê dụng cụ, trừ cọc. Thu tiền mặt, chuyển khoản, thẻ hoặc tách nhiều hình thức; khách quen có thể ghi nợ.',
    },
    {
      target: 'invoices-filter',
      title: 'Tìm hóa đơn',
      body: 'Tìm theo mã, sân, khách hoặc khoảng ngày.',
      side: 'bottom',
    },
    {
      target: 'invoices-list',
      title: 'Danh sách hóa đơn',
      body: 'Hóa đơn đã chốt không sửa. Cần sửa thì lập chứng từ điều chỉnh có lý do, ghi vào nhật ký.',
      side: 'top',
    },
  ],
};

const debts: TourDef = {
  id: 'debts',
  title: 'Công nợ khách quen',
  screen: 'Công nợ',
  summary: 'Các khoản ghi nợ khi thanh toán và thu nợ sau.',
  routes: ['/debts'],
  perms: ['payment.process'],
  steps: [
    {
      target: 'debts-list',
      route: '/debts',
      title: 'Khoản còn phải thu',
      body: 'Mỗi dòng là một hóa đơn khách ghi nợ. Khách trả thì bấm "Thu nợ" (một phần hoặc đủ) và chọn hình thức thu.',
      side: 'top',
    },
  ],
};

const members: TourDef = {
  id: 'members',
  title: 'Hội viên',
  screen: 'Hội viên',
  summary: 'Khách quen được giảm % tiền giờ và % tiền đồ; chọn hội viên khi đặt sân hoặc khi đang chơi.',
  routes: ['/members'],
  perms: ['member.manage'],
  steps: [
    {
      target: 'members-add',
      route: '/members',
      title: 'Thêm hội viên',
      body: 'Nhập tên, số điện thoại, mã thẻ và mức ưu đãi: giảm bao nhiêu % tiền giờ sân, bao nhiêu % tiền đồ. Hội viên không còn ưu đãi thì bỏ chọn Đang hoạt động thay vì xóa.',
      side: 'left',
    },
    {
      target: 'members-search',
      route: '/members',
      title: 'Tìm hội viên',
      body: 'Gõ tên, số điện thoại hoặc mã thẻ để tìm nhanh khi khách gọi đặt sân hoặc đến chơi.',
      side: 'bottom',
    },
    {
      target: 'members-list',
      optional: true, // chỉ có khi đã có hội viên
      title: 'Danh sách hội viên',
      body: 'Xem mức ưu đãi và số lượt chơi của từng khách. Bấm Sửa để đổi ưu đãi hoặc thông tin.',
      side: 'top',
    },
    {
      title: 'Áp dụng ưu đãi',
      body: 'Chọn hội viên khi đặt sân, đặt lịch cố định, hoặc bấm nút Hội viên ở màn sân đang chơi: tiền giờ và tiền đồ được giảm theo mức của hội viên, hiện thành dòng Ưu đãi hội viên khi thanh toán.',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Doanh thu, tiền giờ, nước và dụng cụ, công suất sân, khung giờ đông; xuất Excel.',
  routes: ['/reports'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-filter',
      route: '/reports',
      title: 'Chọn khoảng ngày',
      body: 'Chọn từ ngày, đến ngày để xem báo cáo.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu chính',
      body: 'Tổng thu, tiền giờ, nước và thuê dụng cụ, giảm giá và ưu đãi hội viên.',
      side: 'bottom',
    },
    {
      target: 'reports-courts',
      optional: true,
      title: 'Công suất sân',
      body: 'Sân nào kín lịch, giờ chơi theo khung giờ, doanh thu theo ngày, nước & dụng cụ bán chạy và các ca thu ngân.',
      side: 'top',
    },
    {
      target: 'reports-export',
      title: 'Xuất Excel',
      body: 'Tải báo cáo về máy để lưu trữ hoặc gửi kế toán.',
      side: 'left',
    },
  ],
};

export const TOURS: TourDef[] = [welcome, welcomeFloor, welcomeBar, shopInfo, venue, menu, schedule, bookings, map, kitchen, serving, shifts, invoices, debts, members, reports];

/**
 * Hành trình đầy đủ theo thứ tự nghiệp vụ cơ sở cho thuê sân: chuẩn bị (thông tin cơ sở, sân & giá giờ, nước & dụng cụ)
 * → lịch sân, đặt sân → nhận sân tính giờ → quầy nước, ra đồ → ca thu ngân, thanh toán, công nợ → báo cáo.
 * Màn không có quyền thì tự bỏ qua (lễ tân thu ngân: Bắt đầu → Lịch sân → Đặt sân → Sân đang chơi → Ra đồ → Ca thu ngân
 * → Thanh toán → Công nợ; nhân viên sân: Bắt đầu → Lịch sân → Đặt sân → Sân đang chơi → Ra đồ; quầy nước: Bắt đầu →
 * Quầy nước → Ra đồ).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt cơ sở, sân và giá giờ, nước và dụng cụ tới đặt sân, nhận sân, thanh toán và xem báo cáo.',
  tourIds: ['welcome', 'welcome-floor', 'welcome-bar', 'shop-info', 'venue', 'menu', 'schedule', 'bookings', 'map', 'kitchen', 'serving', 'shifts', 'invoices', 'debts', 'members', 'reports'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ sân, xem CHECKLIST_PERM). Năm việc tính từ dữ liệu thật (facts.ts). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'shop-info', title: 'Điền thông tin cơ sở', tourId: 'shop-info', fact: 'shopInfo' },
  { id: 'first-court', title: 'Khai báo sân và bảng giá giờ', tourId: 'venue', fact: 'hasCourt' },
  { id: 'first-item', title: 'Thêm nước uống, dụng cụ cho thuê', tourId: 'menu', fact: 'hasMenuItem' },
  { id: 'first-booking', title: 'Nhận lượt đặt sân đầu tiên', tourId: 'schedule', fact: 'hasBooking' },
  { id: 'first-invoice', title: 'Nhận sân và thanh toán lượt chơi đầu tiên', tourId: 'map', fact: 'hasInvoice' },
  { id: 'reports', title: 'Xem báo cáo doanh thu', tourId: 'reports', events: ['visit:/reports'] },
];

/** Quyền cần có để thấy checklist người mới (chủ sân). */
export const CHECKLIST_PERM = 'settings.manage';
