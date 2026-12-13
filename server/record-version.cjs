'use strict';

const { HttpError } = require('./http.cjs');

// So sánh trong giao dịch ghi sau khi kiểm tra quyền trên bản ghi hiện tại.
function requireVersion(row, updatedAt, code, message) {
  if (row.updated_at !== updatedAt) throw new HttpError(409, message, code);
}

function nextVersion(row) {
  // Hai lần lưu trong cùng một mili giây vẫn phải có phiên bản khác nhau.
  return new Date(Math.max(Date.now(), (Date.parse(row.updated_at) || 0) + 1)).toISOString();
}

module.exports = { requireVersion, nextVersion };
