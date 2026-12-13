'use strict';

const XLSX = require('xlsx-js-style');
const { writeAudit } = require('../audit.cjs');
const { canSeeEveryone } = require('../permissions.cjs');
const { badRequest } = require('../http.cjs');
const {
  filters,
  reportInputForUser,
  filterEmployees,
  reportCatalog,
  reportData,
} = require('../reports/data.cjs');
const {
  CARRIER_VARIANCE_PAGE_SIZE,
  carrierVariance,
  carrierVarianceSummary,
} = require('../reports/variance.cjs');
const { formatFileDate } = require('../reports/format.cjs');
const { landscapeWorkbookBase64, worksheetForPrint } = require('../reports/print.cjs');
const { deliveryRows, dailyDetailRows } = require('../reports/rows.cjs');
const { uniqueSheetName, employeeReportWorkbook } = require('../reports/workbook.cjs');
const { carrierVarianceSheet } = require('../reports/variance-sheet.cjs');

const EMPLOYEE_PAGE = 'reports_employee';
const CARRIER_PAGE = 'reports_carrier';

function prepareEmployeeReport(c) {
  c.requirePage(EMPLOYEE_PAGE);
  const input = reportInputForUser(c.db, c.user, filters(c.query));
  const type = String(c.query.type ?? 'daily');
  const data = reportData(c.db, input);
  const selected = input.employeeId
    ? data.employees.filter((item) => item.id === input.employeeId)
    : data.employees;
  return { input, type, selected, workbook: employeeReportWorkbook(data, input, selected, type) };
}

function register(router) {
  router.get('/api/reports', async (c) => {
    c.requirePage(EMPLOYEE_PAGE);
    const canReportAll = canSeeEveryone(c.user);
    const ownEmployeeId = canReportAll ? null : reportInputForUser(c.db, c.user, {}).employeeId;
    return { ...reportCatalog(c.db, ownEmployeeId), canReportAll };
  });
  router.get('/api/reports/carrier-variance', async (c) => {
    c.requirePage(CARRIER_PAGE);
    if (!canSeeEveryone(c.user)) throw badRequest('Bạn không có quyền xem báo cáo tổng hợp.');
    const input = filters(c.query, true);
    // Phân trang để bảng không phải hiển thị hàng nghìn dòng một lúc; số liệu
    // tổng hợp vẫn tính trên toàn bộ kết quả. Xuất Excel vẫn đủ mọi dòng.
    const summary = carrierVarianceSummary(c.db, input);
    const pageSize = Math.min(
      Math.max(Number(c.query.pageSize) || CARRIER_VARIANCE_PAGE_SIZE, 1),
      500,
    );
    const pageCount = Math.max(1, Math.ceil(summary.entries / pageSize));
    const page = Math.min(Math.max(Number(c.query.page) || 1, 1), pageCount);
    const items = carrierVariance(
      c.db,
      input,
      { limit: pageSize, offset: (page - 1) * pageSize },
      true,
    );
    return {
      employees: filterEmployees(c.db),
      items,
      summary,
      page,
      pageCount,
      pageSize,
    };
  });
  router.get('/api/reports/carrier-variance/export', async (c) => {
    c.requirePage(CARRIER_PAGE);
    if (!canSeeEveryone(c.user)) throw badRequest('Bạn không có quyền xuất báo cáo.');
    const input = filters(c.query, true);
    const items = carrierVariance(c.db, input);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, carrierVarianceSheet(items, input), 'Chênh lệch cước');
    const contentBase64 = XLSX.write(workbook, {
      type: 'base64',
      bookType: 'xlsx',
      compression: true,
    });
    writeAudit(c.db, c.user, 'report.carrier_variance.export', 'report', null, {
      ...input,
      rows: items.length,
    });
    return {
      fileName: input.all
        ? 'Báo cáo chênh lệch cước nhà xe.xlsx'
        : `Báo cáo chênh lệch cước nhà xe từ ngày ${formatFileDate(input.from)} đến ${formatFileDate(input.to)}.xlsx`,
      contentBase64,
    };
  });
  router.get('/api/reports/export', async (c) => {
    const { input, type, selected, workbook } = prepareEmployeeReport(c);
    const contentBase64 = landscapeWorkbookBase64(workbook);
    const suffix = input.employeeId
      ? `Bảng kê ${selected[0].full_name} từ ${formatFileDate(input.from)} đến ${formatFileDate(input.to)}`
      : `Bảng kê tất cả nhân viên từ ${formatFileDate(input.from)} đến ${formatFileDate(input.to)}`;
    writeAudit(c.db, c.user, 'report.export', 'report', null, {
      type,
      ...input,
      sheetCount: workbook.SheetNames.length,
    });
    return { fileName: `${suffix}.xlsx`, contentBase64 };
  });
  router.get('/api/reports/print', async (c) => {
    const { input, type, workbook } = prepareEmployeeReport(c);
    const sheets = workbook.SheetNames.map((name) =>
      worksheetForPrint(workbook.Sheets[name], name),
    );
    writeAudit(c.db, c.user, 'report.print', 'report', null, {
      type,
      ...input,
      sheetCount: sheets.length,
    });
    return { type, sheets };
  });
}

module.exports = { register, _test: { deliveryRows, dailyDetailRows, uniqueSheetName } };
