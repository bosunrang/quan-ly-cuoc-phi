'use strict';

/** Khôi phục từ bản sao lưu SQLite máy chủ tự tạo, ngay trong ứng dụng. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const { createApp } = require('../../server/index.cjs');
const { openDatabase, SCHEMA_VERSION } = require('../../server/db.cjs');
const { createAutomaticBackup } = require('../../server/automatic-backup.cjs');

let app;
let baseUrl;
let workDir;
let backupDir;
let adminToken;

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
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

const customerNames = async () =>
  (await call('GET', '/api/customers?page=1&limit=50', { token: adminToken })).data.items
    .map((item) => item.customerName)
    .sort();

before(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'cuocphi-auto-restore-'));
  backupDir = join(workDir, 'backups');
  app = createApp({
    dbFile: join(workDir, 'cost-app.sqlite'),
    staticRoot: null,
    automaticBackupDir: backupDir,
  });
  const address = await app.listen(0, '127.0.0.1');
  baseUrl = `http://127.0.0.1:${address.port}`;
  const login = await call('POST', '/api/login', {
    body: { username: app.seeded.username, password: app.seeded.password },
  });
  await call('POST', '/api/me/initial-password', {
    token: login.data.token,
    body: { newPassword: 'MatKhauAdmin123' },
  });
  adminToken = login.data.token;
});

after(async () => {
  await app.close();
  rmSync(workDir, { recursive: true, force: true });
});

test('web thêm liên kết CRM mà desktop 48 vẫn mở được, sau đó nâng cấp giữ lịch sử', () => {
  const file = join(workDir, 'web-desktop.sqlite');
  const old = openDatabase(file);
  old.exec(
    'DROP TABLE sales_fuel_access; DROP TABLE sales_fuel; DROP TABLE employee_profiles; DROP TABLE crm_visits; PRAGMA user_version = 48',
  );
  old.close();
  const web = openDatabase(file, { sharedDesktop: true });
  assert.equal(web.prepare('PRAGMA user_version').get().user_version, 48);
  web.exec(`INSERT INTO sales_fuel(entry_date,crm_code,full_name,home,vehicle,detail,created_at)
    VALUES ('2026-12-18','TEST','Thử','Nhà','motorcycle','{}','2026-12-18')`);
  web.close();
  for (const sharedDesktop of [true, false]) {
    const db = openDatabase(file, { sharedDesktop });
    assert.equal(
      db.prepare('PRAGMA user_version').get().user_version,
      sharedDesktop ? 48 : SCHEMA_VERSION,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sales_fuel_access').get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM crm_visits').get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sales_fuel').get().n, 1);
    db.close();
  }
});

test('chỉ mục CRM nhận dữ liệu cũ và theo dõi thay đổi sau khi mở chung với desktop', () => {
  const file = join(workDir, 'crm-v51.sqlite');
  const old = openDatabase(file);
  old.exec(`DROP TRIGGER crm_search_insert; DROP TRIGGER crm_search_update;
    DROP TRIGGER crm_search_delete; DROP TABLE crm_search; DROP INDEX crm_list_idx;
    PRAGMA user_version = 51;
    INSERT INTO crm_visits(crm_code,full_name,visit_date,visit_time,address,activity,
      checkout_at,checkout_address,source_file,imported_at)
    VALUES('KD1','Đỗ Ánh','2026-12-18','09:00:00','Đường Trần Phú','Thăm','','','file','')`);
  old.close();
  for (const sharedDesktop of [true, true, false]) {
    const db = openDatabase(file, { sharedDesktop });
    try {
      assert.equal(
        db.prepare('PRAGMA user_version').get().user_version,
        sharedDesktop ? 51 : SCHEMA_VERSION,
      );
      const hits = (term) =>
        db.prepare('SELECT count(*) AS n FROM crm_search WHERE crm_search MATCH ?').get(term).n;
      assert.equal(hits('"duong tran"'), 1);
      assert.equal(hits('"do anh"'), 1);
      if (!sharedDesktop) {
        db.exec("UPDATE crm_visits SET address='Huế'");
        assert.equal(hits('"duong tran"'), 0);
        assert.equal(hits('hue'), 1);
        db.exec('DELETE FROM crm_visits');
        assert.equal(hits('hue'), 0);
      }
    } finally {
      db.close();
    }
  }
});

test('khôi phục bản sao lưu tự động, có bản chụp an toàn để hoàn tác', async () => {
  await call('POST', '/api/customers', { token: adminToken, body: { customerName: 'Khách Cũ' } });
  // Bản sao lưu "hôm qua" chỉ có Khách Cũ.
  const daily = await createAutomaticBackup(app.db, join(workDir, 'cost-app.sqlite'), backupDir, {
    date: new Date(2026, 9, 1, 8, 0),
  });
  await call('POST', '/api/customers', { token: adminToken, body: { customerName: 'Khách Mới' } });
  assert.deepEqual(await customerNames(), ['Khách Cũ', 'Khách Mới']);

  const list = await call('GET', '/api/settings/automatic-backups', { token: adminToken });
  assert.equal(list.status, 200);
  assert.equal(list.data.enabled, true);
  const item = list.data.items.find((backup) => backup.date === '2026-10-01');
  assert.equal(item.date, '2026-10-01');
  assert.ok(daily.path.endsWith(item.fileName));

  const restored = await call('POST', '/api/settings/automatic-backups/restore', {
    token: adminToken,
    body: { fileName: item.fileName },
  });
  assert.equal(restored.status, 200);
  assert.deepEqual(await customerNames(), ['Khách Cũ']);

  // Bản chụp ngay trước khi khôi phục vẫn còn dữ liệu cũ, khôi phục lại được.
  const afterList = await call('GET', '/api/settings/automatic-backups', { token: adminToken });
  const safety = afterList.data.items.find((backup) => backup.kind === 'before-restore');
  assert.ok(safety, 'phải có bản chụp trước khi khôi phục');
  const undo = await call('POST', '/api/settings/automatic-backups/restore', {
    token: adminToken,
    body: { fileName: safety.fileName },
  });
  assert.equal(undo.status, 200);
  assert.deepEqual(await customerNames(), ['Khách Cũ', 'Khách Mới']);

  const audit = app.db
    .prepare('SELECT action, detail FROM audit_log ORDER BY id DESC LIMIT 1')
    .get();
  assert.equal(audit.action, 'settings.automatic_backup_restore');
  assert.equal(JSON.parse(audit.detail).fileName, safety.fileName);
});

test('chỉ nhận đúng tên file trong danh sách, không nhận đường dẫn', async () => {
  for (const fileName of ['../cost-app.sqlite', 'cost-app.sqlite', '', 'C:\\Windows\\win.ini']) {
    const result = await call('POST', '/api/settings/automatic-backups/restore', {
      token: adminToken,
      body: { fileName },
    });
    assert.equal(result.status, 400, fileName);
  }
  // Không có tệp tạm nào bị bỏ lại trong thư mục sao lưu.
  assert.equal(
    readdirSync(backupDir).some((name) => name.includes('.tmp-')),
    false,
  );
});

test('nhân viên không xem hay khôi phục được bản sao lưu', async () => {
  const user = await call('POST', '/api/users', {
    token: adminToken,
    body: {
      username: 'nhanvien',
      fullName: 'Nhân viên',
      password: 'MatKhau123',
      pages: ['entries'],
    },
  });
  assert.equal(user.status, 200);
  const staff = await call('POST', '/api/login', {
    body: { username: 'nhanvien', password: 'MatKhau123' },
  });
  assert.equal(
    (await call('GET', '/api/settings/automatic-backups', { token: staff.data.token })).status,
    403,
  );
  assert.equal(
    (
      await call('POST', '/api/settings/automatic-backups/restore', {
        token: staff.data.token,
        body: { fileName: 'x' },
      })
    ).status,
    403,
  );
});
