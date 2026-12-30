'use strict';

/**
 * Kiểm thử nền móng. Chạy bằng test runner có sẵn của Node:
 *   node --test tests/
 *
 * Trọng tâm là ranh giới quyền: những thứ nếu hỏng thì nhân viên
 * nhìn thấy dữ liệu của nhau mà giao diện vẫn trông bình thường.
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const XLSX = require('xlsx-js-style');
const { PNG } = require('pngjs');

const { createApp } = require('../../server/index.cjs');
const { createVietMapKeys } = require('../../server/settings/vietmap.cjs');
const { companyFromArgs, databaseFileName } = require('../../server/company-profiles.cjs');

let app;
let baseUrl;
let workDir;
let adminToken;
let staffAToken;
let staffBToken;
let staffAEmployeeId;

test('bốn hồ sơ công ty dùng đúng cổng và tệp dữ liệu riêng', () => {
  const namHungViet = companyFromArgs(['node', 'start.cjs', '--company=nam-hung-viet']);
  const naviva = companyFromArgs(['node', 'start.cjs', '--company=naviva-group']);
  const tuongKhue = companyFromArgs(['node', 'start.cjs', '--company=tuong-khue']);
  const winbio = companyFromArgs(['node', 'start.cjs', '--company=winbio']);

  assert.equal(namHungViet.port, 3100);
  assert.equal(naviva.port, 3101);
  assert.equal(tuongKhue.port, 3100);
  assert.equal(winbio.port, 3100);
  assert.equal(databaseFileName(namHungViet), 'cost-app.sqlite');
  assert.equal(databaseFileName(naviva), 'cost-app-naviva-group.sqlite');
  assert.equal(databaseFileName(tuongKhue), 'cost-app-tuong-khue.sqlite');
  assert.equal(databaseFileName(winbio), 'cost-app-winbio.sqlite');
});

function cleanupEntry(id) {
  const { updated_at } = app.db.prepare('SELECT updated_at FROM entries WHERE id = ?').get(id);
  return call('DELETE', `/api/entries/${id}?updatedAt=${updated_at}`, { token: adminToken });
}

/** Gọi API như một máy trạm thật: qua HTTP, kèm token. */
async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return {
    status: response.status,
    data: text ? JSON.parse(text) : null,
  };
}

async function login(username, password) {
  // Tài khoản Admin tạo phải tự đổi mật khẩu ở lần đầu; luồng đó có test riêng
  // trong hardening.test.cjs. Ở đây bỏ qua bước này để tập trung vào phân quyền.
  app.db.prepare('UPDATE users SET must_change_password = 0 WHERE username = ?').run(username);
  const result = await call('POST', '/api/login', {
    body: { username, password },
  });
  assert.equal(result.status, 200, `Đăng nhập ${username} thất bại`);
  return result.data.token;
}

function newEntry(overrides = {}) {
  return {
    entryDate: '2026-08-01',
    customer: 'Khách A',
    carrier: 'Nhà xe A',
    recipient: 'Người nhận A',
    address: 'Địa chỉ A',
    spec: 'Tất cả',
    ticketFee: 10000,
    transportFee: 200000,
    gateFee: 5000,
    otherFee: 0,
    note: 'Sản phẩm A',
    billStatus: 'Có bill',
    employeeId: staffAEmployeeId,
    ...overrides,
  };
}

async function configureStaffRate(customerName) {
  const customer = await call('POST', '/api/customers', {
    token: adminToken,
    body: { customerName },
  });
  assert.equal(customer.status, 200);
  const carrier = await call('POST', '/api/carriers', {
    token: adminToken,
    body: { name: `Nhà xe ${customerName}` },
  });
  assert.equal(carrier.status, 200);
  await call('PATCH', `/api/carriers/${carrier.data.id}/customers`, {
    token: adminToken,
    body: { customerIds: [customer.data.id] },
  });
  const rate = await call(
    'POST',
    `/api/carriers/${carrier.data.id}/customers/${customer.data.id}/rates`,
    {
      token: adminToken,
      body: { isDefault: true, transportFee: 200000, gateFee: 5000, note: '' },
    },
  );
  assert.equal(rate.status, 200);
  return { customer: customer.data, carrier: carrier.data };
}

before(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'cuocphi-test-'));
  app = createApp({ dbFile: join(workDir, 'test.sqlite'), staticRoot: null });
  const address = await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;

  const firstLogin = await call('POST', '/api/login', {
    body: { username: app.seeded.username, password: app.seeded.password },
  });
  assert.equal(firstLogin.status, 200);
  assert.equal(app.seeded.username, 'admin');
  assert.equal(app.seeded.password, 'admin');
  assert.equal(firstLogin.data.user.mustChangePassword, true);
  adminToken = firstLogin.data.token;
  const blockedBeforePasswordChange = await call('GET', '/api/users', { token: adminToken });
  assert.equal(blockedBeforePasswordChange.status, 403);
  const initialPassword = await call('POST', '/api/me/initial-password', {
    token: adminToken,
    body: { newPassword: 'MatKhauAdmin123' },
  });
  assert.equal(initialPassword.status, 200);

  // Hai nhân viên: A được cấp thẻ nhập cước, B không được cấp thẻ nào.
  await call('POST', '/api/users', {
    token: adminToken,
    body: {
      username: 'nhanviena',
      fullName: 'Nhân viên A',
      password: 'MatKhau123',
      pages: ['entries'],
    },
  });
  await call('POST', '/api/users', {
    token: adminToken,
    body: {
      username: 'nhanvienb',
      fullName: 'Nhân viên B',
      password: 'MatKhau123',
      pages: [],
    },
  });
  const users = await call('GET', '/api/users', { token: adminToken });
  const staffA = users.data.items.find((user) => user.username === 'nhanviena');
  // Nhân viên tự lập phiếu phải có bản ghi nhân viên liên kết tài khoản.
  const staffEmployee = await call('POST', '/api/employees', {
    token: adminToken,
    body: {
      fullName: 'Nhân viên A',
      address: '',
      userId: staffA.id,
      isActive: true,
    },
  });
  assert.equal(staffEmployee.status, 200);
  staffAEmployeeId = staffEmployee.data.id;
  staffAToken = await login('nhanviena', 'MatKhau123');
  staffBToken = await login('nhanvienb', 'MatKhau123');
});

after(async () => {
  await app?.close();
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

describe('đăng nhập', () => {
  test('sai mật khẩu bị từ chối', async () => {
    const result = await call('POST', '/api/login', {
      body: { username: 'nhanviena', password: 'sai-mat-khau' },
    });
    assert.equal(result.status, 401);
  });

  test('không có token thì mọi API nghiệp vụ đều bị chặn', async () => {
    for (const path of ['/api/entries', '/api/users', '/api/pages', '/api/me']) {
      const result = await call('GET', path);
      assert.equal(result.status, 401, `${path} phải trả 401`);
    }
  });

  test('token bịa ra không dùng được', async () => {
    const result = await call('GET', '/api/me', { token: 'token-gia-mao' });
    assert.equal(result.status, 401);
  });

  test('màn đăng nhập đọc được nhận diện công khai', async () => {
    const result = await call('GET', '/api/settings');
    assert.equal(result.status, 200);
    assert.equal(typeof result.data.displayName, 'string');
    assert.equal('companyName' in result.data, true);
  });
});

describe('ảnh đại diện', () => {
  const avatarDataUrl =
    'data:image/png;base64,' +
    PNG.sync
      .write({
        width: 160,
        height: 160,
        data: Buffer.alloc(160 * 160 * 4, 255),
      })
      .toString('base64');
  const save = (token, body) => call('POST', '/api/me/avatar', { token, body });
  const profile = async (token) => (await call('GET', '/api/me', { token })).data.user;

  test('chỉ thay đổi ảnh của tài khoản đang đăng nhập và xóa được ảnh', async () => {
    assert.equal((await save(null, { avatarDataUrl })).status, 401);
    const other = await profile(staffBToken);
    assert.equal((await save(staffAToken, { avatarDataUrl, userId: other.id })).status, 200);
    assert.equal((await profile(staffAToken)).avatarDataUrl, avatarDataUrl);
    assert.equal((await profile(staffBToken)).avatarDataUrl, null);
    for (const invalid of [
      undefined,
      'https://example.org/avatar',
      'data:image/png;base64,YWJj',
      avatarDataUrl.slice(0, 84),
    ]) {
      assert.equal((await save(staffAToken, { avatarDataUrl: invalid })).status, 400);
    }
    assert.equal((await profile(staffAToken)).avatarDataUrl, avatarDataUrl);
    assert.equal((await save(staffAToken, { avatarDataUrl: null })).status, 200);
    assert.equal((await profile(staffAToken)).avatarDataUrl, null);
  });
});

describe('cài đặt dùng chung', () => {
  test('chỉ Admin thay được khóa VietMap, áp dụng ngay cho cả hai thẻ và không lộ trong backup', async (t) => {
    const path = '/api/settings/vietmap';
    const dbFile = join(workDir, 'test.sqlite');
    const file = dbFile + '.vietmap.key';
    t.after(() => rmSync(file, { force: true }));
    const admin = { token: adminToken };
    const save = (key, token = adminToken) => call('PATCH', path, { token, body: { key } });
    const check = (key, token = adminToken) =>
      call('POST', path + '/check', { token, body: { key } });
    assert.equal((await check('test', staffAToken)).status, 403);
    assert.equal((await check('bad key')).status, 400);
    assert.equal((await call('GET', path)).status, 401);
    assert.equal((await call('GET', path, { token: staffAToken })).status, 403);
    assert.equal((await save('vietmap-test-one', staffAToken)).status, 403);
    assert.deepEqual((await call('GET', path, admin)).data, {
      source: process.env.VIETMAP_API_KEY?.trim() ? 'environment' : 'none',
    });
    assert.deepEqual(await save('  vietmap-test-one  '), {
      status: 200,
      data: { source: 'saved' },
    });
    const secondProcess = createVietMapKeys(dbFile);
    assert.equal(await secondProcess.get(), 'vietmap-test-one');
    if (process.platform === 'win32')
      assert.equal(readFileSync(file).includes('vietmap-test-one'), false);
    const original = global.fetch;
    const requests = [];
    t.mock.method(global, 'fetch', async (input, options) => {
      if (String(input).startsWith(baseUrl + '/')) return original(input, options);
      const url = new URL(input);
      const key = url.searchParams.get('apikey');
      requests.push([url.pathname, key]);
      if (url.pathname === '/api/autocomplete/v4' && key === 'vietmap-test-one')
        return Response.json([{ ref_id: 'auto:1', display: 'Chợ Bến Thành' }]);
      if (key === 'vietmap-test-check')
        return Response.json({ message: 'Lỗi ' + key }, { status: 423 });
      if (url.pathname === '/api/autocomplete/v4') return Response.json([]);
      return Response.json({ message: 'Lỗi ' + key }, { status: 401 });
    });
    const suggest = () =>
      call('POST', '/api/sales-fuel/suggestions', { ...admin, body: { text: 'ABC' } });
    const trial = await check(' vietmap-test-check ');
    assert.equal(trial.status, 200);
    assert.equal(trial.data.ok, false);
    assert.match(trial.data.message, /423/);
    assert.doesNotMatch(JSON.stringify(trial), /vietmap-test-/);
    assert.deepEqual(requests.splice(0), [['/api/autocomplete/v4', 'vietmap-test-check']]);
    const current = await check();
    assert.equal(current.status, 200);
    assert.equal(current.data.ok, false);
    assert.match(current.data.message, /401/);
    assert.doesNotMatch(JSON.stringify(current), /vietmap-test-/);
    assert.deepEqual(requests.splice(0), [
      ['/api/autocomplete/v4', 'vietmap-test-one'],
      ['/api/search/v4', 'vietmap-test-one'],
    ]);
    assert.equal(await secondProcess.get(), 'vietmap-test-one');
    assert.equal((await suggest()).status, 200);
    assert.deepEqual(requests.shift(), ['/api/autocomplete/v4', 'vietmap-test-one']);
    assert.equal((await save('vietmap-test-two')).status, 200);
    for (const invalid of ['', '   ', 'a b', 'a'.repeat(513), 17])
      assert.equal((await save(invalid)).status, 400);
    assert.equal(await secondProcess.get(), 'vietmap-test-two');
    assert.deepEqual((await call('GET', path, admin)).data, { source: 'saved' });
    assert.equal((await suggest()).status, 200);
    assert.deepEqual(requests.shift(), ['/api/autocomplete/v4', 'vietmap-test-two']);
    const body = { from: 'Test VM A', to: 'Test VM B', vehicle: 'motorcycle', forceRefresh: true };
    for (const api of ['/api/fuel/route-estimate', '/api/sales-fuel/distance']) {
      const failed = await call('POST', api, { ...admin, body });
      assert.equal(failed.status, 400);
      assert.doesNotMatch(JSON.stringify(failed), /vietmap-test-/);
      assert.deepEqual(requests.splice(0), Array(2).fill(['/api/search/v4', 'vietmap-test-two']));
    }
    for (const result of [
      await call('GET', '/api/settings'),
      await call('GET', '/api/settings/backup', admin),
      app.db.prepare("SELECT * FROM audit_log WHERE action='settings.vietmap_update'").all(),
    ]) {
      assert.doesNotMatch(JSON.stringify(result), /vietmap-test-/);
    }
  });

  test('nhân viên đọc được nhận diện nhưng không sửa được', async () => {
    const read = await call('GET', '/api/settings', { token: staffAToken });
    assert.equal(read.status, 200);
    assert.equal(read.data.displayName, 'NAVIVA GROUP');
    assert.equal(read.data.logoDataUrl, '/icon.png');

    const update = await call('PATCH', '/api/settings', {
      token: staffAToken,
      body: { ...read.data, displayName: 'Đổi trái phép' },
    });
    assert.equal(update.status, 403);
  });

  test('Admin sửa được nhận diện dùng chung', async () => {
    const current = await call('GET', '/api/settings', { token: adminToken });
    const update = await call('PATCH', '/api/settings', {
      token: adminToken,
      body: {
        ...current.data,
        companyName: 'Công ty thử nghiệm',
        displayName: 'Cước phí nội bộ',
      },
    });
    assert.equal(update.status, 200);
    assert.equal(update.data.displayName, 'Cước phí nội bộ');

    const after = await call('GET', '/api/settings', { token: staffAToken });
    assert.equal(after.data.companyName, 'Công ty thử nghiệm');
    assert.equal(after.data.displayName, 'Cước phí nội bộ');
  });

  test('từ chối logo không đúng định dạng', async () => {
    const current = await call('GET', '/api/settings', { token: adminToken });
    const result = await call('PATCH', '/api/settings', {
      token: adminToken,
      body: { ...current.data, logoDataUrl: 'khong-phai-anh' },
    });
    assert.equal(result.status, 400);
  });

  test('Admin xuất và nhập lại được backup dữ liệu nghiệp vụ', async () => {
    const denied = await call('GET', '/api/settings/backup', { token: staffAToken });
    assert.equal(denied.status, 403);

    const exported = await call('GET', '/api/settings/backup', { token: adminToken });
    assert.equal(exported.status, 200);
    assert.equal(exported.data.format, 'cuocphi-backup');
    assert.equal(exported.data.version, 1);
    assert.ok(Array.isArray(exported.data.data.employees));

    const restored = await call('POST', '/api/settings/backup/restore', {
      token: adminToken,
      body: { backup: exported.data },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.restored, true);
  });

  test('backup giữ ghi chú chênh lệch và ánh xạ người chốt/hủy không còn tồn tại', async () => {
    const at = new Date().toISOString();
    app.db
      .prepare(
        `INSERT INTO entries
        (entry_date, customer, carrier, recipient, address, spec, ticket_fee,
         transport_fee, gate_fee, note, rate_variance_note, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        '2026-01-01',
        'Khách backup',
        'Nhà xe backup',
        '',
        '',
        '',
        0,
        100000,
        0,
        '',
        'Lý do chênh lệch cần giữ lại',
        1,
        at,
        at,
      );
    app.db
      .prepare(
        `INSERT INTO fuel_records
        (entry_date, employee_id, distance_km, consumption_liters, consumption_base_km,
         fuel_type, region, fuel_price, total_fee, note, created_by, created_at,
         period_from, period_to, updated_at, finalized_at, finalized_by, voided_at,
         voided_by, void_reason, status)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        '2026-01-01',
        10,
        3.5,
        40,
        'Xăng E10',
        'region1',
        20000,
        17500,
        '',
        1,
        at,
        '2026-01-01',
        '2026-01-01',
        at,
        at,
        1,
        at,
        1,
        'Hủy để kiểm tra backup',
        'voided',
      );

    const exported = await call('GET', '/api/settings/backup', { token: adminToken });
    const backedUpEntry = exported.data.data.entries.find((row) => row.customer === 'Khách backup');
    const backedUpFuel = exported.data.data.fuelRecords.find((row) => row.note === '');
    assert.equal(backedUpEntry.rate_variance_note, 'Lý do chênh lệch cần giữ lại');

    // Mô phỏng backup từ máy khác: các tài khoản đã chốt/hủy không tồn tại tại máy này.
    backedUpFuel.finalized_by = 999998;
    backedUpFuel.voided_by = 999999;
    const restored = await call('POST', '/api/settings/backup/restore', {
      token: adminToken,
      body: { backup: exported.data },
    });
    assert.equal(restored.status, 200);

    const entry = app.db
      .prepare("SELECT rate_variance_note FROM entries WHERE customer = 'Khách backup'")
      .get();
    const fuel = app.db
      .prepare(
        "SELECT finalized_by, voided_by FROM fuel_records WHERE void_reason = 'Hủy để kiểm tra backup'",
      )
      .get();
    assert.equal(entry.rate_variance_note, 'Lý do chênh lệch cần giữ lại');
    assert.equal(fuel.finalized_by, 1);
    assert.equal(fuel.voided_by, 1);

    app.db.prepare("DELETE FROM fuel_records WHERE void_reason = 'Hủy để kiểm tra backup'").run();
    app.db.prepare("DELETE FROM entries WHERE customer = 'Khách backup'").run();
  });
});

describe('nhập dữ liệu MISA', () => {
  const misaRow = (overrides = {}) => ({
    rowNumber: 4,
    documentDate: '2026-06-01',
    documentCode: 'BH001',
    customerCode: 'KH001',
    customerName: 'Bệnh viện A',
    address: '01 Nguyễn Huệ',
    productCode: 'SP001',
    productName: 'Mặt hàng A',
    quantitySold: 4,
    provinceCity: 'Hồ Chí Minh',
    sourceKey: '2026-06-01|bh001|kh001|benh vien a|01 nguyen hue|sp001|lo1|4',
    status: 'ready',
    reason: '',
    ...overrides,
  });

  test('nhân viên không được xem hay nhập dữ liệu MISA', async () => {
    const list = await call('GET', '/api/misa', { token: staffAToken });
    assert.equal(list.status, 403);
    const preview = await call('POST', '/api/misa/preview', {
      token: staffAToken,
      body: { fileName: 'misa.xlsx', rows: [misaRow()] },
    });
    assert.equal(preview.status, 403);
  });

  test('xem trước phân loại sẵn sàng, trùng trong file và bỏ qua', async () => {
    const result = await call('POST', '/api/misa/preview', {
      token: adminToken,
      body: {
        fileName: 'Dữ liệu Misa.xlsx',
        rows: [
          misaRow(),
          misaRow({ rowNumber: 5 }),
          misaRow({
            rowNumber: 6,
            documentDate: '',
            sourceKey: 'invalid:6',
            status: 'skipped',
            reason: 'Ngày chứng từ không hợp lệ',
          }),
        ],
      },
    });
    assert.equal(result.status, 200);
    assert.deepEqual(
      {
        total: result.data.totalRows,
        ready: result.data.readyCount,
        duplicate: result.data.duplicateCount,
        skipped: result.data.skippedCount,
      },
      { total: 3, ready: 1, duplicate: 1, skipped: 1 },
    );
    assert.equal(result.data.rows[0].customerCode, 'KH001');
  });

  test('nhập dòng mới và lần sau nhận ra dòng đã tồn tại', async () => {
    const imported = await call('POST', '/api/misa/import', {
      token: adminToken,
      body: { fileName: 'Dữ liệu Misa.xlsx', rows: [misaRow()] },
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.inserted, 1);

    const list = await call('GET', '/api/misa', { token: adminToken });
    assert.equal(list.status, 200);
    assert.equal(list.data.count, 1);
    assert.equal(list.data.totalQuantity, 4);
    assert.equal(list.data.items[0].customerCode, 'KH001');
    assert.equal(list.data.items[0].customerName, 'Bệnh viện A');
    assert.equal(list.data.items[0].productName, 'Mặt hàng A');

    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'Bệnh viện A' },
    });
    assert.equal(customer.status, 200);
    const options = await call('GET', '/api/entries/form-options', {
      token: adminToken,
    });
    assert.equal(options.status, 200);
    assert.equal(
      options.data.customers.find((item) => item.id === customer.data.id).customerCode,
      'KH001',
    );

    const preview = await call('POST', '/api/misa/preview', {
      token: adminToken,
      body: { fileName: 'Dữ liệu Misa.xlsx', rows: [misaRow()] },
    });
    assert.equal(preview.data.readyCount, 0);
    assert.equal(preview.data.duplicateCount, 1);
  });

  test('nhập lại file cũ chỉ bổ sung tên mặt hàng, không nhân đôi dòng', async () => {
    const oldRow = misaRow();
    app.db
      .prepare('UPDATE misa_rows SET product_name = ? WHERE source_key = ?')
      .run('', oldRow.sourceKey);

    const preview = await call('POST', '/api/misa/preview', {
      token: adminToken,
      body: { fileName: 'Dữ liệu Misa.xlsx', rows: [oldRow] },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.readyCount, 1);
    assert.equal(preview.data.rows[0].reason, 'Bổ sung tên mặt hàng');

    const imported = await call('POST', '/api/misa/import', {
      token: adminToken,
      body: { fileName: 'Dữ liệu Misa.xlsx', rows: preview.data.rows },
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.inserted, 1);

    const list = await call('GET', '/api/misa', { token: adminToken });
    assert.equal(list.data.count, 1);
    assert.equal(list.data.items[0].productName, 'Mặt hàng A');
  });

  test('nhập chồng khoảng ngày chặn đơn trùng dù tên khách, địa chỉ và số lô đổi', async () => {
    const first = misaRow({
      rowNumber: 20,
      documentDate: '2026-06-10',
      documentCode: 'BH010',
      customerCode: 'KH010',
      customerName: 'Bệnh viện A - tên lúc sáng',
      address: 'Địa chỉ lúc sáng',
      productCode: 'SP010',
      productName: 'Sản phẩm A',
      quantitySold: 12,
      sourceKey:
        '2026-06-10|bh010|kh010|benh vien a ten luc sang|dia chi luc sang|sp010|lo-sang|12',
    });
    const firstImport = await call('POST', '/api/misa/import', {
      token: adminToken,
      body: { fileName: 'MISA 1-5.xlsx', rows: [first] },
    });
    assert.equal(firstImport.data.inserted, 1);

    const exportedAgain = {
      ...first,
      rowNumber: 35,
      customerName: 'Bệnh viện A',
      address: 'Địa chỉ đã cập nhật',
      sourceKey: '2026-06-10|bh010|kh010|benh vien a|dia chi da cap nhat|sp010|lo-chieu|12',
    };
    const preview = await call('POST', '/api/misa/preview', {
      token: adminToken,
      body: { fileName: 'MISA 1-10.xlsx', rows: [exportedAgain] },
    });
    assert.equal(preview.data.readyCount, 0);
    assert.equal(preview.data.duplicateCount, 1);
    assert.match(preview.data.rows[0].reason, /mã khách hàng, đơn hàng, mã hàng/);

    const importedAgain = await call('POST', '/api/misa/import', {
      token: adminToken,
      body: { fileName: 'MISA 1-10.xlsx', rows: [exportedAgain] },
    });
    assert.equal(importedAgain.data.inserted, 0);
    assert.equal(importedAgain.data.duplicates, 1);
    const rows = app.db
      .prepare("SELECT COUNT(*) AS count FROM misa_rows WHERE document_code = 'BH010'")
      .get();
    assert.equal(rows.count, 1);
  });

  test('mã khách hàng MISA giữ liên kết nhà xe khi tên khách thay đổi', async () => {
    const customerCode = 'KH-MISA-LIEN-KET';
    const imported = await call('POST', '/api/misa/import', {
      token: adminToken,
      body: {
        fileName: 'MISA lien ket theo ma.xlsx',
        rows: [
          misaRow({
            rowNumber: 9,
            documentDate: '2026-06-08',
            customerCode,
            customerName: 'Bệnh viện tên cũ trên MISA',
            productName: 'Sản phẩm liên kết theo mã',
            quantitySold: 7,
            provinceCity: 'Cần Thơ',
            sourceKey: '2026-06-08|kh-misa-lien-ket|san-pham-lien-ket|7',
          }),
        ],
      },
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.inserted, 1);

    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: {
        customerName: 'Bệnh viện đã đổi tên trong danh mục',
        customerCode,
      },
    });
    const carrier = await call('POST', '/api/carriers', {
      token: adminToken,
      body: { name: 'Nhà xe Mã Cố Định 2026' },
    });
    assert.equal(customer.status, 200);
    assert.equal(carrier.status, 200);

    const assigned = await call('PATCH', `/api/carriers/${carrier.data.id}/customers`, {
      token: adminToken,
      body: { customerIds: [customer.data.id] },
    });
    assert.equal(assigned.status, 200);

    const options = await call('GET', '/api/entries/form-options', { token: adminToken });
    const option = options.data.customers.find((item) => item.id === customer.data.id);
    assert.equal(option.customerCode, customerCode);
    assert.equal(option.provinceCity, 'Cần Thơ');

    const context = await call(
      'GET',
      `/api/entries/customer-context?customerId=${customer.data.id}`,
      { token: adminToken },
    );
    assert.equal(context.status, 200);
    assert.equal(context.data.carriers[0].name, carrier.data.name);

    const orders = await call(
      'GET',
      `/api/entries/misa-orders?customerId=${customer.data.id}&endDate=2026-06-10`,
      { token: adminToken },
    );
    assert.equal(orders.status, 200);
    assert.equal(orders.data.items.length, 1);
    assert.equal(orders.data.items[0].totalQuantity, 7);
    assert.match(orders.data.items[0].note, /Sản phẩm liên kết theo mã/);
  });

  test('khóa nhóm MISA đã dùng qua ngày gửi, nhân viên và hình thức giao; sửa/xóa phiếu cập nhật lại trạng thái', async () => {
    const { customer, carrier } = await configureStaffRate('Bệnh viện khóa đơn MISA');
    const code = 'KH-MISA-LOCK';
    assert.equal(
      (
        await call('PATCH', `/api/customers/${customer.id}`, {
          token: adminToken,
          body: { ...customer, customerCode: code },
        })
      ).status,
      200,
    );
    const imported = await call('POST', '/api/misa/import', {
      token: adminToken,
      body: {
        fileName: 'misa-lock.xlsx',
        rows: ['14', '15', '16'].map((day) =>
          misaRow({
            documentDate: `2026-11-${day}`,
            documentCode: `LOCK-${day}`,
            customerCode: code,
            customerName: customer.customerName,
            sourceKey: `misa-lock-${day}`,
          }),
        ),
      },
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.inserted, 3);
    const list = async (suffix = '', token = adminToken) => {
      const result = await call(
        'GET',
        `/api/entries/misa-orders?customerId=${customer.id}&endDate=2026-11-19${suffix}`,
        { token },
      );
      assert.equal(result.status, 200);
      return result.data.items;
    };
    assert.equal(
      (await list()).every((item) => item.used === false && item.usedOn === null),
      true,
    );
    const input = newEntry({
      entryDate: '2026-11-17',
      customerId: customer.id,
      customer: customer.customerName,
      carrierId: carrier.id,
      carrier: carrier.name,
      misaDocumentDate: '2026-11-15',
    });
    const first = await call('POST', '/api/entries', { token: adminToken, body: input });
    assert.equal(first.status, 200, JSON.stringify(first.data));
    // Dữ liệu cũ chưa gắn mã danh mục vẫn nhận ra đơn đã dùng theo khóa khách hàng.
    app.db.prepare('UPDATE entries SET customer_id = NULL WHERE id = ?').run(first.data.id);
    const used = (await list('', staffAToken)).find(
      (item) => item.documentDate === input.misaDocumentDate,
    );
    assert.equal(used.used, true);
    assert.equal(used.usedOn, '2026-11-17');
    assert.equal((await list()).find((item) => item.documentDate === '2026-11-16').used, false);
    for (const [token, deliveryMethod] of [
      [adminToken, 'carrier'],
      [staffAToken, 'carrier'],
      [adminToken, 'direct'],
    ]) {
      const duplicate = await call('POST', '/api/entries', {
        token,
        body: {
          ...input,
          entryDate: '2026-11-18',
          deliveryMethod,
          duplicateReason: 'Vẫn thử gửi lại',
        },
      });
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.data.code, 'MISA_ORDER_USED');
      assert.match(duplicate.data.error, /đã được dùng.*17\/11\/2026/);
    }
    const editing = await call('PATCH', `/api/entries/${first.data.id}`, {
      token: adminToken,
      body: {
        ...input,
        updatedAt: first.data.updatedAt,
        entryDate: '2026-11-18',
        generalNote: 'Sửa phiếu đang giữ đơn MISA',
      },
    });
    assert.equal(editing.status, 200);
    assert.equal(
      (await list()).find((item) => item.documentDate === '2026-11-15').usedOn,
      '2026-11-18',
    );
    assert.equal(
      (await list(`&excludeId=${first.data.id}`)).find((item) => item.documentDate === '2026-11-15')
        .used,
      false,
    );
    const forbiddenExclude = await call(
      'GET',
      `/api/entries/misa-orders?customerId=${customer.id}&endDate=2026-11-19&excludeId=${first.data.id}`,
      { token: staffAToken },
    );
    assert.equal(forbiddenExclude.status, 404);
    const secondInput = { ...input, misaDocumentDate: '2026-11-16' };
    const second = await call('POST', '/api/entries', { token: adminToken, body: secondInput });
    assert.equal(second.status, 200);
    assert.equal(
      (
        await call('PATCH', `/api/entries/${second.data.id}`, {
          token: adminToken,
          body: { ...input, updatedAt: second.data.updatedAt },
        })
      ).status,
      409,
    );
    // Đổi đơn của phiếu giải phóng đơn cũ; không phải chỉ xóa phiếu mới mở lại được.
    assert.equal(
      (
        await call('PATCH', `/api/entries/${first.data.id}`, {
          token: adminToken,
          body: { ...input, updatedAt: editing.data.updatedAt, misaDocumentDate: '' },
        })
      ).status,
      200,
    );
    assert.equal((await list()).find((item) => item.documentDate === '2026-11-15').used, false);
    const direct = await call('POST', '/api/entries', {
      token: adminToken,
      body: { ...input, deliveryMethod: 'direct' },
    });
    assert.equal(direct.status, 200);
    assert.equal((await list()).find((item) => item.documentDate === '2026-11-15').used, true);
    assert.equal((await cleanupEntry(direct.data.id)).status, 200);
    assert.equal((await list()).find((item) => item.documentDate === '2026-11-15').used, false);
    // Đổi tên khách nhưng giữ mã không làm mất khóa đơn đã dùng.
    const renamedName = 'Bệnh viện khóa đơn MISA đổi tên';
    assert.equal(
      (
        await call('PATCH', `/api/customers/${customer.id}`, {
          token: adminToken,
          body: { ...customer, customerName: renamedName, customerCode: code },
        })
      ).status,
      200,
    );
    assert.equal((await list()).find((item) => item.documentDate === '2026-11-16').used, true);
    assert.equal(
      (
        await call('POST', '/api/entries', {
          token: adminToken,
          body: { ...secondInput, customer: renamedName, entryDate: '2026-11-19' },
        })
      ).status,
      409,
    );
    // Hai màn hình cùng thấy đơn chưa dùng: chỉ một yêu cầu lưu được chấp nhận.
    const concurrent = await Promise.all(
      ['2026-11-18', '2026-11-19'].map((entryDate) =>
        call('POST', '/api/entries', {
          token: adminToken,
          body: {
            ...input,
            customer: renamedName,
            entryDate,
            misaDocumentDate: '2026-11-14',
            deliveryMethod: 'direct',
          },
        }),
      ),
    );
    assert.deepEqual(concurrent.map((result) => result.status).sort(), [200, 409]);
    // Khách khác có chứng từ cùng ngày vẫn chọn và lưu bình thường.
    const otherCustomer = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'Khách khác ngày MISA trùng' },
    });
    const other = await call('POST', '/api/entries', {
      token: adminToken,
      body: {
        ...secondInput,
        customerId: otherCustomer.data.id,
        customer: otherCustomer.data.customerName,
        deliveryMethod: 'direct',
      },
    });
    assert.equal(other.status, 200);
    for (const entry of [
      first,
      second,
      other,
      ...concurrent.filter((result) => result.status === 200),
    ]) {
      assert.equal((await cleanupEntry(entry.data.id)).status, 200);
    }
  });

  test('tìm tiếng Việt không phân biệt dấu, hoa thường và Đ/đ', async () => {
    const row = misaRow({
      rowNumber: 8,
      documentCode: 'BH008',
      customerCode: 'KH008',
      customerName: 'Bệnh Viện Bệnh Nhiệt Đới',
      address: '764 Võ Văn Kiệt, Phường Chợ Quán',
      productCode: 'SP008',
      provinceCity: 'Hồ Chí Minh 1',
      sourceKey: '2026-06-01|bh008|kh008|benh vien benh nhiet doi|sp008|1',
    });
    const imported = await call('POST', '/api/misa/import', {
      token: adminToken,
      body: { fileName: 'Dữ liệu Misa.xlsx', rows: [row] },
    });
    assert.equal(imported.status, 200);

    for (const query of ['Nhiệt đới', 'nhiệt đới', 'NHIET DOI', 'nhiet doi']) {
      const result = await call('GET', `/api/misa?search=${encodeURIComponent(query)}`, {
        token: adminToken,
      });
      assert.equal(result.status, 200);
      assert.equal(result.data.count, 1, `Không tìm đúng với "${query}"`);
      assert.equal(result.data.items[0].customerName, row.customerName);
    }

    const byAddress = await call(
      'GET',
      `/api/misa?search=${encodeURIComponent('764 Võ Văn Kiệt')}`,
      { token: adminToken },
    );
    assert.equal(byAddress.status, 200);
    assert.equal(byAddress.data.count, 0, 'Ô tìm kiếm không được lọc theo địa chỉ');
  });

  test('danh sách MISA luôn trả đúng 50 dòng mỗi trang', async () => {
    const result = await call('GET', '/api/misa?pageSize=200', {
      token: adminToken,
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.pageSize, 50);
  });
});

describe('danh mục khách hàng', () => {
  test('xem trước nhập Excel lấy toàn bộ khóa khách hàng, không phân trang', async () => {
    const first = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'Khách hàng đã có A' },
    });
    const second = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'Khách hàng đã có B' },
    });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);

    const keys = await call('GET', '/api/customers/import-keys', { token: adminToken });
    assert.equal(keys.status, 200);
    assert(keys.data.items.some((item) => item.nameKey === 'khach hang da co a'));
    assert(keys.data.items.some((item) => item.nameKey === 'khach hang da co b'));
  });

  test('nhập khách hàng không âm thầm cắt sau 1.000 dòng', async () => {
    const rows = Array.from({ length: 1_001 }, (_, index) => ({
      customerName: `Khách nhập số ${index + 1}`,
    }));
    const result = await call('POST', '/api/customers/import', {
      token: adminToken,
      body: { rows },
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.inserted, 1_001);
    assert.equal(result.data.updated, 0);
    assert.equal(result.data.duplicates, 0);
  });

  test('mã khách hàng là duy nhất; import cập nhật tên nhưng giữ nhà xe và bảng cước', async () => {
    const customerCode = 'KH-DUY-NHAT-001';
    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: {
        customerName: 'Khách hàng tên cũ',
        customerCode,
        carrier: 'Nhà xe giữ nguyên khi import',
      },
    });
    assert.equal(customer.status, 200);
    const carriers = await call('GET', '/api/carriers', { token: adminToken });
    const carrier = carriers.data.items.find(
      (item) => item.name === 'Nhà xe giữ nguyên khi import',
    );
    assert.ok(carrier);
    const rate = await call(
      'POST',
      `/api/carriers/${carrier.id}/customers/${customer.data.id}/rates`,
      {
        token: adminToken,
        body: {
          isDefault: true,
          transportFee: 123000,
          gateFee: 4000,
          note: 'Bảng cước phải được giữ',
        },
      },
    );
    assert.equal(rate.status, 200);

    const imported = await call('POST', '/api/customers/import', {
      token: adminToken,
      body: {
        rows: [
          {
            customerName: 'Khách hàng đã đổi tên',
            customerCode: customerCode.toLowerCase(),
            carrier: '',
            address: '30 Đường mới',
          },
        ],
      },
    });
    assert.equal(imported.status, 200);
    assert.deepEqual(imported.data, { inserted: 0, updated: 1, duplicates: 0 });

    const listed = await call('GET', `/api/customers?search=${customerCode}`, {
      token: adminToken,
    });
    assert.equal(listed.data.resultCount, 1);
    assert.equal(listed.data.items[0].id, customer.data.id);
    assert.equal(listed.data.items[0].customerName, 'Khách hàng đã đổi tên');
    assert.equal(listed.data.items[0].carrier, carrier.name);
    assert.equal(Object.hasOwn(listed.data.items[0], 'recipient'), false);

    const rates = await call(
      'GET',
      `/api/carriers/${carrier.id}/customers/${customer.data.id}/rates`,
      { token: adminToken },
    );
    assert.equal(rates.status, 200);
    assert.equal(rates.data.items.length, 1);
    assert.equal(rates.data.items[0].transportFee, 123000);

    const duplicateCode = await call('POST', '/api/customers', {
      token: adminToken,
      body: {
        customerName: 'Khách hàng khác nhưng trùng mã',
        customerCode: customerCode.toLowerCase(),
      },
    });
    assert.equal(duplicateCode.status, 400);
    assert.match(duplicateCode.data.error, /mã khách hàng.*đã được sử dụng/i);

    const uniqueIndex = app.db
      .prepare("PRAGMA index_list('customers')")
      .all()
      .find((index) => index.name === 'customers_customer_code_unique_idx');
    assert.equal(uniqueIndex?.unique, 1);

    const misaCustomerCodeLookupIndex = app.db
      .prepare("PRAGMA index_list('misa_rows')")
      .all()
      .find((index) => index.name === 'misa_customer_code_nocase_order_idx');
    assert.ok(misaCustomerCodeLookupIndex);
  });

  test('Admin thêm, tìm, sửa và xóa được khách hàng', async () => {
    const created = await call('POST', '/api/customers', {
      token: adminToken,
      body: {
        customerName: 'Công ty Đầu tư Ánh Dương',
        customerCode: 'KH-ANH-DUONG',
        carrier: 'Nhà xe Minh Phát',
        address: 'Quận 7, TP. Hồ Chí Minh',
      },
    });
    assert.equal(created.status, 200);
    assert.equal(created.data.customerName, 'Công ty Đầu tư Ánh Dương');
    assert.equal(created.data.customerCode, 'KH-ANH-DUONG');

    const found = await call('GET', '/api/customers?search=anh%20duong', {
      token: adminToken,
    });
    assert.equal(found.status, 200);
    assert.equal(found.data.items.length, 1);

    const foundByCode = await call('GET', '/api/customers?search=kh-anh-duong', {
      token: adminToken,
    });
    assert.equal(foundByCode.status, 200);
    assert.equal(foundByCode.data.items.length, 1);

    const updated = await call('PATCH', `/api/customers/${created.data.id}`, {
      token: adminToken,
      body: { ...created.data, address: 'Quận 1, TP. Hồ Chí Minh' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.address, 'Quận 1, TP. Hồ Chí Minh');
    assert.equal(Object.hasOwn(updated.data, 'recipient'), false);

    const duplicate = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'cong ty dau tu anh duong' },
    });
    assert.equal(duplicate.status, 400);

    const removed = await call('DELETE', `/api/customers/${created.data.id}`, {
      token: adminToken,
    });
    assert.equal(removed.status, 200);
  });

  test('nhà xe được gán hiển thị trong danh sách khách hàng', async () => {
    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: {
        customerName: 'Khách hàng liên kết nhà xe',
        customerCode: 'KH-LIEN-KET-NHA-XE',
      },
    });
    const carrier = await call('POST', '/api/carriers', {
      token: adminToken,
      body: { name: 'Nhà xe liên kết' },
    });
    assert.equal(customer.status, 200);
    assert.equal(carrier.status, 200);

    const assigned = await call('PATCH', `/api/carriers/${carrier.data.id}/customers`, {
      token: adminToken,
      body: { customerIds: [customer.data.id] },
    });
    assert.equal(assigned.status, 200);

    const assignedCustomers = await call('GET', `/api/carriers/${carrier.data.id}/customers`, {
      token: adminToken,
    });
    assert.equal(assignedCustomers.status, 200);
    assert.equal(assignedCustomers.data.items[0].customerCode, 'KH-LIEN-KET-NHA-XE');

    const listed = await call('GET', '/api/customers?search=nha%20xe%20lien%20ket', {
      token: adminToken,
    });
    assert.equal(listed.status, 200);
    assert.equal(listed.data.items[0].carrier, 'Nhà xe liên kết');

    const unassigned = await call(
      'DELETE',
      `/api/carriers/${carrier.data.id}/customers/${customer.data.id}`,
      { token: adminToken },
    );
    assert.equal(unassigned.status, 200);

    const afterUnassign = await call('GET', '/api/customers?search=khach%20hang%20lien%20ket', {
      token: adminToken,
    });
    assert.equal(afterUnassign.status, 200);
    assert.equal(afterUnassign.data.items[0].carrier, '');
  });

  test('sửa nhà xe ở khách hàng đồng bộ liên kết hai chiều', async () => {
    const removedCarrier = await call('POST', '/api/carriers', {
      token: adminToken,
      body: { name: 'Nhà xe sẽ bỏ' },
    });
    const keptCarrier = await call('POST', '/api/carriers', {
      token: adminToken,
      body: { name: 'Nhà xe giữ lại' },
    });
    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: {
        customerName: 'Khách hàng đồng bộ nhà xe',
        carrier: 'Nhà xe sẽ bỏ, Nhà xe giữ lại',
      },
    });
    assert.equal(customer.status, 200);

    const updated = await call('PATCH', `/api/customers/${customer.data.id}`, {
      token: adminToken,
      body: { ...customer.data, carrier: 'Nhà xe giữ lại' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.carrier, 'Nhà xe giữ lại');

    const carriers = await call('GET', '/api/carriers', { token: adminToken });
    const removed = carriers.data.items.find((item) => item.id === removedCarrier.data.id);
    const kept = carriers.data.items.find((item) => item.id === keptCarrier.data.id);
    assert.equal(removed.assignedCustomerIds.includes(customer.data.id), false);
    assert.equal(kept.assignedCustomerIds.includes(customer.data.id), true);

    const deletion = await call('DELETE', `/api/carriers/${removedCarrier.data.id}`, {
      token: adminToken,
    });
    assert.equal(deletion.status, 200);
  });
});

describe('bảng cước theo nhà xe và khách hàng', () => {
  test('nhập và xuất Excel đồng bộ nhà xe, khách hàng và mức cước', async () => {
    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'Khách hàng Excel bảng cước' },
    });
    assert.equal(customer.status, 200);
    const body = {
      carriers: [
        {
          rowNumber: 2,
          name: 'Nhà xe Excel',
          contact: '',
          phone: '0909000000',
          address: '10 Đường Excel',
          deliveryPoint: 'Bến xe Excel, 1 Đường chung',
          schedule: '17h',
          note: '',
          isActive: true,
        },
      ],
      rates: [
        {
          rowNumber: 2,
          carrierName: 'Nhà xe Excel',
          customerName: 'Khách hàng Excel bảng cước',
          spec: '01 thùng nhỏ',
          transportFee: 50000,
          gateFee: 15000,
          note: 'Ra nhận',
        },
      ],
    };
    const preview = await call('POST', '/api/carriers/excel/preview', {
      token: adminToken,
      body,
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.rateSummary.ready, 1);

    const imported = await call('POST', '/api/carriers/excel/import', {
      token: adminToken,
      body,
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.ratesCreated, 1);

    const duplicatePreview = await call('POST', '/api/carriers/excel/preview', {
      token: adminToken,
      body,
    });
    assert.equal(duplicatePreview.status, 200);
    assert.equal(duplicatePreview.data.carrierSummary.duplicate, 1);
    assert.equal(duplicatePreview.data.rateSummary.duplicate, 1);

    const reimported = await call('POST', '/api/carriers/excel/import', {
      token: adminToken,
      body,
    });
    assert.equal(reimported.status, 200);
    assert.equal(reimported.data.carriersCreated, 0);
    assert.equal(reimported.data.ratesCreated, 0);
    const excelCarrier = (
      await call('GET', '/api/carriers', { token: adminToken })
    ).data.items.find((row) => row.name === 'Nhà xe Excel');
    const history = await call(
      'GET',
      `/api/carriers/${excelCarrier.id}/customers/${customer.data.id}/rates/history`,
      { token: adminToken },
    );
    assert.equal(history.status, 200);
    assert.equal(history.data.total, 1);
    assert.equal(history.data.items[0].source, 'excel');
    assert.equal(history.data.items[0].after.gateFee, 15000);

    const exported = await call('GET', '/api/carriers/excel-export', {
      token: adminToken,
    });
    assert.equal(exported.status, 200);
    assert.equal(
      exported.data.carriers.some(
        (row) => row.name === 'Nhà xe Excel' && row.deliveryPoint === 'Bến xe Excel, 1 Đường chung',
      ),
      true,
    );
    assert.equal(
      exported.data.rates.some(
        (row) =>
          row.carrierName === 'Nhà xe Excel' &&
          row.customerName === 'Khách hàng Excel bảng cước' &&
          row.transportFee === 50000,
      ),
      true,
    );
  });

  test('import nhà xe cập nhật điểm giao hoặc bến xe cho nhà xe đã có', async () => {
    const carrier = await call('POST', '/api/carriers', {
      token: adminToken,
      body: {
        name: 'Nhà xe cập nhật bến',
        phone: '0909111222',
        deliveryPoint: '',
      },
    });
    assert.equal(carrier.status, 200);

    const body = {
      carriers: [
        {
          rowNumber: 2,
          name: 'Nhà xe cập nhật bến',
          contact: '',
          phone: '0909111222',
          address: '',
          deliveryPoint: 'Bến xe Trung tâm, 25 Đường A',
          schedule: '',
          note: '',
          isActive: true,
        },
      ],
      rates: [],
    };
    const preview = await call('POST', '/api/carriers/excel/preview', {
      token: adminToken,
      body,
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.carrierSummary.update, 1);
    assert.equal(preview.data.carriers[0].status, 'update');

    const imported = await call('POST', '/api/carriers/excel/import', {
      token: adminToken,
      body,
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.carriersCreated, 0);
    assert.equal(imported.data.carriersUpdated, 1);

    const carriers = await call('GET', '/api/carriers', { token: adminToken });
    const updated = carriers.data.items.find((item) => item.id === carrier.data.id);
    assert.equal(updated.deliveryPoint, 'Bến xe Trung tâm, 25 Đường A');
  });

  test('import bảng cước gán khách hàng theo mã dù tên khách hàng đã thay đổi', async () => {
    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: {
        customerName: 'Khách hàng mã bảng cước',
        customerCode: 'KH-BANG-CUOC-001',
      },
    });
    assert.equal(customer.status, 200);

    const body = {
      carriers: [],
      rates: [
        {
          rowNumber: 2,
          carrierName: 'Nhà xe gán theo mã',
          customerCode: 'kh-bang-cuoc-001',
          customerName: 'Khách hàng mã bảng cước',
          spec: 'Thùng nhỏ',
          transportFee: 45_000,
          gateFee: 0,
          note: '',
        },
      ],
    };
    const preview = await call('POST', '/api/carriers/excel/preview', {
      token: adminToken,
      body,
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.rateSummary.ready, 1);

    const imported = await call('POST', '/api/carriers/excel/import', {
      token: adminToken,
      body,
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.ratesCreated, 1);

    const renamedCustomer = await call('POST', '/api/carriers/excel/preview', {
      token: adminToken,
      body: {
        carriers: [],
        rates: [
          {
            ...body.rates[0],
            customerName: 'Tên khách hàng đã đổi trên file cước',
            spec: 'Thùng trung',
          },
        ],
      },
    });
    assert.equal(renamedCustomer.status, 200);
    assert.equal(renamedCustomer.data.rateSummary.ready, 1);
    assert.equal(renamedCustomer.data.rates[0].customerId, customer.data.id);
  });

  test('mỗi khách hàng được gán có nhiều quy cách, gồm cả mức mặc định', async () => {
    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'Khách hàng bảng cước' },
    });
    const carrier = await call('POST', '/api/carriers', {
      token: adminToken,
      body: { name: 'Nhà xe bảng cước' },
    });
    await call('PATCH', `/api/carriers/${carrier.data.id}/customers`, {
      token: adminToken,
      body: { customerIds: [customer.data.id] },
    });

    const path = `/api/carriers/${carrier.data.id}/customers/${customer.data.id}/rates`;
    const defaultRate = await call('POST', path, {
      token: adminToken,
      body: { isDefault: true, transportFee: 40000, gateFee: 15000, note: 'Ra nhận' },
    });
    assert.equal(defaultRate.status, 200);
    assert.equal(defaultRate.data.spec, 'Tất cả');

    const smallBox = await call('POST', path, {
      token: adminToken,
      body: {
        spec: '01 thùng nhỏ',
        isDefault: false,
        transportFee: 50000,
        gateFee: 15000,
        note: '',
      },
    });
    assert.equal(smallBox.status, 200);

    const listed = await call('GET', path, { token: adminToken });
    assert.equal(listed.status, 200);
    assert.equal(listed.data.items.length, 2);

    const duplicate = await call('POST', path, {
      token: adminToken,
      body: { spec: '01 THÙNG NHỎ', isDefault: false, transportFee: 50000, gateFee: 0, note: '' },
    });
    assert.equal(duplicate.status, 400);

    const staffCannotSaveRate = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: 'Thùng trung',
        transportFee: 60000,
        gateFee: 17000,
        saveCarrierRate: true,
      }),
    });
    assert.equal(staffCannotSaveRate.status, 400);
    assert.match(staffCannotSaveRate.data.error, /Chỉ quản trị viên/);

    const staffCannotUseUnconfiguredSpec = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: 'Thùng trung',
        transportFee: 60000,
        gateFee: 17000,
      }),
    });
    assert.equal(staffCannotUseUnconfiguredSpec.status, 400);
    assert.match(staffCannotUseUnconfiguredSpec.data.error, /Quy cách chưa được quản trị viên/);

    const staffConfiguredEntry = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: '01 thùng nhỏ',
        transportFee: 50000,
        gateFee: 15000,
      }),
    });
    assert.equal(staffConfiguredEntry.status, 200);
    await cleanupEntry(staffConfiguredEntry.data.id);

    const savedFromEntry = await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: 'Thùng trung',
        transportFee: 60000,
        gateFee: 17000,
        saveCarrierRate: true,
      }),
    });
    assert.equal(savedFromEntry.status, 200);

    const ratesAfterSave = await call('GET', path, { token: adminToken });
    assert.equal(
      ratesAfterSave.data.items.some(
        (item) =>
          item.spec === 'Thùng trung' && item.transportFee === 60000 && item.gateFee === 17000,
      ),
      true,
    );

    const updatedFromEntry = await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: 'Thùng trung',
        transportFee: 61000,
        gateFee: 18000,
        saveCarrierRate: true,
      }),
    });
    assert.equal(updatedFromEntry.status, 200);
    const ratesAfterUpdate = await call('GET', path, { token: adminToken });
    assert.equal(
      ratesAfterUpdate.data.items.filter((item) => item.spec === 'Thùng trung').length,
      1,
    );
    assert.equal(
      ratesAfterUpdate.data.items.find((item) => item.spec === 'Thùng trung').transportFee,
      61000,
    );

    const missingVarianceReason = await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: '01 thùng nhỏ',
        transportFee: 50001,
        gateFee: 15000,
      }),
    });
    assert.equal(missingVarianceReason.status, 400);
    assert.match(missingVarianceReason.data.error, /lý do chênh lệch cước/);

    const belowRateWithoutReason = await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: '01 thùng nhỏ',
        transportFee: 49999,
        gateFee: 15000,
      }),
    });
    assert.equal(belowRateWithoutReason.status, 400);
    assert.match(belowRateWithoutReason.data.error, /lý do chênh lệch cước/);
    const belowRateWithReason = await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: '01 thùng nhỏ',
        transportFee: 49999,
        gateFee: 15000,
        rateVarianceNote: 'Nhà xe giảm giá',
      }),
    });
    assert.equal(belowRateWithReason.status, 200);
    assert.equal(belowRateWithReason.data.rateVarianceNote, 'Nhà xe giảm giá');

    const offRate = await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: '01 thùng nhỏ',
        transportFee: 50001,
        gateFee: 15000,
        rateVarianceNote: 'Điều chỉnh giá giao thực tế',
      }),
    });
    assert.equal(offRate.status, 200);

    const entryList = await call('GET', '/api/entries', { token: adminToken });
    const listedOverRate = entryList.data.items.find((item) => item.id === offRate.data.id);
    assert.equal(listedOverRate.standardTransportFee, 50000);

    const variance = await call(
      'GET',
      '/api/reports/carrier-variance?from=2026-08-01&to=2026-08-01',
      { token: adminToken },
    );
    assert.equal(variance.status, 200);
    assert.equal(
      variance.data.items.some(
        (item) =>
          item.customer === customer.data.customerName &&
          item.carrier === carrier.data.name &&
          item.entryDate === '2026-08-01' &&
          item.employeeName === 'Nhân viên A' &&
          item.difference === 1 &&
          item.varianceNote.includes('Điều chỉnh giá giao thực tế'),
      ),
      true,
    );

    const varianceExport = await call(
      'GET',
      '/api/reports/carrier-variance/export?from=2026-08-01&to=2026-08-01',
      { token: adminToken },
    );
    assert.equal(varianceExport.status, 200);
    assert.match(varianceExport.data.fileName, /Báo cáo chênh lệch cước nhà xe/);
    const workbook = XLSX.read(Buffer.from(varianceExport.data.contentBase64, 'base64'), {
      type: 'buffer',
    });
    const worksheet = workbook.Sheets['Chênh lệch cước'];
    assert.equal(worksheet.C4.v, 'Nhân viên');
    assert.equal(worksheet.C5.v, 'Nhân viên A');

    const atStandard = await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({
        customerId: customer.data.id,
        customer: customer.data.customerName,
        carrier: carrier.data.name,
        spec: '01 thùng nhỏ',
        transportFee: 50000,
        gateFee: 15000,
      }),
    });
    assert.equal(atStandard.status, 200);

    const cleanup = await cleanupEntry(atStandard.data.id);
    assert.equal(cleanup.status, 200);
    const cleanupOffRate = await cleanupEntry(offRate.data.id);
    assert.equal(cleanupOffRate.status, 200);

    const updated = await call('PATCH', `${path}/${smallBox.data.id}`, {
      token: adminToken,
      body: {
        spec: '01 thùng nhỏ',
        isDefault: false,
        transportFee: 55000,
        gateFee: 15000,
        note: 'Mức mới',
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.transportFee, 55000);

    const removed = await call('DELETE', `${path}/${defaultRate.data.id}`, {
      token: adminToken,
    });
    assert.equal(removed.status, 200);
    const history = await call('GET', `${path}/history`, { token: adminToken });
    assert.equal(history.status, 200);
    assert.equal(history.data.total, 6);
    const [deleted, edited, entryEdit, entryCreate] = history.data.items;
    assert.equal(deleted.before.spec, 'Tất cả');
    assert.equal(deleted.after, null);
    assert.equal(edited.username, 'admin');
    assert.ok(Date.parse(edited.at));
    assert.equal(edited.before.transportFee, 50000);
    assert.equal(edited.after.transportFee, 55000);
    assert.equal(entryEdit.source, 'entry');
    assert.equal(entryEdit.before.gateFee, 17000);
    assert.equal(entryEdit.after.gateFee, 18000);
    assert.equal(entryCreate.before, null);
    assert.equal(entryCreate.after.spec, 'Thùng trung');
    assert.equal((await call('GET', `${path}/history`, { token: staffAToken })).status, 403);
    assert.equal((await call('GET', `${path}/history`)).status, 401);
    assert.equal(
      (await call('DELETE', `${path}/history/${edited.id}`, { token: adminToken })).status,
      404,
    );
  });

  test('lịch sử tách từng đơn vị, nhận diện giá cũ đã xóa, phân trang và bỏ qua lưu không đổi', async () => {
    const { carrier, customer } = await configureStaffRate('Đơn vị lịch sử');
    const path = `/api/carriers/${carrier.id}/customers/${customer.id}/rates`;
    const post = (method, url, body) => call(method, url, { token: adminToken, body });
    const base = (await post('GET', path)).data.items[0];
    const after = { ...base, gateFee: 6000 };
    // Dạng nhật ký cũ chưa có carrierId và customerId khi sửa.
    app.db
      .prepare(`INSERT INTO audit_log(at,username,action,entity,entity_id,detail)
      VALUES (?, 'admin', 'carrier.rate.update', 'carrier_customer_rate', ?, ?)`)
      .run(new Date().toISOString(), String(base.id), JSON.stringify({ before: base, after }));
    await post('DELETE', `${path}/${base.id}`);
    const other = (await post('POST', '/api/customers', { customerName: 'Đơn vị lịch sử khác' }))
      .data;
    const secondPath = `/api/carriers/${carrier.id}/customers/${other.id}/rates`;
    assert.equal((await post('GET', `${secondPath}/history`)).status, 400);
    await post('PATCH', `/api/carriers/${carrier.id}/customers`, { customerIds: [other.id] });
    for (let index = 0; index < 11; index++) {
      const row = await post('POST', secondPath, {
        spec: `Kiện ${index}`,
        transportFee: 0,
        gateFee: index,
      });
      assert.equal(row.status, 200);
      if (index === 0) await post('PATCH', `${secondPath}/${row.data.id}`, row.data);
    }
    const firstPage = (await post('GET', `${secondPath}/history`)).data;
    assert.equal(firstPage.total, 11);
    assert.equal(firstPage.items.length, 10);
    assert.equal(firstPage.items[0].after.spec, 'Kiện 10');
    const secondPage = (await post('GET', `${secondPath}/history?page=2`)).data;
    assert.equal(secondPage.items.length, 1);
    assert.equal(secondPage.items[0].after.transportFee, 0);
    const original = (await post('GET', `${path}/history`)).data;
    assert.equal(original.total, 3);
    assert.equal(original.items[1].after.gateFee, 6000);
  });
});

test('CRM phân quyền, xem trước, nhập không trùng và lên tuyến theo mã, ngày, giờ', async () => {
  const admin = { token: adminToken };
  const employee = {
    fullName: 'Tên hồ sơ',
    address: 'Nhà',
    crmCode: 'kd1',
    department: 'sales',
    vehicle: 'truck',
  };
  const created = await call('POST', '/api/employees', { ...admin, body: employee });
  assert.equal(created.data.crmCode, 'KD1');
  assert.equal((await call('POST', '/api/employees', { ...admin, body: employee })).status, 400);
  const row = {
    code: 'KD1',
    name: 'Tên CRM',
    date: '2026-12-17',
    time: '09:00:00',
    address: 'Điểm B',
  };
  const body = {
    fileName: 'CRM.xlsx',
    rows: [
      row,
      { ...row, time: '08:00:00', address: 'Điểm A' },
      row,
      { ...row, code: 'KD2' },
      { ...row, date: '2026-12-18' },
    ],
  };
  assert.equal((await call('GET', '/api/crm', { token: staffAToken })).status, 403);
  assert.equal((await call('POST', '/api/crm/import', { token: staffAToken, body })).status, 403);
  const preview = await call('POST', '/api/crm/preview', { ...admin, body });
  assert.deepEqual(preview.data.statuses, ['ready', 'ready', 'duplicate', 'ready', 'ready']);
  assert.equal((await call('GET', '/api/crm', admin)).data.count, 0);
  assert.deepEqual((await call('POST', '/api/crm/import', { ...admin, body })).data, {
    added: 4,
    duplicates: 1,
  });
  assert.equal((await call('POST', '/api/crm/import', { ...admin, body })).data.added, 0);
  const query = '?from=2026-12-17&to=2026-12-17&code=KD1';
  const list = await call('GET', '/api/crm' + query + '&search=diem', admin);
  assert.equal(list.data.count, 2);
  for (const [search, count] of [
    ['ĐiỂm B', 3],
    ['KD', 4],
    ['ten CRM', 4],
    ['Diem X', 0],
  ]) {
    const page = await call('GET', '/api/crm?page=9&search=' + encodeURIComponent(search), admin);
    assert.equal(page.data.count, count);
    assert.equal(page.data.page, 1);
    assert.equal(page.data.items.length, count);
  }
  assert.equal(
    (await call('GET', '/api/sales-fuel/price-sync', { token: staffAToken })).status,
    403,
  );
  const rates = (await call('GET', '/api/sales-fuel/price-sync', admin)).data;
  assert.ok(Array.isArray(rates.prices));
  const result = await call('GET', '/api/sales-fuel' + query, admin);
  assert.deepEqual(result.data.members, [{ code: 'KD1', name: employee.fullName }]);
  const delivery = (await call('GET', '/api/fuel', admin)).data;
  assert.ok(delivery.catalogVersion);
  const refresh = '/api/fuel?catalogVersion=' + delivery.catalogVersion;
  const cached = (await call('GET', refresh, admin)).data;
  assert.equal(cached.locations, undefined);
  assert.equal(cached.distances, undefined);
  assert.deepEqual(cached.records, delivery.records);
  app.db.prepare('UPDATE employees SET address=address WHERE id=?').run(staffAEmployeeId);
  const changed = (await call('GET', refresh, admin)).data;
  assert.notEqual(changed.catalogVersion, delivery.catalogVersion);
  assert.deepEqual(changed.locations, delivery.locations);
  assert.ok(delivery.employees.some((e) => e.id === staffAEmployeeId));
  assert.ok(!delivery.employees.some((e) => e.id === created.data.id));
  assert.ok(!delivery.locations.some((e) => e.type === 'employee' && e.id === created.data.id));
  assert.equal(
    (
      await call('POST', '/api/fuel/records', {
        ...admin,
        body: {
          employeeId: created.data.id,
          periodFrom: row.date,
          periodTo: row.date,
          vehicleType: 'motorcycle',
          consumptionLiters: 1,
          consumptionBaseKm: 40,
          fuelPrice: 20000,
          legs: [{ from: 'Kho', to: 'Đơn vị', km: 4 }],
        },
      })
    ).status,
    400,
  );
  assert.equal(result.data.employees.find((e) => e.code === 'KD1').vehicle, 'truck');
  assert.equal(result.data.days.length, 1);
  assert.deepEqual(
    result.data.days[0].visits.map((v) => v.address),
    ['Điểm A', 'Điểm B'],
  );
});

test('xăng kinh doanh chỉ tính giữa các check-in, kiểm tra quyền, tính lại tiền và không lưu trùng', async () => {
  const path = '/api/sales-fuel';
  const query = '?from=2026-12-17&to=2026-12-17';
  assert.equal((await call('GET', path + query, { token: staffAToken })).status, 403);
  const admin = { token: adminToken };
  const suggest = (token, text) => call('POST', path + '/suggestions', { token, body: { text } });
  assert.equal((await suggest(staffAToken, 'ABC')).status, 403);
  assert.deepEqual((await suggest(adminToken, ' ab ')).data, []);
  assert.equal((await suggest(adminToken, 'a'.repeat(501))).status, 400);
  const price = await call('POST', '/api/fuel/prices', {
    ...admin,
    body: { effectiveDate: '2026-12-17', fuelType: 'Xăng E10', region: 'region1', price: 20000 },
  });
  assert.equal(price.status, 200);
  const regionTwoPrice = await call('POST', '/api/fuel/prices', {
    ...admin,
    body: {
      effectiveDate: '2026-12-17',
      fuelType: 'Xăng E10',
      region: 'region2',
      price: 21100,
      source: 'Nhập tay',
    },
  });
  assert.equal(regionTwoPrice.status, 200);
  const data = (await call('GET', path + query, admin)).data;
  const profile = data.profiles.motorcycle;
  const row = {
    ...profile,
    date: '2026-12-17',
    code: 'KD1',
    name: 'Tên CRM',
    visits: [
      { address: 'Điểm A', time: '07:30:00' },
      { address: 'Điểm B', time: '08:00:00', refId: 'auto:diem-b' },
      { address: 'Điểm C', time: '09:00:00' },
    ],
    distances: [4, 5.2],
    vehicle: 'motorcycle',
    fuelPrice: 20000,
    totalFee: 999999,
  };
  const save = (day) => call('POST', path, { ...admin, body: { rows: [day] } });
  const stale = (await call('GET', path + query + '&code=KD1', admin)).data.days[0];
  assert.equal(stale.visits.length, 2);
  const imported = await call('POST', '/api/crm/import', {
    ...admin,
    body: {
      fileName: 'checkin.xlsx',
      rows: [
        {
          code: row.code,
          name: row.name,
          date: row.date,
          ...row.visits[0],
        },
      ],
    },
  });
  assert.equal(imported.data.added, 1);
  const readCrmVisits = async () =>
    (await call('GET', '/api/crm' + query + '&code=KD1', admin)).data.items;
  const originalVisits = await readCrmVisits();
  const unknown = 'Không tìm thấy vị trí'.repeat(2);
  const missingPair = {
    ...row,
    visits: row.visits.map((visit, i) => (i < 2 ? { time: visit.time, address: unknown } : visit)),
    distances: [0, 3],
  };
  assert.equal((await save(missingPair)).status, 400);
  assert.equal((await save({ ...missingPair, manualZeroLegs: [1] })).status, 400);
  assert.equal(
    (
      await save({
        ...missingPair,
        visits: missingPair.visits.map((v, i) => (i < 2 ? { ...v, address: 'A' } : v)),
        distances: [1, 3],
      })
    ).status,
    400,
  );
  assert.deepEqual((await suggest(adminToken, unknown)).data, []);
  const unavailable = await call('POST', path + '/distance', {
    ...admin,
    body: { from: unknown, to: 'Điểm C', vehicle: row.vehicle },
  });
  assert.equal(unavailable.status, 400);
  assert.match(unavailable.data.error, /nhập km/);
  assert.equal((await save({ ...row, ...stale, distances: [1] })).status, 409);
  assert.equal((await save({ ...row, code: 'KHONGCO' })).status, 409);
  assert.equal((await save({ ...row, distances: [0.001, 1] })).status, 400);
  const batch = await call('POST', path, {
    ...admin,
    body: { rows: [row, { ...row, date: '2026-12-18' }] },
  });
  assert.equal(batch.status, 409);
  assert.equal((await call('GET', path + '/history', admin)).data.count, 0);
  assert.equal((await save({ ...row, visits: row.visits.slice(0, 1), distances: [] })).status, 400);
  assert.equal((await save({ ...row, home: 'Nhà', distances: [1, 4, 5.2, 1] })).status, 400);
  assert.equal((await save({ ...row, visits: [...row.visits].reverse() })).status, 400);
  assert.equal((await save({ ...row, distances: [4] })).status, 400);
  assert.equal((await save({ ...row, fuelPrice: 1 })).status, 400);
  assert.equal((await save({ ...row, company: true, fuelPrice: 0 })).status, 400);
  assert.equal((await save({ ...row, region: 'region3' })).status, 400);
  assert.equal((await save({ ...row, region: 'region2' })).status, 400);
  assert.equal((await save(row)).data.saved, 1);
  assert.equal((await save(row)).data.saved, 0);
  const history = path + '/history?month=2026-12';
  assert.equal((await call('GET', history, { token: staffAToken })).status, 403);
  const [saved] = (await call('GET', history, admin)).data;
  assert.deepEqual(saved.visits, row.visits);
  assert.deepEqual(await readCrmVisits(), originalVisits);
  const direct = path + '/history?date=2026-12-17&code=KD1';
  assert.deepEqual((await call('GET', direct, admin)).data, saved);
  assert.equal((await call('GET', direct, { token: staffAToken })).status, 403);
  assert.equal((await call('GET', path + '/history?date=2026-12-17&code=KD2', admin)).status, 404);
  assert.equal(saved.region, 'region1');
  assert.equal(saved.distanceKm, 9.2);
  const page = await call('GET', path + '/history?page=1', admin);
  assert.deepEqual(page.data.items, [saved]);
  assert.equal(page.data.members[0].code, 'KD1');
  assert.equal((await call('GET', path + '/history?code=KD2', admin)).data.count, 0);
  assert.equal((await call('GET', path + '/history?code=KD1', admin)).data.count, 1);
  const byDate = (filter) => call('GET', path + '/history?' + filter, admin);
  assert.deepEqual((await byDate('code=KD1&from=2026-12-17&to=2026-12-17')).data.items, [saved]);
  assert.equal((await byDate('code=KD2&from=2026-12-17')).data.count, 0);
  assert.equal((await byDate('from=2026-12-18')).data.count, 0);
  assert.equal((await byDate('to=2026-12-16')).data.count, 0);
  assert.equal((await byDate('to=2026-02-30')).status, 400);
  assert.equal(
    saved.totalFee,
    Math.round((9.2 * profile.consumptionLiters * 20000) / profile.consumptionBaseKm),
  );
  assert.equal('home' in saved, false);
  assert.equal(
    'home' in (await call('GET', path + query + '&code=KD1', admin)).data.defaults[0],
    false,
  );
  // KD2 có check-in trong CRM nhưng chưa có hồ sơ kinh doanh.
  assert.equal((await call('GET', path + query + '&code=KD2', admin)).status, 400);
  assert.ok(data.employees.every((e) => !('address' in e)));
  const backup = await call('GET', '/api/settings/backup', admin);
  assert.equal(backup.data.data.salesFuel[0].home, '');
  assert.equal(backup.data.data.salesFuel.length, 1);
  assert.equal(
    (await call('DELETE', `${path}/${saved.id}?createdAt=${saved.createdAt}`, admin)).status,
    200,
  );
  assert.equal((await call('GET', history, admin)).data.length, 0);
  const restore = (data) =>
    call('POST', '/api/settings/backup/restore', {
      ...admin,
      body: { backup: data },
    });
  const viaAC = {
    ...row,
    visits: row.visits.map((v, i) => (i === 1 ? { ...v, skipped: true } : v)),
    distances: [6.5],
  };
  assert.equal((await save({ ...viaAC, distances: [4, 5.2] })).status, 400);
  assert.equal(
    (
      await save({
        ...viaAC,
        visits: viaAC.visits.map((v, i) => (i === 0 ? { ...v, skipped: true } : v)),
        distances: [],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await save({
        ...viaAC,
        visits: viaAC.visits.map((v, i) => (i === 1 ? { ...v, skipped: 'true' } : v)),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await save({
        ...viaAC,
        visits: viaAC.visits.map((v, i) =>
          i === 2 ? { ...v, address: row.visits[0].address } : v,
        ),
      })
    ).status,
    400,
  );
  assert.equal((await save(viaAC)).data.saved, 1);
  const skipped = (await call('GET', direct, admin)).data;
  assert.deepEqual(skipped.visits, viaAC.visits);
  assert.deepEqual(skipped.distances, [6.5]);
  assert.equal(skipped.distanceKm, 6.5);
  assert.equal(
    skipped.totalFee,
    Math.round((6.5 * profile.consumptionLiters * row.fuelPrice) / profile.consumptionBaseKm),
  );
  assert.deepEqual(await readCrmVisits(), originalVisits);
  const withSkipped = (await call('GET', '/api/settings/backup', admin)).data;
  assert.equal((await restore(withSkipped)).status, 200);
  assert.deepEqual((await call('GET', direct, admin)).data, skipped);
  const bringBack = (distances) =>
    call('PATCH', path + '/' + skipped.id, {
      ...admin,
      body: { ...skipped, visits: row.visits, distances },
    });
  assert.equal((await bringBack([6.5])).status, 400);
  assert.equal((await bringBack(row.distances)).status, 200);
  assert.deepEqual((await call('GET', direct, admin)).data.visits, row.visits);
  assert.deepEqual(await readCrmVisits(), originalVisits);
  const revise = async (change) => {
    const current = (await call('GET', direct, admin)).data;
    return call('PATCH', path + '/' + current.id, {
      ...admin,
      body: { ...change, createdAt: current.createdAt },
    });
  };
  assert.equal((await revise(missingPair)).status, 400);
  assert.equal((await revise({ ...missingPair, distances: [2.5, 3] })).status, 200);
  assert.equal((await call('GET', direct, admin)).data.distanceKm, 5.5);
  assert.equal((await revise({ ...missingPair, manualZeroLegs: [0] })).status, 200);
  const confirmedZero = (await call('GET', direct, admin)).data;
  assert.deepEqual(confirmedZero.manualZeroLegs, [0]);
  const confirmedBackup = (await call('GET', '/api/settings/backup', admin)).data;
  assert.equal((await restore(confirmedBackup)).status, 200);
  assert.deepEqual((await call('GET', direct, admin)).data, confirmedZero);
  assert.deepEqual(await readCrmVisits(), originalVisits);
  assert.equal((await restore(backup.data)).status, 200);
  assert.deepEqual((await call('GET', history, admin)).data, [saved]);
  const damaged = structuredClone(backup.data);
  damaged.data.salesFuel[0].detail = '{}';
  assert.equal((await restore(damaged)).status, 400);
  assert.deepEqual((await call('GET', history, admin)).data, [saved]);
  const legacy = structuredClone(backup.data);
  const detail = JSON.parse(legacy.data.salesFuel[0].detail);
  detail.distances = [0, ...detail.distances, 0];
  delete detail.region;
  legacy.data.salesFuel[0].detail = JSON.stringify(detail);
  assert.equal((await restore(legacy)).status, 200);
  assert.deepEqual((await call('GET', history, admin)).data[0].distances, detail.distances);
  assert.equal((await restore(backup.data)).status, 200);
  assert.equal((await call('GET', '/api/crm', admin)).data.count, 5);
  assert.equal(
    (await call('GET', '/api/employees?search=KD1', admin)).data.items[0].vehicle,
    'truck',
  );
  const invalidEdit = await call('PATCH', path + '/' + saved.id, {
    ...admin,
    body: { ...saved, visits: saved.visits.slice(1), distances: [2] },
  });
  assert.equal(invalidEdit.status, 400);
  const edit = () =>
    call('PATCH', path + '/' + saved.id, {
      ...admin,
      body: {
        ...saved,
        visits: saved.visits.map((v, i) => (i === 1 ? { ...v, address: 'Địa chỉ đã sửa' } : v)),
        region: 'region2',
        fuelPrice: 21100,
        distances: [1, 2],
      },
    });
  assert.equal((await edit()).status, 200);
  assert.equal((await edit()).status, 409);
  const updated = (await call('GET', history, admin)).data[0];
  assert.equal(updated.distanceKm, 3);
  assert.equal(updated.visits[1].address, 'Địa chỉ đã sửa');
  assert.deepEqual(await readCrmVisits(), originalVisits);
  assert.equal(updated.region, 'region2');
  assert.equal(
    updated.totalFee,
    Math.round((3 * profile.consumptionLiters * 21100) / profile.consumptionBaseKm),
  );
  assert.equal(
    (
      await call('PATCH', path + '/' + updated.id, {
        ...admin,
        body: { ...updated, distances: [0.1, 0.35] },
      })
    ).status,
    200,
  );
  assert.equal((await call('GET', history, admin)).data[0].distanceKm, 0.5);
  delete backup.data.data.employeeProfiles;
  delete backup.data.data.crm;
  // Bản sao lưu cũ chưa có bảng xăng kinh doanh.
  delete backup.data.data.salesFuel;
  assert.equal((await restore(backup.data)).status, 200);
  assert.equal((await call('GET', history, admin)).data.length, 0);
  await call('DELETE', `/api/fuel/prices/${regionTwoPrice.data.id}`, admin);
  await call('DELETE', `/api/fuel/prices/${price.data.id}`, admin);
});

describe('phân quyền thẻ', () => {
  test('Admin tạo được tài khoản toàn quyền cho người kiểm tra', async () => {
    const created = await call('POST', '/api/users', {
      token: adminToken,
      body: {
        username: 'sepkiemtra',
        fullName: 'Sếp kiểm tra',
        password: 'MatKhau123',
        isAdmin: true,
        pages: [],
      },
    });
    assert.equal(created.status, 200);
    assert.equal(created.data.isAdmin, true);
    assert.ok(created.data.pages.includes('users'));

    const bossToken = await login('sepkiemtra', 'MatKhau123');
    const users = await call('GET', '/api/users', { token: bossToken });
    assert.equal(users.status, 200);
  });

  test('nhân viên A vào được thẻ nhập cước', async () => {
    const result = await call('GET', '/api/entries', { token: staffAToken });
    assert.equal(result.status, 200);
  });

  test('nhân viên B chưa được cấp thẻ nào thì bị từ chối', async () => {
    const result = await call('GET', '/api/entries', { token: staffBToken });
    assert.equal(result.status, 403);
  });

  test('nhân viên không vào được màn hình quản trị', async () => {
    for (const path of ['/api/users', '/api/pages']) {
      const result = await call('GET', path, { token: staffAToken });
      assert.equal(result.status, 403, `${path} phải trả 403 với nhân viên`);
    }
  });

  test('menu trả về đúng thẻ được cấp', async () => {
    const staff = await call('GET', '/api/me', { token: staffAToken });
    assert.deepEqual(
      staff.data.menu.map((m) => m.key),
      ['entries'],
    );

    const admin = await call('GET', '/api/me', { token: adminToken });
    const labels = require('../../shared/page-labels.json');
    for (const page of admin.data.menu) assert.equal(page.label, labels[page.key]);
    const grantable = (await call('GET', '/api/pages', { token: adminToken })).data.pages;
    assert.equal(grantable.find((page) => page.key === 'fuel').label, 'Tính xăng giao hàng');
    assert.equal(grantable.find((page) => page.key === 'sales_fuel').label, 'Tính xăng kinh doanh');
    for (const page of grantable) assert.equal(page.label, labels[page.key]);
    assert.deepEqual(
      admin.data.menu.map((m) => m.key),
      [
        'dashboard',
        'entries',
        'misa',
        'crm',
        'employees',
        'customers',
        'carriers',
        'fuel',
        'sales_fuel',
        'reports_employee',
        'reports_carrier',
        'reports_sales_fuel',
        'users',
        'settings',
      ],
    );
  });

  test('máy trạm được cấp báo cáo cước chỉ thấy và xuất dữ liệu của mình', async () => {
    const list = await call('GET', '/api/users', { token: adminToken });
    const staffA = list.data.items.find((user) => user.username === 'nhanviena');
    const anotherEmployee = await call('POST', '/api/employees', {
      token: adminToken,
      body: {
        fullName: 'Nhân viên khác',
        address: '',
        userId: null,
        isActive: true,
      },
    });
    assert.equal(anotherEmployee.status, 200);

    await call('PATCH', `/api/users/${staffA.id}`, {
      token: adminToken,
      body: { pages: ['entries', 'reports_employee'] },
    });

    const profile = await call('GET', '/api/me', { token: staffAToken });
    assert.ok(profile.data.pages.includes('reports_employee'));

    const catalog = await call('GET', '/api/reports', { token: staffAToken });
    assert.equal(catalog.status, 200);
    assert.equal(catalog.data.canReportAll, false);
    assert.deepEqual(
      catalog.data.employees.map((employee) => employee.id),
      [staffAEmployeeId],
    );

    // Thay employeeId trên URL không được phép đổi sang báo cáo của người khác.
    const exported = await call(
      'GET',
      `/api/reports/export?from=2026-08-01&to=2026-08-01&type=daily&employeeId=${anotherEmployee.data.id}`,
      { token: staffAToken },
    );
    assert.equal(exported.status, 200);
    assert.match(exported.data.fileName, /Nhân viên A/);

    const printable = await call(
      'GET',
      `/api/reports/print?from=2026-08-01&to=2026-08-01&type=daily&employeeId=${anotherEmployee.data.id}`,
      { token: staffAToken },
    );
    assert.equal(printable.status, 200);
    assert.equal(printable.data.sheets.length, 1);
    const printCells = printable.data.sheets[0].rows.flatMap((row) => row.cells);
    assert.ok(printCells.some((cell) => cell.value.includes('Nhân viên A')));
    assert.equal(
      printCells.some((cell) => cell.value.includes('Nhân viên khác')),
      false,
    );
  });

  test('không thể tự cấp cho mình thẻ chỉ dành cho Admin', async () => {
    const list = await call('GET', '/api/users', { token: adminToken });
    const staffA = list.data.items.find((u) => u.username === 'nhanviena');

    // Admin cố cấp thẻ "users" cho nhân viên — server phải lọc bỏ.
    await call('PATCH', `/api/users/${staffA.id}`, {
      token: adminToken,
      body: { pages: ['entries', 'users', 'settings'] },
    });

    const after = await call('GET', '/api/me', { token: staffAToken });
    assert.deepEqual(after.data.pages, ['entries']);

    const denied = await call('GET', '/api/users', { token: staffAToken });
    assert.equal(denied.status, 403);
  });
});

test('Admin và nhân viên lưu được giao trực tiếp cước 0; báo cáo vẫn giữ phiếu và phí cổng', async () => {
  const customer = await call('POST', '/api/customers', {
    token: adminToken,
    body: { customerName: 'Khách giao trực tiếp miễn cước' },
  });
  const carrier = await call('POST', '/api/carriers', {
    token: adminToken,
    body: { name: 'Giao trực tiếp miễn cước' },
  });
  assert.equal(customer.status, 200);
  assert.equal(carrier.status, 200);
  const input = newEntry({
    entryDate: '2026-12-05',
    customerId: customer.data.id,
    customer: customer.data.customerName,
    carrierId: carrier.data.id,
    carrier: carrier.data.name,
    quantity: 5,
    transportUnitFee: 0,
    transportFee: 999999,
    ticketFee: 0,
    gateFee: 0,
    saveCarrierRate: true,
  });
  const created = await call('POST', '/api/entries', { token: adminToken, body: input });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  assert.equal(created.data.transportFee, 0);
  assert.equal(created.data.totalFee, 0);
  assert.equal(created.data.standardTransportFee, 0);
  assert.equal(created.data.transportUnitFee, 0);
  let staffId;
  try {
    const rates = await call(
      'GET',
      `/api/entries/rates?customerId=${customer.data.id}&carrierId=${carrier.data.id}`,
      { token: staffAToken },
    );
    assert.equal(rates.data.items[0].transportFee, 0);
    const staffInput = { ...input, entryDate: '2026-12-06', saveCarrierRate: false };
    const staffCreated = await call('POST', '/api/entries', {
      token: staffAToken,
      body: staffInput,
    });
    assert.equal(staffCreated.status, 200, JSON.stringify(staffCreated.data));
    staffId = staffCreated.data.id;
    assert.equal(staffCreated.data.totalFee, 0);
    const legacyZero = await call('PATCH', `/api/entries/${staffId}`, {
      token: staffAToken,
      body: {
        ...staffInput,
        updatedAt: staffCreated.data.updatedAt,
        transportUnitFee: null,
        transportFee: 0,
        quantity: 3,
        gateFee: 10000,
      },
    });
    assert.equal(legacyZero.status, 200, JSON.stringify(legacyZero.data));
    assert.equal(legacyZero.data.transportFee, 0);
    assert.equal(legacyZero.data.totalFee, 10000);
    for (const invalid of [
      { transportUnitFee: -1 },
      { transportUnitFee: null, transportFee: -1 },
    ]) {
      const rejected = await call('PATCH', `/api/entries/${staffId}`, {
        token: staffAToken,
        body: { ...staffInput, updatedAt: legacyZero.data.updatedAt, ...invalid },
      });
      assert.equal(rejected.status, 400);
    }
    // Giá chuẩn 0 vẫn là giá hợp lệ để đối chiếu, không được bỏ qua như chưa có giá.
    const needsReason = await call('PATCH', `/api/entries/${staffId}`, {
      token: staffAToken,
      body: { ...staffInput, updatedAt: legacyZero.data.updatedAt, transportUnitFee: 10000 },
    });
    assert.equal(needsReason.status, 400);
    const range = `from=2026-12-05&to=2026-12-06&employeeId=${staffAEmployeeId}`;
    const list = await call('GET', `/api/entries?${range}`, { token: adminToken });
    assert.equal(list.data.count, 2);
    assert.equal(list.data.total, 10000);
    const dashboard = await call('GET', `/api/dashboard?${range}`, { token: adminToken });
    assert.equal(dashboard.data.summary.entries, 2);
    assert.equal(dashboard.data.summary.transport, 0);
    assert.equal(dashboard.data.summary.gate, 10000);
    assert.equal(dashboard.data.summary.total, 10000);
    assert.equal(dashboard.data.summary.varianceAmount, 0);
    const variance = await call('GET', `/api/reports/carrier-variance?${range}`, {
      token: adminToken,
    });
    assert.equal(variance.data.summary.entries, 0);
    const printable = await call('GET', `/api/reports/print?${range}&type=daily`, {
      token: adminToken,
    });
    assert.equal(printable.status, 200);
    assert.ok(
      printable.data.sheets[0].rows
        .flatMap((row) => row.cells)
        .some((cell) => cell.value.includes(input.customer)),
    );
    const printedDeliveries = printable.data.sheets[0].rows.filter((row) =>
      row.cells.some((cell) => cell.value === input.customer),
    );
    assert.equal(printedDeliveries.length, 2);
    for (const row of printedDeliveries) {
      assert.equal(row.cells.find((cell) => cell.address === `J${row.number}`).value, '-');
    }
    const exported = await call('GET', `/api/reports/export?${range}&type=daily`, {
      token: adminToken,
    });
    assert.equal(exported.status, 200);
    const workbook = XLSX.read(Buffer.from(exported.data.contentBase64, 'base64'), {
      type: 'buffer',
      cellNF: true,
    });
    assert.ok(
      Object.values(workbook.Sheets[workbook.SheetNames[0]]).some(
        (cell) => cell?.v === input.customer,
      ),
    );
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const deliveryCells = Object.entries(sheet).filter(([, cell]) => cell?.v === input.customer);
    assert.equal(deliveryCells.length, 2);
    for (const [address] of deliveryCells) {
      const row = XLSX.utils.decode_cell(address).r + 1;
      assert.equal(sheet[`J${row}`].v, 0, 'Giữ giá trị số để tính toán trong Excel');
      assert.equal(
        XLSX.utils.format_cell(sheet[`J${row}`]),
        '-',
        'Hiển thị cước miễn phí bằng dấu -',
      );
    }
  } finally {
    if (staffId) await cleanupEntry(staffId);
    await cleanupEntry(created.data.id);
  }
});

test('hai người cùng mở phiếu không thể ghi đè hay xóa bản mới của nhau', async () => {
  const { customer, carrier } = await configureStaffRate('Khách sửa cùng lúc');
  const input = newEntry({
    customer: customer.customerName,
    customerId: customer.id,
    carrier: carrier.name,
    carrierId: carrier.id,
    transportUnitFee: 210000,
    rateVarianceNote: 'Lý do ban đầu',
  });
  const created = await call('POST', '/api/entries', { token: staffAToken, body: input });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const { id, updatedAt } = created.data;
  const path = `/api/entries/${id}`;
  const edit = (token, version, generalNote) =>
    call('PATCH', path, { token, body: { ...input, updatedAt: version, generalNote } });
  try {
    const first = await edit(adminToken, updatedAt, 'Admin đã sửa');
    assert.equal(first.status, 200, JSON.stringify(first.data));
    assert.notEqual(first.data.updatedAt, updatedAt);
    for (const result of [
      await edit(staffAToken, updatedAt, 'Ghi đè'),
      await edit(adminToken, undefined, 'Thiếu phiên bản'),
      await call('DELETE', `${path}?updatedAt=${updatedAt}`, { token: adminToken }),
      await call('PATCH', `${path}/variance-note`, {
        token: staffAToken,
        body: { updatedAt, rateVarianceNote: 'Lý do cũ' },
      }),
    ]) {
      assert.equal(result.status, 409);
      assert.equal(result.data.code, 'ENTRY_CHANGED');
    }
    const reason = await call('PATCH', `${path}/variance-note`, {
      token: staffAToken,
      body: { updatedAt: first.data.updatedAt, rateVarianceNote: 'Hàng nặng' },
    });
    assert.equal(reason.status, 200);
    assert.equal((await edit(adminToken, first.data.updatedAt, 'Bản cũ')).status, 409);
    const row = app.db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
    assert.equal(row.general_note, 'Admin đã sửa');
    assert.equal(row.rate_variance_note, 'Hàng nặng');
    assert.equal((await edit(staffAToken, reason.data.updatedAt, 'Đã mở lại')).status, 200);
  } finally {
    await cleanupEntry(id);
  }
});

test('chỉ người tạo phiếu và Admin được sửa riêng lý do chênh lệch cước', async () => {
  const { customer, carrier } = await configureStaffRate('Khách chỉnh lý do cước');
  const input = newEntry({
    customer: customer.customerName,
    customerId: customer.id,
    carrier: carrier.name,
    carrierId: carrier.id,
    quantity: 2,
    transportUnitFee: 210000,
    rateVarianceNote: 'Lý do ban đầu',
  });
  const ids = [];
  const create = async (token, data) => {
    const result = await call('POST', '/api/entries', { token, body: data });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    ids.push(result.data.id);
    return result.data;
  };
  const change = (token, entry, rateVarianceNote) =>
    call('PATCH', `/api/entries/${entry.id}/variance-note`, {
      token,
      body: { rateVarianceNote, updatedAt: entry.updatedAt, transportFee: 1, createdBy: 99 },
    });
  try {
    const own = await create(staffAToken, input);
    const byAdmin = await create(adminToken, { ...input, entryDate: '2026-08-02' });
    const equal = await create(adminToken, { ...input, transportUnitFee: 200000 });
    assert.equal((await change(staffAToken, byAdmin, 'Nhập hộ')).status, 404);
    assert.equal((await change(staffBToken, own, 'Không được cấp thẻ')).status, 403);
    assert.equal((await change(adminToken, equal, 'Không chênh lệch')).status, 400);
    for (const invalid of ['  ', 'x'.repeat(1001), null]) {
      assert.equal((await change(staffAToken, own, invalid)).status, 400);
    }
    const first = await change(staffAToken, own, '  Thùng lớn  ');
    assert.equal(first.status, 200);
    assert.equal(first.data.rateVarianceNote, 'Thùng lớn');
    assert.equal((await change(adminToken, own, 'Nội dung cũ')).status, 409);
    const second = await change(adminToken, { ...own, ...first.data }, 'Hàng cồng kềnh');
    assert.equal(second.status, 200);
    const list = await call('GET', '/api/entries', { token: staffAToken });
    const saved = list.data.items.find((item) => item.id === own.id);
    assert.deepEqual(saved, {
      ...own,
      updatedAt: second.data.updatedAt,
      rateVarianceNote: 'Hàng cồng kềnh',
    });
  } finally {
    for (const id of ids) await cleanupEntry(id);
  }
});

test('nhân viên lập cả hai hình thức cùng ngày; giao trực tiếp không cần bảng giá và không tạo nhà xe giả', async () => {
  const delivery = await configureStaffRate('Khách có hai hình thức giao');
  const input = newEntry({
    entryDate: '2026-12-10',
    customerId: delivery.customer.id,
    customer: delivery.customer.customerName,
    carrierId: delivery.carrier.id,
    carrier: delivery.carrier.name,
  });
  const ids = [];
  try {
    const carrier = await call('POST', '/api/entries', { token: staffAToken, body: input });
    assert.equal(carrier.status, 200);
    ids.push(carrier.data.id);
    const directInput = {
      ...input,
      deliveryMethod: 'direct',
      carrier: '',
      billStatus: '',
      transportUnitFee: 12345,
      gateFee: 9876,
    };
    const checkPath = `/api/entries/duplicate-check?entryDate=${input.entryDate}&customer=${encodeURIComponent(input.customer)}&deliveryMethod=direct`;
    assert.equal((await call('GET', checkPath, { token: staffAToken })).data.duplicate, false);
    const direct = await call('POST', '/api/entries', { token: staffAToken, body: directInput });
    assert.equal(direct.status, 200, JSON.stringify(direct.data));
    ids.push(direct.data.id);
    assert.equal(direct.data.deliveryMethod, 'direct');
    assert.equal(direct.data.carrierId, null);
    assert.equal(direct.data.carrier, '');
    assert.equal(direct.data.billStatus, '');
    assert.equal(direct.data.totalFee, 0);
    assert.equal(direct.data.standardTransportFee, null);
    assert.equal((await call('GET', checkPath, { token: staffAToken })).data.duplicate, true);
    assert.equal(
      (await call('POST', '/api/entries', { token: staffAToken, body: directInput })).status,
      409,
    );
    assert.equal(
      (
        await call('POST', '/api/entries', {
          token: staffAToken,
          body: { ...directInput, customerId: 99999999, customer: 'Đơn vị không tồn tại' },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call('POST', '/api/entries', {
          token: staffAToken,
          body: { ...input, deliveryMethod: 'invalid' },
        })
      ).status,
      400,
    );
    const context = await call(
      'GET',
      `/api/entries/customer-context?customerId=${delivery.customer.id}`,
      { token: staffAToken },
    );
    assert.deepEqual(
      context.data.carriers.map((item) => item.id),
      [delivery.carrier.id],
    );
  } finally {
    for (const id of ids) await cleanupEntry(id);
  }
});

test('tìm phiếu không phân biệt dấu, hoa/thường; ký tự đặc biệt không khớp mọi phiếu', async () => {
  const created = await call('POST', '/api/entries', {
    token: adminToken,
    body: newEntry({ customer: 'Bệnh viện Đà Nẵng Tìm Kiếm' }),
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const count = async (query) =>
    (
      await call('GET', `/api/entries?search=${encodeURIComponent(query)}`, {
        token: adminToken,
      })
    ).data.items.filter((item) => item.id === created.data.id).length;
  try {
    for (const query of [
      'Đà Nẵng Tìm',
      'đà nẵng tìm',
      'Da Nang Tim',
      'BỆNH VIỆN ĐÀ',
      'benh vien da',
    ]) {
      assert.equal(await count(query), 1, query);
    }
    assert.equal(await count('Hải Phòng Tìm'), 0);
    const wildcard = await call('GET', '/api/entries?search=zz%25zz', { token: adminToken });
    assert.equal(wildcard.data.count, 0);
  } finally {
    await cleanupEntry(created.data.id);
  }
});

test('số lượng được lưu, sửa, xóa và giữ qua backup; backup cũ vẫn khôi phục được', async () => {
  const input = newEntry({ customer: 'Khách kiểm tra số lượng', quantity: 3 });
  const created = await call('POST', '/api/entries', { token: adminToken, body: input });
  assert.equal(created.status, 200);
  assert.equal(created.data.quantity, 3);
  assert.equal(created.data.totalFee, 215000);
  const id = created.data.id;
  try {
    for (const quantity of [0, -1, 1.5, 'abc', Number.MAX_SAFE_INTEGER + 1]) {
      const invalid = await call('PATCH', `/api/entries/${id}`, {
        token: adminToken,
        body: { ...input, updatedAt: created.data.updatedAt, quantity },
      });
      assert.equal(invalid.status, 400);
    }
    const updated = await call('PATCH', `/api/entries/${id}`, {
      token: adminToken,
      body: { ...input, updatedAt: created.data.updatedAt, quantity: 7 },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.quantity, 7);
    assert.equal(updated.data.totalFee, 215000);
    const listed = await call('GET', '/api/entries?search=Khách kiểm tra số lượng', {
      token: adminToken,
    });
    assert.equal(listed.data.items.find((item) => item.id === id).quantity, 7);

    const exported = await call('GET', '/api/settings/backup', { token: adminToken });
    const row = exported.data.data.entries.find((item) => item.id === id);
    assert.equal(row.quantity, 7);
    const restored = await call('POST', '/api/settings/backup/restore', {
      token: adminToken,
      body: { backup: exported.data },
    });
    assert.equal(restored.status, 200);
    assert.equal(app.db.prepare('SELECT quantity FROM entries WHERE id = ?').get(id).quantity, 7);

    delete row.quantity;
    const restoredOld = await call('POST', '/api/settings/backup/restore', {
      token: adminToken,
      body: { backup: exported.data },
    });
    assert.equal(restoredOld.status, 200);
    assert.equal(
      app.db.prepare('SELECT quantity FROM entries WHERE id = ?').get(id).quantity,
      null,
    );

    const cleared = await call('PATCH', `/api/entries/${id}`, {
      token: adminToken,
      body: { ...input, updatedAt: updated.data.updatedAt, quantity: null },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.quantity, null);
  } finally {
    await cleanupEntry(id);
  }
});

describe('nhân viên thấy phiếu được giao nhưng chỉ quản lý phiếu tự tạo', () => {
  test('nhân viên thấy cả phiếu tự nhập và phiếu Admin nhập giúp', async () => {
    const staffDelivery = await configureStaffRate('Khách của A');
    await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({
        customer: staffDelivery.customer.customerName,
        carrier: staffDelivery.carrier.name,
        spec: 'Tất cả',
      }),
    });
    await call('POST', '/api/entries', {
      token: adminToken,
      body: newEntry({ customer: 'Khách của Admin' }),
    });

    const staffView = await call('GET', '/api/entries', { token: staffAToken });
    assert.equal(staffView.data.scope, 'own');
    assert.ok(staffView.data.items.length >= 2);
    const ownEntry = staffView.data.items.find((item) => item.customer === 'Khách của A');
    const assignedEntry = staffView.data.items.find((item) => item.customer === 'Khách của Admin');
    assert.equal(ownEntry.canEdit, true);
    assert.equal(ownEntry.canDelete, true);
    assert.equal(assignedEntry.canEdit, false);
    assert.equal(assignedEntry.canDelete, false);

    const adminView = await call('GET', '/api/entries', { token: adminToken });
    assert.equal(adminView.data.scope, 'all');
    assert.equal(
      adminView.data.items.some((item) => item.customer === 'Khách của A'),
      true,
    );
    assert.equal(
      adminView.data.items.some((item) => item.customer === 'Khách của Admin'),
      true,
    );
    assert.ok(adminView.data.items.every((item) => item.canEdit && item.canDelete));
  });

  test('người tạo lấy từ phiên đăng nhập, không lấy từ dữ liệu gửi lên', async () => {
    const admin = await call('GET', '/api/me', { token: adminToken });
    const staffDelivery = await configureStaffRate('Giả mạo');
    // Nhân viên A cố khai phiếu này là của Admin.
    const created = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({
        customer: staffDelivery.customer.customerName,
        carrier: staffDelivery.carrier.name,
        spec: 'Tất cả',
        createdBy: admin.data.user.id,
      }),
    });
    assert.equal(created.status, 200);

    const staffA = await call('GET', '/api/me', { token: staffAToken });
    assert.equal(
      created.data.createdBy,
      staffA.data.user.id,
      'Phiếu phải thuộc về người đang đăng nhập',
    );
  });

  test('không sửa hay xóa được phiếu của người khác', async () => {
    const adminEntries = await call('GET', '/api/entries', { token: adminToken });
    const adminOwn = adminEntries.data.items.find((e) => e.customer === 'Khách của Admin');

    const updated = await call('PATCH', `/api/entries/${adminOwn.id}`, {
      token: staffAToken,
      body: newEntry({ customer: 'Bị sửa trộm' }),
    });
    assert.equal(updated.status, 404);

    const deleted = await call('DELETE', `/api/entries/${adminOwn.id}`, {
      token: staffAToken,
    });
    assert.equal(deleted.status, 404);

    // Phiếu vẫn còn nguyên.
    const check = await call('GET', '/api/entries', { token: adminToken });
    assert.ok(check.data.items.some((e) => e.customer === 'Khách của Admin'));
  });

  test('nhân viên không lọc được sang dữ liệu người khác qua tham số URL', async () => {
    const admin = await call('GET', '/api/me', { token: adminToken });
    const result = await call('GET', `/api/entries?createdBy=${admin.data.user.id}`, {
      token: staffAToken,
    });
    // Bộ lọc nhân viên phụ trách ở server phải thắng tham số gửi lên.
    assert.equal(result.data.scope, 'own');
    assert.ok(
      result.data.items.every((entry) => entry.employeeId === staffAEmployeeId),
      'Không được lọt phiếu giao cho nhân viên khác',
    );
    assert.ok(result.data.items.some((entry) => entry.customer === 'Khách của Admin'));
  });

  test('tổng tiền tự cộng và chỉ tính trên phạm vi được xem', async () => {
    const staffView = await call('GET', '/api/entries', { token: staffAToken });
    assert.equal(staffView.data.items[0].totalFee, 215000);
    assert.equal(
      staffView.data.total,
      staffView.data.items.reduce((sum, e) => sum + e.totalFee, 0),
    );
  });
});

describe('kiểm tra dữ liệu đầu vào', () => {
  test('lưu và sửa ghi chú tự do của phiếu', async () => {
    const delivery = await configureStaffRate('Đơn vị có ghi chú tự do');
    const created = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({
        entryDate: '2026-09-29',
        customer: delivery.customer.customerName,
        carrier: delivery.carrier.name,
        spec: 'Tất cả',
        recipient: '',
        generalNote: 'Gọi trước khi giao hàng.',
      }),
    });
    assert.equal(created.status, 200);
    assert.equal(created.data.generalNote, 'Gọi trước khi giao hàng.');

    const updated = await call('PATCH', `/api/entries/${created.data.id}`, {
      token: staffAToken,
      body: newEntry({
        updatedAt: created.data.updatedAt,
        entryDate: '2026-09-29',
        customer: delivery.customer.customerName,
        carrier: delivery.carrier.name,
        spec: 'Tất cả',
        generalNote: 'Giao tại kho phụ.',
      }),
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.generalNote, 'Giao tại kho phụ.');
  });

  test('lưu và sửa chi phí khác trong tổng tiền phiếu', async () => {
    const delivery = await configureStaffRate('Đơn vị có chi phí phát sinh');
    const created = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({
        entryDate: '2026-09-30',
        customer: delivery.customer.customerName,
        carrier: delivery.carrier.name,
        spec: 'Tất cả',
        recipient: '',
        otherFeeName: 'Tiền bốc xếp',
        otherFee: 12_345,
      }),
    });
    assert.equal(created.status, 200);
    assert.equal(created.data.otherFeeName, 'Tiền bốc xếp');
    assert.equal(created.data.otherFee, 12_345);
    assert.equal(created.data.totalFee, 227_345);

    const updated = await call('PATCH', `/api/entries/${created.data.id}`, {
      token: staffAToken,
      body: {
        updatedAt: created.data.updatedAt,
        ...newEntry({
          entryDate: '2026-09-30',
          customer: delivery.customer.customerName,
          carrier: delivery.carrier.name,
          spec: 'Tất cả',
        }),
        otherFeeName: 'Phí chờ hàng',
        otherFee: 2_000,
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.totalFee, 217_000);
  });

  test('nhân viên phải giải trình phiếu trùng ngày và khách hàng khi tạo hoặc sửa', async () => {
    const delivery = await configureStaffRate('Đơn vị kiểm tra trùng phiếu');
    const firstInput = newEntry({
      entryDate: '2026-07-29',
      customerId: delivery.customer.id,
      customer: delivery.customer.customerName,
      carrier: delivery.carrier.name,
      spec: 'Tất cả',
      note: '100 Mặt hàng kiểm tra trùng',
    });
    const first = await call('POST', '/api/entries', {
      token: staffAToken,
      body: firstInput,
    });
    assert.equal(first.status, 200);

    const immediateDuplicate = await call(
      'GET',
      `/api/entries/duplicate-check?entryDate=2026-07-29&customer=${encodeURIComponent(delivery.customer.customerName)}`,
      { token: staffAToken },
    );
    assert.equal(immediateDuplicate.status, 200);
    assert.equal(immediateDuplicate.data.duplicate, true);

    const duplicateWithoutReason = await call('POST', '/api/entries', {
      token: staffAToken,
      body: { ...firstInput, note: 'Một mặt hàng khác vẫn phải cảnh báo' },
    });
    assert.equal(duplicateWithoutReason.status, 409);
    assert.match(duplicateWithoutReason.data.error, /cùng ngày gửi và khách hàng/);

    const duplicateWithReason = await call('POST', '/api/entries', {
      token: staffAToken,
      body: { ...firstInput, duplicateReason: 'Giao hai chuyến riêng trong cùng ngày' },
    });
    assert.equal(duplicateWithReason.status, 200);
    assert.equal(duplicateWithReason.data.duplicateReason, 'Giao hai chuyến riêng trong cùng ngày');

    const anotherDay = await call('POST', '/api/entries', {
      token: staffAToken,
      body: { ...firstInput, entryDate: '2026-07-30' },
    });
    assert.equal(anotherDay.status, 200);

    const updateWithoutReason = await call('PATCH', `/api/entries/${anotherDay.data.id}`, {
      token: staffAToken,
      body: { ...firstInput, updatedAt: anotherDay.data.updatedAt },
    });
    assert.equal(updateWithoutReason.status, 409);

    const updateWithReason = await call('PATCH', `/api/entries/${anotherDay.data.id}`, {
      token: staffAToken,
      body: {
        ...firstInput,
        updatedAt: anotherDay.data.updatedAt,
        duplicateReason: 'Điều chỉnh ngày cho chuyến giao thứ hai',
      },
    });
    assert.equal(updateWithReason.status, 200);
    assert.equal(updateWithReason.data.duplicateReason, 'Điều chỉnh ngày cho chuyến giao thứ hai');

    const missingProductInput = {
      ...firstInput,
      entryDate: '2026-07-28',
      note: '',
    };
    const missingProduct = await call('POST', '/api/entries', {
      token: staffAToken,
      body: missingProductInput,
    });
    assert.equal(missingProduct.status, 400);
    assert.match(missingProduct.data.error, /sản phẩm/);

    const adminDuplicate = await call('POST', '/api/entries', {
      token: adminToken,
      body: firstInput,
    });
    assert.equal(adminDuplicate.status, 200);
    assert.equal(adminDuplicate.data.duplicateReason, '');

    const adminCheck = await call(
      'GET',
      `/api/entries/duplicate-check?entryDate=2026-07-29&customer=${encodeURIComponent(delivery.customer.customerName)}`,
      { token: adminToken },
    );
    assert.equal(adminCheck.status, 200);
    assert.equal(adminCheck.data.duplicate, false);
  });

  test('từ chối ngày sai định dạng', async () => {
    const result = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({ entryDate: '01/08/2026' }),
    });
    assert.equal(result.status, 400);
  });

  test('từ chối ngày đúng định dạng nhưng không tồn tại', async () => {
    const entry = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({ entryDate: '2026-02-30' }),
    });
    const report = await call(
      'GET',
      '/api/reports/carrier-variance?from=2026-02-30&to=2026-03-01',
      {
        token: adminToken,
      },
    );
    assert.equal(entry.status, 400);
    assert.equal(report.status, 400);
  });

  test('từ chối số tiền âm', async () => {
    const result = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({ transportFee: -1000 }),
    });
    assert.equal(result.status, 400);
  });

  test('từ chối thiếu tên khách hàng', async () => {
    const result = await call('POST', '/api/entries', {
      token: staffAToken,
      body: newEntry({ customer: '   ' }),
    });
    assert.equal(result.status, 400);
  });

  test('từ chối mật khẩu quá ngắn khi tạo người dùng', async () => {
    const result = await call('POST', '/api/users', {
      token: adminToken,
      body: { username: 'nguoimoi', fullName: 'Người mới', password: '123' },
    });
    assert.equal(result.status, 400);
  });

  test('từ chối tên đăng nhập trùng', async () => {
    const result = await call('POST', '/api/users', {
      token: adminToken,
      body: {
        username: 'nhanviena',
        fullName: 'Trùng tên',
        password: 'MatKhau123',
      },
    });
    assert.equal(result.status, 400);
  });
});

describe('khóa tài khoản và đổi mật khẩu', () => {
  test('chỉ xóa được tài khoản nhân viên chưa có dữ liệu', async () => {
    const created = await call('POST', '/api/users', {
      token: adminToken,
      body: {
        username: 'taikhoanxoatest',
        fullName: 'Tài khoản xóa test',
        password: 'MatKhau123',
        pages: [],
      },
    });
    assert.equal(created.status, 200);

    const removed = await call('DELETE', `/api/users/${created.data.id}`, { token: adminToken });
    assert.equal(removed.status, 200);

    const list = await call('GET', '/api/users', { token: adminToken });
    const staffA = list.data.items.find((user) => user.username === 'nhanviena');
    const hasData = await call('DELETE', `/api/users/${staffA.id}`, { token: adminToken });
    assert.equal(hasData.status, 400);

    const me = await call('GET', '/api/me', { token: adminToken });
    const admin = await call('DELETE', `/api/users/${me.data.user.id}`, { token: adminToken });
    assert.equal(admin.status, 400);
  });

  test('khóa tài khoản thì cắt phiên đang mở', async () => {
    const list = await call('GET', '/api/users', { token: adminToken });
    const staffB = list.data.items.find((u) => u.username === 'nhanvienb');

    await call('PATCH', `/api/users/${staffB.id}`, {
      token: adminToken,
      body: { isActive: false },
    });

    const result = await call('GET', '/api/me', { token: staffBToken });
    assert.equal(result.status, 401);
  });

  test('Admin không tự khóa được chính mình', async () => {
    const me = await call('GET', '/api/me', { token: adminToken });
    const result = await call('PATCH', `/api/users/${me.data.user.id}`, {
      token: adminToken,
      body: { isActive: false },
    });
    assert.equal(result.status, 400);
  });

  test('đổi mật khẩu xong thì token cũ hết hiệu lực', async () => {
    const token = await login('nhanviena', 'MatKhau123');
    const changed = await call('POST', '/api/me/password', {
      token,
      body: { currentPassword: 'MatKhau123', newPassword: 'MatKhauMoi456' },
    });
    assert.equal(changed.status, 200);

    const reused = await call('GET', '/api/me', { token });
    assert.equal(reused.status, 401);

    staffAToken = await login('nhanviena', 'MatKhauMoi456');
  });

  test('sai mật khẩu hiện tại thì không đổi được', async () => {
    const result = await call('POST', '/api/me/password', {
      token: staffAToken,
      body: { currentPassword: 'khong-dung', newPassword: 'MatKhauKhac789' },
    });
    assert.equal(result.status, 400);
  });
});

describe('nhật ký nội bộ', () => {
  test('ghi thao tác kèm người thực hiện trong cơ sở dữ liệu', () => {
    const rows = app.db.prepare('SELECT action, username FROM audit_log').all();
    for (const expected of ['login', 'entry.create', 'user.create']) {
      assert.ok(
        rows.some((row) => row.action === expected && row.username),
        expected,
      );
    }
  });

  test('ứng dụng không còn API xem hoặc dọn nhật ký', async () => {
    const view = await call('GET', '/api/audit', { token: adminToken });
    assert.equal(view.status, 404);
    const cleanup = await call('POST', '/api/audit/cleanup', { token: adminToken });
    assert.equal(cleanup.status, 404);
  });
});

describe('xóa dữ liệu theo nhóm', () => {
  test('khách hàng và nhà xe được xóa độc lập', async () => {
    const customer = await call('POST', '/api/customers', {
      token: adminToken,
      body: { customerName: 'Khách hàng kiểm thử dọn dữ liệu' },
    });
    const carrier = await call('POST', '/api/carriers', {
      token: adminToken,
      body: { name: 'Nhà xe kiểm thử dọn dữ liệu' },
    });
    assert.equal(customer.status, 200);
    assert.equal(carrier.status, 200);

    const removeCustomers = await call('POST', '/api/settings/data/delete', {
      token: adminToken,
      body: { groups: ['customers'] },
    });
    assert.equal(removeCustomers.status, 200);
    assert.deepEqual(removeCustomers.data.deleted, ['customers']);
    assert.equal(
      app.db.prepare('SELECT COUNT(*) AS count FROM carriers WHERE id = ?').get(carrier.data.id)
        .count,
      1,
    );

    const removeCarriers = await call('POST', '/api/settings/data/delete', {
      token: adminToken,
      body: { groups: ['carriers'] },
    });
    assert.equal(removeCarriers.status, 200);
    assert.deepEqual(removeCarriers.data.deleted, ['carriers']);
  });

  test('xóa MISA cũng làm mới thẻ tổng quan', async () => {
    const primeOverview = await call('GET', '/api/misa', { token: adminToken });
    assert.equal(primeOverview.status, 200);
    assert.ok(primeOverview.data.count > 0);

    const removed = await call('POST', '/api/settings/data/delete', {
      token: adminToken,
      body: { groups: ['misa'] },
    });
    assert.equal(removed.status, 200);

    const afterDelete = await call('GET', '/api/misa', { token: adminToken });
    assert.equal(afterDelete.status, 200);
    assert.deepEqual(
      {
        count: afterDelete.data.count,
        totalQuantity: afterDelete.data.totalQuantity,
        customerCount: afterDelete.data.customerCount,
        provinceCount: afterDelete.data.provinceCount,
        provinces: afterDelete.data.provinces,
        lastImport: afterDelete.data.lastImport,
      },
      {
        count: 0,
        totalQuantity: 0,
        customerCount: 0,
        provinceCount: 0,
        provinces: [],
        lastImport: null,
      },
    );
  });

  test('xóa nhóm nhân viên tháo liên kết lịch sử, còn xóa lẻ thì bị chặn', async () => {
    const linkedEmployee = app.db
      .prepare(
        'SELECT id FROM employees WHERE id IN (SELECT employee_id FROM entries WHERE employee_id IS NOT NULL) LIMIT 1',
      )
      .get();
    assert.ok(linkedEmployee);

    const individual = await call('DELETE', `/api/employees/${linkedEmployee.id}`, {
      token: adminToken,
    });
    assert.equal(individual.status, 400);

    const removed = await call('POST', '/api/settings/data/delete', {
      token: adminToken,
      body: { groups: ['employees'] },
    });
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.data.deleted, ['employees']);
    assert.ok(removed.data.detachedEmployeeLinks.entries > 0);
    assert.equal(app.db.prepare('SELECT COUNT(*) AS count FROM employees').get().count, 0);
    assert.equal(
      app.db.prepare('SELECT COUNT(*) AS count FROM entries WHERE employee_id IS NOT NULL').get()
        .count,
      0,
    );
    assert.equal(
      app.db
        .prepare('SELECT COUNT(*) AS count FROM fuel_records WHERE employee_id IS NOT NULL')
        .get().count,
      0,
    );
  });
});

test('kinh doanh chỉ lưu tuyến của mã CRM đã cấp, chỉ sửa điểm lỗi và dùng km VietMap', async (t) => {
  const admin = { token: adminToken };
  const path = '/api/sales-fuel';
  const date = '2026-11-17';
  const code = 'SALES1';
  const missing = 'Không tìm thấy vị trí'.repeat(2);
  const visits = ['Đầu tuyến', missing, missing, 'Cuối tuyến'].map((address, i) => ({
    address,
    time: '1' + i + ':00:00',
  }));
  const items = [code, 'SALES2'].flatMap((id) =>
    visits.map((v) => ({ ...v, date, code: id, name: id })),
  );
  const imported = await call('POST', '/api/crm/import', {
    ...admin,
    body: { fileName: 'sales.xlsx', rows: items },
  });
  assert.equal(imported.data.added, 8);
  for (const crmCode of [code, 'SALES2']) {
    const result = await call('POST', '/api/employees', {
      ...admin,
      body: {
        fullName: crmCode,
        department: 'sales',
        crmCode,
      },
    });
    assert.equal(result.status, 200);
  }
  const account = {
    username: 'sales1',
    fullName: 'Kinh doanh',
    password: 'MatKhau123',
    pages: ['sales_fuel', 'entries', 'fuel', 'dashboard', 'reports_employee'],
  };
  const create = (body) => call('POST', '/api/users', { ...admin, body });
  assert.equal((await create(account)).status, 400);
  const user = await create({ ...account, crmCode: code });
  assert.equal(user.data.crmCode, code);
  assert.deepEqual(user.data.pages, ['sales_fuel', 'reports_sales_fuel']);
  // Tài khoản đã tạo trước khi có báo cáo chỉ lưu quyền tính xăng.
  app.db
    .prepare("DELETE FROM user_pages WHERE user_id=? AND page_key='reports_sales_fuel'")
    .run(user.data.id);
  // Các quyền trộn sẵn trên tài khoản cũ cũng phải bị lọc khi đăng nhập.
  app.db
    .prepare("INSERT INTO user_pages (user_id,page_key) VALUES (?, 'entries')")
    .run(user.data.id);
  assert.equal((await create({ ...account, username: 'sales2', crmCode: code })).status, 400);
  const staff = { token: await login(account.username, account.password) };
  for (const other of ['/api/entries', '/api/fuel', '/api/dashboard', '/api/users']) {
    assert.equal((await call('GET', other, staff)).status, 403, other);
  }
  assert.deepEqual(
    (await call('GET', '/api/me', staff)).data.menu.map((p) => p.key),
    ['sales_fuel', 'reports_sales_fuel'],
  );
  assert.equal((await call('GET', '/api/crm', staff)).status, 403);
  const original = global.fetch;
  t.mock.method(global, 'fetch', async (input, options) => {
    if (String(input).startsWith(baseUrl + '/')) return original(input, options);
    const url = new URL(input);
    if (url.pathname === '/api/search/v4')
      return Response.json([{ ref_id: url.searchParams.get('text') }]);
    if (url.pathname === '/api/place/v4') return Response.json({ lat: 13, lng: 109 });
    if (url.pathname === '/api/route/v4') return Response.json({ paths: [{ distance: 2250 }] });
    return Response.json([]);
  });
  await call('PATCH', '/api/settings/vietmap', { ...admin, body: { key: 'test-sales' } });
  await call('POST', '/api/fuel/prices', {
    ...admin,
    body: { effectiveDate: date, fuelType: 'Xăng E10', region: 'region1', price: 20000 },
  });
  const data = (await call('GET', path, staff)).data;
  assert.deepEqual(data.members, [{ code, name: code }]);
  assert.equal(data.from, date);
  assert.equal(data.to, date);
  assert.equal(data.ownCode, code);
  assert.deepEqual(data.days[0].visits, visits);
  for (const params of [
    '?code=SALES2',
    '/history?code=SALES2',
    '/history?code=SALES2&date=' + date,
  ])
    assert.equal((await call('GET', path + params, staff)).status, 403);
  const vehicle = 'motorcycle';
  const estimate = (fromIndex, toIndex, from, to) =>
    call('POST', path + '/distance', {
      ...staff,
      body: { date, vehicle, fromIndex, toIndex, from, to },
    });
  assert.equal((await estimate(0, 3, 'Tùy ý', visits[3].address)).status, 403);
  const first = await estimate(0, 1, visits[0].address, 'Địa chỉ đúng');
  const last = await estimate(1, 3, 'Địa chỉ đúng', visits[3].address);
  assert.equal(first.data.km, 2.3);
  const leg = {
    date,
    vehicle,
    fromIndex: 0,
    toIndex: 1,
    from: visits[0].address,
    to: 'Địa chỉ đúng',
  };
  const known = (legs) => call('POST', path + '/known-distances', { ...staff, body: { legs } });
  const cached = await known([leg, { ...leg, vehicle: 'truck' }]);
  assert.equal(cached.status, 200);
  assert.equal(cached.data[0].proof, first.data.proof);
  assert.equal(cached.data[1], null);
  assert.equal((await known([{ ...leg, from: 'Tùy ý' }])).status, 403);
  assert.equal(
    (
      await call('POST', path + '/distance', {
        ...staff,
        body: { ...leg, forceRefresh: true },
      })
    ).status,
    403,
  );
  const row = {
    ...data.days[0],
    ...data.profiles.motorcycle,
    vehicle,
    fuelPrice: 20000,
    visits: [
      visits[0],
      { ...visits[1], address: 'Địa chỉ đúng' },
      { ...visits[2], skipped: true },
      visits[3],
    ],
    distances: [first.data.km, last.data.km],
    proofs: [cached.data[0].proof, last.data.proof],
  };
  const save = (changes, auth = staff) =>
    call('POST', path, { ...auth, body: { rows: [{ ...row, ...changes }] } });
  assert.equal((await save({ code: 'SALES2' })).status, 403);
  assert.equal((await save({ distances: [9, 2.3] })).status, 400);
  assert.equal((await save({ proofs: [] })).status, 400);
  assert.equal((await save({ vehicle: 'truck', ...data.profiles.truck })).status, 400);
  assert.equal(
    (await save({ visits: [{ ...visits[0], address: 'Khác' }, ...row.visits.slice(1)] })).status,
    403,
  );
  assert.equal(
    (
      await save({
        visits: [{ ...visits[0], skipped: true }, ...row.visits.slice(1)],
        distances: [2.3],
      })
    ).status,
    403,
  );
  assert.equal((await save({})).data.saved, 1);
  assert.equal((await save({ code: 'SALES2', name: 'SALES2' }, admin)).data.saved, 1);
  assert.deepEqual((await call('GET', path, staff)).data.days[0].visits, visits);
  const history = (await call('GET', path + '/history', staff)).data;
  assert.equal(history.count, 1);
  assert.equal(history.items[0].code, code);
  assert.equal(history.items[0].distanceKm, 4.6);
  assert.equal(history.items[0].proofs, undefined);
  assert.deepEqual(history.members, []);
  const period = 'from=' + date + '&to=' + date;
  const reportPaths = [
    '/api/reports/sales-fuel?' + period,
    '/api/reports/export?type=sales-fuel&' + period,
    '/api/reports/print?type=sales-fuel&' + period,
  ];
  await t.test('báo cáo, Excel và bản in chỉ có lộ trình thuộc mã CRM được cấp', async () => {
    const [view, excel, print] = reportPaths;
    const page = await call('GET', view, staff);
    assert.equal(page.status, 200);
    assert.equal(page.data.ownCode, code);
    assert.deepEqual(page.data.employees, [{ code, name: code }]);
    assert.deepEqual(
      page.data.items.map((item) => item.code),
      [code],
    );
    assert.equal(page.data.summary.employees, 1);
    assert.equal(page.data.summary.routes, 1);
    assert.equal(page.data.summary.totalFee, history.items[0].totalFee);
    const file = await call('GET', excel + '&code=', staff);
    assert.equal(file.status, 200);
    const book = XLSX.read(file.data.contentBase64, { type: 'base64' });
    assert.deepEqual(book.SheetNames, ['Bảng kê xăng']);
    assert.equal(book.Sheets['Bảng kê xăng'].A9.v, 'Nhân viên: SALES1 · SALES1');
    const printed = await call('GET', print + '&code=' + code, staff);
    assert.equal(printed.status, 200);
    assert.equal(printed.data.sheets.length, 1);
    assert.equal(printed.data.sheets[0].rows[8].cells[0].value, 'Nhân viên: SALES1 · SALES1');
    for (const url of reportPaths) {
      assert.equal((await call('GET', url + '&code=SALES2', staff)).status, 403);
      assert.equal((await call('GET', url, { token: staffAToken })).status, 403);
    }
  });
  const month = await call('GET', path + '/history?month=2026-11', staff);
  assert.deepEqual(
    month.data.map((d) => d.code),
    [code],
  );
  for (const method of ['PATCH', 'DELETE'])
    assert.equal(
      (
        await call(method, path + '/' + history.items[0].id, {
          ...staff,
          body: method === 'PATCH' ? row : undefined,
        })
      ).status,
      403,
    );
  await t.test(
    'ưu tiên địa chỉ check-in, dự phòng bằng check-out cùng lượt và giữ quyền sửa đúng điểm',
    async () => {
      const next = '2026-11-18';
      const crm = [
        ['Kho A', 'Không dùng'],
        [missing, 'Kho B'],
        ['Chưa xác định vị trí', 'Không xác định được vị trí'],
        ['', 'Kho D'],
        ['', ''],
      ].map(([address, checkoutAddress], i) => ({
        code,
        name: code,
        date: next,
        time: '1' + i + ':00:00',
        address,
        checkoutAddress,
        activity: 'Ghé thăm ' + (i + 1),
        checkoutAt: next + ' 17:30:00',
      }));
      const imported = await call('POST', '/api/crm/import', {
        ...admin,
        body: { fileName: 'check-out.xlsx', rows: crm },
      });
      assert.equal(imported.data.added, 5);
      const query = '?from=' + next + '&to=' + next + '&code=' + code;
      const [day] = (await call('GET', path + query, staff)).data.days;
      const expected = ['Kho A', 'Kho B', 'Chưa xác định vị trí', 'Kho D', 'Chưa xác định vị trí'];
      assert.deepEqual(
        day.visits,
        crm.map(({ time, activity }, i) => ({ time, address: expected[i], activity })),
      );
      assert.deepEqual((await call('GET', path + query, admin)).data.days, [day]);
      const distance = (fromIndex, toIndex, from, to) =>
        call('POST', path + '/distance', {
          ...staff,
          body: { date: next, vehicle, fromIndex, toIndex, from, to },
        });
      assert.equal((await distance(0, 1, 'Kho A', 'Đổi Kho B')).status, 403);
      assert.equal((await distance(0, 3, 'Kho A', 'Kho D')).status, 403);
      assert.equal((await distance(1, 2, 'Kho B', expected[2])).status, 400);
      const segments = [
        await distance(0, 1, 'Kho A', 'Kho B'),
        await distance(1, 3, 'Kho B', 'Kho D'),
        await distance(3, 4, 'Kho D', 'Sửa tay'),
      ];
      const adjusted = structuredClone(day.visits);
      adjusted[2].skipped = true;
      adjusted[4].address = 'Sửa tay';
      const draft = {
        ...day,
        visits: adjusted,
        distances: segments.map((s) => s.data.km),
        proofs: segments.map((s) => s.data.proof),
      };
      assert.deepEqual(draft.distances, [2.3, 2.3, 2.3]);
      const changed = structuredClone(adjusted);
      changed[1].address = 'Khác';
      assert.equal((await save({ ...draft, visits: changed })).status, 403);
      assert.equal((await save(draft)).data.saved, 1);
      const saved = (await call('GET', path + '/history?date=' + next + '&code=' + code, staff))
        .data;
      assert.deepEqual(saved.visits, adjusted);
      const raw = (await call('GET', '/api/crm' + query, admin)).data.items;
      for (const { time, address, checkoutAddress } of crm) {
        const original = raw.find((v) => v.time === time);
        assert.equal(original.address, address);
        assert.equal(original.checkoutAddress, checkoutAddress);
      }
    },
  );
  const update = (body) => call('PATCH', '/api/users/' + user.data.id, { ...admin, body });
  assert.equal((await update({ pages: [] })).data.crmCode, '');
  assert.equal((await call('GET', path, staff)).status, 403);
  for (const url of reportPaths) assert.equal((await call('GET', url, staff)).status, 403);
  assert.deepEqual((await update({ pages: ['reports_sales_fuel'] })).data.pages, []);
  assert.equal((await update({ pages: account.pages, crmCode: 'SALES2' })).data.crmCode, 'SALES2');
  assert.equal((await call('GET', reportPaths[0], staff)).data.ownCode, 'SALES2');
  assert.equal((await call('GET', path, staff)).data.ownCode, 'SALES2');
  const second = app.db
    .prepare("SELECT employee_id AS id FROM employee_profiles WHERE crm_code='SALES2'")
    .get();
  await call('PATCH', '/api/employees/' + second.id, {
    ...admin,
    body: {
      fullName: 'SALES2',
      department: 'sales',
      crmCode: 'SALES2',
      isActive: false,
    },
  });
  assert.equal((await call('GET', path, staff)).status, 403);
  for (const url of reportPaths) assert.equal((await call('GET', url, staff)).status, 403);
  const archived = (await call('GET', path + '/history', admin)).data;
  assert.ok(archived.items.some((item) => item.code === 'SALES2'));
  assert.ok(!archived.members.some((item) => item.code === 'SALES2'));
});

test('hồ sơ kinh doanh dùng chung mã CRM với thẻ của tài khoản liên kết', async () => {
  const admin = { token: adminToken };
  const add = (body) => call('POST', '/api/employees', { ...admin, body });
  const account = await call('POST', '/api/users', {
    ...admin,
    body: {
      username: 'nvkinhdoanh',
      fullName: 'Nhân viên KD',
      password: 'MatKhau123',
      pages: [],
    },
  });
  const userId = account.data.id;
  const updateUser = (body) => call('PATCH', '/api/users/' + userId, { ...admin, body });
  const input = { fullName: 'Nhân viên KD', department: 'sales', userId };
  await updateUser({ pages: ['entries', 'dashboard', 'fuel'] });
  assert.equal((await add(input)).status, 400);
  const created = await add({ ...input, crmCode: ' kd007 ' });
  assert.equal(created.data.department, 'sales');
  assert.equal(created.data.crmCode, 'KD007');
  const employeeToken = await login('nvkinhdoanh', 'MatKhau123');
  assert.deepEqual((await call('GET', '/api/me', { token: employeeToken })).data.pages, []);
  assert.equal((await add({ ...input, userId: null, crmCode: 'kd007' })).status, 400);
  const importCrm = await call('POST', '/api/crm/import', {
    ...admin,
    body: {
      fileName: 'nhanvien.xlsx',
      rows: ['KD007', 'KD008'].map((code) => ({
        code,
        name: code,
        date: '2026-11-01',
        time: '09:00:00',
        address: 'Văn phòng',
      })),
    },
  });
  assert.equal(importCrm.status, 200);
  const list = (await call('GET', '/api/employees?search=kd007', admin)).data;
  assert.deepEqual(
    list.items.map((item) => item.id),
    [created.data.id],
  );
  assert.ok(list.crmMembers.some((m) => m.code === 'KD007'));
  const user = (await call('GET', '/api/users', admin)).data.items.find((u) => u.id === userId);
  assert.equal(user.profileCrmCode, 'KD007');
  assert.deepEqual(user.pages, []);
  assert.equal((await updateUser({ pages: ['sales_fuel'], crmCode: 'KD008' })).status, 400);
  assert.equal((await updateUser({ pages: ['sales_fuel'] })).data.crmCode, 'KD007');
  assert.deepEqual((await call('GET', '/api/me', { token: employeeToken })).data.pages, [
    'sales_fuel',
    'reports_sales_fuel',
  ]);
  const updateProfile = (changes) =>
    call('PATCH', '/api/employees/' + created.data.id, {
      ...admin,
      body: { ...input, ...changes },
    });
  assert.equal((await updateProfile({ crmCode: 'KD008' })).status, 400);
  assert.equal((await updateProfile({ address: 'Nhà mới' })).data.crmCode, 'KD007');
  await updateUser({ pages: [] });
  const changed = await updateProfile({ department: 'delivery' });
  assert.equal(changed.data.department, 'delivery');
  assert.equal(changed.data.crmCode, '');
});

describe('khôi phục quản trị viên', () => {
  test('mã dùng một lần chỉ khôi phục được trên máy chính', async () => {
    const generated = await call('POST', '/api/settings/recovery-code', {
      token: adminToken,
    });
    assert.equal(generated.status, 200);
    assert.match(generated.data.code, /^NAVIVA-/);

    const recovered = await call('POST', '/api/recover-admin', {
      body: {
        username: 'admin',
        code: generated.data.code,
        password: 'MatKhauMoi987',
      },
    });
    assert.equal(recovered.status, 200);

    const reused = await call('POST', '/api/recover-admin', {
      body: {
        username: 'admin',
        code: generated.data.code,
        password: 'MatKhauKhac987',
      },
    });
    assert.equal(reused.status, 401);
    await login('admin', 'MatKhauMoi987');
  });
});
