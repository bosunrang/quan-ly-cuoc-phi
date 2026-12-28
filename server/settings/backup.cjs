'use strict';

const { copyFileSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const {
  backfillStandardTransportFees,
  linkEntriesToCatalog,
  misaDedupeKey,
  openDatabase,
  transaction,
} = require('../db.cjs');
const { writeAudit } = require('../audit.cjs');
const { HttpError, badRequest } = require('../http.cjs');
const { invalidateDefaultOverview } = require('../routes/misa.cjs');
const { readSettings, toApi } = require('./identity.cjs');
const { BACKUP_TABLES, CLEAR_ORDER } = require('./backup-schema.cjs');
const { salesRouteKey, isMissingLocation } = require('../../shared/sales-address.mjs');

function clearTables(db, names) {
  for (const name of names) db.prepare(`DELETE FROM ${BACKUP_TABLES[name].table}`).run();
}

/**
 * Nạp/xóa hàng loạt MISA: trigger FTS chạy cho từng dòng chiếm phần lớn thời
 * gian. Tạm bỏ trigger trong giao dịch, xong việc thì dựng lại chỉ mục tìm kiếm
 * một lần và tạo lại đúng các trigger cũ. Lỗi giữa chừng thì giao dịch hoàn tác
 * cả việc bỏ trigger.
 */
function withMisaSearchRebuild(db, work) {
  const triggers = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'misa_rows'",
    )
    .all();
  for (const trigger of triggers) db.exec(`DROP TRIGGER "${trigger.name}"`);
  const result = work();
  db.exec('DELETE FROM misa_search');
  db.exec(
    'INSERT INTO misa_search(rowid, search_text) SELECT id, vn_normalize(customer_name) FROM misa_rows',
  );
  for (const trigger of triggers) db.exec(trigger.sql);
  return result;
}

function rowsForBackup(db) {
  return Object.fromEntries(
    Object.entries(BACKUP_TABLES).map(([key, spec]) => [
      key,
      db.prepare(`SELECT ${spec.columns.join(', ')} FROM ${spec.table}`).all(),
    ]),
  );
}

// SQLite chỉ kiểm tra JSON hợp lệ. Kiểm tra cả cấu trúc lộ trình để lịch sử
// vẫn mở được sau khi khôi phục, kể cả bản cũ có thêm hai chặng đi và về.
function validateSalesFuel(row) {
  let trip;
  try {
    trip = JSON.parse(row.detail);
  } catch {
    throw badRequest('Không đọc được chi tiết lộ trình xăng kinh doanh trong bản sao lưu.');
  }
  const nonNegative = (n) => Number.isFinite(n) && n >= 0;
  const points = Array.isArray(trip?.visits) ? trip.visits.filter((v) => !v?.skipped).length : 0;
  if (
    !['motorcycle', 'truck'].includes(row.vehicle) ||
    !Array.isArray(trip?.visits) ||
    !trip.visits.length ||
    trip.visits.some(
      (visit) =>
        typeof visit?.address !== 'string' ||
        typeof visit.time !== 'string' ||
        (visit.skipped !== undefined && typeof visit.skipped !== 'boolean'),
    ) ||
    !Array.isArray(trip.distances) ||
    (points === trip.visits.length
      ? ![points - 1, points + 1].includes(trip.distances.length)
      : points < 2 || trip.distances.length !== points - 1) ||
    !trip.distances.every(nonNegative) ||
    (trip.manualZeroLegs !== undefined &&
      (!Array.isArray(trip.manualZeroLegs) ||
        trip.manualZeroLegs.some(
          (index) => !Number.isInteger(index) || trip.distances[index] !== 0,
        ))) ||
    ![
      trip.distanceKm,
      trip.totalFee,
      trip.fuelPrice,
      trip.consumptionLiters,
      trip.consumptionBaseKm,
    ].every(nonNegative) ||
    (trip.region != null && !['region1', 'region2'].includes(trip.region))
  ) {
    throw badRequest('Bản sao lưu có lộ trình xăng kinh doanh thiếu hoặc sai dữ liệu.');
  }
}

// Kiểm tra khóa trước khi dùng km trong bản sao lưu để tự điền cho nhân viên.
function validateSalesDistance({ route_key: key, distance_km: km, updated_at: updated }) {
  const invalid = () =>
    badRequest('Quãng đường VietMap kinh doanh trong bản sao lưu không hợp lệ.');
  let parts;
  try {
    parts = JSON.parse(key);
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parts) || parts.length !== 5) throw invalid();
  const [vehicle, from, to, fromRef, toRef] = parts;
  if (
    !['motorcycle', 'truck'].includes(vehicle) ||
    [from, to].some(
      (address) =>
        typeof address !== 'string' || address.length > 1000 || isMissingLocation(address),
    ) ||
    [fromRef, toRef].some(
      (ref) => ref !== null && (typeof ref !== 'string' || !ref.trim() || ref.length > 4096),
    ) ||
    key !== salesRouteKey(vehicle, from, to, fromRef, toRef) ||
    !Number.isFinite(km) ||
    km < 0 ||
    !Number.isSafeInteger(Math.round(km * 100)) ||
    Math.round(km * 100) / 100 !== km ||
    typeof updated !== 'string' ||
    !Number.isFinite(Date.parse(updated))
  )
    throw invalid();
}

function importRows(db, name, rows, userId, knownUserIds) {
  if (!Array.isArray(rows)) throw badRequest(`Backup thiếu dữ liệu ${name}.`);
  if (rows.length > 500_000) throw badRequest(`Dữ liệu ${name} quá lớn.`);
  const spec = BACKUP_TABLES[name];
  const placeholders = spec.columns.map(() => '?').join(', ');
  const insert = db.prepare(
    `INSERT INTO ${spec.table} (${spec.columns.join(', ')}) VALUES (${placeholders})`,
  );
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw badRequest(`Dòng dữ liệu ${name} không hợp lệ.`);
    }
    const value = { ...row };
    if (name === 'salesFuel') validateSalesFuel(value);
    if (name === 'salesDistances') validateSalesDistance(value);
    // Backup từ máy khác vẫn nhập được, không tham chiếu một tài khoản đã không có.
    // Các cột chốt/hủy cũng là khóa ngoại tới users, dù không phải lúc nào cũng có giá trị.
    for (const column of ['created_by', 'imported_by', 'finalized_by', 'voided_by']) {
      if (value[column] != null && !knownUserIds.has(Number(value[column]))) {
        value[column] = userId;
      }
    }
    if (name === 'employees' && value.user_id !== null && !knownUserIds.has(Number(value.user_id)))
      value.user_id = null;
    // Backup phiên bản 1 trước khi có ghi chú chênh lệch vẫn khôi phục được.
    if (name === 'entries') value.rate_variance_note ??= '';
    // Backup cũ chưa có ghi chú tự do vẫn khôi phục được.
    if (name === 'entries') value.general_note ??= '';
    // Backup cũ chưa có lý do nhập trùng vẫn khôi phục được.
    if (name === 'entries') value.duplicate_reason ??= '';
    // Backup cũ chưa có thông tin hóa đơn vẫn khôi phục được.
    if (name === 'entries') value.bill_status ??= '';
    // Backup cũ chưa có số lượng vẫn giữ trạng thái chưa xác định.
    if (name === 'entries') value.quantity ??= null;
    if (name === 'entries') value.transport_unit_fee ??= null;
    if (name === 'entries') value.delivery_method ??= 'carrier';
    if (name === 'fuelLegs') {
      value.to_customer_id ??= null;
      value.to_carrier_id ??= null;
    }
    // Backup cũ chưa có chi phí khác thì xem như không phát sinh.
    if (name === 'entries') value.other_fee ??= 0;
    if (name === 'entries') value.other_fee_name ??= '';
    // Backup trước khi phiếu lưu mã danh mục: nối lại theo tên sau khi nhập xong.
    if (name === 'entries') {
      value.customer_id ??= null;
      value.carrier_id ??= null;
    }
    // Backup cũ chưa lưu mã khách MISA vẫn khôi phục được.
    if (name === 'misa') {
      value.customer_code ??= '';
      if (!value.product_code) {
        const sourceParts = String(value.source_key ?? '').split('|');
        value.product_code = sourceParts.length >= 8 ? sourceParts[5] : '';
      }
      value.dedupe_key ??= misaDedupeKey({
        documentCode: value.document_code,
        customerCode: value.customer_code,
        productCode: value.product_code,
        productName: value.product_name,
        quantitySold: Number(value.quantity_sold),
      });
    }
    // Backup trước khi bổ sung mã khách vẫn giữ được các bản ghi khách hàng.
    if (name === 'customers') value.customer_code ??= '';
    // Backup trước khi có điểm giao dùng địa chỉ riêng của nhà xe như trước.
    if (name === 'carriers') value.delivery_point ??= '';
    // Backup trước khi có định mức phương tiện vẫn dùng cấu hình mặc định.
    if (name === 'settings') {
      value.motorcycle_consumption_liters ??= 1;
      value.motorcycle_base_km ??= 40;
      value.truck_consumption_liters ??= 7.5;
      value.truck_base_km ??= 100;
    }
    if (name === 'fuelRecords') {
      value.extra_costs ??= '[]';
      value.updated_at ??= value.created_at ?? new Date().toISOString();
      value.status ??= 'active';
      value.void_reason ??= '';
      value.vehicle_type ??= '';
    }
    // Backup trước v2.0.5 chưa lưu nguồn km vẫn dùng bình thường để tái sử
    // dụng lộ trình; chỉ gắn nhãn phục vụ truy vết.
    if (name === 'routeDistances') value.source ??= 'legacy';
    insert.run(...spec.columns.map((column) => value[column] ?? null));
  }
}

/**
 * Thay toàn bộ dữ liệu nghiệp vụ bằng `data` (cùng cấu trúc backup JSON) trong
 * một giao dịch. Tài khoản, quyền và nhật ký giữ nguyên.
 */
function restoreData(db, user, data, auditAction, auditDetail) {
  // Màn đăng nhập đọc dòng cài đặt id = 1; backup thiếu dòng này sẽ làm hỏng
  // giao diện, nên kiểm tra và áp cùng quy tắc như khi sửa cài đặt.
  const settingsRows = data.settings;
  if (
    !Array.isArray(settingsRows) ||
    settingsRows.length !== 1 ||
    Number(settingsRows[0]?.id) !== 1
  ) {
    throw badRequest('Backup thiếu thông tin cài đặt của đơn vị.');
  }
  const restoredSettings = settingsRows[0];
  const settings = readSettings(toApi(restoredSettings));
  const normalized = {
    salesFuel: [],
    salesDistances: [],
    crm: [],
    employeeProfiles: [],
    ...data,
    settings: [
      {
        ...restoredSettings,
        company_name: settings.companyName,
        company_address: settings.companyAddress,
        display_name: settings.displayName,
        tagline: settings.tagline,
        logo_data_url: settings.logoDataUrl,
        updated_at: String(restoredSettings.updated_at || new Date().toISOString()),
      },
    ],
  };

  const result = transaction(db, () =>
    withMisaSearchRebuild(db, () => {
      const knownUserIds = new Set(
        db
          .prepare('SELECT id FROM users')
          .all()
          .map((row) => Number(row.id)),
      );
      clearTables(db, CLEAR_ORDER);
      for (const name of [
        'settings',
        'customers',
        'carriers',
        'carrierCustomers',
        'carrierRates',
        'employees',
        'employeeProfiles',
        'crm',
        'misa',
        'entries',
        'fuelPrices',
        'fuelRecords',
        'salesFuel',
        'salesDistances',
        'routeDistances',
        'fuelLegs',
      ]) {
        importRows(db, name, normalized[name], user.id, knownUserIds);
      }
      linkEntriesToCatalog(db);
      // Backup trước khi phiếu chốt giá chuẩn: chốt theo bảng cước trong backup.
      if (normalized.entries.some((row) => !('standard_transport_fee' in row))) {
        backfillStandardTransportFees(db);
      }
      writeAudit(db, user, auditAction, 'backup', null, auditDetail);
      return { restored: true };
    }),
  );
  invalidateDefaultOverview(db);
  return result;
}

/**
 * Đọc một bản sao lưu SQLite thành dữ liệu cùng cấu trúc backup JSON. Làm trên
 * bản sao tạm để migration nâng schema của bản cũ lên phiên bản hiện tại mà
 * không chạm vào file sao lưu gốc.
 */
function withBackupCopy(file, work) {
  const directory = mkdtempSync(join(tmpdir(), 'cuocphi-restore-'));
  const temporary = join(directory, 'copy.sqlite');
  let backupDb;
  try {
    copyFileSync(file, temporary);
    backupDb = openDatabase(temporary);
    if (!backupDb.prepare('SELECT 1 FROM users WHERE is_admin = 1').get()) {
      throw badRequest('Bản sao lưu không có tài khoản quản trị.');
    }
    return work(backupDb);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw badRequest(`Không đọc được bản sao lưu: ${error.message}`);
  } finally {
    backupDb?.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

function readSqliteBackup(file) {
  return withBackupCopy(file, rowsForBackup);
}

module.exports = {
  clearTables,
  withMisaSearchRebuild,
  rowsForBackup,
  restoreData,
  readSqliteBackup,
  withBackupCopy,
};
