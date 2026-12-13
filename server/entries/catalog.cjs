'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { badRequest } = require('../http.cjs');

function customerForEntry(db, body, customerName) {
  const requestedId = Number(body.customerId);
  const customer =
    Number.isInteger(requestedId) && requestedId > 0
      ? db.prepare('SELECT * FROM customers WHERE id = ?').get(requestedId)
      : db
          .prepare('SELECT * FROM customers WHERE customer_key = ?')
          .get(normalizeSearchText(customerName));
  if (!customer) return null;
  if (normalizeSearchText(customer.customer_name) !== normalizeSearchText(customerName)) {
    throw badRequest('Khách hàng không khớp với dữ liệu đã chọn.');
  }
  return customer;
}

/** Nhà xe của phiếu: theo mã đã chọn trên form, hoặc theo tên khi chưa có mã. */
function carrierForEntry(db, body, carrierName) {
  const requestedId = Number(body.carrierId);
  const carrier =
    Number.isInteger(requestedId) && requestedId > 0
      ? db.prepare('SELECT id, name FROM carriers WHERE id = ?').get(requestedId)
      : db
          .prepare('SELECT id, name FROM carriers WHERE carrier_key = ?')
          .get(normalizeSearchText(carrierName));
  if (!carrier) return null;
  if (normalizeSearchText(carrier.name) !== normalizeSearchText(carrierName)) {
    throw badRequest('Nhà xe không khớp với dữ liệu đã chọn.');
  }
  return carrier;
}

function recipientList(value) {
  const seen = new Set();
  return String(value ?? '')
    .split(/[;,\n]+/)
    .map((item) => item.trim())
    .filter((item) => {
      const key = normalizeSearchText(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function appendRecipient(existing, next) {
  const values = recipientList(existing);
  const key = normalizeSearchText(next);
  if (key && !values.some((value) => normalizeSearchText(value) === key)) {
    values.push(next);
  }
  return values.join(', ');
}

/** Mã danh mục lưu trên phiếu; null khi khách hàng/nhà xe chưa có trong danh mục. */
function catalogIdsForEntry(db, body, input, delivery) {
  return {
    customerId: delivery?.customerId ?? customerForEntry(db, body, input.customer)?.id ?? null,
    carrierId:
      input.deliveryMethod === 'direct'
        ? null
        : (delivery?.carrierId ?? carrierForEntry(db, body, input.carrier)?.id ?? null),
  };
}

module.exports = {
  customerForEntry,
  carrierForEntry,
  appendRecipient,
  recipientList,
  catalogIdsForEntry,
};
