'use strict';

/**
 * Số liệu báo cáo phải khớp với dữ liệu đã nhập, kể cả sau khi danh mục thay
 * đổi: nhân viên nghỉ việc, sửa/xóa bảng cước, nhập MISA nhiều lô, kỳ xăng vắt
 * qua hai tháng.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const XLSX = require('xlsx-js-style');

const { createApp } = require('../../server/index.cjs');

let app;
let baseUrl;
let workDir;
let adminToken;

async function call(method, path, { token = adminToken, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

async function createEmployee(fullName) {
  const employee = await call('POST', '/api/employees', {
    body: { fullName, address: '', isActive: true },
  });
  assert.equal(employee.status, 200);
  return employee.data;
}

async function deactivate(employee) {
  const updated = await call('PATCH', `/api/employees/${employee.id}`, {
    body: { fullName: employee.fullName, address: '', userId: null, isActive: false },
  });
  assert.equal(updated.status, 200);
}

const entryBody = (overrides) => ({
  entryDate: '2026-10-02',
  customer: 'Khách lẻ',
  carrier: 'Xe lẻ',
  spec: 'Thùng',
  transportFee: 10000,
  note: 'Hàng',
  billStatus: 'Có bill',
  ...overrides,
});

async function createEntry(overrides) {
  const entry = await call('POST', '/api/entries', { body: entryBody(overrides) });
  assert.equal(entry.status, 200, JSON.stringify(entry.data));
  return entry.data;
}

const fuelBody = (overrides) => ({
  consumptionLiters: 1,
  consumptionBaseKm: 40,
  vehicleType: 'motorcycle',
  fuelPrice: 20000,
  legs: [{ from: 'Kho công ty', to: 'Bệnh viện Fuel', km: 40 }],
  ...overrides,
});

const sheetCells = (sheet) => sheet.rows.flatMap((row) => row.cells.map((cell) => cell.value));

before(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'cuocphi-report-integrity-'));
  app = createApp({ dbFile: join(workDir, 'test.sqlite'), staticRoot: null });
  const address = await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
  const login = await call('POST', '/api/login', {
    token: null,
    body: { username: app.seeded.username, password: app.seeded.password },
  });
  const changed = await call('POST', '/api/me/initial-password', {
    token: login.data.token,
    body: { newPassword: 'MatKhauAdmin123' },
  });
  assert.equal(changed.status, 200);
  adminToken = login.data.token;
});

after(async () => {
  await app.close();
  rmSync(workDir, { recursive: true, force: true });
});

test('báo cáo gồm nhân viên đã nghỉ và phiếu chưa gán nhân viên; Admin vẫn sửa được phiếu cũ', async () => {
  const leaving = await createEmployee('Người Nghỉ Việc');
  const staying = await createEmployee('Người Đang Làm');
  const oldEntry = await createEntry({ employeeId: leaving.id, transportFee: 100000 });
  await createEntry({ employeeId: leaving.id, transportFee: 50000, customer: 'Khách 2' });
  await createEntry({ employeeId: staying.id, transportFee: 30000, customer: 'Khách 3' });
  const orphan = await createEntry({
    employeeId: staying.id,
    transportFee: 20000,
    customer: 'Khách 4',
  });
  app.db.prepare('UPDATE entries SET employee_id = NULL WHERE id = ?').run(orphan.id);
  await deactivate(leaving);

  const range = 'from=2026-10-01&to=2026-10-31&type=daily';
  const all = await call('GET', `/api/reports/print?${range}`);
  assert.equal(all.status, 200, JSON.stringify(all.data));
  const names = all.data.sheets.map((sheet) => sheet.name);
  assert.ok(names.includes('Người Nghỉ Việc'), names.join(', '));
  assert.ok(names.includes('Chưa gán nhân viên'), names.join(', '));
  // Tổng hợp khớp với danh sách phiếu: 100k + 50k + 30k + 20k.
  const list = await call('GET', '/api/entries?from=2026-10-01&to=2026-10-31');
  assert.equal(list.data.total, 200000);
  assert.ok(sheetCells(all.data.sheets[0]).includes('200.000'));

  const single = await call('GET', `/api/reports/print?${range}&employeeId=${leaving.id}`);
  assert.equal(single.status, 200, JSON.stringify(single.data));
  assert.equal(single.data.sheets.length, 1);

  const catalog = await call('GET', '/api/reports');
  assert.ok(catalog.data.employees.some((item) => item.fullName === 'Người Nghỉ Việc (đã nghỉ)'));

  // Sửa lỗi nhập liệu mà vẫn giữ người phụ trách đã nghỉ.
  const edited = await call('PATCH', `/api/entries/${oldEntry.id}`, {
    body: entryBody({
      updatedAt: oldEntry.updatedAt,
      employeeId: leaving.id,
      transportFee: 110000,
    }),
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  assert.equal(edited.data.employeeId, leaving.id);
  // Đã chuyển phiếu sang người khác thì không gán ngược lại cho người đã nghỉ.
  const reassigned = await call('PATCH', `/api/entries/${edited.data.id}`, {
    body: entryBody({ updatedAt: edited.data.updatedAt, employeeId: staying.id }),
  });
  assert.equal(reassigned.status, 200);
  const reassignBack = await call('PATCH', `/api/entries/${edited.data.id}`, {
    body: entryBody({ updatedAt: reassigned.data.updatedAt, employeeId: leaving.id }),
  });
  assert.equal(reassignBack.status, 400);
});

test('sửa, xóa bảng cước hay xóa nhà xe không đổi chênh lệch của phiếu cũ', async () => {
  const employee = await createEmployee('Nhân viên Chênh Lệch');
  const customer = await call('POST', '/api/customers', {
    body: { customerName: 'Khách Chênh Lệch' },
  });
  const carrier = await call('POST', '/api/carriers', { body: { name: 'Xe Chênh Lệch' } });
  await call('PATCH', `/api/carriers/${carrier.data.id}/customers`, {
    body: { customerIds: [customer.data.id] },
  });
  const ratePath = `/api/carriers/${carrier.data.id}/customers/${customer.data.id}/rates`;
  const rate = await call('POST', ratePath, {
    body: { isDefault: true, transportFee: 100000, gateFee: 0, note: '' },
  });
  assert.equal(rate.status, 200);

  const september = await createEntry({
    entryDate: '2026-09-15',
    customer: 'Khách Chênh Lệch',
    carrier: 'Xe Chênh Lệch',
    spec: 'Tất cả',
    transportFee: 120000,
    rateVarianceNote: 'Hàng cồng kềnh',
    employeeId: employee.id,
  });
  assert.equal(september.standardTransportFee, 100000);

  // Tháng 10 tăng giá chuẩn lên 120k.
  const raised = await call('PATCH', `${ratePath}/${rate.data.id}`, {
    body: { isDefault: true, transportFee: 120000, gateFee: 0, note: '' },
  });
  assert.equal(raised.status, 200);

  const septemberRange = 'from=2026-09-01&to=2026-09-30';
  let variance = await call('GET', `/api/reports/carrier-variance?${septemberRange}`);
  assert.equal(variance.data.summary.entries, 1);
  assert.equal(variance.data.items[0].standardFee, 100000);
  assert.equal(variance.data.items[0].difference, 20000);
  let dashboard = await call('GET', `/api/dashboard?${septemberRange}`);
  assert.equal(dashboard.data.summary.varianceEntries, 1);
  assert.equal(dashboard.data.monthlyVariance[0].difference, 20000);

  // Phiếu mới dùng giá mới; sửa phiếu cũ (không đổi khách/nhà xe/quy cách) giữ giá cũ.
  const october = await createEntry({
    entryDate: '2026-10-15',
    customer: 'Khách Chênh Lệch',
    carrier: 'Xe Chênh Lệch',
    spec: 'Tất cả',
    transportFee: 120000,
    employeeId: employee.id,
  });
  assert.equal(october.standardTransportFee, 120000);
  const editedOld = await call('PATCH', `/api/entries/${september.id}`, {
    body: entryBody({
      updatedAt: september.updatedAt,
      entryDate: '2026-09-15',
      customer: 'Khách Chênh Lệch',
      carrier: 'Xe Chênh Lệch',
      spec: 'Tất cả',
      transportFee: 125000,
      rateVarianceNote: 'Hàng cồng kềnh',
      employeeId: employee.id,
    }),
  });
  assert.equal(editedOld.status, 200, JSON.stringify(editedOld.data));
  assert.equal(editedOld.data.standardTransportFee, 100000);

  // Xóa luôn nhà xe: phiếu cũ vẫn nằm trong báo cáo, mang tên nhà xe trên phiếu.
  assert.equal((await call('DELETE', `/api/carriers/${carrier.data.id}`)).status, 200);
  variance = await call('GET', `/api/reports/carrier-variance?${septemberRange}`);
  assert.equal(variance.data.summary.entries, 1);
  assert.equal(variance.data.items[0].carrier, 'Xe Chênh Lệch');
  assert.equal(variance.data.items[0].difference, 25000);
  dashboard = await call('GET', `/api/dashboard?${septemberRange}`);
  assert.equal(dashboard.data.summary.varianceEntries, 1);
});

test('cước theo số lượng khớp giữa phiếu, chênh lệch, Tổng quan, Excel và bản in', async () => {
  const employee = await createEmployee('Nhân viên cước theo số lượng');
  const customer = (
    await call('POST', '/api/customers', {
      body: { customerName: 'Khách cước theo số lượng' },
    })
  ).data;
  const carrier = (
    await call('POST', '/api/carriers', {
      body: { name: 'Xe cước theo số lượng' },
    })
  ).data;
  await call('PATCH', `/api/carriers/${carrier.id}/customers`, {
    body: { customerIds: [customer.id] },
  });
  const ratePath = `/api/carriers/${carrier.id}/customers/${customer.id}/rates`;
  const rate = (
    await call('POST', ratePath, {
      body: { isDefault: true, transportFee: 50_000, gateFee: 10_000 },
    })
  ).data;
  const input = entryBody({
    entryDate: '2026-12-01',
    employeeId: employee.id,
    customerId: customer.id,
    customer: customer.customerName,
    carrierId: carrier.id,
    carrier: carrier.name,
    spec: 'Tất cả',
    quantity: 5,
    transportUnitFee: 50_000,
    transportFee: 1, // Máy chủ phải tự tính lại, không tin tổng tiền từ trình duyệt.
    gateFee: 10_000,
  });
  const range = `from=2026-12-01&to=2026-12-31&employeeId=${employee.id}`;
  const created = await call('POST', '/api/entries', { body: input });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const id = created.data.id;
  assert.equal(created.data.transportUnitFee, 50_000);
  assert.equal(created.data.transportFee, 250_000);
  assert.equal(created.data.totalFee, 260_000);
  assert.equal(created.data.standardTransportFee, 50_000);
  let variance = await call('GET', `/api/reports/carrier-variance?${range}`);
  assert.equal(variance.data.summary.entries, 0);
  let dashboard = await call('GET', `/api/dashboard?${range}`);
  assert.equal(dashboard.data.summary.transport, 250_000);
  assert.equal(dashboard.data.summary.total, 260_000);
  assert.equal(dashboard.data.summary.varianceAmount, 0);
  assert.equal(dashboard.data.daily[0].transport, 250_000);

  // Cách nhập tổng cước cũ 250k cho 5 thùng cũng so với giá chuẩn 250k.
  const legacy = await call('POST', '/api/entries', {
    body: { ...input, transportUnitFee: null, transportFee: 250_000 },
  });
  assert.equal(legacy.status, 200, JSON.stringify(legacy.data));
  assert.equal(legacy.data.transportFee, 250_000);
  assert.equal(legacy.data.transportUnitFee, null);
  assert.equal(
    (await call('GET', `/api/reports/carrier-variance?${range}`)).data.summary.entries,
    0,
  );
  await call('DELETE', `/api/entries/${legacy.data.id}?updatedAt=${legacy.data.updatedAt}`);

  const missingReason = await call('PATCH', `/api/entries/${id}`, {
    body: { ...input, updatedAt: created.data.updatedAt, transportUnitFee: 60_000 },
  });
  assert.equal(missingReason.status, 400);
  const increased = { ...input, transportUnitFee: 60_000, rateVarianceNote: 'Phụ thu mỗi thùng' };
  const updated = await call('PATCH', `/api/entries/${id}`, {
    body: { ...increased, updatedAt: created.data.updatedAt },
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  assert.equal(updated.data.transportFee, 300_000);
  assert.equal(updated.data.totalFee, 310_000);
  variance = await call('GET', `/api/reports/carrier-variance?${range}`);
  assert.equal(variance.data.items[0].standardFee, 250_000);
  assert.equal(variance.data.items[0].actualFee, 300_000);
  assert.equal(variance.data.items[0].difference, 50_000);
  assert.equal(variance.data.summary.overAmount, 50_000);
  dashboard = await call('GET', `/api/dashboard?${range}`);
  assert.equal(dashboard.data.summary.varianceAmount, 50_000);
  assert.equal(dashboard.data.monthlyVariance[0].standardFee, 250_000);
  assert.equal(dashboard.data.monthlyVariance[0].difference, 50_000);
  const list = await call('GET', `/api/entries?${range}`);
  assert.equal(list.data.items[0].transportUnitFee, 60_000);
  assert.equal(list.data.total, 310_000);

  const exported = await call('GET', `/api/reports/carrier-variance/export?${range}`);
  const workbook = XLSX.read(Buffer.from(exported.data.contentBase64, 'base64'), {
    type: 'buffer',
  });
  const sheet = workbook.Sheets['Chênh lệch cước'];
  assert.equal(sheet.G5.v, 250_000);
  assert.equal(sheet.H5.v, 300_000);
  assert.equal(sheet.I5.v, 50_000);
  assert.equal(sheet.J5.v, 'Phụ thu mỗi thùng');
  const dailyExport = await call('GET', `/api/reports/export?${range}&type=daily`);
  assert.equal(dailyExport.status, 200);
  const dailyWorkbook = XLSX.read(Buffer.from(dailyExport.data.contentBase64, 'base64'), {
    type: 'buffer',
  });
  const dailyCells = Object.values(dailyWorkbook.Sheets[dailyWorkbook.SheetNames[0]]);
  assert.ok(dailyCells.some((cell) => cell?.v === 300_000));
  assert.ok(dailyCells.some((cell) => cell?.v === 50_000));
  const print = await call('GET', `/api/reports/print?${range}&type=daily`);
  assert.equal(print.status, 200);
  const cells = sheetCells(print.data.sheets[0]);
  assert.ok(cells.includes('300.000'));
  assert.ok(cells.includes('50.000'));

  const backup = await call('GET', '/api/settings/backup');
  const backupEntry = backup.data.data.entries.find((row) => row.id === id);
  assert.equal(backupEntry.transport_unit_fee, 60_000);
  const restored = await call('POST', '/api/settings/backup/restore', {
    body: { backup: backup.data },
  });
  assert.equal(restored.status, 200);
  const restoredList = await call('GET', `/api/entries?${range}&search=cuoc%20theo%20so`);
  assert.deepEqual(
    restoredList.data.items.map((row) => row.id),
    [id],
  );
  assert.equal(
    app.db.prepare('SELECT transport_unit_fee FROM entries WHERE id = ?').get(id)
      .transport_unit_fee,
    60_000,
  );

  const lowerMissingReason = await call('PATCH', `/api/entries/${id}`, {
    body: { ...input, updatedAt: updated.data.updatedAt, quantity: 2, transportUnitFee: 40_000 },
  });
  assert.equal(lowerMissingReason.status, 400);
  const decreased = await call('PATCH', `/api/entries/${id}`, {
    body: {
      ...input,
      updatedAt: updated.data.updatedAt,
      quantity: 2,
      transportUnitFee: 40_000,
      rateVarianceNote: 'Nhà xe giảm giá',
    },
  });
  assert.equal(decreased.status, 200);
  assert.equal(decreased.data.transportFee, 80_000);
  variance = await call('GET', `/api/reports/carrier-variance?${range}`);
  assert.equal(variance.data.items[0].standardFee, 100_000);
  assert.equal(variance.data.summary.underAmount, 20_000);
  assert.equal(decreased.data.rateVarianceNote, 'Nhà xe giảm giá');
  assert.equal(variance.data.items[0].varianceNote, 'Nhà xe giảm giá');

  // Lưu bảng giá chỉ lưu đơn giá 60k, không lưu thành tiền 300k.
  const savedRate = await call('PATCH', `/api/entries/${id}`, {
    body: { ...increased, updatedAt: decreased.data.updatedAt, saveCarrierRate: true },
  });
  assert.equal(savedRate.status, 200);
  assert.equal(savedRate.data.standardTransportFee, 60_000);
  const rates = await call(
    'GET',
    `/api/entries/rates?customerId=${customer.id}&carrierId=${carrier.id}`,
  );
  assert.equal(rates.data.items[0].transportFee, 60_000);
  await call('PATCH', `${ratePath}/${rate.id}`, {
    body: { isDefault: true, transportFee: 70_000, gateFee: 10_000 },
  });
  const changedQuantity = await call('PATCH', `/api/entries/${id}`, {
    body: { ...increased, updatedAt: savedRate.data.updatedAt, quantity: 2 },
  });
  assert.equal(changedQuantity.status, 200);
  assert.equal(changedQuantity.data.transportFee, 120_000);
  assert.equal(changedQuantity.data.standardTransportFee, 60_000);
  assert.equal(
    (await call('GET', `/api/reports/carrier-variance?${range}`)).data.summary.entries,
    0,
  );
  const tooLarge = await call('POST', '/api/entries', {
    body: { ...input, quantity: 100_000_000 },
  });
  assert.equal(tooLarge.status, 400);
});

test('khôi phục backup cũ chưa có giá chuẩn trên phiếu thì chốt theo bảng cước trong backup', async () => {
  const employee = await createEmployee('Nhân viên Backup');
  const customer = (
    await call('POST', '/api/customers', { body: { customerName: 'Khách Backup' } })
  ).data;
  const carrier = (await call('POST', '/api/carriers', { body: { name: 'Xe Backup' } })).data;
  const entry = await createEntry({
    customer: 'Khách Backup',
    carrier: 'Xe Backup',
    spec: 'Tất cả',
    employeeId: employee.id,
  });
  assert.equal(entry.standardTransportFee, null);

  // Backup trước bản này: phiếu chưa có cột giá chuẩn, bảng cước đã có giá 7.000.
  const backup = await call('GET', '/api/settings/backup');
  assert.equal(backup.status, 200);
  const legacy = structuredClone(backup.data);
  for (const row of legacy.data.entries) delete row.standard_transport_fee;
  legacy.data.carrierRates.push({
    id: 9999,
    carrier_id: carrier.id,
    customer_id: customer.id,
    spec: 'Tất cả',
    spec_key: '__all__',
    is_default: 1,
    transport_fee: 7000,
    gate_fee: 0,
    note: '',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });

  const restored = await call('POST', '/api/settings/backup/restore', {
    body: { backup: legacy },
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.data));
  const row = app.db
    .prepare('SELECT standard_transport_fee FROM entries WHERE id = ?')
    .get(entry.id);
  assert.equal(row.standard_transport_fee, 7000);
});

test('MISA: hai dòng cùng hóa đơn, mã hàng, số lượng nhưng khác lô đều được lưu', async () => {
  const row = (lot, rowNumber, customerName = 'Bệnh viện Lô') => ({
    rowNumber,
    documentDate: '2026-10-05',
    documentCode: 'HD-LO',
    customerCode: 'KH-LO',
    customerName,
    address: 'Địa chỉ',
    productCode: 'SP-LO',
    productName: 'Sản phẩm Lô',
    quantitySold: 10,
    provinceCity: 'Cần Thơ',
    sourceKey: `2026-10-05|hd-lo|kh-lo|${customerName}|dia chi|sp-lo|${lot}|10`,
    status: 'ready',
    reason: '',
  });
  const count = () =>
    app.db.prepare("SELECT COUNT(*) AS count FROM misa_rows WHERE document_code = 'HD-LO'").get()
      .count;
  const importRows = (rows) =>
    call('POST', '/api/misa/import', { body: { fileName: 'misa.xlsx', rows } });

  const preview = await call('POST', '/api/misa/preview', {
    body: { fileName: 'misa.xlsx', rows: [row('l1', 1), row('l2', 2)] },
  });
  assert.equal(preview.data.readyCount, 2);
  assert.equal((await importRows([row('l1', 1), row('l2', 2)])).data.inserted, 2);
  assert.equal(count(), 2);

  // Nhập lại đúng file, hoặc file xuất lại khi tên khách và số lô đã đổi: không nhân đôi.
  assert.equal((await importRows([row('l1', 1), row('l2', 2)])).data.inserted, 0);
  assert.equal(
    (await importRows([row('l7', 1, 'Tên mới'), row('l8', 2, 'Tên mới')])).data.inserted,
    0,
  );
  assert.equal(count(), 2);

  // File mới có thêm lô thứ ba của cùng mặt hàng: chỉ dòng đó được thêm.
  const third = await call('POST', '/api/misa/preview', {
    body: { fileName: 'misa.xlsx', rows: [row('l1', 1), row('l2', 2), row('l3', 3)] },
  });
  assert.equal(third.data.readyCount, 1);
  assert.equal((await importRows([row('l1', 1), row('l2', 2), row('l3', 3)])).data.inserted, 1);
  assert.equal(count(), 3);
});

test('kỳ xăng vắt qua hai tháng được tính ở tháng kết thúc, khớp với Tổng quan', async () => {
  const employee = await createEmployee('Nhân viên Xăng Cuối Tháng');
  const record = await call('POST', '/api/fuel/records', {
    body: fuelBody({ employeeId: employee.id, periodFrom: '2026-09-28', periodTo: '2026-10-03' }),
  });
  assert.equal(record.status, 200, JSON.stringify(record.data));
  assert.equal(record.data.totalFee, 20000);

  const september = await call(
    'GET',
    `/api/dashboard?from=2026-09-01&to=2026-09-30&employeeId=${employee.id}`,
  );
  assert.equal(september.status, 200);
  assert.equal(september.data.summary.fuel, 0);

  const dashboard = await call(
    'GET',
    `/api/dashboard?from=2026-10-01&to=2026-10-31&employeeId=${employee.id}`,
  );
  assert.equal(dashboard.data.summary.fuel, 20000);

  const report = await call(
    'GET',
    `/api/reports/print?from=2026-10-01&to=2026-10-31&type=daily&employeeId=${employee.id}`,
  );
  assert.equal(report.status, 200);
  assert.ok(sheetCells(report.data.sheets[0]).includes('20.000'));
  assert.ok(sheetCells(report.data.sheets[0]).includes('03/10/2026'));
  assert.ok(!sheetCells(report.data.sheets[0]).includes('28/09/2026'));
  const file = await call(
    'GET',
    `/api/reports/export?from=2026-10-01&to=2026-10-31&employeeId=${employee.id}`,
  );
  assert.equal(file.status, 200);
  const wb = XLSX.read(Buffer.from(file.data.contentBase64, 'base64'), { type: 'buffer' });
  assert.equal(wb.Sheets['Bảng kê cước'].B12.v, '03/10/2026');

  // Nhân viên nghỉ việc: Admin vẫn sửa được kỳ xăng cũ, giữ nguyên người phụ trách.
  await deactivate(employee);
  const edited = await call('PATCH', `/api/fuel/records/${record.data.id}`, {
    body: fuelBody({
      updatedAt: record.data.updatedAt,
      employeeId: employee.id,
      periodFrom: '2026-09-28',
      periodTo: '2026-10-03',
      fuelPrice: 22000,
    }),
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  assert.equal(edited.data.totalFee, 22000);
});

test('giao trực tiếp khớp đúng điểm đến trong ngày có cả nhà xe, giữ Km/tiền xăng và không gộp các đơn vị', async () => {
  const employee = await createEmployee('Nhân viên giao hỗn hợp');
  const units = [];
  for (const name of ['Trạm y tế A', 'Trạm y tế B', 'Trạm y tế C']) {
    const unit = await call('POST', '/api/customers', {
      body: { customerName: name, address: 'Số 1, Hà Nội' },
    });
    assert.equal(unit.status, 200);
    units.push(unit.data);
  }
  const carrier = (await call('POST', '/api/carriers', { body: { name: 'Xe giao hỗn hợp' } })).data;
  const base = { entryDate: '2026-12-12', employeeId: employee.id, spec: 'Thùng nhỏ', quantity: 2 };
  const directInput = (unit, product) =>
    entryBody({
      ...base,
      deliveryMethod: 'direct',
      customerId: unit.id,
      customer: unit.customerName,
      note: product,
      carrierId: carrier.id,
      carrier: carrier.name,
      billStatus: 'Có bill',
      transportUnitFee: 100000,
      gateFee: 20000,
      ticketFee: 30000,
      otherFee: 40000,
      otherFeeName: 'Phí không được thu',
      saveCarrierRate: true,
    });
  // Thứ tự nhập khác thứ tự lộ trình; hai đơn đến A dùng chung một chặng.
  const created = [];
  for (const [index, product] of [
    [0, 'Sản phẩm A1'],
    [2, 'Sản phẩm C'],
    [1, 'Sản phẩm B'],
    [0, 'Sản phẩm A2'],
  ]) {
    const result = await call('POST', '/api/entries', { body: directInput(units[index], product) });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.totalFee, 0);
    assert.equal(result.data.carrierId, null);
    assert.equal(result.data.billStatus, '');
    created.push(result.data);
  }
  const sent = await createEntry({
    ...base,
    customerId: units[0].id,
    customer: units[0].customerName,
    carrierId: carrier.id,
    carrier: carrier.name,
    transportFee: 50000,
    gateFee: 5000,
    note: 'Sản phẩm gửi xe',
  });
  const fuel = await call('POST', '/api/fuel/records', {
    body: fuelBody({
      employeeId: employee.id,
      periodFrom: base.entryDate,
      periodTo: base.entryDate,
      legs: [
        { from: 'Kho', to: 'Tên điểm đến trước khi đổi', km: 10, toCustomerId: units[1].id },
        { from: 'B', to: 'Tên nhà xe trước khi đổi', km: 20, toCarrierId: carrier.id },
        { from: 'Xe', to: `${units[0].customerName}, Số 1, Hà Nội`, km: 30 },
        { from: 'A', to: `${units[2].customerName}, Hà Nội`, km: 40 },
      ],
    }),
  });
  assert.equal(fuel.status, 200, JSON.stringify(fuel.data));
  assert.equal(fuel.data.totalFee, 50000);
  const range = `from=${base.entryDate}&to=${base.entryDate}&employeeId=${employee.id}`;
  const printed = await call('GET', `/api/reports/print?${range}&type=daily`);
  assert.equal(printed.status, 200);
  const rows = printed.data.sheets[0].rows;
  const productRows = rows.filter((row) =>
    row.cells.some(
      (cell) => cell.address === `H${row.number}` && cell.value.startsWith('Sản phẩm '),
    ),
  );
  assert.equal(productRows.length, 5);
  const cell = (row, col) =>
    row.cells.find((item) => item.address === `${col}${row.number}`)?.value;
  assert.deepEqual(
    productRows.map((row) => cell(row, 'H')),
    ['Sản phẩm B', 'Sản phẩm gửi xe', 'Sản phẩm A1', 'Sản phẩm A2', 'Sản phẩm C'],
  );
  assert.equal(cell(productRows[0], 'D'), 'Tên điểm đến trước khi đổi');
  assert.equal(cell(productRows[1], 'D'), 'Tên nhà xe trước khi đổi');
  assert.equal(cell(productRows[2], 'D'), `${units[0].customerName}, Số 1, Hà Nội`);
  assert.equal(cell(productRows[4], 'D'), `${units[2].customerName}, Hà Nội`);
  for (const row of [productRows[0], productRows[2], productRows[3], productRows[4]]) {
    for (const col of ['E', 'J', 'K', 'L', 'M'])
      assert.equal(cell(row, col), '-', `${col} phải trống cho giao trực tiếp`);
    assert.equal(cell(row, 'I'), 'Tất cả');
  }
  assert.equal(cell(productRows[1], 'J'), '50.000');
  const km = productRows.map((row) => cell(row, 'O')).filter((value) => value != null);
  assert.deepEqual(km, ['10,0', '20,0', '30,0', '40,0']);
  const exported = await call('GET', `/api/reports/export?${range}&type=daily`);
  const workbook = XLSX.read(Buffer.from(exported.data.contentBase64, 'base64'), {
    type: 'buffer',
    cellNF: true,
  });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  assert.equal(sheet.H12.v, 'Sản phẩm B');
  assert.equal(sheet.J12.v, 0);
  assert.equal(XLSX.utils.format_cell(sheet.J12), '-');
  assert.equal(sheet.D12.v, 'Tên điểm đến trước khi đổi');
  const dashboard = await call('GET', `/api/dashboard?${range}`);
  assert.equal(dashboard.data.summary.entries, 5);
  assert.equal(dashboard.data.summary.transport, 50000);
  assert.equal(dashboard.data.summary.fuel, 50000);
  assert.equal(dashboard.data.summary.total, 105000);
  const history = await call('GET', `/api/fuel/records?employeeId=${employee.id}`);
  const savedFuel = history.data.records.find((item) => item.id === fuel.data.id);
  assert.equal(savedFuel.legs[0].toCustomerId, units[1].id);
  assert.equal(savedFuel.legs[1].toCarrierId, carrier.id);
  const invalidRef = await call('POST', '/api/fuel/records', {
    body: fuelBody({
      employeeId: employee.id,
      periodFrom: base.entryDate,
      periodTo: base.entryDate,
      legs: [{ from: 'Kho', to: 'Sai', km: 1, toCustomerId: 999999 }],
    }),
  });
  assert.equal(invalidRef.status, 400);
  const backup = await call('GET', '/api/settings/backup');
  assert.equal(
    backup.data.data.entries.find((item) => item.id === created[0].id).delivery_method,
    'direct',
  );
  assert.equal(
    backup.data.data.fuelLegs.find(
      (item) => item.fuel_record_id === fuel.data.id && item.sequence_no === 1,
    ).to_customer_id,
    units[1].id,
  );
  // Dòng phiếu/lộ trình của backup cũ chưa có trường mới vẫn khôi phục được.
  delete backup.data.data.entries.find((item) => item.id === sent.id).delivery_method;
  const oldLeg = backup.data.data.fuelLegs.find(
    (item) => item.fuel_record_id === fuel.data.id && item.sequence_no === 3,
  );
  delete oldLeg.to_customer_id;
  delete oldLeg.to_carrier_id;
  assert.equal(
    (await call('POST', '/api/settings/backup/restore', { body: { backup: backup.data } })).status,
    200,
  );
  const afterRestore = await call('GET', `/api/reports/print?${range}&type=daily`);
  assert.deepEqual(afterRestore.data.sheets, printed.data.sheets);
  const converted = await call('PATCH', `/api/entries/${sent.id}`, {
    body: { ...directInput(units[0], 'Sản phẩm gửi xe'), updatedAt: sent.updatedAt },
  });
  assert.equal(converted.status, 200);
  assert.equal(converted.data.deliveryMethod, 'direct');
  assert.equal(converted.data.carrierId, null);
  assert.equal(converted.data.totalFee, 0);
});

async function exportVarianceSheet(query) {
  const exported = await call('GET', `/api/reports/carrier-variance/export?${query}`);
  assert.equal(exported.status, 200);
  const workbook = XLSX.read(Buffer.from(exported.data.contentBase64, 'base64'), {
    type: 'buffer',
  });
  return workbook.Sheets['Chênh lệch cước'];
}

test('chênh lệch cước xếp ngày mới nhất đầu màn hình, cuối Excel và gộp ô theo ngày, nhân viên, nhà xe', async () => {
  const employee = await createEmployee('Nhân viên thứ tự ngày');
  const customer = (
    await call('POST', '/api/customers', { body: { customerName: 'Khách thứ tự ngày' } })
  ).data;
  const carriers = [];
  for (const name of ['A Nhà xe thứ tự', 'Z Nhà xe thứ tự']) {
    const result = await call('POST', '/api/carriers', { body: { name } });
    assert.equal(result.status, 200);
    carriers.push(result.data);
    await call('PATCH', `/api/carriers/${result.data.id}/customers`, {
      body: { customerIds: [customer.id] },
    });
    const rate = await call(
      'POST',
      `/api/carriers/${result.data.id}/customers/${customer.id}/rates`,
      {
        body: { isDefault: true, transportFee: 50000, gateFee: 0 },
      },
    );
    assert.equal(rate.status, 200);
  }
  const addVariance = (entryDate, carrierIndex, owner = employee) =>
    createEntry({
      entryDate,
      employeeId: owner.id,
      customerId: customer.id,
      customer: customer.customerName,
      carrierId: carriers[carrierIndex].id,
      carrier: carriers[carrierIndex].name,
      spec: 'Tất cả',
      transportFee: 60000,
      rateVarianceNote: 'Phụ phí',
    });
  const entries = [];
  for (const [entryDate, carrierIndex] of [
    ['2027-01-01', 0],
    ['2026-12-31', 1],
    ['2026-11-03', 0],
    ['2026-11-02', 1],
    ['2026-11-02', 0],
    ['2026-11-02', 0],
  ]) {
    entries.push(await addVariance(entryDate, carrierIndex));
  }
  const expectedIds = [0, 1, 2, 4, 5, 3].map((index) => entries[index].id);
  const range = `from=2026-11-01&to=2027-01-31&employeeId=${employee.id}`;
  const pagedItems = [];
  for (let page = 1; page <= 3; page += 1) {
    const result = await call(
      'GET',
      `/api/reports/carrier-variance?${range}&pageSize=2&page=${page}`,
    );
    assert.equal(result.status, 200);
    assert.equal(result.data.summary.entries, 6);
    assert.equal(result.data.summary.difference, 60000);
    pagedItems.push(...result.data.items);
  }
  assert.deepEqual(
    pagedItems.map((item) => item.id),
    expectedIds,
  );
  const expectedDates = [
    '2027-01-01',
    '2026-12-31',
    '2026-11-03',
    '2026-11-02',
    '2026-11-02',
    '2026-11-02',
  ];
  assert.deepEqual(
    pagedItems.map((item) => item.entryDate),
    expectedDates,
  );
  const all = await call('GET', `/api/reports/carrier-variance?all=1&employeeId=${employee.id}`);
  assert.equal(Object.hasOwn(all.data.items[0], 'provinceCity'), false);
  assert.deepEqual(
    all.data.items.map((item) => item.id),
    expectedIds,
  );
  for (const query of [range, `all=1&employeeId=${employee.id}`]) {
    const sheet = await exportVarianceSheet(query);
    const column = (key) => expectedDates.map((_, index) => sheet[`${key}${index + 5}`]?.v ?? '');
    const [a, z] = carriers.map((carrier) => carrier.name);
    assert.equal(sheet['!ref'], 'A1:J11');
    assert.equal(sheet.F4.v, 'Quy cách');
    assert.equal(sheet.I4.v, 'Chênh lệch');
    assert.equal(sheet.J4.v, 'Ghi chú');
    assert.deepEqual(column('A'), [1, '', '', 2, 3, 4]);
    assert.deepEqual(column('B'), ['02/11/2026', '', '', '03/11/2026', '31/12/2026', '01/01/2027']);
    assert.deepEqual(column('D'), [a, '', z, a, z, a]);
    assert.deepEqual(column('E'), Array(6).fill(customer.customerName));
    assert.deepEqual(column('F'), Array(6).fill('Tất cả'));
    assert.deepEqual(column('I'), Array(6).fill(10000));
    assert.deepEqual(column('J'), Array(6).fill('Phụ phí'));
    assert.equal(sheet.I11.v, 60000);
    assert.deepEqual(
      sheet['!merges'].map((group) => XLSX.utils.encode_range(group)).sort(),
      ['A1:J1', 'A11:H11', 'A2:J2', 'A5:A7', 'B5:B7', 'C5:C7', 'D5:D6'].sort(),
    );
  }

  // Hai nhân viên trùng tên cùng gửi qua nhà xe Z. Nhà xe A của người thứ ba
  // phải nằm sau nhóm Z của hai người trước, dù tên nhà xe xếp trước theo chữ cái.
  const namesake = await createEmployee(employee.fullName);
  const last = await createEmployee('Z Nhân viên cuối');
  await addVariance('2026-11-02', 1, namesake);
  await addVariance('2026-11-02', 1, namesake);
  await addVariance('2026-11-02', 0, last);
  const sheet = await exportVarianceSheet('from=2026-11-02&to=2026-11-02');
  assert.deepEqual(
    sheet['!merges'].map((group) => XLSX.utils.encode_range(group)).sort(),
    ['A1:J1', 'A2:J2', 'A11:H11', 'A5:A10', 'B5:B10', 'C5:C7', 'C8:C9', 'D5:D6', 'D8:D9'].sort(),
  );
  assert.equal(sheet.A5.v, 1);
  assert.equal(sheet.C5.v, employee.fullName);
  assert.equal(sheet.C8.v, namesake.fullName);
  assert.equal(sheet.C10.v, last.fullName);
  assert.equal(sheet.D7.v, carriers[1].name);
  assert.equal(sheet.D8.v, carriers[1].name);
  assert.equal(sheet.D10.v, carriers[0].name);
});

test('Tổng quan chỉ lấy chi phí khác từ kỳ tính xăng', async () => {
  const employee = await createEmployee('Nhân viên Tổng quan Chi phí khác');
  await createEntry({
    entryDate: '2026-10-10',
    customer: 'Khách chi phí khác',
    employeeId: employee.id,
    transportFee: 10_000,
    ticketFee: 2_000,
    otherFeeName: 'Khoản cũ theo phiếu',
    otherFee: 9_000,
  });
  const fuel = await call('POST', '/api/fuel/records', {
    body: fuelBody({
      employeeId: employee.id,
      periodFrom: '2026-10-10',
      periodTo: '2026-10-10',
      extraCosts: [{ name: 'Gửi xe', amount: 5_000, legIndex: 0 }],
    }),
  });
  assert.equal(fuel.status, 200);
  assert.equal(fuel.data.totalFee, 25_000);

  const dashboard = await call(
    'GET',
    `/api/dashboard?from=2026-10-01&to=2026-10-31&employeeId=${employee.id}`,
  );
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.data.summary.transport, 10_000);
  assert.equal(dashboard.data.summary.fuel, 20_000);
  assert.equal(dashboard.data.summary.other, 5_000);
  assert.equal(dashboard.data.summary.total, 35_000);
  const list = await call('GET', `/api/entries?employeeId=${employee.id}`);
  assert.equal(list.data.total, 21_000);
  assert.equal(list.data.shippingTotal, 10_000);
  assert.equal(list.data.shippingTotal + fuel.data.totalFee, dashboard.data.summary.total);
  assert.deepEqual(dashboard.data.daily[0], {
    day: '2026-10-10',
    transport: 10_000,
    gate: 0,
    other: 5_000,
    fuel: 20_000,
    total: 35_000,
  });
});

test('Tổng quan và Excel bỏ kỳ xăng đã hủy, không tính lại tiền xăng đã chốt', async () => {
  const employee = await createEmployee('Đối soát tiền xăng');
  const body = fuelBody({
    employeeId: employee.id,
    periodFrom: '2026-11-28',
    periodTo: '2026-12-02',
    extraCosts: [{ name: 'Gửi xe', amount: 3000, legIndex: 0 }],
  });
  const active = await call('POST', '/api/fuel/records', { body });
  const cancelled = await call('POST', '/api/fuel/records', { body });
  assert.equal(active.status, 200);
  assert.equal(cancelled.status, 200);
  // Mô phỏng dữ liệu khôi phục từ bản cũ có số tiền đã làm tròn và kỳ hủy.
  app.db.prepare("UPDATE fuel_records SET status='voided' WHERE id=?").run(cancelled.data.id);
  app.db.prepare('UPDATE fuel_records SET total_fee=22999 WHERE id=?').run(active.data.id);
  const query = `from=2026-12-01&to=2026-12-31&employeeId=${employee.id}`;
  const [dashboard, file, print] = await Promise.all([
    call('GET', '/api/dashboard?' + query),
    call('GET', '/api/reports/export?' + query),
    call('GET', '/api/reports/print?' + query),
  ]);
  assert.deepEqual(dashboard.data.daily, [
    { day: '2026-12-02', transport: 0, gate: 0, fuel: 19999, other: 3000, total: 22999 },
  ]);
  const wb = XLSX.read(Buffer.from(file.data.contentBase64, 'base64'), { type: 'buffer' });
  assert.equal(wb.Sheets['Bảng kê cước'].Q12.v, 19999);
  assert.ok(sheetCells(print.data.sheets[0]).includes('22.999'));
});

test('chênh lệch tăng và giảm trên nhiều tháng cùng cho một số ròng', async () => {
  const employee = await createEmployee('Chênh lệch ròng');
  for (const [entryDate, transportFee] of [
    ['2026-10-01', 60000],
    ['2026-10-02', 45000],
    ['2026-11-01', 40000],
  ]) {
    const entry = await createEntry({ employeeId: employee.id, entryDate, transportFee });
    app.db.prepare('UPDATE entries SET standard_transport_fee=50000 WHERE id=?').run(entry.id);
  }
  const query = `from=2026-10-01&to=2026-11-30&employeeId=${employee.id}`;
  const dashboard = await call('GET', '/api/dashboard?' + query);
  const variance = await call('GET', '/api/reports/carrier-variance?' + query);
  assert.deepEqual(
    dashboard.data.monthlyVariance.map((m) => m.difference),
    [5000, -10000],
  );
  assert.equal(dashboard.data.summary.varianceEntries, 3);
  assert.equal(dashboard.data.summary.varianceAmount, -5000);
  assert.equal(dashboard.data.summary.varianceAmount, variance.data.summary.difference);
});

test('tìm phiếu bỏ dấu, khớp giữa từ và cập nhật sau khi sửa, xóa', async () => {
  const employee = await createEmployee('Kiểm tra chỉ mục phiếu');
  const payload = entryBody({
    employeeId: employee.id,
    customer: 'Đại học Bắc Hà',
    carrier: 'Bình An',
    recipient: 'Chị Hồng',
  });
  const entry = await createEntry(payload);
  const find = async (search) => {
    const res = await call(
      'GET',
      `/api/entries?employeeId=${employee.id}&search=${encodeURIComponent(search)}`,
    );
    assert.equal(res.status, 200);
    return res.data.count;
  };
  for (const search of ['dAI--HỌC', 'ọc bạ', 'Bình', 'HA', 'ị', 'chi hong']) {
    assert.equal(await find(search), 1, search);
  }
  assert.equal(await find('Hà Bình'), 0);
  const updated = await call('PATCH', '/api/entries/' + entry.id, {
    body: {
      ...payload,
      recipient: 'Anh Tuấn',
      updatedAt: entry.updatedAt,
    },
  });
  assert.equal(updated.status, 200);
  assert.equal(await find('chi hong'), 0);
  assert.equal(await find('anh tuan'), 1);
  const deleted = await call(
    'DELETE',
    `/api/entries/${entry.id}?updatedAt=${updated.data.updatedAt}`,
  );
  assert.equal(deleted.status, 200);
  assert.equal(await find('anh tuan'), 0);
  assert.equal(
    app.db.prepare('SELECT count(*) n FROM entry_search WHERE rowid=?').get(entry.id).n,
    0,
  );
});
