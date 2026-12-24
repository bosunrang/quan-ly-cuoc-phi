'use strict';

const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const XLSX = require('xlsx-js-style');
const { strFromU8, unzipSync } = require('fflate');
const { createApp } = require('../../server/index.cjs');
const { deliveryRows, dailyDetailRows } = require('../../server/reports/rows.cjs');
const { uniqueSheetName } = require('../../server/reports/workbook.cjs');

let app;
let baseUrl;
let token;
let workDir;

async function call(method, path, body, requestToken = token) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${requestToken}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

before(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'cuocphi-fuel-test-'));
  app = createApp({ dbFile: join(workDir, 'test.sqlite'), staticRoot: null });
  const address = await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
  const login = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: app.seeded.username, password: app.seeded.password }),
  });
  token = (await login.json()).token;
  await call('POST', '/api/me/initial-password', { newPassword: 'MatKhauAdmin123' });
});

after(async () => {
  await app?.close();
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

test('nhân viên tự nhập lít/km và giá xăng khi tạo/sửa lượt của mình, giữ nguyên định mức chung', async () => {
  const user = await call('POST', '/api/users', {
    username: 'fuel-custom-staff',
    fullName: 'Nhân viên tự nhập định mức',
    password: 'StaffFuel2026!',
    pages: ['fuel'],
  });
  assert.equal(user.status, 200);
  const employee = await call('POST', '/api/employees', {
    fullName: user.data.fullName,
    userId: user.data.id,
    isActive: true,
  });
  assert.equal(employee.status, 200);
  const login = await call('POST', '/api/login', {
    username: 'fuel-custom-staff',
    password: 'StaffFuel2026!',
  });
  assert.equal(login.status, 200);
  const staffToken = login.data.token;
  assert.equal(
    (await call('POST', '/api/me/initial-password', { newPassword: 'OwnFuel2026!' }, staffToken))
      .status,
    200,
  );
  const defaults = () =>
    app.db
      .prepare(
        'SELECT motorcycle_consumption_liters, motorcycle_base_km, truck_consumption_liters, truck_base_km FROM app_settings WHERE id = 1',
      )
      .get();
  const before = defaults();
  const input = {
    periodFrom: '2026-11-18',
    periodTo: '2026-11-18',
    employeeId: 999999,
    vehicleType: 'motorcycle',
    consumptionLiters: 2.5,
    consumptionBaseKm: 100,
    fuelPrice: 20000,
    legs: [{ from: 'Kho', to: 'Đơn vị', km: 40 }],
  };
  const created = await call('POST', '/api/fuel/records', input, staffToken);
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.equal(created.data.totalFee, 20000);
  const updated = await call(
    'PATCH',
    `/api/fuel/records/${created.data.id}`,
    {
      ...input,
      updatedAt: created.data.updatedAt,
      consumptionLiters: 1.5,
      consumptionBaseKm: 50,
      fuelPrice: 21000,
    },
    staffToken,
  );
  assert.equal(updated.status, 200);
  assert.equal(updated.data.totalFee, 25200);
  const companyCar = await call(
    'POST',
    '/api/fuel/records',
    {
      ...input,
      vehicleType: 'truck',
      consumptionLiters: 8,
      consumptionBaseKm: 100,
      fuelPrice: 0,
    },
    staffToken,
  );
  assert.equal(companyCar.status, 200);
  assert.equal(companyCar.data.totalFee, 0);
  const history = await call('GET', '/api/fuel/records', undefined, staffToken);
  const saved = history.data.records.find((record) => record.id === created.data.id);
  assert.equal(saved.employeeId, employee.data.id);
  assert.equal(saved.consumptionLiters, 1.5);
  assert.equal(saved.consumptionBaseKm, 50);
  assert.equal(saved.fuelPrice, 21000);
  assert.equal(saved.totalFee, 25200);
  assert.equal(
    (await call('POST', '/api/fuel/records', { ...input, consumptionBaseKm: 0 }, staffToken))
      .status,
    400,
  );
  assert.equal(
    (await call('POST', '/api/fuel/records', { ...input, consumptionLiters: -1 }, staffToken))
      .status,
    400,
  );
  // Tự nhập cho chứng từ không cấp quyền sửa cấu hình dùng chung.
  assert.equal(
    (
      await call(
        'PATCH',
        '/api/fuel/consumption',
        {
          vehicleType: 'motorcycle',
          consumptionLiters: 9,
          consumptionBaseKm: 10,
        },
        staffToken,
      )
    ).status,
    400,
  );
  assert.deepEqual(defaults(), before);
  const adminRecord = await call('POST', '/api/fuel/records', {
    ...input,
    employeeId: employee.data.id,
  });
  assert.equal(adminRecord.status, 200);
  assert.equal(
    (await call('PATCH', `/api/fuel/records/${adminRecord.data.id}`, input, staffToken)).status,
    400,
  );
  // Admin mở cùng lúc với nhân viên. Bản cũ hoặc thiếu phiên bản không được ghi đè.
  assert.ok(updated.data.updatedAt);
  assert.notEqual(updated.data.updatedAt, created.data.updatedAt);
  const path = `/api/fuel/records/${created.data.id}`;
  const edit = { ...input, employeeId: employee.data.id, updatedAt: created.data.updatedAt };
  for (const result of [
    await call('PATCH', path, edit),
    await call('PATCH', path, input, staffToken),
    await call('DELETE', path),
    await call('DELETE', `${path}?updatedAt=${created.data.updatedAt}`, undefined, staffToken),
  ]) {
    assert.equal(result.status, 409);
    assert.equal(result.data.code, 'FUEL_RECORD_CHANGED');
  }
  const refreshed = await call('GET', '/api/fuel/records');
  const current = refreshed.data.records.find((item) => item.id === created.data.id);
  assert.equal(current.totalFee, 25200);
  assert.equal(current.updatedAt, updated.data.updatedAt);
  const corrected = await call('PATCH', path, { ...edit, updatedAt: current.updatedAt });
  assert.equal(corrected.status, 200);
  for (const record of [corrected, companyCar, adminRecord]) {
    assert.equal(
      (
        await call(
          'DELETE',
          `/api/fuel/records/${record.data.id}?updatedAt=${record.data.updatedAt}`,
        )
      ).status,
      200,
    );
  }
});

test('gộp ghi chú trống theo từng ngày và tách riêng nhà xe có lý do', () => {
  const rows = deliveryRows([
    {
      entry_date: '2026-08-31',
      carrier: 'Nhà xe có lý do',
      rate_variance_note: 'Giá xăng tăng',
      duplicate_reason: '',
      bill_status: 'Không bill',
    },
    {
      entry_date: '2026-08-31',
      carrier: 'Nhà xe trống',
      rate_variance_note: '',
      duplicate_reason: '',
      bill_status: 'Có bill',
    },
    {
      entry_date: '2026-08-31',
      carrier: 'Nhà xe trống',
      rate_variance_note: '',
      duplicate_reason: '',
      bill_status: 'Có bill',
    },
    {
      entry_date: '2026-09-01',
      carrier: 'Nhà xe A',
      rate_variance_note: '',
      duplicate_reason: '',
      bill_status: 'Có bill',
    },
    {
      entry_date: '2026-09-01',
      carrier: 'Nhà xe B',
      rate_variance_note: '',
      duplicate_reason: '',
      bill_status: 'Không bill',
    },
  ]);

  assert.deepEqual(
    rows.map((row) => ({ noteValue: row.noteValue, noteSpan: row.noteSpan })),
    [
      { noteValue: 'Giá xăng tăng', noteSpan: 1 },
      { noteValue: '', noteSpan: 2 },
      { noteValue: undefined, noteSpan: undefined },
      { noteValue: '', noteSpan: 2 },
      { noteValue: undefined, noteSpan: undefined },
    ],
  );
});

test('năm nhà xe cùng bến chỉ tính một chặng xăng', () => {
  const terminal = 'Bến xe Miền Tây, 395 Kinh Dương Vương';
  const deliveries = deliveryRows(
    Array.from({ length: 5 }, (_, index) => ({
      entry_date: '2026-09-01',
      carrier: `Nhà xe ${index + 1}`,
      carrier_delivery_point: terminal,
      rate_variance_note: '',
      duplicate_reason: '',
      bill_status: 'Có bill',
    })),
  );

  const details = dailyDetailRows(deliveries, [
    {
      periodFrom: '2026-09-01',
      periodTo: '2026-09-01',
      distanceKm: 25,
      fuelPrice: 20_000,
      totalFee: 60_000,
      legs: [{ from: 'Kho', to: terminal, km: 25 }],
    },
  ]);

  assert.equal(details.length, 5);
  assert.equal(details.filter((row) => row.fuelRow).length, 1);
  assert.equal(details.filter((row) => row.fuelLeg).length, 1);
  assert.equal(details[0].fuelLegSpan, 5);
  assert.equal(details[0].fuelSpan, 5);
  assert.deepEqual(
    details.map((row) => row.delivery.entry.carrier),
    ['Nhà xe 1', 'Nhà xe 2', 'Nhà xe 3', 'Nhà xe 4', 'Nhà xe 5'],
  );
});

test('ghép lộ trình có tên nhà xe khi điểm giao chỉ lưu phần địa chỉ', () => {
  const deliveries = deliveryRows([
    {
      entry_date: '2026-10-19',
      carrier: 'X.E Việt Nam',
      carrier_delivery_point: 'Phố Nguyễn Quốc Trị, Khu đô thị Nam Trung Yên',
      rate_variance_note: '',
      duplicate_reason: '',
      bill_status: 'Có bill',
    },
  ]);
  const details = dailyDetailRows(deliveries, [
    {
      periodFrom: '2026-10-19',
      periodTo: '2026-10-19',
      distanceKm: 3,
      fuelPrice: 20_000,
      totalFee: 20_000,
      legs: [
        {
          from: 'Minh Dũng, 70 Nguyễn Hoàng',
          to: 'X.E Việt Nam, Phố Nguyễn Quốc Trị, Khu đô thị Nam Trung Yên',
          km: 3,
        },
      ],
    },
  ]);

  assert.equal(details.length, 1);
  assert.equal(details[0].delivery.entry.carrier, 'X.E Việt Nam');
  assert.equal(
    details[0].fuelLeg.to,
    'X.E Việt Nam, Phố Nguyễn Quốc Trị, Khu đô thị Nam Trung Yên',
  );
});

test('sắp xếp chung ngày giao hàng và ngày chỉ có lộ trình xăng', () => {
  const deliveries = deliveryRows(
    ['2026-10-20', '2026-10-26', '2026-10-27'].map((entry_date) => ({
      entry_date,
      carrier: 'Nhà xe A',
      rate_variance_note: '',
      duplicate_reason: '',
      bill_status: 'Có bill',
    })),
  );
  const fuels = ['2026-10-19', '2026-10-22', '2026-10-23'].map((periodFrom) => ({
    periodFrom,
    periodTo: periodFrom,
    distanceKm: 10,
    fuelPrice: 20_000,
    totalFee: 20_000,
    legs: [{ from: 'Kho', to: 'Điểm giao', km: 10 }],
  }));

  const details = dailyDetailRows(deliveries, fuels);

  assert.deepEqual(
    details.filter((row) => row.entryDate).map((row) => row.entryDate),
    ['19/10/2026', '20/10/2026', '22/10/2026', '23/10/2026', '26/10/2026', '27/10/2026'],
  );
  assert.deepEqual(
    details.filter((row) => row.dayNumber).map((row) => row.dayNumber),
    [1, 2, 3, 4, 5, 6],
  );
});

test('kỳ tính xăng không có phiếu giao vẫn có STT và ngày kết thúc', () => {
  const details = dailyDetailRows(
    [],
    [
      {
        periodFrom: '2026-10-05',
        periodTo: '2026-10-07',
        distanceKm: 33.2,
        fuelPrice: 27_080,
        totalFee: 104_472,
        legs: [
          { from: 'Kho', to: 'Đơn vị A', km: 19.8 },
          { from: 'Đơn vị A', to: 'Đơn vị B', km: 13.4 },
        ],
      },
    ],
  );

  assert.equal(details.length, 2);
  assert.equal(details[0].dayNumber, 1);
  assert.equal(details[0].entryDate, '07/10/2026');
  assert.equal(details[0].daySpan, 2);
  assert.equal(details[1].dayNumber, null);
  assert.equal(details[1].entryDate, null);
  assert.equal(details[1].daySpan, null);
});

test('kỳ nhiều ngày chỉ ghép với các phiếu ngày kết thúc và cộng cùng các lượt của ngày đó', () => {
  const deliveries = deliveryRows(
    ['2026-09-30', '2026-10-01'].map((entry_date) => ({
      entry_date,
      carrier: 'Bến A',
      bill_status: 'Có bill',
    })),
  );
  const period = {
    periodFrom: '2026-09-30',
    periodTo: '2026-10-01',
    totalFee: 20000,
    legs: [{ from: 'Kho', to: 'Bến A', km: 40 }],
  };
  const details = dailyDetailRows(deliveries, [period, { ...period, periodFrom: period.periodTo }]);
  assert.equal(details[0].entryDate, '30/09/2026');
  assert.equal(details[0].fuelRow, null);
  assert.equal(details[1].entryDate, '01/10/2026');
  assert.equal(details[1].dayFuelTotal, 40000);
  assert.equal(details[1].daySpan, 2);
  assert.equal(details[2].entryDate, null);
});

test('hai lần tính xăng cùng ngày dùng chung STT và ngày', () => {
  const details = dailyDetailRows(
    [],
    [
      {
        periodFrom: '2026-10-05',
        periodTo: '2026-10-05',
        distanceKm: 13.8,
        fuelPrice: 27_080,
        totalFee: 9_834,
        legs: [
          { from: 'Công ty', to: 'Điểm giao sáng', km: 6.9 },
          { from: 'Điểm giao sáng', to: 'Công ty', km: 6.9 },
        ],
      },
      {
        periodFrom: '2026-10-05',
        periodTo: '2026-10-05',
        distanceKm: 29.7,
        fuelPrice: 27_080,
        totalFee: 21_165,
        legs: [
          { from: 'Công ty', to: 'Điểm giao chiều', km: 6 },
          { from: 'Điểm giao chiều', to: 'Điểm khác', km: 10.4 },
          { from: 'Điểm khác', to: 'Công ty', km: 13.3 },
        ],
      },
    ],
  );

  assert.equal(details.length, 5);
  assert.equal(details[0].dayNumber, 1);
  assert.equal(details[0].entryDate, '05/10/2026');
  assert.equal(details[0].daySpan, 5);
  assert.equal(details.filter((row) => row.dayNumber != null).length, 1);
  assert.equal(details.filter((row) => row.entryDate != null).length, 1);
  assert.equal(details.filter((row) => row.fuelRow != null).length, 2);
  assert.equal(details[0].fuelSpan, 2);
  assert.equal(details[2].fuelSpan, 3);
  assert.equal(details[0].fuelRow.fuelPrice, 27_080);
  assert.equal(details[0].fuelRow.totalFee, 9_834);
  assert.equal(details[2].fuelRow.totalFee, 21_165);
});

test('tên sheet báo cáo được làm sạch và không trùng nhau', () => {
  const used = new Set();
  assert.equal(uniqueSheetName('Nguyễn/Văn:*An?', used), 'Nguyễn Văn An');
  assert.equal(uniqueSheetName('nguyễn văn an', used), 'nguyễn văn an (2)');
  const longName = 'Nhân viên có tên rất dài vượt giới hạn Excel';
  const firstLongName = uniqueSheetName(longName, used);
  const secondLongName = uniqueSheetName(longName, used);
  assert.ok(firstLongName.length <= 31);
  assert.ok(secondLongName.length <= 31);
  assert.notEqual(firstLongName, secondLongName);
});

test('gợi ý lộ trình gồm khách hàng chưa lưu địa chỉ', async () => {
  const customer = await call('POST', '/api/customers', {
    customerName: 'Y Tế Ben Kin',
    address: '',
  });
  assert.equal(customer.status, 200);

  const listed = await call('GET', '/api/fuel');
  const location = listed.data.locations.find(
    (item) => item.id === customer.data.id && item.type === 'customer',
  );
  assert.deepEqual(location, {
    id: customer.data.id,
    name: 'Y Tế Ben Kin',
    address: '',
    type: 'customer',
    deliveryPoint: '',
  });
});

test('lưu, sửa và xóa kỳ tính xăng vẫn giữ tổng tiền và các chặng đường', async () => {
  const employee = await call('POST', '/api/employees', {
    fullName: 'Nhân viên tính xăng',
    address: '',
    userId: null,
    isActive: true,
  });
  assert.equal(employee.status, 200);
  const body = {
    periodFrom: '2026-09-01',
    periodTo: '2026-09-05',
    employeeId: employee.data.id,
    consumptionLiters: 12,
    consumptionBaseKm: 100,
    fuelPrice: 20_000,
    vehicleType: 'truck',
    fuelType: 'Xăng E10',
    region: 'region1',
    legs: [{ from: 'A', to: 'B', km: 30 }],
  };
  const created = await call('POST', '/api/fuel/records', body);
  assert.equal(created.status, 200);
  assert.equal(created.data.totalFee, 72_000);

  const listed = await call('GET', '/api/fuel');
  assert.equal(listed.data.recordsTotal, 1);
  assert.equal(listed.data.records[0].vehicleType, 'truck');
  assert.deepEqual(listed.data.records[0].legs, [{ from: 'A', to: 'B', km: 30 }]);

  const updated = await call('PATCH', `/api/fuel/records/${created.data.id}`, {
    ...body,
    updatedAt: listed.data.records[0].updatedAt,
    legs: [
      { from: 'A', to: 'B', km: 40 },
      { from: 'B', to: 'C', km: 10 },
    ],
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.totalFee, 120_000);

  const later = await call('POST', '/api/fuel/records', {
    ...body,
    periodFrom: '2026-09-10',
    periodTo: '2026-09-12',
    legs: [{ from: 'C', to: 'D', km: 20 }],
  });
  assert.equal(later.status, 200);

  const filtered = (query) => call('GET', '/api/fuel/records?' + query);
  const inside = await filtered(`employeeId=${body.employeeId}&from=2026-09-03&to=2026-09-03`);
  assert.equal(inside.data.recordsTotal, 1);
  assert.equal(inside.data.records[0].id, created.data.id);
  assert.equal((await filtered('from=2026-09-05&to=2026-09-10&limit=1')).data.recordsTotal, 2);
  assert.equal((await filtered('from=2026-09-06')).data.recordsTotal, 1);
  assert.equal((await filtered('to=2026-08-31')).data.recordsTotal, 0);
  assert.equal((await filtered('from=2026-09-03&to=2026-09-02')).status, 400);

  // Chuyển trang lịch sử chỉ trả lịch sử, không kèm danh mục địa điểm/giá.
  const page = await call('GET', '/api/fuel/records?limit=1&offset=1');
  assert.equal(page.status, 200);
  assert.equal(page.data.recordsTotal, 2);
  assert.deepEqual(
    page.data.records.map((item) => item.id),
    [created.data.id],
  );
  assert.equal('locations' in page.data, false);
  assert.equal('prices' in page.data, false);

  assert.equal(page.data.records[0].totalFee, 120_000);
  assert.deepEqual(page.data.records[0].legs, [
    { from: 'A', to: 'B', km: 40 },
    { from: 'B', to: 'C', km: 10 },
  ]);

  const dailyExport = await call(
    'GET',
    `/api/reports/export?from=2026-09-01&to=2026-09-30&employeeId=${employee.data.id}&type=daily`,
  );
  assert.equal(dailyExport.status, 200);
  const dailyWorkbook = XLSX.read(Buffer.from(dailyExport.data.contentBase64, 'base64'), {
    type: 'buffer',
    cellStyles: true,
  });
  assert.deepEqual(dailyWorkbook.SheetNames, ['Bảng kê cước']);
  const dailySheet = dailyWorkbook.Sheets['Bảng kê cước'];
  assert.equal(dailySheet.C11.v, 'Điểm đi');
  assert.equal(dailySheet.D11.v, 'Điểm đến');
  assert.equal(dailySheet.C12.v, 'A');
  assert.equal(dailySheet.D12.v, 'B');
  assert.equal(dailySheet.N12.v, 'Ô tô');
  assert.equal(dailySheet.O12.v, 40);
  assert.equal(dailySheet.P12.v, 20_000);
  assert.equal(dailySheet.Q12.v, 120_000);
  assert.equal(dailySheet.Q14.v, 48_000);

  const deleted = await call(
    'DELETE',
    `/api/fuel/records/${created.data.id}?updatedAt=${updated.data.updatedAt}`,
  );
  assert.deepEqual(deleted.data, { ok: true });
  const deletedLater = await call(
    'DELETE',
    `/api/fuel/records/${later.data.id}?updatedAt=${later.data.updatedAt}`,
  );
  assert.deepEqual(deletedLater.data, { ok: true });
});

test('xuất bảng kê cước gộp chi tiết xăng vào đúng bố cục báo cáo tổng hợp', async () => {
  const employee = await call('POST', '/api/employees', {
    fullName: 'Nhân viên báo cáo tổng hợp',
    address: '',
    userId: null,
    isActive: true,
  });
  assert.equal(employee.status, 200);

  const customer = await call('POST', '/api/customers', { customerName: 'Khách hàng tổng hợp' });
  assert.equal(customer.status, 200);
  const sharedDeliveryPoint = 'Bến xe dùng chung, Địa chỉ A';
  const carrier = await call('POST', '/api/carriers', {
    name: 'Nhà xe tổng hợp',
    deliveryPoint: sharedDeliveryPoint,
  });
  assert.equal(carrier.status, 200);
  const assigned = await call('PATCH', `/api/carriers/${carrier.data.id}/customers`, {
    customerIds: [customer.data.id],
  });
  assert.equal(assigned.status, 200);
  const rate = await call(
    'POST',
    `/api/carriers/${carrier.data.id}/customers/${customer.data.id}/rates`,
    {
      isDefault: true,
      transportFee: 45_000,
      gateFee: 0,
      note: '',
    },
  );
  assert.equal(rate.status, 200);
  const secondCarrier = await call('POST', '/api/carriers', {
    name: 'Nhà xe gộp bill',
    deliveryPoint: sharedDeliveryPoint,
  });
  assert.equal(secondCarrier.status, 200);
  const secondAssigned = await call('PATCH', `/api/carriers/${secondCarrier.data.id}/customers`, {
    customerIds: [customer.data.id],
  });
  assert.equal(secondAssigned.status, 200);
  const secondRate = await call(
    'POST',
    `/api/carriers/${secondCarrier.data.id}/customers/${customer.data.id}/rates`,
    {
      isDefault: true,
      transportFee: 45_000,
      gateFee: 0,
      note: '',
    },
  );
  assert.equal(secondRate.status, 200);

  const entry = await call('POST', '/api/entries', {
    entryDate: '2026-10-03',
    customerId: customer.data.id,
    customer: customer.data.customerName,
    carrier: carrier.data.name,
    recipient: 'Người nhận tổng hợp',
    address: 'Địa chỉ tổng hợp',
    spec: 'Thùng trung',
    transportFee: 50_000,
    gateFee: 10_000,
    ticketFee: 0,
    otherFeeName: 'Phí giao ngoài giờ',
    otherFee: 2_500,
    note: '300 TT + 100 Gene-HBVax',
    generalNote: 'Giao tại cổng sau',
    rateVarianceNote: 'Khách yêu cầu giao gấp',
    billStatus: 'Không bill',
    employeeId: employee.data.id,
  });
  assert.equal(entry.status, 200);

  for (const [
    recipient,
    product,
    duplicateReason,
    billStatus,
    otherFeeName,
    otherFee,
    generalNote,
  ] of [
    [
      'Điểm giao thứ hai',
      '200 sản phẩm B',
      'Cùng ngày có nhiều điểm giao',
      'Có bill',
      'Phí chờ bốc',
      1_000,
      'Để hàng ở sảnh.',
    ],
    ['Điểm giao thứ ba', '300 sản phẩm C', 'Cùng ngày có nhiều điểm giao', 'Không bill', '', 0, ''],
  ]) {
    const extraEntry = await call('POST', '/api/entries', {
      entryDate: '2026-10-03',
      customerId: customer.data.id,
      customer: customer.data.customerName,
      carrier: secondCarrier.data.name,
      recipient,
      address: 'Địa chỉ tổng hợp',
      spec: 'Thùng trung',
      transportFee: 45_000,
      gateFee: 0,
      ticketFee: 0,
      otherFeeName,
      otherFee,
      note: product,
      generalNote,
      rateVarianceNote: '',
      duplicateReason,
      billStatus,
      employeeId: employee.data.id,
    });
    assert.equal(extraEntry.status, 200);
  }

  const variance = await call(
    'GET',
    `/api/reports/carrier-variance?from=2026-10-03&to=2026-10-03&employeeId=${employee.data.id}`,
  );
  assert.equal(variance.status, 200);
  assert.equal(variance.data.items.length, 1);
  assert.equal(variance.data.items[0].varianceNote, 'Khách yêu cầu giao gấp');

  const fuel = await call('POST', '/api/fuel/records', {
    periodFrom: '2026-10-01',
    periodTo: '2026-10-03',
    employeeId: employee.data.id,
    consumptionLiters: 12,
    consumptionBaseKm: 100,
    fuelPrice: 20_000,
    vehicleType: 'truck',
    fuelType: 'Xăng E10',
    region: 'region1',
    legs: [
      { from: 'Kho', to: sharedDeliveryPoint, km: 30 },
      { from: sharedDeliveryPoint, to: 'Điểm không phải nhà xe, Địa chỉ C', km: 10 },
    ],
    extraCosts: [
      { name: 'Gửi xe', amount: 7_000, legIndex: 0 },
      { name: 'Tiền ăn', amount: 3_000, legIndex: 1 },
    ],
  });
  assert.equal(fuel.status, 200);
  assert.equal(fuel.data.totalFee, 106_000);

  const exported = await call(
    'GET',
    `/api/reports/export?from=2026-10-03&to=2026-10-05&employeeId=${employee.data.id}&type=daily`,
  );
  assert.equal(exported.status, 200);

  const fuelDataAfterExport = await call('GET', `/api/fuel?employeeId=${employee.data.id}`);
  assert.equal(fuelDataAfterExport.status, 200);
  const fuelAfterExport = fuelDataAfterExport.data.records.find((item) => item.id === fuel.data.id);
  assert.equal(fuelAfterExport.finalizedAt, null);
  assert.equal(fuelAfterExport.canEdit, true);
  assert.equal(fuelAfterExport.canDelete, true);

  const exportedBytes = Buffer.from(exported.data.contentBase64, 'base64');
  const workbook = XLSX.read(exportedBytes, { type: 'buffer', cellStyles: true });
  const sheet = workbook.Sheets['Bảng kê cước'];
  const printable = await call(
    'GET',
    `/api/reports/print?from=2026-10-03&to=2026-10-05&employeeId=${employee.data.id}&type=daily`,
  );
  assert.equal(printable.status, 200);
  assert.equal(printable.data.sheets.length, 1);
  const printSheet = printable.data.sheets[0];
  assert.equal(printSheet.columnWidths.length, 19);
  const printCells = new Map(
    printSheet.rows.flatMap((row) => row.cells.map((cell) => [cell.address, cell])),
  );
  for (const address of [
    'C11',
    'D11',
    'E11',
    'M11',
    'O11',
    'P11',
    'Q11',
    'R11',
    'S11',
    'C12',
    'D12',
    'E12',
    'M12',
    'S12',
    'M13',
  ]) {
    assert.equal(
      printCells.get(address)?.value,
      String(sheet[address].v),
      `${address} bản in phải khớp Excel`,
    );
  }
  assert.equal(printCells.get('O12').value, '30,0');
  assert.equal(printCells.get('P12').value, '20.000');
  assert.equal(printCells.get('Q12').value, '96.000');
  assert.equal(printCells.get('R12').value, '7.000');
  assert.equal(printCells.get('C21').value, '256.000');
  for (const mergeRange of sheet['!merges']) {
    const address = XLSX.utils.encode_cell(mergeRange.s);
    const cell = printCells.get(address);
    assert.equal(cell?.rowSpan, mergeRange.e.r - mergeRange.s.r + 1, `số dòng gộp của ${address}`);
    assert.equal(cell?.colSpan, mergeRange.e.c - mergeRange.s.c + 1, `số cột gộp của ${address}`);
  }
  assert.equal(sheet.A4.v, 'BẢNG CHI TIẾT CƯỚC NHÂN VIÊN');
  assert.deepEqual(workbook.SheetNames, ['Bảng kê cước']);
  assert.equal(sheet.B11.v, 'Ngày');
  assert.equal(sheet.C11.v, 'Điểm đi');
  assert.equal(sheet.D11.v, 'Điểm đến');
  assert.equal(sheet.E11.v, 'Nhà xe');
  assert.equal(sheet.F11.v, 'Khách hàng');
  assert.equal(sheet.H11.v, 'Sản phẩm');
  assert.equal(sheet.L11.v, 'Chênh lệch');
  assert.equal(sheet.M11.v, 'Bill');
  assert.equal(sheet.N11.v, 'Phương tiện');
  assert.equal(sheet.O11.v, 'Km');
  assert.equal(sheet.P11.v, 'Giá xăng');
  assert.equal(sheet.Q11.v, 'Tiền xăng');
  assert.equal(sheet.R11.v, 'Chi phí khác');
  assert.equal(sheet.S11.v, 'Ghi chú');
  assert.equal(sheet['!cols'].length, 19);
  assert.deepEqual(
    sheet['!cols'].map((column) => column.width),
    [
      5.42578125, 13.57, 27.7109375, 27.7109375, 14.42578125, 32.5703125, 10.85546875, 28.42578125,
      10.28515625, 10.140625, 9.42578125, 11.85546875, 4.42578125, 11.5, 7.42578125, 9.5703125,
      10.7109375, 11.7109375, 17.7109375,
    ],
  );
  assert.equal(sheet['!rows'][10].hpt, 34);
  for (const range of ['A1:D2', 'N1:S1', 'N2:S2', 'A4:S4', 'A7:S7']) {
    const expected = XLSX.utils.decode_range(range);
    assert.equal(
      sheet['!merges'].some(
        (item) =>
          item.s.c === expected.s.c &&
          item.s.r === expected.s.r &&
          item.e.c === expected.e.c &&
          item.e.r === expected.e.r,
      ),
      true,
    );
  }
  assert.equal(sheet.A12.v, 1);
  assert.equal(sheet.C12.v, 'Kho');
  assert.equal(sheet.D12.v, sharedDeliveryPoint);
  assert.equal(sheet.E12.v, 'Nhà xe tổng hợp');
  assert.equal(sheet.F12.v, 'Khách hàng tổng hợp');
  assert.equal(sheet.H12.v, '300 TT + 100 Gene-HBVax');
  assert.ok(sheet['!rows'][11].hpt >= 30);
  assert.equal(sheet.L12.v, 5_000);
  assert.equal(sheet.M12.v, '☐');
  const archive = unzipSync(exportedBytes);
  const stylesXml = strFromU8(archive['xl/styles.xml']);
  const sheetXml = strFromU8(archive['xl/worksheets/sheet1.xml']);
  assert.match(stylesXml, /FF0000/);
  assert.match(sheetXml, /<c r="L12" s="\d+"/);
  assert.match(sheetXml, /<pageSetUpPr fitToPage="1"\/>/);
  assert.match(sheetXml, /<pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35"/);
  assert.match(
    sheetXml,
    /<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"\/>/,
  );
  assert.doesNotMatch(sheetXml, /<ignoredErrors\b/);
  assert.equal(sheet.O12.v, 30);
  assert.equal(sheet.E13.v, 'Nhà xe gộp bill');
  assert.equal(sheet.H13.v, '200 sản phẩm B');
  assert.equal(sheet.H14.v, '300 sản phẩm C');
  assert.equal(sheet.P12.v, 20_000);
  assert.equal(sheet.Q12.v, 96_000);
  assert.equal(sheet.R12.v, 7_000);
  assert.equal(sheet.S12.v, 'Khách yêu cầu giao gấp / Giao tại cổng sau / Gửi xe');
  assert.equal(sheet.R13.v, '-');
  assert.equal(sheet.S13.v, 'Cùng ngày có nhiều điểm giao / Để hàng ở sảnh.');
  assert.equal(sheet.S14.v, '-');
  assert.doesNotMatch(sheet.S12.v, /bill/i);
  assert.doesNotMatch(sheet.S13.v, /bill/i);
  for (const column of [13, 15, 16]) {
    assert.equal(
      sheet['!merges'].some(
        (item) => item.s.c === column && item.s.r === 11 && item.e.c === column && item.e.r === 14,
      ),
      true,
    );
  }
  assert.equal(
    sheet['!merges'].some(
      (item) => item.s.c === 0 && item.s.r === 11 && item.e.c === 0 && item.e.r === 14,
    ),
    true,
  );
  for (const column of [4]) {
    assert.equal(
      sheet['!merges'].some(
        (item) => item.s.c === column && item.s.r === 12 && item.e.c === column && item.e.r === 13,
      ),
      true,
    );
  }
  assert.equal(
    sheet['!merges'].some(
      (item) => item.s.c === 18 && item.s.r === 12 && item.e.c === 18 && item.e.r === 13,
    ),
    false,
  );
  assert.equal(
    sheet['!merges'].some(
      (item) => item.s.c === 17 && item.s.r === 12 && item.e.c === 17 && item.e.r === 13,
    ),
    true,
  );
  assert.equal(sheet.M13.v, '☑');
  assert.equal(sheet.M14.v, '☐');
  assert.equal(
    sheet['!merges'].some(
      (item) => item.s.c === 12 && item.s.r === 12 && item.e.c === 12 && item.e.r === 13,
    ),
    false,
  );
  assert.equal(sheet.S14.v, '-');
  assert.equal(sheet.Q14.v, '');
  for (const column of [2, 3, 14]) {
    assert.equal(
      sheet['!merges'].some(
        (item) => item.s.c === column && item.s.r === 11 && item.e.c === column && item.e.r === 13,
      ),
      true,
    );
  }
  assert.equal(sheet.C15.v, sharedDeliveryPoint);
  assert.equal(sheet.D15.v, 'Điểm không phải nhà xe, Địa chỉ C');
  for (const column of ['E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M']) {
    assert.equal(sheet[`${column}15`].v, '-');
  }
  assert.equal(sheet.O15.v, 10);
  assert.equal(sheet.R15.v, 3_000);
  assert.equal(sheet.S15.v, 'Tiền ăn');
  assert.equal(sheet.C17.v, 140_000);
  assert.equal(sheet.C18.v, 10_000);
  assert.equal(sheet.C19.v, 96_000);
  assert.equal(sheet.C20.v, 10_000);
  assert.equal(sheet.C21.v, 256_000);
  assert.equal(sheet.Q23.v, 'Ngày… tháng…năm….');
  assert.equal(sheet.A24.v, 'Giám Đốc Duyệt');
  assert.equal(sheet.F24.v, 'Kế Toán');
  assert.equal(sheet.Q24.v, 'Người lập');
  for (const range of ['Q23:S23', 'A24:C24', 'F24:I24', 'Q24:S24']) {
    const expected = XLSX.utils.decode_range(range);
    assert.equal(
      sheet['!merges'].some(
        (item) =>
          item.s.c === expected.s.c &&
          item.s.r === expected.s.r &&
          item.e.c === expected.e.c &&
          item.e.r === expected.e.r,
      ),
      true,
    );
  }
  for (const row of [17, 18, 19, 20]) {
    assert.equal(sheet[`D${row}`], undefined);
    assert.equal(
      sheet['!merges'].some(
        (item) => item.s.c === 2 && item.s.r === row - 1 && item.e.c === 3 && item.e.r === row - 1,
      ),
      false,
    );
  }
  assert.equal(archive['xl/featurePropertyBag/featurePropertyBag.xml'], undefined);
  assert.doesNotMatch(stylesXml, /xfpb:xfComplement i="0"/);
  assert.doesNotMatch(sheetXml, /<c r="L1[23]"[^>]*t="b">/);
  assert.doesNotMatch(sheetXml, /<c r="K14"[^>]*t="b">/);
});

test('cùng ngày có ô tô giá xăng 0 và xe máy: đúng điểm đến, phương tiện, giá từng lượt và tổng tiền ngày trong Excel/PDF', async () => {
  const employee = await call('POST', '/api/employees', {
    fullName: 'Nhân viên hai phương tiện',
    isActive: true,
  });
  assert.equal(employee.status, 200);
  const customer = await call('POST', '/api/customers', { customerName: 'Đơn vị giao ô tô' });
  const unmatchedCustomer = await call('POST', '/api/customers', {
    customerName: 'Đơn vị chưa có lộ trình',
  });
  const carrier = await call('POST', '/api/carriers', { name: 'Nhà xe giao xe máy' });
  assert.equal(customer.status, 200);
  assert.equal(carrier.status, 200);
  const date = '2026-11-11';
  const base = {
    entryDate: date,
    employeeId: employee.data.id,
    spec: 'Tất cả',
    billStatus: 'Không bill',
    transportFee: 50000,
    note: 'Sản phẩm xe máy',
    carrierId: carrier.data.id,
    carrier: carrier.data.name,
  };
  // Nhập phiếu khác thứ tự lộ trình; không suy đoán phương tiện theo thứ tự phiếu.
  for (const body of [
    { ...base, customer: 'Khách xe máy A' },
    {
      ...base,
      deliveryMethod: 'direct',
      customerId: customer.data.id,
      customer: customer.data.customerName,
      note: 'Sản phẩm ô tô',
    },
    { ...base, customer: 'Khách xe máy B' },
    {
      ...base,
      deliveryMethod: 'direct',
      customerId: unmatchedCustomer.data.id,
      customer: unmatchedCustomer.data.customerName,
      note: 'Sản phẩm chưa có lộ trình',
    },
  ]) {
    const entry = await call('POST', '/api/entries', body);
    assert.equal(entry.status, 200, JSON.stringify(entry.data));
  }
  const fuelBase = {
    periodFrom: date,
    periodTo: date,
    employeeId: employee.data.id,
    consumptionLiters: 1,
    consumptionBaseKm: 40,
  };
  const companyCar = await call('POST', '/api/fuel/records', {
    ...fuelBase,
    vehicleType: 'truck',
    fuelPrice: 0,
    legs: [
      { from: 'Kho', to: 'Điểm nhận bằng ô tô', km: 20, toCustomerId: customer.data.id },
      { from: 'Điểm nhận bằng ô tô', to: 'Kho', km: 20 },
    ],
    extraCosts: [{ name: 'Phí gửi ô tô', amount: 5000, legIndex: 0 }],
  });
  assert.equal(companyCar.status, 200);
  assert.equal(companyCar.data.totalFee, 5000); // Chỉ chi phí khác, tiền xăng bằng 0.
  const motorcycle = await call('POST', '/api/fuel/records', {
    ...fuelBase,
    vehicleType: 'motorcycle',
    fuelPrice: 20000,
    legs: [
      { from: 'Kho', to: 'Điểm nhận bằng xe máy', km: 10, toCarrierId: carrier.data.id },
      { from: 'Điểm nhận bằng xe máy', to: 'Kho', km: 10 },
    ],
  });
  assert.equal(motorcycle.status, 200);
  assert.equal(motorcycle.data.totalFee, 10000);
  const query = `from=${date}&to=${date}&employeeId=${employee.data.id}&type=daily`;
  const exported = await call('GET', `/api/reports/export?${query}`);
  assert.equal(exported.status, 200);
  const workbook = XLSX.read(Buffer.from(exported.data.contentBase64, 'base64'), {
    type: 'buffer',
  });
  const sheet = workbook.Sheets['Bảng kê cước'];
  assert.equal(sheet.N11.v, 'Phương tiện');
  assert.equal(sheet.H12.v, 'Sản phẩm ô tô');
  assert.equal(sheet.D12.v, 'Điểm nhận bằng ô tô');
  assert.equal(sheet.N12.v, 'Ô tô');
  assert.equal(sheet.O12.v, 20);
  assert.equal(sheet.P12.v, 0);
  assert.equal(sheet.Q12.v, 10000);
  assert.equal(sheet.R12.v, 5000);
  assert.equal(sheet.D14.v, 'Điểm nhận bằng xe máy');
  assert.equal(sheet.H14.v, 'Sản phẩm xe máy');
  assert.equal(sheet.H15.v, 'Sản phẩm xe máy');
  assert.equal(sheet.N14.v, 'Xe máy');
  assert.equal(sheet.O14.v, 10);
  assert.equal(sheet.P14.v, 20000);
  assert.equal(sheet.Q14.v, '');
  assert.equal(sheet.H17.v, 'Sản phẩm chưa có lộ trình');
  assert.equal(sheet.N17.v, '-');
  for (const range of ['N12:N13', 'P12:P13', 'N14:N16', 'P14:P16', 'Q12:Q17']) {
    const expected = XLSX.utils.decode_range(range);
    assert.ok(
      sheet['!merges'].some((item) => JSON.stringify(item) === JSON.stringify(expected)),
      range,
    );
  }
  assert.equal(sheet.C21.v, 10000); // Tổng tiền xăng không đổi.
  assert.equal(sheet.C22.v, 5000); // Chi phí khác tách riêng.
  const printable = await call('GET', `/api/reports/print?${query}`);
  assert.equal(printable.status, 200);
  const printCells = new Map(
    printable.data.sheets[0].rows.flatMap((row) => row.cells.map((cell) => [cell.address, cell])),
  );
  for (const [address, value] of Object.entries({
    N11: 'Phương tiện',
    D12: 'Điểm nhận bằng ô tô',
    N12: 'Ô tô',
    P12: '0',
    Q12: '10.000',
    D14: 'Điểm nhận bằng xe máy',
    N14: 'Xe máy',
    P14: '20.000',
    N17: '-',
  }))
    assert.equal(printCells.get(address)?.value, value, address);
  for (const column of ['N', 'P']) {
    assert.equal(printCells.get(`${column}12`).rowSpan, 2);
    assert.equal(printCells.get(`${column}14`).rowSpan, 3);
  }
  assert.equal(printCells.get('Q12').rowSpan, 6);
  assert.equal(printCells.has('Q14'), false);
});

test('gộp phương tiện và giá độc lập theo lượt liền nhau, không gộp qua lượt khác hoặc qua ngày trong Excel/PDF', async () => {
  const employee = await call('POST', '/api/employees', {
    fullName: 'Nhân viên gộp ô lộ trình',
    isActive: true,
  });
  assert.equal(employee.status, 200);
  for (const [date, vehicleType, fuelPrice] of [
    ['2026-11-15', 'motorcycle', 20000],
    ['2026-11-15', 'motorcycle', 20000],
    ['2026-11-15', 'motorcycle', 0],
    ['2026-11-15', 'truck', 0],
    ['2026-11-15', 'motorcycle', 20000],
    ['2026-11-16', 'motorcycle', 20000],
  ]) {
    const result = await call('POST', '/api/fuel/records', {
      periodFrom: date,
      periodTo: date,
      employeeId: employee.data.id,
      vehicleType,
      fuelPrice,
      consumptionLiters: 1,
      consumptionBaseKm: 40,
      legs: [
        { from: 'Kho', to: 'Điểm nhận', km: 10 },
        { from: 'Điểm nhận', to: 'Kho', km: 10 },
      ],
    });
    assert.equal(result.status, 200);
  }
  const query = `from=2026-11-15&to=2026-11-16&employeeId=${employee.data.id}&type=daily`;
  const exported = await call('GET', `/api/reports/export?${query}`);
  assert.equal(exported.status, 200);
  const sheet = XLSX.read(Buffer.from(exported.data.contentBase64, 'base64'), { type: 'buffer' })
    .Sheets['Bảng kê cước'];
  const printable = await call('GET', `/api/reports/print?${query}`);
  assert.equal(printable.status, 200);
  const cells = new Map(
    printable.data.sheets[0].rows.flatMap((row) => row.cells.map((cell) => [cell.address, cell])),
  );
  for (const range of [
    'N12:N17',
    'N18:N19',
    'N20:N21',
    'N22:N23',
    'P12:P15',
    'P16:P19',
    'P20:P21',
    'P22:P23',
    'Q12:Q21',
    'Q22:Q23',
  ]) {
    const expected = XLSX.utils.decode_range(range);
    assert.ok(
      sheet['!merges'].some((item) => JSON.stringify(item) === JSON.stringify(expected)),
      range,
    );
    const anchor = cells.get(XLSX.utils.encode_cell(expected.s));
    assert.equal(anchor.rowSpan, expected.e.r - expected.s.r + 1, range);
    for (let row = expected.s.r + 1; row <= expected.e.r; row++) {
      assert.equal(cells.has(XLSX.utils.encode_cell({ r: row, c: expected.s.c })), false, range);
    }
  }
  assert.equal(sheet.N12.v, 'Xe máy');
  assert.equal(sheet.N18.v, 'Ô tô');
  assert.equal(sheet.N20.v, 'Xe máy');
  assert.equal(sheet.P12.v, 20000);
  assert.equal(sheet.P16.v, 0);
  assert.equal(cells.get('P16').value, '0');
  assert.equal(sheet.P20.v, 20000);
  assert.equal(sheet.Q12.v, 30000);
  assert.equal(sheet.Q22.v, 10000);
  assert.equal(cells.get('Q12').value, '30.000');
  assert.equal(cells.get('Q22').value, '10.000');
  assert.equal(sheet.B22.v, '16/11/2026');
});

test('Excel chỉ có lộ trình xăng vẫn xuất STT và ngày', async () => {
  const employee = await call('POST', '/api/employees', {
    fullName: 'Nhân viên giao trực tiếp',
    address: '',
    userId: null,
    isActive: true,
  });
  assert.equal(employee.status, 200);

  const fuel = await call('POST', '/api/fuel/records', {
    periodFrom: '2026-10-05',
    periodTo: '2026-10-05',
    employeeId: employee.data.id,
    consumptionLiters: 12,
    consumptionBaseKm: 100,
    fuelPrice: 27_080,
    vehicleType: 'truck',
    fuelType: 'Xăng E10',
    region: 'region1',
    legs: [
      { from: 'Kho', to: 'Đơn vị A', km: 19.8 },
      { from: 'Đơn vị A', to: 'Đơn vị B', km: 13.4 },
    ],
  });
  assert.equal(fuel.status, 200);

  const afternoonFuel = await call('POST', '/api/fuel/records', {
    periodFrom: '2026-10-05',
    periodTo: '2026-10-05',
    employeeId: employee.data.id,
    consumptionLiters: 12,
    consumptionBaseKm: 100,
    fuelPrice: 27_080,
    vehicleType: 'truck',
    fuelType: 'Xăng E10',
    region: 'region1',
    legs: [
      { from: 'Kho', to: 'Đơn vị C', km: 6 },
      { from: 'Đơn vị C', to: 'Đơn vị D', km: 10.4 },
      { from: 'Đơn vị D', to: 'Kho', km: 13.3 },
    ],
  });
  assert.equal(afternoonFuel.status, 200);

  const exported = await call(
    'GET',
    `/api/reports/export?from=2026-10-05&to=2026-10-05&employeeId=${employee.data.id}&type=daily`,
  );
  assert.equal(exported.status, 200);
  const workbook = XLSX.read(Buffer.from(exported.data.contentBase64, 'base64'), {
    type: 'buffer',
    cellStyles: true,
  });
  const sheet = workbook.Sheets['Bảng kê cước'];

  assert.equal(sheet.B11.v, 'Ngày');
  assert.equal(sheet.A12.v, 1);
  assert.equal(sheet.B12.v, '05/10/2026');
  assert.equal(sheet.P12.v, 27_080);
  assert.equal(sheet.N12.v, 'Ô tô');
  assert.equal(sheet.Q12.v, fuel.data.totalFee + afternoonFuel.data.totalFee);
  assert.equal(sheet.N14.v, '');
  assert.equal(sheet.P14.v, '');
  assert.equal(sheet.Q14.v, '');
  for (const range of ['A12:A16', 'B12:B16', 'N12:N16', 'P12:P16', 'Q12:Q16']) {
    const expected = XLSX.utils.decode_range(range);
    assert.equal(
      sheet['!merges'].some(
        (item) =>
          item.s.c === expected.s.c &&
          item.s.r === expected.s.r &&
          item.e.c === expected.e.c &&
          item.e.r === expected.e.r,
      ),
      true,
    );
  }
});

test('lỗi ghi nhật ký phải hoàn tác xóa mốc giá xăng', async () => {
  const price = await call('POST', '/api/fuel/prices', {
    effectiveDate: '2026-12-17',
    fuelType: 'Xăng E10',
    region: 'region1',
    price: 20000,
  });
  assert.equal(price.status, 200);
  const id = price.data.id;
  const priceAt = app.db.prepare('SELECT id FROM fuel_prices WHERE id = ?');
  const audit = app.db.prepare(
    "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'fuel.price.delete' AND entity_id = ?",
  );
  const remove = () => call('DELETE', '/api/fuel/prices/' + id);
  app.db.exec(`CREATE TEMP TRIGGER fail_price_delete_audit BEFORE INSERT ON audit_log
    WHEN NEW.action = 'fuel.price.delete'
    BEGIN SELECT RAISE(ABORT, 'test audit failure'); END`);
  try {
    assert.equal((await remove()).status, 500);
    assert.equal(priceAt.get(id).id, id);
    assert.equal(audit.get(String(id)).n, 0);
  } finally {
    app.db.exec('DROP TRIGGER fail_price_delete_audit');
  }
  assert.equal((await remove()).status, 200);
  assert.equal(priceAt.get(id), undefined);
  assert.equal(audit.get(String(id)).n, 1);
});
