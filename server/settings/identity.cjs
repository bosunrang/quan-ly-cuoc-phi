'use strict';

const { text } = require('../validation.cjs');
const { badRequest } = require('../http.cjs');

const MAX_LOGO_LENGTH = 1_500_000;

function logo(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value === '/icon.png') return value;
  if (typeof value !== 'string' || value.length > MAX_LOGO_LENGTH) {
    throw badRequest('Logo quá lớn. Vui lòng chọn ảnh nhỏ hơn 1 MB.');
  }
  if (!/^data:image\/(png|jpeg|webp);base64,/i.test(value)) {
    throw badRequest('Logo phải là ảnh PNG, JPG hoặc WebP.');
  }
  return value;
}

function toApi(row) {
  return {
    companyName: row.company_name,
    companyAddress: row.company_address,
    displayName: row.display_name,
    tagline: row.tagline,
    logoDataUrl: row.logo_data_url ?? null,
  };
}

function readSettings(input) {
  return {
    companyName: text(input.companyName, 'Tên doanh nghiệp', { max: 200 }),
    companyAddress: text(input.companyAddress, 'Địa chỉ', { max: 400 }),
    displayName: text(input.displayName, 'Tên hiển thị', { max: 80 }),
    tagline: text(input.tagline, 'Dòng phụ', { max: 120 }),
    logoDataUrl: logo(input.logoDataUrl),
  };
}

module.exports = { readSettings, toApi };
