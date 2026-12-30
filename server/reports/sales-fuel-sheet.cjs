'use strict';

const XLSX = require('xlsx-js-style');
const {
  set,
  merge,
  baseStyle,
  centered,
  formatDate,
  setReportHeaderHeights,
  wrappedTextLineCount,
  wrappedRowHeight,
} = require('./format.cjs');
const { uniqueSheetName } = require('./workbook.cjs');

const font = { name: 'Times New Roman', sz: 12 };
const bold = { ...font, bold: true };
const body = { ...baseStyle, font };
const mid = { ...centered, font };
const header = { ...mid, font: bold };
const money = { ...mid, numFmt: '#,##0' };
const kmStyle = { ...mid, numFmt: '#,##0.00' };
const totalKm = { ...mid, numFmt: '#,##0.0' };
const caption = { font: bold, alignment: mid.alignment };
const summaryWidths = [5.42578125, 13.57, 42.14, 42.14, 11.5, 8.4, 10.6, 13.5];
const detailWidths = [
  5.42578125, 13.5703125, 35.140625, 35.140625, 34, 11.42578125, 8.42578125, 14, 10.5703125,
  13.42578125,
];
const lastColumn = (ws) => XLSX.utils.encode_col(ws['!cols'].length - 1);
// Mẫu chi tiết dùng 33,95 pt cho hai dòng, thêm 15 pt cho mỗi dòng tiếp theo.
const detailRowHeight = (cells) => Math.max(30, wrappedRowHeight(cells) - 0.05);

function form(company, input, name) {
  const ws = XLSX.utils.aoa_to_sheet([]);
  ws['!cols'] = (name ? detailWidths : summaryWidths).map((width) => ({ width }));
  const end = lastColumn(ws);
  const unit = company.company_name || 'CÔNG TY';
  const address = company.company_address || '';
  const line = (range, value, style) => {
    set(ws, range.split(':')[0], value, style);
    merge(ws, range);
  };
  line('A1:C2', unit, caption);
  const start = name ? 'F' : 'D';
  line(
    `${start}1:${end}1`,
    'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    name ? { ...caption, alignment: { ...caption.alignment, wrapText: false } } : caption,
  );
  line(`${start}2:${end}2`, 'Độc lập - Tự do - Hạnh phúc', caption);
  line(
    `A4:${end}4`,
    name ? 'BẢNG CHI TIẾT TIỀN XĂNG NHÂN VIÊN KINH DOANH' : 'BẢNG TỔNG HỢP TIỀN XĂNG KINH DOANH',
    { ...caption, font: { ...bold, sz: 18 } },
  );
  line(`A5:${end}5`, `Từ ngày ${formatDate(input.from)} đến ngày ${formatDate(input.to)}`, {
    ...caption,
    font: { ...font, italic: true },
  });
  setReportHeaderHeights(ws, name ? 11 : 10);
  if (name) ws['!rows'][10] = { hpt: 33.95 };
  const info = [`Đơn vị: ${unit}`, `Địa chỉ: ${address}`];
  if (name) info.push(`Nhân viên: ${name}`);
  for (const [i, text] of info.entries()) {
    const row = 7 + i;
    line(`A${row}:${end}${row}`, text, { font, alignment: body.alignment });
    if (wrappedTextLineCount(text, 120) > 1)
      ws['!rows'][row - 1] = { hpt: wrappedRowHeight([[text, 120]]) };
  }
  return ws;
}

function footer(ws, { first, last, kmColumn, feeColumn, detail, tenths, totalFee }) {
  const index = last + 2;
  const end = lastColumn(ws);
  const totals = [
    ['Tổng quãng đường', tenths / 10, '#,##0.0" km"'],
    ['Tổng tiền xăng', totalFee, '#,##0'],
    ['TỔNG TIỀN', totalFee, '#,##0'],
  ];
  const labelStyle = {
    ...header,
    font: { ...bold, sz: 11 },
    alignment: { ...header.alignment, horizontal: 'left' },
  };
  totals.forEach(([label, value, numFmt], i) => {
    const row = index + i;
    if (detail) ws['!rows'][row - 1] = { hpt: 15.75 };
    set(ws, 'A' + row, label, labelStyle);
    set(ws, 'B' + row, '', labelStyle);
    merge(ws, `A${row}:B${row}`);
    set(ws, 'C' + row, value, {
      ...body,
      alignment: { horizontal: 'right', vertical: 'center' },
      font: i === 2 ? bold : font,
      numFmt,
    });
  });
  // Một giá trị tiền cho mỗi ngày. Tổng km dùng số đã làm tròn từng ngày trong lịch sử.
  ws['C' + index].f = `ROUND(SUM(${kmColumn}${first}:${kmColumn}${last}),1)`;
  ws['C' + (index + 1)].f = `SUM(${feeColumn}${first}:${feeColumn}${last})`;
  ws['C' + (index + 2)].f = 'C' + (index + 1);
  const dateRow = index + 4,
    sign = index + 5;
  const signer = detail ? 'I' : 'F';
  if (detail) {
    ws['!rows'][dateRow - 1] = { hpt: 15 };
    ws['!rows'][sign - 1] = { hpt: 15.75 };
  }
  set(ws, signer + dateRow, 'Ngày… tháng… năm…', { ...caption, font: { ...font, italic: true } });
  merge(ws, `${signer}${dateRow}:${end}${dateRow}`);
  set(ws, 'A' + sign, 'Giám Đốc Duyệt', caption);
  merge(ws, `A${sign}:${detail ? 'B' : 'C'}${sign}`);
  set(ws, 'D' + sign, 'Kế Toán', caption);
  if (detail) merge(ws, `D${sign}:E${sign}`);
  set(ws, signer + sign, 'Người lập', caption);
  merge(ws, `${signer}${sign}:${end}${sign}`);
  ws['!ref'] = `A1:${end}${sign}`;
  return ws;
}

function detailSheet(company, input, person) {
  const ws = form(company, input, `${person.name} · ${person.code}`);
  const dayColumns = 'ABFHIJ';
  [
    'STT',
    'Ngày',
    'Điểm đi',
    'Điểm đến',
    'Hoạt động',
    'Phương tiện',
    'Km',
    'Tổng km',
    'Giá xăng',
    'Tiền xăng',
  ].forEach((text, i) => {
    set(ws, XLSX.utils.encode_col(i) + 11, text, header);
  });
  const firstRow = 12;
  let row = firstRow;
  for (const [i, day] of person.days.entries()) {
    const first = row;
    for (const leg of day.legs) {
      if (row > first) for (const col of dayColumns) set(ws, col + row, '', mid);
      set(ws, 'C' + row, leg.from, body);
      set(ws, 'D' + row, leg.to, body);
      set(ws, 'E' + row, leg.activity ?? '', body);
      set(ws, 'G' + row, leg.km, kmStyle);
      ws['!rows'][row - 1] = {
        hpt: detailRowHeight([
          [leg.from, 29],
          [leg.to, 29],
          [leg.activity, 27],
        ]),
      };
      row++;
    }
    set(ws, 'A' + first, i + 1, mid);
    set(ws, 'B' + first, formatDate(day.date), mid);
    set(ws, 'F' + first, day.vehicle, mid);
    set(ws, 'H' + first, day.distanceKm, totalKm);
    set(ws, 'I' + first, day.fuelPrice, money);
    set(ws, 'J' + first, day.totalFee, money);
    if (row - first > 1) for (const col of dayColumns) merge(ws, `${col}${first}:${col}${row - 1}`);
  }
  return footer(ws, {
    first: firstRow,
    last: row - 1,
    kmColumn: 'H',
    feeColumn: 'J',
    detail: true,
    tenths: person.tenths,
    totalFee: person.totalFee,
  });
}

function summarySheet(company, input, people) {
  const ws = form(company, input);
  const columns = [
    ['A', mid],
    ['B', mid],
    ['C', mid],
    ['D', mid],
    ['E', totalKm, 'F'],
    ['G', money, 'H'],
  ];
  let row = 10,
    tenths = 0,
    total = 0;
  function write(values, heading) {
    for (const [i, [key, cellStyle, end]] of columns.entries()) {
      const style = heading ? header : cellStyle;
      set(ws, key + row, values[i], style);
      if (end) {
        set(ws, end + row, '', style);
        merge(ws, `${key}${row}:${end}${row}`);
      }
    }
    if (!heading)
      ws['!rows'][row - 1] = {
        hpt: wrappedRowHeight([
          [values[1], 13],
          [values[2], 37],
        ]),
      };
    row++;
  }
  write(['STT', 'Mã CRM', 'Nhân viên', 'Số ngày đã lưu', 'Tổng km', 'Tiền xăng'], true);
  const first = row;
  for (const [i, p] of people.entries()) {
    write([i + 1, p.code, p.name, p.days.length, p.tenths / 10, p.totalFee]);
    tenths += p.tenths;
    total += p.totalFee;
  }
  return footer(ws, {
    first,
    last: row - 1,
    kmColumn: 'E',
    feeColumn: 'G',
    detail: false,
    tenths,
    totalFee: total,
  });
}

function salesFuelWorkbook({ items, company }, input) {
  const groups = new Map();
  for (const day of items) {
    const person = groups.get(day.code) ?? { days: [], code: day.code, tenths: 0, totalFee: 0 };
    person.name = day.name;
    person.days.push(day);
    person.tenths += Math.round(day.distanceKm * 10);
    person.totalFee += day.totalFee;
    groups.set(day.code, person);
  }
  const people = [...groups.values()].sort(
    (a, b) => a.name.localeCompare(b.name, 'vi') || a.code.localeCompare(b.code),
  );
  const book = XLSX.utils.book_new();
  if (!input.code)
    XLSX.utils.book_append_sheet(book, summarySheet(company, input, people), 'Tổng hợp');
  const used = new Set(book.SheetNames);
  for (const person of people) {
    const name = input.code
      ? 'Bảng kê xăng'
      : uniqueSheetName(person.code + ' - ' + person.name, used);
    XLSX.utils.book_append_sheet(book, detailSheet(company, input, person), name);
  }
  return book;
}
module.exports = { salesFuelWorkbook };
