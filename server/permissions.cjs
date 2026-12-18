'use strict';

const pageLabels = require('../shared/page-labels.json');

/**
 * Danh sách thẻ (màn hình) của ứng dụng.
 *
 * Phải khớp với PageId trong src/types.ts và navGroups trong src/app/navigation.ts.
 * Ô tick trong màn hình Người dùng được sinh tự động từ danh sách này.
 *
 *   adminOnly: true  -> chỉ Admin, không cấp cho nhân viên được
 *   ownScope:  true  -> nhân viên chỉ thấy dữ liệu do chính mình tạo
 */
const PAGES = [
  {
    key: 'dashboard',
    label: pageLabels.dashboard,
    description: 'Xem nhanh tình hình cước phí và hoạt động gần đây.',
    adminOnly: false,
    ownScope: true,
  },
  {
    key: 'entries',
    label: pageLabels.entries,
    description: 'Nhập và sửa phiếu cước của chính mình.',
    adminOnly: false,
    ownScope: true,
  },
  {
    key: 'misa',
    label: pageLabels.misa,
    description: 'Nhập và đối chiếu dữ liệu từ phần mềm MISA.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'crm',
    label: pageLabels.crm,
    description: 'Nhập, kiểm tra và tra cứu lịch sử check-in của nhân viên kinh doanh.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'employees',
    label: pageLabels.employees,
    description: 'Hồ sơ nhân viên giao hàng.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'customers',
    label: pageLabels.customers,
    description: 'Danh mục khách hàng dùng chung.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'carriers',
    label: pageLabels.carriers,
    description: 'Chành xe, địa chỉ, liên hệ và giờ xe chạy.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'fuel',
    label: pageLabels.fuel,
    description: 'Quy đổi chi phí nhiên liệu theo quãng đường.',
    adminOnly: false,
    ownScope: true,
  },
  {
    key: 'sales_fuel',
    label: pageLabels.sales_fuel,
    description: 'Tính xăng giữa các điểm check-in CRM của từng nhân viên theo ngày.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'reports_employee',
    label: pageLabels.reports_employee,
    description: 'Tổng hợp cước phí giao hàng theo nhân viên và kỳ báo cáo.',
    // Có thể cấp cho máy trạm. Các route báo cáo vẫn ép nhân viên chỉ thấy
    // dữ liệu thuộc hồ sơ liên kết với tài khoản của họ.
    adminOnly: false,
    ownScope: true,
  },
  {
    key: 'reports_carrier',
    label: pageLabels.reports_carrier,
    description: 'Đối chiếu giá thiết lập với cước thực tế theo nhà xe.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'users',
    label: pageLabels.users,
    description: 'Tài khoản và thẻ truy cập của từng nhân viên.',
    adminOnly: true,
    ownScope: false,
  },
  {
    key: 'settings',
    label: pageLabels.settings,
    description: 'Cấu hình dữ liệu, sao lưu và hiển thị hệ thống.',
    adminOnly: true,
    ownScope: false,
  },
];

const PAGE_KEYS = new Set(PAGES.map((page) => page.key));

/** Các thẻ có thể cấp cho nhân viên qua màn hình Người dùng. */
const GRANTABLE_PAGES = PAGES.filter((page) => !page.adminOnly);

function isValidPageKey(key) {
  return typeof key === 'string' && PAGE_KEYS.has(key);
}

/**
 * Thẻ mà một người dùng được mở.
 * Admin luôn có toàn bộ; nhân viên lấy theo bảng user_pages.
 */
function pagesForUser(db, user) {
  if (user.is_admin) return PAGES.map((page) => page.key);
  const rows = db.prepare('SELECT page_key FROM user_pages WHERE user_id = ?').all(user.id);
  // Lọc lại theo registry: thẻ đã gỡ khỏi app thì không còn hiệu lực.
  return rows
    .map((row) => row.page_key)
    .filter((key) => PAGE_KEYS.has(key) && !PAGES.find((p) => p.key === key).adminOnly);
}

function canAccess(pages, key) {
  return pages.includes(key);
}

/**
 * Người này có được xem dữ liệu của người khác không.
 * Chỉ Admin. Nhân viên luôn bị giới hạn ở dữ liệu của chính mình.
 */
function canSeeEveryone(user) {
  return Boolean(user.is_admin);
}

/**
 * Hồ sơ nhân viên đang làm việc gắn với tài khoản (employees.user_id là
 * UNIQUE). Đây là gốc của phạm vi "chỉ thấy dữ liệu của mình" ở danh sách
 * phiếu, tổng quan, báo cáo và tính xăng: mọi nơi phải lấy qua hàm này để
 * điều kiện (đang hoạt động, đúng tài khoản) không lệch nhau.
 */
function ownEmployee(db, user) {
  return (
    db
      .prepare('SELECT id, full_name FROM employees WHERE user_id = ? AND is_active = 1')
      .get(user.id) ?? null
  );
}

/** id hồ sơ nhân viên để lọc dữ liệu; -1 (không khớp dòng nào) nếu chưa liên kết. */
function ownEmployeeScopeId(db, user) {
  return Number(ownEmployee(db, user)?.id ?? -1);
}

module.exports = {
  PAGES,
  ownEmployee,
  ownEmployeeScopeId,
  GRANTABLE_PAGES,
  isValidPageKey,
  pagesForUser,
  canAccess,
  canSeeEveryone,
};
