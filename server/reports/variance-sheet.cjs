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

const FIRST_DATA_ROW = 5;

// Chỉ giữ giá trị ở ô đầu của mỗi nhóm. Các ô bên dưới vẫn giữ kiểu và viền.
function mergeColumns(ws, items, columns, sameGroup) {
  for (let start = 0; start < items.length; ) {
    let end = start + 1;
    while (end < items.length && sameGroup(items[start], items[end])) {
      for (const column of columns) {
        set(ws, `${column}${FIRST_DATA_ROW + end}`, '', centered);
      }
      end += 1;
    }
    if (end - start > 1) {
      for (const column of columns) {
        merge(ws, `${column}${FIRST_DATA_ROW + start}:${column}${FIRST_DATA_ROW + end - 1}`);
      }
    }
    start = end;
  }
}

const sameDate = (a, b) => a.entryDate === b.entryDate;
const sameEmployee = (a, b) =>
  sameDate(a, b) && (a.employeeId ?? a.employeeName) === (b.employeeId ?? b.employeeName);
const sameCarrier = (a, b) =>
  sameEmployee(a, b) && (a.carrierId ?? a.carrier) === (b.carrierId ?? b.carrier);

function carrierVarianceSheet(items, input) {
  const ws = XLSX.utils.aoa_to_sheet([]);
  ws['!cols'] = [
    { wch: 7 },
    { wch: 14 },
    { wch: 25 },
    { wch: 26 },
    { wch: 50 },
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 42 },
  ];
  set(ws, 'A1', 'BÁO CÁO CHÊNH LỆCH CƯỚC NHÀ XE', {
    font: { name: 'Times New Roman', sz: 15, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'A1:J1');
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
  merge(ws, 'A2:J2');
  [
    'STT',
    'Ngày',
    'Nhân viên',
    'Nhà xe',
    'Khách hàng',
    'Quy cách',
    'Giá thiết lập',
    'Giá nhập',
    'Chênh lệch',
    'Ghi chú',
  ].forEach((value, index) => {
    set(ws, XLSX.utils.encode_cell({ r: 3, c: index }), value, heading);
  });
  let dayNumber = 0;
  items.forEach((item, index) => {
    if (index === 0 || !sameDate(items[index - 1], item)) dayNumber += 1;
    const values = [
      dayNumber,
      formatDate(item.entryDate),
      item.employeeName || 'Chưa gán',
      item.carrier,
      item.customer,
      item.spec,
      item.standardFee,
      item.actualFee,
      item.difference,
      item.varianceNote,
    ];
    values.forEach((value, column) => {
      set(
        ws,
        XLSX.utils.encode_cell({ r: FIRST_DATA_ROW - 1 + index, c: column }),
        value,
        [0, 1, 2, 3, 5].includes(column)
          ? centered
          : [6, 7].includes(column)
            ? { ...money, numFmt: FREIGHT_MONEY_FORMAT }
            : column === 8
              ? money
              : baseStyle,
      );
    });
  });
  mergeColumns(ws, items, ['A', 'B'], sameDate);
  mergeColumns(ws, items, ['C'], sameEmployee);
  mergeColumns(ws, items, ['D'], sameCarrier);

  const totalRow = FIRST_DATA_ROW - 1 + items.length;
  const totalDifference = items.reduce((sum, item) => sum + item.difference, 0);
  const totalBorder = { ...baseStyle.border, bottom: { style: 'thin', color: { rgb: '000000' } } };
  const totalLabel = { ...heading, border: totalBorder };
  for (let column = 0; column < 8; column += 1) {
    set(
      ws,
      XLSX.utils.encode_cell({ r: totalRow, c: column }),
      column === 0 ? 'TỔNG CHÊNH LỆCH' : '',
      totalLabel,
    );
  }
  merge(ws, `A${totalRow + 1}:H${totalRow + 1}`);
  set(ws, `I${totalRow + 1}`, totalDifference, {
    ...money,
    font: { name: 'Times New Roman', sz: 11, bold: true },
    border: totalBorder,
  });
  set(ws, `J${totalRow + 1}`, '', totalLabel);
  ws['!ref'] = `A1:J${totalRow + 1}`;
  return ws;
}

module.exports = { carrierVarianceSheet };
