'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { badRequest, notFound } = require('../http.cjs');
const { text } = require('../validation.cjs');

const DEFAULT_SPEC_KEY = '__all__';

function readInput(body) {
  const name = text(body.name, 'tên nhà xe', { required: true });
  return {
    name,
    contact: text(body.contact, 'người liên hệ'),
    phone: text(body.phone, 'số điện thoại', { max: 60 }),
    address: text(body.address, 'địa chỉ', { max: 500 }),
    deliveryPoint: text(body.deliveryPoint, 'điểm giao / bến xe', { max: 500 }),
    schedule: text(body.schedule, 'giờ xe chạy', { max: 300 }),
    note: text(body.note, 'ghi chú', { max: 1000 }),
    isActive: body.isActive !== false,
    key: normalizeSearchText(name),
  };
}

function money(value, field) {
  const result = Number(value);
  if (!Number.isInteger(result) || result < 0) {
    throw badRequest(`${field} phải là số nguyên không âm.`);
  }
  return result;
}

function readRateInput(body) {
  const isDefault = body.isDefault === true;
  const spec = isDefault ? 'Tất cả' : text(body.spec, 'quy cách', { required: true, max: 200 });
  return {
    spec,
    specKey: isDefault ? DEFAULT_SPEC_KEY : normalizeSearchText(spec),
    isDefault,
    transportFee: money(body.transportFee, 'Cước vận chuyển'),
    gateFee: money(body.gateFee, 'Phí vào cổng'),
    note: text(body.note, 'ghi chú', { max: 1000 }),
  };
}

function load(db, id) {
  const row = db.prepare('SELECT * FROM carriers WHERE id = ?').get(id);
  if (!row) throw notFound('Không tìm thấy nhà xe.');
  return row;
}

module.exports = { readInput, readRateInput, load };
