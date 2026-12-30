'use strict';

const { writeAudit } = require('../audit.cjs');
const { canSeeEveryone } = require('../permissions.cjs');
const { ownSalesEmployee } = require('../fuel/employees.cjs');
const { badRequest, forbidden } = require('../http.cjs');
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
const { createRenderer } = require('../reports/renderer.cjs');
const { salesFuelJob, salesFuelPage } = require('../reports/sales-fuel.cjs');

const EMPLOYEE_PAGE = 'reports_employee';
const CARRIER_PAGE = 'reports_carrier';
const formatFileDate = (isoDate) => isoDate.split('-').reverse().join('-');

function salesReportScope(c) {
  c.requirePage('reports_sales_fuel');
  const own = ownSalesEmployee(c);
  return { query: own ? { ...c.query, code: own.code } : c.query, own };
}

function prepareEmployeeReport(c) {
  if (c.query.type === 'sales-fuel') {
    const { query } = salesReportScope(c);
    return salesFuelJob(c.db, query);
  }
  c.requirePage(EMPLOYEE_PAGE);
  const type = c.query.type ?? 'daily';
  if (type !== 'daily') throw badRequest('Loại báo cáo không hợp lệ.');
  const input = reportInputForUser(c.db, c.user, filters(c.query));
  const data = reportData(c.db, input);
  const selected = input.employeeId
    ? data.employees.filter((item) => item.id === input.employeeId)
    : data.employees;
  return {
    input,
    type,
    selected,
    data,
    employee: input.employeeId ? selected[0]?.full_name : 'tất cả nhân viên',
  };
}

function register(router) {
  const renderer = createRenderer();
  router.get('/api/reports/sales-fuel', async (c) => {
    const { query, own } = salesReportScope(c);
    return salesFuelPage(c.db, query, own);
  });
  router.get('/api/reports', async (c) => {
    c.requirePage(EMPLOYEE_PAGE);
    const canReportAll = canSeeEveryone(c.user);
    const ownEmployeeId = canReportAll ? null : reportInputForUser(c.db, c.user, {}).employeeId;
    return { ...reportCatalog(c.db, ownEmployeeId), canReportAll };
  });
  router.get('/api/reports/carrier-variance', async (c) => {
    c.requirePage(CARRIER_PAGE);
    if (!canSeeEveryone(c.user)) throw forbidden('Bạn không có quyền xem báo cáo tổng hợp.');
    const input = filters(c.query, true);
    // Phân trang để bảng không phải hiển thị hàng nghìn dòng một lúc; số liệu
    // tổng hợp vẫn tính trên toàn bộ kết quả. Xuất Excel vẫn đủ mọi dòng.
    const summary = carrierVarianceSummary(c.db, input);
    const pageSize = Math.min(
      Math.max(Math.trunc(Number(c.query.pageSize)) || CARRIER_VARIANCE_PAGE_SIZE, 1),
      500,
    );
    const pageCount = Math.max(1, Math.ceil(summary.entries / pageSize));
    const page = Math.min(Math.max(Math.trunc(Number(c.query.page)) || 1, 1), pageCount);
    const items = carrierVariance(c.db, input, { limit: pageSize, offset: (page - 1) * pageSize });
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
    if (!canSeeEveryone(c.user)) throw forbidden('Bạn không có quyền xuất báo cáo.');
    const input = filters(c.query, true);
    const items = carrierVariance(c.db, input);
    const { contentBase64 } = await renderer.render({ kind: 'variance', input, items });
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
    const job = prepareEmployeeReport(c);
    const { input, type, employee } = job;
    const { contentBase64, sheetCount } = await renderer.render({ kind: 'excel', ...job });
    const label = type === 'sales-fuel' ? 'Bảng kê xăng kinh doanh' : 'Bảng kê';
    const fileName = `${label} ${employee} từ ${formatFileDate(input.from)} đến ${formatFileDate(input.to)}.xlsx`;
    writeAudit(c.db, c.user, 'report.export', 'report', null, {
      type,
      ...input,
      sheetCount,
    });
    return { fileName, contentBase64 };
  });
  router.get('/api/reports/print', async (c) => {
    const job = prepareEmployeeReport(c);
    const { input, type } = job;
    const { sheets } = await renderer.render({ kind: 'print', ...job });
    writeAudit(c.db, c.user, 'report.print', 'report', null, {
      type,
      ...input,
      sheetCount: sheets.length,
    });
    return { type, sheets };
  });
  return renderer;
}

module.exports = { register };
