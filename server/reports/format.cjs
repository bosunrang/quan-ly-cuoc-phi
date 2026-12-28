'use strict';

const XLSX = require('xlsx-js-style');

const number = (value) => Number(value || 0);
// Excel vẫn lưu số 0 để tính toán, nhưng hiển thị cước miễn phí bằng dấu gạch.
const FREIGHT_MONEY_FORMAT = '#,##0;-#,##0;"-"';

const formatDate = (value) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
const baseStyle = {
  font: { name: 'Times New Roman', sz: 11 },
  alignment: { vertical: 'center', wrapText: true },
  border: {
    top: { style: 'thin', color: { rgb: '000000' } },
    bottom: { style: 'thin', color: { rgb: '000000' } },
    left: { style: 'thin', color: { rgb: '000000' } },
    right: { style: 'thin', color: { rgb: '000000' } },
  },
};
const centered = {
  ...baseStyle,
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
};
const money = {
  ...baseStyle,
  alignment: { horizontal: 'right', vertical: 'center' },
  numFmt: '#,##0',
};
const heading = { ...centered, font: { name: 'Times New Roman', sz: 11, bold: true } };

function set(ws, cell, value, style) {
  const type = typeof value === 'number' ? 'n' : typeof value === 'boolean' ? 'b' : 's';
  ws[cell] = { t: type, v: value, s: style };
}
function merge(ws, range) {
  ws['!merges'] ??= [];
  ws['!merges'].push(XLSX.utils.decode_range(range));
}
// Bảng kê cước và xăng dùng chung chiều cao phần đầu, các dòng ngắn để Excel tự căn.
function setReportHeaderHeights(ws, headerRow = 11) {
  ws['!rows'] ??= [];
  const rows = ws['!rows'];
  rows[0] = { hpt: 18 };
  rows[1] = { hpt: 18 };
  rows[3] = { hpt: 25.5 };
  rows[headerRow - 1] = { hpt: 34 };
}
function wrappedTextLineCount(value, columnWidth) {
  const charactersPerLine = Math.max(8, Math.floor(columnWidth - 2));
  return String(value || '')
    .split(/\r?\n/)
    .reduce((count, line) => count + Math.max(1, Math.ceil(line.length / charactersPerLine)), 0);
}
function wrappedRowHeight(cells) {
  const height = cells.reduce((maximum, [value, width, rowSpan = 1]) => {
    const lines = wrappedTextLineCount(value, width);
    // Nội dung của ô gộp được trải trên tổng chiều cao các dòng trong vùng gộp.
    // Với ô thường, cộng khoảng đệm để ký tự có dấu không sát viền trên/dưới.
    const required = Math.ceil((lines * 15 + 4) / Math.max(1, rowSpan));
    return Math.max(maximum, required);
  }, 30);
  // 409 pt là giới hạn chiều cao một dòng của Excel.
  return Math.min(409, height);
}

module.exports = {
  FREIGHT_MONEY_FORMAT,
  number,
  formatDate,
  baseStyle,
  set,
  merge,
  setReportHeaderHeights,
  wrappedTextLineCount,
  wrappedRowHeight,
  centered,
  money,
  heading,
};
