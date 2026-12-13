'use strict';

// Báo cáo chênh lệch nhà xe chỉ giải thích nguyên nhân chênh lệch cước.
const entryVarianceNote = (entry) => String(entry.rate_variance_note ?? '').trim();

/**
 * Nguồn dữ liệu chung của báo cáo chênh lệch: phiếu có cước khác giá chuẩn đã
 * chốt lúc lưu phiếu. Không tra bảng cước hiện tại, nên sửa/xóa bảng cước hay
 * xóa nhà xe không làm đổi chênh lệch các tháng đã qua.
 */
const CARRIER_VARIANCE_PAGE_SIZE = 50;

function carrierVarianceSource(input) {
  const where = [
    '(e.standard_transport_fee * COALESCE(e.quantity, 1)) IS NOT NULL',
    'e.transport_fee <> (e.standard_transport_fee * COALESCE(e.quantity, 1))',
  ];
  const params = [];
  if (!input.all) {
    where.unshift('e.entry_date >= ?', 'e.entry_date <= ?');
    params.push(input.from, input.to);
  }
  if (input.employeeId) {
    where.push('e.employee_id = ?');
    params.push(input.employeeId);
  }
  return {
    sql: `FROM entries e
     LEFT JOIN employees em ON em.id = e.employee_id
     LEFT JOIN customers cu ON cu.id = e.customer_id
     LEFT JOIN carriers ca ON ca.id = e.carrier_id
     WHERE ${where.join(' AND ')}`,
    params,
  };
}

/**
 * Các dòng chênh lệch: màn hình dùng ngày giảm dần, Excel dùng ngày tăng dần.
 * Cùng ngày thì sắp theo nhà xe → khách hàng → id. Có `page` thì chỉ lấy một trang;
 * tỉnh/thành (tra trong MISA) chỉ tính cho các dòng của trang đó.
 */
function carrierVariance(db, input, page = null, newestFirst = false) {
  const source = carrierVarianceSource(input);
  const paging = page ? 'LIMIT ? OFFSET ?' : '';
  const dateOrder = newestFirst ? 'DESC' : 'ASC';
  return db
    .prepare(
      `WITH rows AS MATERIALIZED (
       SELECT e.id, e.entry_date, em.full_name AS employee_name,
         COALESCE(ca.name, e.carrier) AS carrier,
         COALESCE(cu.customer_name, e.customer) AS customer, e.customer_key,
         e.spec, (e.standard_transport_fee * COALESCE(e.quantity, 1)) AS standard_fee, e.transport_fee AS actual_fee,
         e.transport_fee - (e.standard_transport_fee * COALESCE(e.quantity, 1)) AS difference, e.rate_variance_note,
         ROW_NUMBER() OVER (
           ORDER BY e.entry_date ${dateOrder}, COALESCE(ca.name, e.carrier) COLLATE NOCASE,
             COALESCE(cu.customer_name, e.customer) COLLATE NOCASE, e.id ASC
         ) AS position
       ${source.sql}
       ORDER BY position
       ${paging}
     )
     SELECT rows.*, COALESCE((
         SELECT province_city FROM misa_rows
          WHERE misa_rows.customer_key = rows.customer_key AND province_city <> ''
          ORDER BY document_date DESC, id DESC LIMIT 1
       ), '') AS province_city
       FROM rows ORDER BY position`,
    )
    .all(...source.params, ...(page ? [page.limit, page.offset] : []))
    .map((row) => ({
      id: Number(row.id),
      employeeName: row.employee_name || '',
      carrier: row.carrier,
      customer: row.customer,
      entryDate: row.entry_date,
      provinceCity: row.province_city || '',
      spec: row.spec || '—',
      actualFee: Number(row.actual_fee),
      standardFee: Number(row.standard_fee),
      difference: Number(row.difference),
      varianceNote: entryVarianceNote(row),
    }));
}

/** Số liệu tổng hợp trên toàn bộ kết quả lọc, không phụ thuộc trang đang xem. */
function carrierVarianceSummary(db, input) {
  const source = carrierVarianceSource(input);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS entries,
       COALESCE(SUM(e.transport_fee - (e.standard_transport_fee * COALESCE(e.quantity, 1))), 0) AS difference,
       COALESCE(SUM(e.transport_fee > (e.standard_transport_fee * COALESCE(e.quantity, 1))), 0) AS over_entries,
       COALESCE(SUM(CASE WHEN e.transport_fee > (e.standard_transport_fee * COALESCE(e.quantity, 1))
         THEN e.transport_fee - (e.standard_transport_fee * COALESCE(e.quantity, 1)) ELSE 0 END), 0) AS over_amount,
       COALESCE(SUM(e.transport_fee < (e.standard_transport_fee * COALESCE(e.quantity, 1))), 0) AS under_entries,
       COALESCE(SUM(CASE WHEN e.transport_fee < (e.standard_transport_fee * COALESCE(e.quantity, 1))
         THEN (e.standard_transport_fee * COALESCE(e.quantity, 1)) - e.transport_fee ELSE 0 END), 0) AS under_amount
     ${source.sql}`,
    )
    .get(...source.params);
  return {
    entries: Number(row.entries),
    difference: Number(row.difference),
    overEntries: Number(row.over_entries),
    overAmount: Number(row.over_amount),
    underEntries: Number(row.under_entries),
    underAmount: Number(row.under_amount),
  };
}

module.exports = { CARRIER_VARIANCE_PAGE_SIZE, carrierVariance, carrierVarianceSummary };
