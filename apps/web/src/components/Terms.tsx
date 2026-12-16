// SPDX-License-Identifier: GPL-3.0-or-later
// Điều khoản sử dụng: tóm tắt miễn trừ trách nhiệm (MIEN-TRU-TRACH-NHIEM.md), điều khoản bổ sung GPL-3 §7 (DIEU-KHOAN-BO-SUNG.md), bảo mật (SECURITY.md).
// Toàn văn nằm ở gốc kho mã và được cài kèm trong thư mục cài đặt.
import { t } from '../lib/i18n.ts';

export const PRODUCT = 'HOLO Sport';
export const REPO_URL = 'https://github.com/sondv18/holo_sport';
const doc = (f: string) => `${REPO_URL}/blob/main/${f}`;

/** Tóm tắt điều khoản: dùng ở màn thiết lập lần đầu và màn Giới thiệu. */
export function LegalSummary() {
  const name = PRODUCT;
  return (
    <div className="space-y-2 text-sm text-slate-700">
      <p>{t('{name} là phần mềm tự do theo giấy phép GNU GPL phiên bản 3 hoặc mới hơn: được dùng miễn phí, sao chép, sửa đổi và chia sẻ lại; khi phân phối bản sửa đổi phải công bố mã nguồn theo cùng giấy phép.', { name })}</p>
      <ul className="list-disc space-y-1 pl-5">
        <li>{t('Phần mềm được cung cấp nguyên trạng, không có bảo hành. Trong phạm vi pháp luật cho phép, tác giả không chịu trách nhiệm về mất dữ liệu, sai lệch số liệu, gián đoạn kinh doanh, lộ lọt dữ liệu hay thiệt hại khác khi sử dụng.')}</li>
        <li>{t('Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức. Bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác, kể cả lỗ hổng bảo mật hay mã độc do bên đó gây ra, thuộc trách nhiệm của người sửa đổi, phân phối.')}</li>
        <li>{t('Bản sửa đổi phải ghi rõ là bản sửa đổi và không được dùng tên, thương hiệu HOLO.')}</li>
        <li>{t('Người dùng tự chịu trách nhiệm vận hành an toàn: mật khẩu mạnh, không dùng chung tài khoản, giữ kín khóa bí mật, sao lưu định kỳ, cập nhật bản mới, kiểm tra lại số liệu trước khi dùng cho thuế, kế toán, trả lương.')}</li>
        <li>{t('Dữ liệu nằm trên máy hoặc máy chủ của bạn, tác giả không thu thập và không truy cập được. Bạn có trách nhiệm bảo vệ dữ liệu cá nhân của khách hàng, nhân viên theo pháp luật.')}</li>
      </ul>
      <p className="text-xs text-slate-500">
        {t('Toàn văn (cài kèm trong thư mục cài đặt):')}{' '}
        <a className="underline" href={doc('MIEN-TRU-TRACH-NHIEM.md')} target="_blank" rel="noreferrer">
          {t('Miễn trừ trách nhiệm')}
        </a>
        {' · '}
        <a className="underline" href={doc('DIEU-KHOAN-BO-SUNG.md')} target="_blank" rel="noreferrer">
          {t('Điều khoản bổ sung')}
        </a>
        {' · '}
        <a className="underline" href={doc('SECURITY.md')} target="_blank" rel="noreferrer">
          {t('Bảo mật và báo lỗ hổng')}
        </a>
        {' · '}
        <a className="underline" href={doc('LICENSE')} target="_blank" rel="noreferrer">
          GNU GPL v3
        </a>
      </p>
    </div>
  );
}

/** Ô đồng ý điều khoản, bắt buộc trước khi tạo tài khoản chủ ở lần chạy đầu. */
export function AcceptTerms({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <details>
        <summary className="cursor-pointer text-sm font-medium text-slate-700">{t('Điều khoản sử dụng và miễn trừ trách nhiệm')}</summary>
        <div className="mt-2">
          <LegalSummary />
        </div>
      </details>
      <label className="mt-2 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>{t('Tôi đã đọc và đồng ý với điều khoản sử dụng và miễn trừ trách nhiệm')}</span>
      </label>
    </div>
  );
}
