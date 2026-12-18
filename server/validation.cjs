'use strict';

const { badRequest, isIsoDate } = require('./http.cjs');

function dates({ from, to }) {
  if ((from && !isIsoDate(from)) || (to && !isIsoDate(to)) || (from && to && from > to))
    throw badRequest('Khoảng ngày không hợp lệ.');
  return [from || '0001-01-01', to || '9999-12-31'];
}

function text(value, field, { max = 300, required = false } = {}) {
  const result = String(value ?? '').trim();
  if (required && !result) throw badRequest(`Vui lòng nhập ${field}.`);
  if (result.length > max) throw badRequest(`${field} không được dài quá ${max} ký tự.`);
  return result;
}

module.exports = { text, dates };
