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
const caption = { font: bold, alignment: mid.alignment };
const widths = [5.42578125, 13.57, 42.14, 42.14, 11.5, 8.4, 10.6, 13.5];

function form(company, input, name) {
  const ws = XLSX.utils.aoa_to_sheet([]);
  ws['!cols'] = widths.map((width) => ({ width }));
  const unit = company.company_name || 'CÔNG TY';
  const address = company.company_address || '';
  const line = (range, value, style) => {
    set(ws, range.split(':')[0], value, style);
    merge(ws, range);
  };
  line('A1:C2', unit, caption);
  line('D1:H1', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', caption);
  line('D2:H2', 'Độc lập - Tự do - Hạnh phúc', caption);
  line(
    'A4:H4',
    name ? 'BẢNG CHI TIẾT TIỀN XĂNG NHÂN VIÊN KINH DOANH' : 'BẢNG TỔNG HỢP TIỀN XĂNG KINH DOANH',
    { ...caption, font: { ...bold, sz: 18 } },
  );
  line('A5:H5', `Từ ngày ${formatDate(input.from)} đến ngày ${formatDate(input.to)}`, {
    ...caption,
    font: { ...font, italic: true },
  });
  setReportHeaderHeights(ws, name ? 11 : 10);
  const info = [`Đơn vị: ${unit}`, `Địa chỉ: ${address}`];
  if (name) info.push(`Nhân viên: ${name}`);
  for (const [i, text] of info.entries()) {
    const row = 7 + i;
    line(`A${row}:H${row}`, text, { font, alignment: body.alignment });
    if (wrappedTextLineCount(text, 120) > 1)
      ws['!rows'][row - 1] = { hpt: wrappedRowHeight([[text, 120]]) };
  }
  return ws;
}

function footer(ws, index, distanceKm, totalFee, first, last, column) {
  const totals = [
    ['Tổng km', distanceKm, '#,##0.0'],
    ['Tiền xăng', totalFee, '#,##0'],
    ['TỔNG TIỀN', totalFee, '#,##0'],
  ];
  const labelStyle = { ...header, alignment: { ...header.alignment, horizontal: 'left' } };
  totals.forEach(([label, value, numFmt], i) => {
    const row = index + i;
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
  ws['C' + (index + 1)].f = `SUM(${column}${first}:${column}${last})`;
  ws['C' + (index + 2)].f = 'C' + (index + 1);
  const dateRow = index + 4,
    sign = index + 5;
  set(ws, 'F' + dateRow, 'Ngày… tháng… năm…', { ...caption, font: { ...font, italic: true } });
  merge(ws, `F${dateRow}:H${dateRow}`);
  set(ws, 'A' + sign, 'Giám Đốc Duyệt', caption);
  merge(ws, `A${sign}:C${sign}`);
  set(ws, 'D' + sign, 'Kế Toán', caption);
  set(ws, 'F' + sign, 'Người lập', caption);
  merge(ws, `F${sign}:H${sign}`);
  ws['!ref'] = `A1:H${sign}`;
  return ws;
}

function detailSheet(company, input, person) {
  const ws = form(company, input, `${person.name} · ${person.code}`);
  ['STT', 'Ngày', 'Điểm đi', 'Điểm đến', 'Phương tiện', 'Km', 'Giá xăng', 'Tiền xăng'].forEach(
    (text, i) => {
      set(ws, 'ABCDEFGH'[i] + 11, text, header);
    },
  );
  let row = 12;
  for (const [i, day] of person.days.entries()) {
    const first = row;
    for (const leg of day.legs) {
      if (row > first) for (const col of 'ABEGH') set(ws, col + row, '', mid);
      set(ws, 'C' + row, leg.from, body);
      set(ws, 'D' + row, leg.to, body);
      set(ws, 'F' + row, leg.km, kmStyle);
      ws['!rows'][row - 1] = {
        hpt: wrappedRowHeight([
          [leg.from, 35],
          [leg.to, 35],
        ]),
      };
      row++;
    }
    set(ws, 'A' + first, i + 1, mid);
    set(ws, 'B' + first, formatDate(day.date), mid);
    set(ws, 'E' + first, day.vehicle, mid);
    set(ws, 'G' + first, day.fuelPrice, money);
    set(ws, 'H' + first, day.totalFee, money);
    if (row - first > 1) for (const col of 'ABEGH') merge(ws, `${col}${first}:${col}${row - 1}`);
  }
  return footer(ws, row + 1, person.tenths / 10, person.totalFee, 12, row - 1, 'H');
}

function summarySheet(company, input, people) {
  const ws = form(company, input);
  const columns = [
    ['A', mid],
    ['B', mid],
    ['C', mid],
    ['D', mid],
    ['E', { ...mid, numFmt: '#,##0.0' }, 'F'],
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
  for (const [i, p] of people.entries()) {
    write([i + 1, p.code, p.name, p.days.length, p.tenths / 10, p.totalFee]);
    tenths += p.tenths;
    total += p.totalFee;
  }
  return footer(ws, row + 1, tenths / 10, total, 11, row - 1, 'G');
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
