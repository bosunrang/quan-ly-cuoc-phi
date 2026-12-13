'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { badRequest } = require('../http.cjs');
const { text } = require('../validation.cjs');
const { readInput, readRateInput } = require('./validation.cjs');

const MAX_EXCEL_ROWS = 5_000;

function excelRows(value, label) {
  if (!Array.isArray(value)) throw badRequest(`${label} không hợp lệ.`);
  if (value.length > MAX_EXCEL_ROWS) {
    throw badRequest(
      `Mỗi sheet chỉ được nhập tối đa ${MAX_EXCEL_ROWS.toLocaleString('vi-VN')} dòng.`,
    );
  }
  return value;
}

function readExcelCarrier(row) {
  return readInput({
    name: row?.name,
    address: row?.address,
    deliveryPoint: row?.deliveryPoint,
    phone: row?.phone,
    schedule: row?.schedule,
    note: row?.note,
    isActive: row?.isActive,
  });
}

function readExcelRate(row) {
  const carrierName = text(row?.carrierName, 'nhà xe', { required: true });
  const customerCode = text(row?.customerCode, 'mã khách hàng', { max: 100 });
  const customerName = text(row?.customerName, 'đơn vị');
  if (!customerCode && !customerName) {
    throw badRequest('Vui lòng nhập mã hoặc tên khách hàng.');
  }
  const input = readRateInput({
    spec: row?.spec,
    isDefault: normalizeSearchText(row?.spec) === 'tat ca',
    transportFee: row?.transportFee,
    gateFee: row?.gateFee,
    note: row?.note,
  });
  return { carrierName, customerCode, customerName, ...input };
}

function prepareExcelImport(db, body) {
  const carrierRows = excelRows(body.carriers, 'Sheet Nhà xe');
  const rateRows = excelRows(body.rates, 'Sheet Bảng cước');
  const existingCarriers = new Map(
    db
      .prepare('SELECT id, name, carrier_key, delivery_point FROM carriers')
      .all()
      .map((row) => [row.carrier_key, row]),
  );
  const customerRows = db
    .prepare('SELECT id, customer_name, customer_key, customer_code FROM customers')
    .all();
  const customersByName = new Map(customerRows.map((row) => [row.customer_key, row]));
  const customersByCode = new Map(
    customerRows
      .filter((row) => row.customer_code)
      .map((row) => [String(row.customer_code).toLocaleUpperCase('vi-VN'), row]),
  );
  const existingRates = new Set(
    db
      .prepare(
        `SELECT carriers.carrier_key, carrier_customer_rates.customer_id, carrier_customer_rates.spec_key
         FROM carrier_customer_rates
         INNER JOIN carriers ON carriers.id = carrier_customer_rates.carrier_id`,
      )
      .all()
      .map((row) => `${row.carrier_key}|${row.customer_id}|${row.spec_key}`),
  );
  const carrierKeys = new Set();
  const carriers = carrierRows.map((row, index) => {
    try {
      const input = readExcelCarrier(row);
      if (carrierKeys.has(input.key)) {
        return {
          rowNumber: Number(row?.rowNumber) || index + 2,
          status: 'skipped',
          reason: 'Nhà xe trùng trong file',
        };
      }
      carrierKeys.add(input.key);
      const existing = existingCarriers.get(input.key);
      const hasNewDeliveryPoint =
        input.deliveryPoint &&
        normalizeSearchText(input.deliveryPoint) !== normalizeSearchText(existing?.delivery_point);
      return {
        rowNumber: Number(row?.rowNumber) || index + 2,
        status: !existing ? 'ready' : hasNewDeliveryPoint ? 'update' : 'duplicate',
        reason: !existing
          ? undefined
          : hasNewDeliveryPoint
            ? 'Sẽ cập nhật điểm giao / bến xe'
            : 'Nhà xe đã tồn tại',
        ...input,
      };
    } catch (error) {
      return {
        rowNumber: Number(row?.rowNumber) || index + 2,
        status: 'skipped',
        reason: error.message,
      };
    }
  });
  const rateKeys = new Set();
  const rates = rateRows.map((row, index) => {
    try {
      const input = readExcelRate(row);
      const customer = input.customerCode
        ? customersByCode.get(input.customerCode.toLocaleUpperCase('vi-VN'))
        : customersByName.get(normalizeSearchText(input.customerName));
      if (!customer) {
        return {
          rowNumber: Number(row?.rowNumber) || index + 2,
          status: 'skipped',
          reason: input.customerCode
            ? 'Không tìm thấy mã khách hàng trong danh mục'
            : 'Chưa có đơn vị trong danh mục',
          ...input,
        };
      }
      const carrierKey = normalizeSearchText(input.carrierName);
      const key = `${carrierKey}|${customer.id}|${input.specKey}`;
      if (rateKeys.has(key)) {
        return {
          rowNumber: Number(row?.rowNumber) || index + 2,
          status: 'skipped',
          reason: 'Mức cước trùng trong file',
          ...input,
        };
      }
      rateKeys.add(key);
      return {
        rowNumber: Number(row?.rowNumber) || index + 2,
        status: existingRates.has(key) ? 'duplicate' : 'ready',
        reason: existingRates.has(key) ? 'Mức cước đã tồn tại' : undefined,
        customerId: customer.id,
        carrierKey,
        ...input,
      };
    } catch (error) {
      return {
        rowNumber: Number(row?.rowNumber) || index + 2,
        status: 'skipped',
        reason: error.message,
      };
    }
  });
  return {
    carriers,
    rates,
    carrierSummary: {
      ready: carriers.filter((row) => row.status === 'ready').length,
      update: carriers.filter((row) => row.status === 'update').length,
      duplicate: carriers.filter((row) => row.status === 'duplicate').length,
      skipped: carriers.filter((row) => row.status === 'skipped').length,
    },
    rateSummary: {
      ready: rates.filter((row) => row.status === 'ready').length,
      update: 0,
      duplicate: rates.filter((row) => row.status === 'duplicate').length,
      skipped: rates.filter((row) => row.status === 'skipped').length,
    },
  };
}

module.exports = { prepareExcelImport };
