'use strict';

const { savedRoutePoints } = require('../../shared/sales-address.mjs');
const { badRequest } = require('../http.cjs');
const { transaction } = require('../db.cjs');
const { activityReader } = require('../fuel/sales-activities.cjs');
const { filters } = require('./data.cjs');

const PAGE_SIZE = 10;
const numberValid = (value) => Number.isFinite(value) && value >= 0;

function reportInput(query) {
  const { from, to } = filters(query);
  const code = String(query.code ?? '').trim();
  if (query.employeeId || (query.code && !code) || code.length > 100)
    throw badRequest('Mã CRM không hợp lệ.');
  return { from, to, code };
}

// Bao gồm hồ sơ kinh doanh đang hoạt động và cả mã cũ còn lộ trình đã lưu.
function employees(db) {
  return db
    .prepare(`WITH codes AS (
    SELECT p.crm_code AS code FROM employee_profiles p JOIN employees e ON e.id=p.employee_id
    WHERE p.department='sales' AND e.is_active=1 AND NULLIF(trim(p.crm_code),'') IS NOT NULL
    UNION SELECT crm_code FROM sales_fuel
  )
  SELECT code, COALESCE(e.full_name,(SELECT full_name FROM sales_fuel
    WHERE crm_code=codes.code ORDER BY entry_date DESC LIMIT 1)) AS name
  FROM codes LEFT JOIN employee_profiles p ON p.crm_code=codes.code AND p.department='sales'
  LEFT JOIN employees e ON e.id=p.employee_id ORDER BY name, code`)
    .all();
}

function scope({ from, to, code }) {
  return {
    where: 'WHERE entry_date BETWEEN ? AND ?' + (code ? ' AND crm_code=?' : ''),
    args: code ? [from, to, code] : [from, to],
  };
}

function readDay(row, addActivities) {
  const { visits, distances, distanceKm, fuelPrice, totalFee } = JSON.parse(row.detail) ?? {};
  if (
    !Array.isArray(visits) ||
    visits.some((v) => typeof v?.address !== 'string') ||
    !Array.isArray(distances) ||
    !distances.every(numberValid) ||
    ![distanceKm, fuelPrice, totalFee].every(numberValid) ||
    !['motorcycle', 'truck'].includes(row.vehicle)
  )
    throw badRequest(`Lộ trình ${row.crm_code} ngày ${row.entry_date} thiếu hoặc sai dữ liệu.`);
  addActivities(row.crm_code, row.entry_date, visits);
  const stops = savedRoutePoints({ visits, distances });
  if (!distances.length || stops.length !== distances.length + 1)
    throw badRequest(`Lộ trình ${row.crm_code} ngày ${row.entry_date} không khớp số chặng.`);
  return {
    id: row.id,
    code: row.crm_code,
    name: row.full_name,
    date: row.entry_date,
    vehicle: row.vehicle === 'motorcycle' ? 'Xe máy' : 'Ô tô',
    distanceKm,
    fuelPrice,
    totalFee,
    legs: distances.map((km, i) => ({
      order: i + 1,
      from: stops[i].address,
      to: stops[i + 1].address,
      activity: stops[i + 1].activity,
      km,
    })),
  };
}

function days(db, { where, args }, page) {
  // Bảng trên màn hình ưu tiên ngày mới nhất. Excel và bản in giữ thứ tự đầu kỳ đến cuối kỳ.
  const sql = `SELECT id,entry_date,crm_code,full_name,vehicle,detail FROM sales_fuel ${where}
    ORDER BY entry_date ${page ? 'DESC' : 'ASC'}, crm_code`;
  // Đọc từng bản ghi để không giữ thêm toàn bộ chuỗi JSON khi xuất cả kỳ.
  const rows = page
    ? db.prepare(sql + ' LIMIT ? OFFSET ?').iterate(...args, PAGE_SIZE, (page - 1) * PAGE_SIZE)
    : db.prepare(sql).iterate(...args);
  const addActivities = activityReader(db);
  return Array.from(rows, (row) => readDay(row, addActivities));
}

function salesFuelPage(db, query, own) {
  const selection = scope(reportInput(query));
  // Trang chi tiết và số tổng phải cùng một thời điểm khi có máy khác đang lưu.
  return transaction(db, () => readPage(db, selection, query.page, own));
}

function readPage(db, selection, requestedPage, own) {
  const { where, args } = selection;
  // distanceKm đã được làm tròn theo ngày. Cộng theo đơn vị 0,1 km để khớp lịch sử.
  const { invalid, ...summary } = db
    .prepare(`WITH period AS (
      SELECT crm_code,json_extract(detail,'$.distanceKm') AS km,
        json_extract(detail,'$.totalFee') AS fee FROM sales_fuel ${where}
    ) SELECT COUNT(*) AS routes, COUNT(DISTINCT crm_code) AS employees,
    COALESCE(SUM(ROUND(km*10)),0)/10.0 AS distanceKm,
    COALESCE(SUM(fee),0) AS totalFee,
    COUNT(*) FILTER (WHERE typeof(km) NOT IN ('integer','real') OR km<0
      OR typeof(fee) NOT IN ('integer','real') OR fee<0) AS invalid FROM period`)
    .get(...args);
  if (invalid) throw badRequest('Kỳ báo cáo có lộ trình thiếu hoặc sai quãng đường, tiền xăng.');
  const pageCount = Math.max(1, Math.ceil(summary.routes / PAGE_SIZE));
  const page = Math.min(pageCount, Math.max(1, Number.parseInt(requestedPage, 10) || 1));
  return {
    ...(own && { ownCode: own.code }),
    employees: own ? [{ code: own.code, name: own.name }] : employees(db),
    summary,
    items: days(db, selection, page),
    page,
    pageSize: PAGE_SIZE,
    pageCount,
  };
}

function salesFuelJob(db, query) {
  const input = reportInput(query);
  const items = days(db, scope(input));
  if (!items.length)
    throw badRequest('Không có lộ trình kinh doanh đã lưu trong khoảng ngày đã chọn.');
  const company =
    db.prepare('SELECT company_name,company_address FROM app_settings WHERE id=1').get() ?? {};
  const employee = input.code ? items.at(-1).name : 'tất cả nhân viên';
  return { input, type: 'sales-fuel', data: { items, company }, employee };
}

module.exports = { salesFuelJob, salesFuelPage };
