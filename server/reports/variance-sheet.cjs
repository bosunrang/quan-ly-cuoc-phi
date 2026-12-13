'use strict';

const XLSX = require('xlsx-js-style');
const {
  FREIGHT_MONEY_FORMAT,
  formatDate,
  baseStyle,
  centered,
  money,
  heading,
  set,
  merge,
} = require('./format.cjs');

function carrierVarianceSheet(items, input) {
  const ws = XLSX.utils.aoa_to_sheet([]);
  ws['!cols'] = [
    { wch: 7 },
    { wch: 14 },
    { wch: 25 },
    { wch: 22 },
    { wch: 32 },
    { wch: 18 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 46 },
  ];
  set(ws, 'A1', 'BÁO CÁO CHÊNH LỆCH CƯỚC NHÀ XE', {
    font: { name: 'Times New Roman', sz: 15, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'A1:K1');
  set(
    ws,
    'A2',
    input.all
      ? 'Toàn bộ thời gian'
      : `Từ ngày ${formatDate(input.from)} đến ngày ${formatDate(input.to)}`,
    {
      font: { name: 'Times New Roman', sz: 11, italic: true },
      alignment: { horizontal: 'center' },
    },
  );
  merge(ws, 'A2:K2');
  [
    'STT',
    'Ngày',
    'Nhân viên',
    'Nhà xe',
    'Khách hàng',
    'Tỉnh/TP',
    'Quy cách',
    'Giá thiết lập',
    'Giá nhập',
    'Chênh lệch',
    'Ghi chú',
  ].forEach((value, index) => {
    set(ws, XLSX.utils.encode_cell({ r: 3, c: index }), value, heading);
  });
  items.forEach((item, index) => {
    const values = [
      index + 1,
      formatDate(item.entryDate),
      item.employeeName || 'Chưa gán',
      item.carrier,
      item.customer,
      item.provinceCity || '',
      item.spec,
      item.standardFee,
      item.actualFee,
      item.difference,
      item.varianceNote,
    ];
    values.forEach((value, column) => {
      set(
        ws,
        XLSX.utils.encode_cell({ r: 4 + index, c: column }),
        value,
        [0, 1, 2, 3, 5, 6].includes(column)
          ? centered
          : [7, 8].includes(column)
            ? { ...money, numFmt: FREIGHT_MONEY_FORMAT }
            : column === 9
              ? money
              : baseStyle,
      );
    });
  });
  const totalRow = 4 + items.length;
  const totalDifference = items.reduce((sum, item) => sum + item.difference, 0);
  const totalBorder = { ...baseStyle.border, bottom: { style: 'thin', color: { rgb: '000000' } } };
  const totalLabel = { ...heading, border: totalBorder };
  for (let column = 0; column < 9; column += 1) {
    set(
      ws,
      XLSX.utils.encode_cell({ r: totalRow, c: column }),
      column === 0 ? 'TỔNG CHÊNH LỆCH' : '',
      totalLabel,
    );
  }
  merge(ws, `A${totalRow + 1}:I${totalRow + 1}`);
  set(ws, `J${totalRow + 1}`, totalDifference, {
    ...money,
    font: { name: 'Times New Roman', sz: 11, bold: true },
    border: totalBorder,
  });
  set(ws, `K${totalRow + 1}`, '', totalLabel);
  ws['!ref'] = `A1:K${totalRow + 1}`;
  return ws;
}

module.exports = { carrierVarianceSheet };
