'use strict';

const XLSX = require('xlsx-js-style');
const { badRequest } = require('../http.cjs');
const { formatDate, baseStyle, set, merge } = require('./format.cjs');
const { employeeCosts } = require('./rows.cjs');
const { dailySheet } = require('./daily-sheet.cjs');

function dailySummarySheet(data, input, employees) {
  const ws = XLSX.utils.aoa_to_sheet([]);
  const summaryBaseStyle = { ...baseStyle, font: { name: 'Times New Roman', sz: 12 } };
  const summaryCentered = {
    ...summaryBaseStyle,
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  };
  const summaryMoney = {
    ...summaryBaseStyle,
    alignment: { horizontal: 'right', vertical: 'center' },
    numFmt: '#,##0',
  };
  const summaryHeading = {
    ...summaryCentered,
    font: { name: 'Times New Roman', sz: 12, bold: true },
  };
  const companyName = data.company.company_name || 'CÔNG TY';
  const companyAddress = data.company.company_address || '';
  const rows = employees.map((employee) => ({
    employee,
    ...employeeCosts(data, employee.id),
  }));
  ws['!cols'] = [
    { wch: 7.5 },
    { wch: 28 },
    { wch: 19 },
    { wch: 17 },
    { wch: 17 },
    { wch: 17 },
    { wch: 21 },
  ];
  set(ws, 'A1', companyName, {
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  });
  merge(ws, 'A1:C2');
  set(ws, 'E1', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', {
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'E1:G1');
  set(ws, 'E2', 'Độc lập - Tự do - Hạnh phúc', {
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'E2:G2');
  set(ws, 'A4', 'BẢNG TỔNG HỢP CƯỚC NHÂN VIÊN', {
    font: { name: 'Times New Roman', sz: 18, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'A4:G4');
  set(ws, 'A5', `Từ ngày ${formatDate(input.from)} đến ngày ${formatDate(input.to)}`, {
    font: { name: 'Times New Roman', sz: 12, italic: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'A5:G5');
  const companyInfo = { font: { name: 'Times New Roman', sz: 12 } };
  set(ws, 'A7', `Đơn vị: ${companyName}`, companyInfo);
  merge(ws, 'A7:G7');
  set(ws, 'A8', `Địa chỉ: ${companyAddress}`, companyInfo);
  merge(ws, 'A8:G8');
  [
    'STT',
    'Nhân viên',
    'Cước vận chuyển',
    'Phí vào cổng',
    'Tiền xăng',
    'Chi phí khác',
    'Tổng cộng',
  ].forEach((value, index) => {
    set(ws, XLSX.utils.encode_cell({ r: 9, c: index }), value, summaryHeading);
  });
  rows.forEach((row, index) => {
    const values = [
      index + 1,
      row.employee.full_name,
      row.transport,
      row.gate,
      row.fuel,
      row.fuelOther,
      row.total,
    ];
    values.forEach((value, column) => {
      set(
        ws,
        XLSX.utils.encode_cell({ r: 10 + index, c: column }),
        value,
        column === 0 ? summaryCentered : column === 1 ? summaryBaseStyle : summaryMoney,
      );
    });
  });
  const totalRow = 10 + rows.length;
  const totals = rows.reduce(
    (sum, row) => ({
      transport: sum.transport + row.transport,
      gate: sum.gate + row.gate,
      fuel: sum.fuel + row.fuel,
      extra: sum.extra + row.fuelOther,
      total: sum.total + row.total,
    }),
    { transport: 0, gate: 0, fuel: 0, extra: 0, total: 0 },
  );
  const totalStyle = {
    ...summaryHeading,
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  };
  set(ws, XLSX.utils.encode_cell({ r: totalRow, c: 0 }), 'TỔNG CỘNG', totalStyle);
  set(ws, XLSX.utils.encode_cell({ r: totalRow, c: 1 }), '', totalStyle);
  merge(ws, `A${totalRow + 1}:B${totalRow + 1}`);
  [totals.transport, totals.gate, totals.fuel, totals.extra, totals.total].forEach(
    (value, index) => {
      set(ws, XLSX.utils.encode_cell({ r: totalRow, c: index + 2 }), value, {
        ...summaryMoney,
        font: { name: 'Times New Roman', sz: 12, bold: true },
      });
    },
  );
  const grandTotalRow = totalRow + 2;
  set(ws, XLSX.utils.encode_cell({ r: grandTotalRow, c: 4 }), 'TỔNG THANH TOÁN', totalStyle);
  set(ws, XLSX.utils.encode_cell({ r: grandTotalRow, c: 5 }), '', totalStyle);
  merge(ws, `E${grandTotalRow + 1}:F${grandTotalRow + 1}`);
  set(ws, XLSX.utils.encode_cell({ r: grandTotalRow, c: 6 }), totals.total, {
    ...summaryMoney,
    font: { name: 'Times New Roman', sz: 12, bold: true },
  });
  ws['!rows'] = [{ hpt: 18 }, { hpt: 18 }, {}, { hpt: 24 }];
  ws['!ref'] = `A1:G${grandTotalRow + 1}`;
  return ws;
}

function uniqueSheetName(name, used) {
  const base =
    String(name || 'Chưa gán nhân viên')
      .replace(/[\\/?*[\]:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Chưa gán nhân viên';
  const usedKeys = new Set([...used].map((value) => String(value).toLocaleLowerCase('vi-VN')));
  let candidate = base;
  let suffix = 2;
  while (usedKeys.has(candidate.toLocaleLowerCase('vi-VN'))) {
    const suffixText = ` (${suffix})`;
    candidate = `${base.slice(0, 31 - suffixText.length)}${suffixText}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

/** Một workbook duy nhất phục vụ cả tải Excel và in PDF. */
function employeeReportWorkbook(data, input, selected, type) {
  const workbook = XLSX.utils.book_new();
  // Chỉ còn bảng kê theo khoảng ngày; báo cáo năm đã được bỏ.
  if (type === 'daily') {
    if (!selected.length) throw badRequest('Không có nhân viên để xuất báo cáo.');
    if (input.employeeId) {
      XLSX.utils.book_append_sheet(workbook, dailySheet(data, input, selected[0]), 'Bảng kê cước');
    } else {
      XLSX.utils.book_append_sheet(workbook, dailySummarySheet(data, input, selected), 'Tổng hợp');
      const usedNames = new Set(workbook.SheetNames);
      for (const employee of selected) {
        XLSX.utils.book_append_sheet(
          workbook,
          dailySheet(data, input, employee),
          uniqueSheetName(employee.full_name, usedNames),
        );
      }
    }
  } else throw badRequest('Loại báo cáo không hợp lệ.');
  return workbook;
}

module.exports = { uniqueSheetName, employeeReportWorkbook };
