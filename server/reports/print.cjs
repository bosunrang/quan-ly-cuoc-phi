'use strict';

const XLSX = require('xlsx-js-style');
const { strFromU8, strToU8, unzipSync, zipSync } = require('fflate');
const { FREIGHT_MONEY_FORMAT } = require('./format.cjs');

function normalizeEmptyFills(archive) {
  let stylesXml = strFromU8(archive['xl/styles.xml']);
  stylesXml = stylesXml.replace(
    /<patternFill patternType="(none|gray125)"><bgColor\/><\/patternFill>/g,
    '<patternFill patternType="$1"/>',
  );
  archive['xl/styles.xml'] = strToU8(stylesXml);
}

/** Thiết lập in A4 và vừa một trang theo chiều ngang cho workbook báo cáo. */
function printWorkbookBase64(workbook, orientation, { hideGridLines = false } = {}) {
  const archive = unzipSync(
    XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true }),
  );
  normalizeEmptyFills(archive);
  for (const path of Object.keys(archive)) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(path)) continue;
    let xml = strFromU8(archive[path]);
    // xlsx-js-style không ghi tùy chọn ẩn lưới của Excel. Giữ nguyên viền ô đã kẻ.
    if (hideGridLines) xml = xml.replace(/<sheetView\b/, '<sheetView showGridLines="0"');
    if (!/<sheetPr\b/.test(xml)) {
      xml = xml.replace(
        /(<worksheet\b[^>]*>)/,
        '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
      );
    } else if (!/<pageSetUpPr\b/.test(xml)) {
      xml = xml.replace(/<sheetPr([^>]*)\/>/, '<sheetPr$1><pageSetUpPr fitToPage="1"/></sheetPr>');
    }
    xml = xml.replace(/<pageMargins\b[^>]*\/>/g, '');
    xml = xml.replace(/<pageSetup\b[^>]*\/>/g, '');
    // xlsx-js-style places this optional warning block after page settings.
    // Removing it keeps the worksheet child order strictly compatible with Excel.
    xml = xml.replace(/<ignoredErrors\b[\s\S]*?<\/ignoredErrors>/g, '');
    const pageLayout =
      '<pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.1" footer="0.1"/>' +
      `<pageSetup paperSize="9" orientation="${orientation}" fitToWidth="1" fitToHeight="0"/>`;
    xml = xml.replace('</worksheet>', `${pageLayout}</worksheet>`);
    archive[path] = strToU8(xml);
  }
  return Buffer.from(zipSync(archive, { level: 6 })).toString('base64');
}

function landscapeWorkbookBase64(workbook, options) {
  return printWorkbookBase64(workbook, 'landscape', options);
}

// Mỗi worker dùng lại định dạng theo số chữ số thập phân cho tất cả các sheet.
const numberFormats = new Map();
function printValue(cell) {
  if (cell?.v == null) return '';
  const format = cell.s?.numFmt;
  if (cell.v === 0 && format === FREIGHT_MONEY_FORMAT) return '-';
  if (typeof cell.v === 'number' && typeof format === 'string') {
    const positive = format.split(';')[0];
    const numeric = /^#,##0(?:\.(0+))?(?:"([^"]*)")?$/.exec(positive);
    if (numeric) {
      const digits = numeric[1]?.length ?? 0;
      if (!numberFormats.has(digits)) {
        numberFormats.set(
          digits,
          new Intl.NumberFormat('vi-VN', {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
          }),
        );
      }
      return numberFormats.get(digits).format(cell.v) + (numeric[2] ?? '');
    }
  }
  return XLSX.utils.format_cell(cell);
}

/** Chuyển nguyên lưới ô của sheet Excel sang dữ liệu in, gồm cả vùng merge. */
function worksheetForPrint(ws, name) {
  const range = XLSX.utils.decode_range(ws['!ref']);
  const anchors = new Map();
  const covered = new Set();
  for (const mergeRange of ws['!merges'] || []) {
    anchors.set(`${mergeRange.s.r}:${mergeRange.s.c}`, mergeRange);
    for (let row = mergeRange.s.r; row <= mergeRange.e.r; row += 1) {
      for (let column = mergeRange.s.c; column <= mergeRange.e.c; column += 1) {
        if (row !== mergeRange.s.r || column !== mergeRange.s.c) {
          covered.add(`${row}:${column}`);
        }
      }
    }
  }
  const rows = [];
  for (let row = range.s.r; row <= range.e.r; row += 1) {
    const cells = [];
    for (let column = range.s.c; column <= range.e.c; column += 1) {
      const coordinate = `${row}:${column}`;
      if (covered.has(coordinate)) continue;
      const address = XLSX.utils.encode_cell({ r: row, c: column });
      const source = ws[address];
      const mergeRange = anchors.get(coordinate);
      const style = source?.s || {};
      cells.push({
        address,
        value: printValue(source),
        rowSpan: mergeRange ? mergeRange.e.r - row + 1 : 1,
        colSpan: mergeRange ? mergeRange.e.c - column + 1 : 1,
        align: style.alignment?.horizontal || 'left',
        bold: Boolean(style.font?.bold),
        italic: Boolean(style.font?.italic),
        color: style.font?.color?.rgb || '',
        border: Boolean(style.border),
      });
    }
    rows.push({ number: row + 1, cells });
  }
  return {
    name,
    columnWidths: (ws['!cols'] || []).map((column) => Number(column.width || column.wch || 10)),
    rows,
  };
}

module.exports = { landscapeWorkbookBase64, worksheetForPrint };
