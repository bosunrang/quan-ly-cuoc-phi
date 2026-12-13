'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { fuelCosts } = require('./costs.cjs');
const { number, formatDate } = require('./format.cjs');

// Ghi chú chỉ giải thích phiếu trùng hoặc chênh lệch cước; trạng thái bill có cột riêng.
const carrierExportNote = (entries) => {
  const seen = new Set();
  return entries
    .flatMap((entry) => [entry.rate_variance_note, entry.duplicate_reason])
    .map((value) => String(value ?? '').trim())
    .filter((value) => {
      if (!value) return false;
      const key = value.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(' / ');
};

function employeeCosts(data, employeeId) {
  const rows = data.entries.filter((row) => row.employee_id === employeeId);
  const fuelRecords = data.fuels.filter((row) => row.employee_id === employeeId);
  let fuel = 0;
  let fuelOther = 0;
  for (const record of fuelRecords) {
    const costs = fuelCosts(record);
    fuel += costs.fuel;
    fuelOther += costs.other;
  }
  const transport = rows.reduce((sum, row) => sum + number(row.transport_fee), 0);
  const gate = rows.reduce((sum, row) => sum + number(row.gate_fee), 0);
  return {
    rows,
    transport,
    gate,
    fuelOther,
    fuel,
    total: transport + gate + fuelOther + fuel,
  };
}

function deliveryRows(entries) {
  const rows = [];
  let dayNumber = 0;
  for (let offset = 0; offset < entries.length; ) {
    const entryDate = entries[offset].entry_date;
    const group = [];
    while (offset < entries.length && entries[offset].entry_date === entryDate) {
      group.push(entries[offset]);
      offset += 1;
    }
    dayNumber += 1;
    const carrierGroups = new Map();
    group.forEach((entry, index) => {
      const key =
        entry.delivery_method === 'direct'
          ? `direct:${index}`
          : String(entry.carrier || '')
              .trim()
              .toLowerCase();
      const carrierEntries = carrierGroups.get(key) || [];
      carrierEntries.push(entry);
      carrierGroups.set(key, carrierEntries);
    });
    let dayIndex = 0;
    const dayRows = [];
    carrierGroups.forEach((carrierEntries) => {
      const carrierNote = carrierExportNote(carrierEntries);
      const carrierBillStatuses = new Set(
        carrierEntries.map((entry) => String(entry.bill_status ?? '')),
      );
      // Chỉ gộp Bill khi toàn bộ phiếu của cùng nhà xe có chung trạng thái.
      // Nếu trộn Có bill/Không bill thì mỗi phiếu phải giữ trạng thái riêng,
      // nếu không sẽ che mất chứng từ cần theo dõi.
      const hasUniformCarrierBill = carrierBillStatuses.size === 1;
      const carrierBillStatus = hasUniformCarrierBill ? carrierEntries[0].bill_status : null;
      carrierEntries.forEach((entry, carrierIndex) => {
        dayRows.push({
          entry,
          dayNumber: dayIndex === 0 ? dayNumber : null,
          entryDate: dayIndex === 0 ? formatDate(entryDate) : null,
          entryDateIso: entryDate,
          carrier:
            entry.delivery_method === 'direct' ? '-' : carrierIndex === 0 ? entry.carrier : null,
          carrierNote: carrierIndex === 0 ? carrierNote : null,
          carrierHasNote: Boolean(carrierNote) || entry.delivery_method === 'direct',
          billStatus:
            entry.delivery_method === 'direct'
              ? ''
              : hasUniformCarrierBill
                ? carrierIndex === 0
                  ? carrierBillStatus
                  : null
                : entry.bill_status,
          groupSize: group.length,
          isGroupStart: dayIndex === 0,
          carrierGroupSize: carrierEntries.length,
          isCarrierGroupStart: carrierIndex === 0,
          mergeCarrier: carrierEntries.length > 1 && carrierIndex === 0,
          mergeCarrierBill:
            carrierEntries.length > 1 && hasUniformCarrierBill && carrierIndex === 0,
        });
        dayIndex += 1;
      });
    });
    for (let rowIndex = 0; rowIndex < dayRows.length; ) {
      const carrierRow = dayRows[rowIndex];
      if (carrierRow.carrierHasNote) {
        carrierRow.noteValue = carrierRow.carrierNote;
        carrierRow.noteSpan = carrierRow.carrierGroupSize;
        rowIndex += carrierRow.carrierGroupSize;
        continue;
      }
      const segmentStart = rowIndex;
      let segmentSize = 0;
      while (rowIndex < dayRows.length && !dayRows[rowIndex].carrierHasNote) {
        segmentSize += dayRows[rowIndex].carrierGroupSize;
        rowIndex += dayRows[rowIndex].carrierGroupSize;
      }
      dayRows[segmentStart].noteValue = '';
      dayRows[segmentStart].noteSpan = segmentSize;
    }
    rows.push(...dayRows);
  }
  return rows;
}

function fuelSummaryRows(data, employeeId) {
  return data.fuels
    .filter((record) => record.employee_id === employeeId)
    .map((record) => {
      const { extraCosts, fuel } = fuelCosts(record);
      const legs = data.fuelLegsByRecordId.get(record.id) || [];
      return {
        periodFrom: record.period_from,
        periodTo: record.period_to,
        distanceKm: number(record.distance_km),
        vehicleType: record.vehicle_type || '',
        fuelPrice: number(record.fuel_price),
        totalFee: fuel,
        extraCosts,
        legs: legs.map((leg, index) => ({
          ...leg,
          extraCosts: extraCosts.filter((item) => item.legIndex === index),
        })),
      };
    });
}

function routeDestinationCarrierKey(value) {
  return normalizeSearchText(String(value || '').split(',', 1)[0]);
}

function deliveryRouteKeys(delivery) {
  return new Set(
    (delivery.entry.delivery_method === 'direct'
      ? [delivery.entry.customer, delivery.entry.customer_route_name]
      : [delivery.entry.carrier_delivery_point, delivery.entry.carrier]
    )
      .map(routeDestinationCarrierKey)
      .filter(Boolean),
  );
}

function fuelLegs(fuelRow) {
  return fuelRow.legs?.length
    ? fuelRow.legs
    : [
        {
          from: 'Chưa lưu chi tiết lộ trình',
          to: '',
          km: fuelRow.distanceKm,
          extraCosts: fuelRow.extraCosts || [],
        },
      ];
}

function detailRowsForFuels(fuelRows, deliveries = []) {
  const unmatchedDeliveries = new Set(deliveries);
  const rows = [];
  fuelRows.forEach((fuelRow) => {
    const recordRows = [];
    fuelLegs(fuelRow).forEach((fuelLeg) => {
      const carrierKey = routeDestinationCarrierKey(fuelLeg.to);
      const matches =
        carrierKey || fuelLeg.toCustomerId || fuelLeg.toCarrierId
          ? deliveries.filter((delivery) => {
              if (!unmatchedDeliveries.has(delivery)) return false;
              const direct = delivery.entry.delivery_method === 'direct';
              if (fuelLeg.toCustomerId)
                return direct && delivery.entry.customer_id === fuelLeg.toCustomerId;
              if (fuelLeg.toCarrierId && direct) return false;
              if (fuelLeg.toCarrierId && delivery.entry.carrier_id === fuelLeg.toCarrierId)
                return true;
              return (
                (!fuelLeg.toCarrierId ||
                  delivery.entry.carrier_id === fuelLeg.toCarrierId ||
                  delivery.entry.carrier_delivery_point) &&
                deliveryRouteKeys(delivery).has(carrierKey)
              );
            })
          : [];
      const matchedDeliveries = matches.length ? matches : [null];
      matchedDeliveries.forEach((delivery, matchIndex) => {
        if (delivery) unmatchedDeliveries.delete(delivery);
        recordRows.push({
          delivery,
          fuelLeg: matchIndex === 0 ? fuelLeg : null,
          fuelLegSpan: matchedDeliveries.length,
        });
      });
    });
    recordRows.forEach((row, index) => {
      rows.push({
        ...row,
        fuelRow: index === 0 ? fuelRow : null,
        fuelSpan: recordRows.length,
      });
    });
  });
  deliveries.forEach((delivery) => {
    if (unmatchedDeliveries.has(delivery)) {
      rows.push({ delivery, fuelLeg: null, fuelLegSpan: 1, fuelRow: null, fuelSpan: 1 });
    }
  });
  return rows;
}

/** Chỉ gộp phương tiện/giá giống nhau ở các lượt liền kề; tiền xăng cộng cả ngày. */
function addDailyFuelMerges(rows) {
  const records = rows.flatMap((row, index) =>
    row.fuelRow ? [{ index, span: row.fuelSpan, record: row.fuelRow }] : [],
  );
  for (const [field, spanField] of [
    ['vehicleType', 'vehicleSpan'],
    ['fuelPrice', 'fuelPriceSpan'],
  ]) {
    for (let offset = 0; offset < records.length; ) {
      const first = records[offset++];
      let span = first.span;
      while (
        offset < records.length &&
        records[offset].index === first.index + span &&
        records[offset].record[field] === first.record[field]
      ) {
        span += records[offset++].span;
      }
      rows[first.index][spanField] = span;
    }
  }
  rows[0].dayFuelTotal = records.length
    ? records.reduce((sum, item) => sum + number(item.record.totalFee), 0)
    : '-';
  rows[0].dayFuelSpan = rows.length;
}

// Lập nhóm một lần theo ngày hạch toán. Kỳ nhiều ngày chỉ xuất hiện ở ngày cuối,
// kể cả khi có phiếu giao hàng ở ngày đầu hoặc không có phiếu nào trong kỳ.
function dailyDetailRows(deliveries, fuels) {
  const days = new Map();
  function day(date) {
    if (!days.has(date)) days.set(date, { deliveries: [], fuels: [] });
    return days.get(date);
  }
  for (const delivery of deliveries) day(delivery.entryDateIso).deliveries.push(delivery);
  for (const fuel of fuels) day(fuel.periodTo).fuels.push(fuel);

  const rows = [...days.keys()].sort().flatMap((date, index) => {
    const group = days.get(date);
    const details = detailRowsForFuels(group.fuels, group.deliveries);
    addDailyFuelMerges(details);
    return details.map((row, rowIndex) => ({
      ...row,
      dayNumber: rowIndex === 0 ? index + 1 : null,
      entryDate: rowIndex === 0 ? formatDate(date) : null,
      daySpan: rowIndex === 0 ? details.length : null,
    }));
  });
  return rows.length ? rows : [{ delivery: null, fuelRow: null, fuelSpan: 1 }];
}

module.exports = { employeeCosts, deliveryRows, fuelSummaryRows, dailyDetailRows };
