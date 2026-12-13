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
function printWorkbookBase64(workbook, orientation) {
  const archive = unzipSync(
    XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx', compression: true }),
  );
  normalizeEmptyFills(archive);
  for (const path of Object.keys(archive)) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(path)) continue;
    let xml = strFromU8(archive[path]);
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

function landscapeWorkbookBase64(workbook) {
  return printWorkbookBase64(workbook, 'landscape');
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
      const numberFormat = style.numFmt;
      const positiveFormat = typeof numberFormat === 'string' ? numberFormat.split(';')[0] : '';
      const decimalPlaces = /^#,##0(?:\.0+)?$/.test(positiveFormat)
        ? positiveFormat.split('.')[1]?.length || 0
        : null;
      const value =
        source?.v == null
          ? ''
          : source.v === 0 && numberFormat === FREIGHT_MONEY_FORMAT
            ? '-'
            : typeof source.v === 'number' && decimalPlaces !== null
              ? new Intl.NumberFormat('vi-VN', {
                  minimumFractionDigits: decimalPlaces,
                  maximumFractionDigits: decimalPlaces,
                }).format(source.v)
              : XLSX.utils.format_cell(source);
      cells.push({
        address,
        value,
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
