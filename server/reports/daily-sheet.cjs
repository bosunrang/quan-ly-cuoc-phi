'use strict';

const XLSX = require('xlsx-js-style');
const {
  number,
  FREIGHT_MONEY_FORMAT,
  formatDate,
  baseStyle,
  set,
  merge,
  wrappedRowHeight,
} = require('./format.cjs');
const { employeeCosts, deliveryRows, fuelSummaryRows, dailyDetailRows } = require('./rows.cjs');

const DAILY_REPORT_HEADERS = [
  'STT',
  'Ngày',
  'Điểm đi',
  'Điểm đến',
  'Nhà xe',
  'Khách hàng',
  'Tỉnh/TP',
  'Sản phẩm',
  'Quy cách',
  'Giá cước',
  'Phí cổng',
  'Chênh lệch',
  'Bill',
  'Phương tiện',
  'Km',
  'Giá xăng',
  'Tiền xăng',
  'Chi phí khác',
  'Ghi chú',
];
const DAILY_REPORT_COLUMN_WIDTHS = [
  5.42578125, 13.57, 27.7109375, 27.7109375, 14.42578125, 32.5703125, 10.85546875, 28.42578125,
  10.28515625, 10.140625, 9.42578125, 11.85546875, 4.42578125, 11.5, 7.42578125, 9.5703125,
  10.7109375, 11.7109375, 17.7109375,
];
const DAILY_REPORT_TEXT_WIDTHS = [
  4.71, 12.86, 27, 27, 13.71, 31.86, 10.14, 27.71, 9.57, 9.43, 8.71, 11.14, 3.71, 10.79, 6.71, 8.86,
  10, 11, 17,
];

function billStatusValue(status) {
  if (status === 'Có bill') return '☑';
  if (status === 'Không bill') return '☐';
  return null;
}

function dailySheet(data, input, employee) {
  const ws = XLSX.utils.aoa_to_sheet([]);
  const {
    rows: entries,
    transport,
    gate,
    fuelOther,
    fuel,
    total,
  } = employeeCosts(data, employee.id);
  const deliveries = deliveryRows(entries);
  const fuels = fuelSummaryRows(data, employee.id);
  const details = dailyDetailRows(deliveries, fuels);
  const companyName = data.company.company_name || 'CÔNG TY';
  const companyAddress = data.company.company_address || '';
  const dailyBaseStyle = { ...baseStyle, font: { name: 'Times New Roman', sz: 12 } };
  const dailyCentered = {
    ...dailyBaseStyle,
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  };
  const dailyBillCheckbox = {
    ...dailyCentered,
    font: { name: 'Segoe UI Symbol', sz: 14, bold: true },
  };
  const dailyMoney = {
    ...dailyBaseStyle,
    alignment: { horizontal: 'center', vertical: 'center' },
    numFmt: '#,##0',
  };
  const dailyIncreasedPrice = {
    ...dailyMoney,
    font: { name: 'Times New Roman', sz: 12, bold: true, color: { rgb: 'FF0000' } },
  };
  const dailyDecreasedPrice = {
    ...dailyMoney,
    font: { name: 'Times New Roman', sz: 12, bold: true, color: { rgb: '00682F' } },
  };
  const dailyHeading = { ...dailyCentered, font: { name: 'Times New Roman', sz: 12, bold: true } };
  ws['!cols'] = DAILY_REPORT_COLUMN_WIDTHS.map((width) => ({ width }));
  set(ws, 'A1', companyName, {
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  });
  merge(ws, 'A1:D2');
  set(ws, 'N1', 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', {
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'N1:S1');
  set(ws, 'N2', 'Độc lập - Tự do - Hạnh phúc', {
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'N2:S2');
  set(ws, 'A4', 'BẢNG CHI TIẾT CƯỚC NHÂN VIÊN', {
    font: { name: 'Times New Roman', sz: 18, bold: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'A4:S4');
  set(ws, 'A5', `Từ ngày ${formatDate(input.from)} đến ngày ${formatDate(input.to)}`, {
    font: { name: 'Times New Roman', sz: 12, italic: true },
    alignment: { horizontal: 'center' },
  });
  merge(ws, 'A5:S5');
  const companyInfo = { font: { name: 'Times New Roman', sz: 12 } };
  set(ws, 'A7', `Đơn vị: ${companyName}`, companyInfo);
  merge(ws, 'A7:S7');
  set(ws, 'A8', `Địa chỉ: ${companyAddress}`, companyInfo);
  merge(ws, 'A8:S8');
  set(ws, 'A9', `Nhân viên phụ trách: ${employee.full_name}`, companyInfo);
  merge(ws, 'A9:S9');
  DAILY_REPORT_HEADERS.forEach((value, index) => {
    set(ws, XLSX.utils.encode_cell({ r: 10, c: index }), value, dailyHeading);
  });

  const detailRows = details.length;
  const detailStartRow = 12;
  const fuelDistance = { ...dailyCentered, numFmt: '#,##0.0' };
  const detailExtras = [];
  for (let index = 0; index < detailRows; index += 1) {
    const excelRow = detailStartRow + index;
    const {
      delivery,
      fuelLeg,
      fuelLegSpan,
      fuelRow,
      fuelSpan,
      vehicleSpan,
      fuelPriceSpan,
      dayFuelTotal,
      dayFuelSpan,
      dayNumber,
      entryDate,
      daySpan,
    } = details[index];
    for (let column = 0; column < DAILY_REPORT_HEADERS.length; column += 1) {
      set(ws, XLSX.utils.encode_cell({ r: excelRow - 1, c: column }), '', dailyBaseStyle);
    }
    if (dayNumber != null) set(ws, `A${excelRow}`, dayNumber, dailyCentered);
    if (entryDate != null) set(ws, `B${excelRow}`, entryDate, dailyCentered);
    if (daySpan > 1) {
      const lastExcelRow = excelRow + daySpan - 1;
      merge(ws, `A${excelRow}:A${lastExcelRow}`);
      merge(ws, `B${excelRow}:B${lastExcelRow}`);
    }
    if (delivery) {
      const { entry } = delivery;
      const priceDifference =
        entry.standard_transport_fee == null
          ? null
          : number(entry.transport_fee) -
            number(entry.standard_transport_fee) * (entry.quantity ?? 1);
      const bill = entry.delivery_method === 'direct' ? '-' : billStatusValue(delivery.billStatus);
      const gateFee = number(entry.gate_fee);
      const displayDifference =
        priceDifference == null || priceDifference === 0 ? '-' : priceDifference;
      const values = [
        delivery.carrier || '',
        entry.customer,
        entry.province_city || '',
        entry.note || '',
        entry.spec,
        number(entry.transport_fee),
        gateFee === 0 ? '-' : gateFee,
        displayDifference,
        bill,
      ];
      values.forEach((value, column) => {
        if (value === null) return;
        const targetColumn = column + 4;
        const style =
          targetColumn === 11 && value > 0
            ? dailyIncreasedPrice
            : targetColumn === 11 && value < 0
              ? dailyDecreasedPrice
              : targetColumn === 9
                ? { ...dailyMoney, numFmt: FREIGHT_MONEY_FORMAT }
                : [10, 11].includes(targetColumn)
                  ? dailyMoney
                  : targetColumn === 12
                    ? dailyBillCheckbox
                    : [0, 1, 4, 6, 8].includes(targetColumn)
                      ? dailyCentered
                      : dailyBaseStyle;
        set(ws, XLSX.utils.encode_cell({ r: excelRow - 1, c: targetColumn }), value, style);
      });
      if (delivery.mergeCarrier) {
        const lastExcelRow = excelRow + delivery.carrierGroupSize - 1;
        merge(ws, `E${excelRow}:E${lastExcelRow}`);
      }
      if (delivery.mergeCarrierBill) {
        const lastExcelRow = excelRow + delivery.carrierGroupSize - 1;
        merge(ws, `M${excelRow}:M${lastExcelRow}`);
      }
    }
    if (fuelLeg) {
      set(ws, `C${excelRow}`, fuelLeg.from || '—', dailyBaseStyle);
      set(ws, `D${excelRow}`, fuelLeg.to || '—', dailyBaseStyle);
      set(ws, `O${excelRow}`, number(fuelLeg.km), fuelDistance);
      if (fuelLegSpan > 1) {
        const lastExcelRow = excelRow + fuelLegSpan - 1;
        for (const column of ['C', 'D', 'O']) {
          merge(ws, `${column}${excelRow}:${column}${lastExcelRow}`);
        }
      }
      if (!delivery) {
        for (const column of ['E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M']) {
          set(ws, `${column}${excelRow}`, '-', dailyCentered);
        }
      }
    }
    if (fuelRow) {
      const vehicle =
        fuelRow.vehicleType === 'motorcycle'
          ? 'Xe máy'
          : fuelRow.vehicleType === 'truck'
            ? 'Ô tô'
            : '-';
      for (const [column, span, value, style] of [
        ['N', vehicleSpan, vehicle, dailyCentered],
        ['P', fuelPriceSpan, fuelRow.fuelPrice, dailyMoney],
      ]) {
        if (!span) continue;
        set(ws, `${column}${excelRow}`, value, style);
        if (span > 1) {
          const lastExcelRow = excelRow + span - 1;
          merge(ws, `${column}${excelRow}:${column}${lastExcelRow}`);
        }
      }
    } else if (!fuelLeg && fuelSpan === 1) {
      for (const column of ['N', 'O', 'P']) {
        set(ws, `${column}${excelRow}`, '-', dailyCentered);
      }
    }
    if (dayFuelSpan) {
      set(ws, `Q${excelRow}`, dayFuelTotal, dailyMoney);
      if (dayFuelSpan > 1) merge(ws, `Q${excelRow}:Q${excelRow + dayFuelSpan - 1}`);
    }
    const routeExtraCosts = fuelLeg?.extraCosts || [];
    const routeExtraCost = routeExtraCosts.reduce((sum, item) => sum + number(item.amount), 0);
    const routeExtraNote = routeExtraCosts
      .map((item) => item.name)
      .filter(Boolean)
      .join(' / ');
    const totalExtraCost = routeExtraCost;
    set(ws, `R${excelRow}`, totalExtraCost || '-', totalExtraCost ? dailyMoney : dailyCentered);
    const finalNote = [delivery?.noteValue, delivery?.entry.general_note, routeExtraNote]
      .map((value) => String(value ?? '').trim())
      .filter(Boolean)
      .filter((value, index, values) => values.indexOf(value) === index)
      .join(' / ');
    detailExtras[index] = { totalExtraCost, finalNote };
    set(ws, `S${excelRow}`, finalNote || '-', dailyCentered);
    ws['!rows'] ??= [];
    ws['!rows'][excelRow - 1] = {
      hpt: wrappedRowHeight([
        [fuelLeg?.from, DAILY_REPORT_TEXT_WIDTHS[2], fuelLegSpan],
        [fuelLeg?.to, DAILY_REPORT_TEXT_WIDTHS[3], fuelLegSpan],
        [
          delivery?.entry.carrier,
          DAILY_REPORT_TEXT_WIDTHS[4],
          delivery?.mergeCarrierBill ? delivery.carrierGroupSize : 1,
        ],
        [delivery?.entry.customer, DAILY_REPORT_TEXT_WIDTHS[5]],
        [delivery?.entry.province_city, DAILY_REPORT_TEXT_WIDTHS[6]],
        [delivery?.entry.note, DAILY_REPORT_TEXT_WIDTHS[7]],
        [delivery?.entry.spec, DAILY_REPORT_TEXT_WIDTHS[8]],
        [finalNote, DAILY_REPORT_TEXT_WIDTHS[18]],
      ]),
    };
  }
  details.forEach((detail, index) => {
    const delivery = detail.delivery;
    if (!delivery?.mergeCarrier) return;
    const groupSize = delivery.carrierGroupSize;
    const groupExtras = detailExtras.slice(index, index + groupSize);
    const totalExtraCost = groupExtras.reduce((sum, item) => sum + item.totalExtraCost, 0);
    const hasEntryGeneralNote = details
      .slice(index, index + groupSize)
      .some((item) => String(item.delivery?.entry.general_note ?? '').trim());
    const finalNote = groupExtras
      .map((item) => item.finalNote)
      .filter(Boolean)
      .filter((value, noteIndex, values) => values.indexOf(value) === noteIndex)
      .join(' / ');
    const startRow = detailStartRow + index;
    const lastRow = startRow + groupSize - 1;
    set(ws, `R${startRow}`, totalExtraCost || '-', totalExtraCost ? dailyMoney : dailyCentered);
    merge(ws, `R${startRow}:R${lastRow}`);
    if (!hasEntryGeneralNote) {
      set(ws, `S${startRow}`, finalNote || '-', dailyCentered);
      merge(ws, `S${startRow}:S${lastRow}`);
    }
  });
  const summaryRow = detailStartRow + detailRows + 1;
  const summaryLabel = {
    ...dailyBaseStyle,
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
  };
  const summaryMoney = {
    ...dailyBaseStyle,
    alignment: { horizontal: 'right', vertical: 'center' },
    numFmt: '#,##0',
  };
  const addSummary = (row, label, value, emphasized = false) => {
    set(ws, `A${row}`, label, summaryLabel);
    set(ws, `B${row}`, '', summaryLabel);
    merge(ws, `A${row}:B${row}`);
    const valueStyle = emphasized
      ? { ...summaryMoney, font: { name: 'Times New Roman', sz: 12, bold: true } }
      : summaryMoney;
    set(ws, `C${row}`, value, valueStyle);
  };
  addSummary(summaryRow, 'Cước vận chuyển', transport);
  addSummary(summaryRow + 1, 'Phí vào cổng', gate);
  const otherTotal = fuelOther;
  const otherRowOffset = otherTotal > 0 ? 1 : 0;
  addSummary(summaryRow + 2, 'Tiền xăng', fuel);
  if (otherRowOffset) addSummary(summaryRow + 3, 'Chi phí khác', otherTotal);
  const grandTotalRow = summaryRow + 3 + otherRowOffset;
  addSummary(grandTotalRow, 'TỔNG TIỀN', total, true);
  const signDateRow = grandTotalRow + 2;
  const signRow = grandTotalRow + 3;
  const signature = {
    font: { name: 'Times New Roman', sz: 12, bold: true },
    alignment: { horizontal: 'center', vertical: 'center' },
  };
  set(ws, `Q${signDateRow}`, 'Ngày… tháng…năm….', {
    font: { name: 'Times New Roman', sz: 12, italic: true },
    alignment: { horizontal: 'center', vertical: 'center' },
  });
  merge(ws, `Q${signDateRow}:S${signDateRow}`);
  set(ws, `A${signRow}`, 'Giám Đốc Duyệt', signature);
  merge(ws, `A${signRow}:C${signRow}`);
  set(ws, `F${signRow}`, 'Kế Toán', signature);
  set(ws, `G${signRow}`, '', signature);
  set(ws, `H${signRow}`, '', signature);
  set(ws, `I${signRow}`, '', signature);
  merge(ws, `F${signRow}:I${signRow}`);
  set(ws, `Q${signRow}`, 'Người lập', signature);
  merge(ws, `Q${signRow}:S${signRow}`);
  ws['!rows'] ??= [];
  ws['!rows'][0] = { hpt: 18 };
  ws['!rows'][1] = { hpt: 18 };
  ws['!rows'][3] = { hpt: 25.5 };
  ws['!rows'][10] = { hpt: 34 };
  ws['!ref'] = `A1:S${signRow}`;
  return ws;
}

module.exports = { dailySheet };
