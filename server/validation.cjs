'use strict';

const { badRequest } = require('./http.cjs');

function text(value, field, { max = 300, required = false } = {}) {
  const result = String(value ?? '').trim();
  if (required && !result) throw badRequest(`Vui lòng nhập ${field}.`);
  if (result.length > max) throw badRequest(`${field} không được dài quá ${max} ký tự.`);
  return result;
}

module.exports = { text };
