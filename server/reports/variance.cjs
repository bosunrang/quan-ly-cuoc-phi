'use strict';

const CARRIER_VARIANCE_PAGE_SIZE = 50;

// Tổng quan và báo cáo cùng dùng đơn giá đã chốt trên phiếu, kể cả sau khi
// nhà xe đổi bảng giá. Phiếu chưa có giá chuẩn không tính vào chênh lệch.
const STANDARD_FEE_SQL = '(e.standard_transport_fee * COALESCE(e.quantity, 1))';
const VARIANCE_WHERE = `e.standard_transport_fee IS NOT NULL AND e.transport_fee <> ${STANDARD_FEE_SQL}`;
const DIFFERENCE_SQL = `e.transport_fee - ${STANDARD_FEE_SQL}`;

function varianceFilter(input) {
  const where = [VARIANCE_WHERE];
  const params = [];
  if (!input.all) {
    where.unshift('e.entry_date >= ?', 'e.entry_date <= ?');
    params.push(input.from, input.to);
  }
  if (input.employeeId) {
    where.push('e.employee_id = ?');
    params.push(input.employeeId);
  }
  return { sql: where.join(' AND '), params };
}

/**
 * Màn hình phân trang theo ngày mới nhất, rồi nhà xe và khách hàng.
 * Excel lấy trọn kỳ theo ngày tăng dần, xếp cùng nhân viên và nhà xe cạnh nhau
 * để gộp ô. Mã hồ sơ giúp phân biệt các nhân viên trùng tên.
 */
function carrierVariance(db, input, page = null) {
  const filter = varianceFilter(input);
  const paging = page ? 'LIMIT ? OFFSET ?' : '';
  const order = page
    ? 'e.entry_date DESC, carrier COLLATE NOCASE'
    : 'e.entry_date ASC, employee_name COLLATE NOCASE, e.employee_id, carrier COLLATE NOCASE, e.carrier_id';
  return db
    .prepare(
      `SELECT e.id, e.entry_date, e.employee_id, e.carrier_id, em.full_name AS employee_name,
         COALESCE(ca.name, e.carrier) AS carrier,
         COALESCE(cu.customer_name, e.customer) AS customer,
         e.spec, ${STANDARD_FEE_SQL} AS standard_fee, e.transport_fee AS actual_fee,
         ${DIFFERENCE_SQL} AS difference, e.rate_variance_note
       FROM entries e
       LEFT JOIN employees em ON em.id = e.employee_id
       LEFT JOIN customers cu ON cu.id = e.customer_id
       LEFT JOIN carriers ca ON ca.id = e.carrier_id
       WHERE ${filter.sql}
       ORDER BY ${order}, customer COLLATE NOCASE, e.id ASC
       ${paging}`,
    )
    .all(...filter.params, ...(page ? [page.limit, page.offset] : []))
    .map((row) => ({
      id: Number(row.id),
      ...(page ? {} : { employeeId: row.employee_id, carrierId: row.carrier_id }),
      employeeName: row.employee_name || '',
      carrier: row.carrier,
      customer: row.customer,
      entryDate: row.entry_date,
      spec: row.spec || '—',
      actualFee: Number(row.actual_fee),
      standardFee: Number(row.standard_fee),
      difference: Number(row.difference),
      varianceNote: String(row.rate_variance_note ?? '').trim(),
    }));
}

/** Số liệu tổng hợp trên toàn bộ kết quả lọc, không phụ thuộc trang đang xem. */
function carrierVarianceSummary(db, input) {
  const filter = varianceFilter(input);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS entries,
       COALESCE(SUM(delta), 0) AS difference,
       COUNT(*) FILTER (WHERE delta > 0) AS over_entries,
       COALESCE(SUM(delta) FILTER (WHERE delta > 0), 0) AS over_amount,
       COUNT(*) FILTER (WHERE delta < 0) AS under_entries,
       COALESCE(SUM(-delta) FILTER (WHERE delta < 0), 0) AS under_amount
     FROM (SELECT ${DIFFERENCE_SQL} AS delta FROM entries e WHERE ${filter.sql})`,
    )
    .get(...filter.params);
  return {
    entries: Number(row.entries),
    difference: Number(row.difference),
    overEntries: Number(row.over_entries),
    overAmount: Number(row.over_amount),
    underEntries: Number(row.under_entries),
    underAmount: Number(row.under_amount),
  };
}

module.exports = {
  CARRIER_VARIANCE_PAGE_SIZE,
  STANDARD_FEE_SQL,
  VARIANCE_WHERE,
  carrierVariance,
  carrierVarianceSummary,
};
