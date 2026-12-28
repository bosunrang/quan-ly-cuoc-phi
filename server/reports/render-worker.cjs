'use strict';

const { parentPort } = require('node:worker_threads');
const XLSX = require('xlsx-js-style');
const { employeeReportWorkbook } = require('./workbook.cjs');
const { salesFuelWorkbook } = require('./sales-fuel-sheet.cjs');
const { carrierVarianceSheet } = require('./variance-sheet.cjs');
const { landscapeWorkbookBase64, worksheetForPrint } = require('./print.cjs');
const { HttpError } = require('../http.cjs');

// Chỉ xử lý dữ liệu đã lọc theo quyền. Worker không mở kết nối tới CSDL.
function render({ kind, input, type, data, selected, items }) {
  if (kind === 'variance') {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, carrierVarianceSheet(items, input), 'Chênh lệch cước');
    return {
      contentBase64: XLSX.write(workbook, { type: 'base64', bookType: 'xlsx', compression: true }),
    };
  }
  const workbook =
    type === 'sales-fuel'
      ? salesFuelWorkbook(data, input)
      : employeeReportWorkbook(data, input, selected, type);
  if (kind === 'print') {
    return {
      sheets: workbook.SheetNames.map((name) => worksheetForPrint(workbook.Sheets[name], name)),
    };
  }
  return {
    contentBase64: landscapeWorkbookBase64(workbook, { hideGridLines: type === 'sales-fuel' }),
    sheetCount: workbook.SheetNames.length,
  };
}

parentPort.on('message', ({ id, job }) => {
  try {
    parentPort.postMessage({ id, result: render(job) });
  } catch (error) {
    parentPort.postMessage({
      id,
      error: { message: error.message, status: error instanceof HttpError ? error.status : null },
    });
  }
});
