'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { HttpError } = require('../http.cjs');
const { customerForEntry } = require('./catalog.cjs');

/** Một nhóm MISA trên form là toàn bộ hàng của khách trong một ngày chứng từ. */
function misaOrderUsage(db, customerId, customerKey, from, to, excludedEntryId = 0) {
  const rows = db
    .prepare(
      `SELECT misa_document_date, entry_date FROM entries
       WHERE (customer_id = ? OR (customer_id IS NULL AND customer_key = ?))
         AND misa_document_date BETWEEN ? AND ? AND id <> ?
       ORDER BY entry_date DESC, id DESC`,
    )
    .all(customerId, customerKey, from, to, excludedEntryId);
  const used = new Map();
  for (const row of rows) {
    if (!used.has(row.misa_document_date)) used.set(row.misa_document_date, row.entry_date);
  }
  return used;
}

/** Kiểm tra trong giao dịch ghi, áp dụng cho cả Admin và mọi hình thức giao hàng. */
function ensureMisaOrderAvailable(db, body, input, before = null) {
  if (!input.misaDocumentDate) return;
  const customerId = customerForEntry(db, body, input.customer)?.id ?? null;
  const customerKey = normalizeSearchText(input.customer);
  const sameCustomer = before?.customer_id
    ? before.customer_id === customerId
    : before?.customer_key === customerKey;
  // Phiếu cũ giữ nguyên đơn đã chọn vẫn sửa được, kể cả dữ liệu từng bị nhập trùng.
  if (before && sameCustomer && before.misa_document_date === input.misaDocumentDate) return;
  const usedOn = misaOrderUsage(
    db,
    customerId,
    customerKey,
    input.misaDocumentDate,
    input.misaDocumentDate,
    before?.id ?? 0,
  ).get(input.misaDocumentDate);
  if (usedOn) {
    throw new HttpError(
      409,
      `Đơn MISA ngày ${input.misaDocumentDate.split('-').reverse().join('/')} đã được dùng trong phiếu giao hàng ngày ${usedOn.split('-').reverse().join('/')}. Vui lòng chọn đơn khác.`,
      'MISA_ORDER_USED',
    );
  }
}

function dateOffset(iso, offset) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function formatQuantity(value) {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);
}

function shortProductName(value) {
  const name = String(value ?? '').trim();
  const match = /\(([^()]+)\)/.exec(name);
  return (match?.[1] ?? name).trim();
}

module.exports = {
  misaOrderUsage,
  dateOffset,
  formatQuantity,
  shortProductName,
  ensureMisaOrderAvailable,
};
