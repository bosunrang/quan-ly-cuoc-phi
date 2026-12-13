'use strict';

const assert = require('node:assert/strict');
const {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');

const {
  createAutomaticBackup,
  pruneBackups,
  startAutomaticBackups,
  verifyAutomaticBackup,
} = require('../../server/automatic-backup.cjs');
const { createApp } = require('../../server/index.cjs');

test('backup tự động tạo snapshot nhất quán và giữ một bản mỗi ngày', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cost-app-backup-'));
  const dbFile = join(root, 'cost-app.sqlite');
  const backupDir = join(root, 'backups');
  const db = new DatabaseSync(dbFile);

  try {
    db.exec("CREATE TABLE sample(value TEXT); INSERT INTO sample VALUES ('ban-dau')");
    const date = new Date(2026, 9, 1, 8, 30);
    const first = await createAutomaticBackup(db, dbFile, backupDir, { date });
    assert.equal(first.created, true);
    assert.equal(existsSync(first.path), true);
    // Bản tạo thật có mtime hiện tại; cố định về ngày giả lập để kiểm tra dọn backup ổn định.
    utimesSync(first.path, date, date);

    db.exec("UPDATE sample SET value = 'sau-do'");
    const second = await createAutomaticBackup(db, dbFile, backupDir, { date });
    assert.equal(second.created, false);
    assert.equal(second.path, first.path);
    assert.deepEqual(readdirSync(backupDir), ['cost-app-2026-10-01.sqlite']);

    const snapshot = new DatabaseSync(first.path, { readOnly: true });
    assert.equal(snapshot.prepare('SELECT value FROM sample').get().value, 'ban-dau');
    snapshot.close();

    for (let day = 2; day <= 16; day += 1) {
      const simulated = join(backupDir, `cost-app-2026-10-${String(day).padStart(2, '0')}.sqlite`);
      writeFileSync(simulated, 'snapshot');
      const modifiedAt = new Date(2026, 9, day, 8, 30);
      utimesSync(simulated, modifiedAt, modifiedAt);
    }
    pruneBackups(backupDir, 'cost-app', 14);
    const retained = readdirSync(backupDir).sort();
    assert.equal(retained.length, 14);
    assert.equal(retained[0], 'cost-app-2026-10-03.sqlite');
    assert.equal(retained.at(-1), 'cost-app-2026-10-16.sqlite');
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('máy chủ thử khôi phục tách biệt, không sửa bản gốc, không dọn bản cũ khi kiểm tra lỗi', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cost-restore-check-'));
  const dbFile = join(root, 'test.sqlite');
  const dir = join(root, 'backup');
  const app = createApp({ dbFile, staticRoot: null });
  let scheduler;
  try {
    app.db.exec(`INSERT INTO entries(entry_date,customer,transport_fee,created_by,created_at,updated_at)
      VALUES('2026-01-01','Khách thử',15000,1,'2026-01-01','2026-01-01')`);
    scheduler = startAutomaticBackups(app.db, dbFile, dir);
    const saved = await scheduler.run();
    assert.equal(scheduler.verification.status, 'ok');
    const original = readFileSync(saved.path);
    app.db.exec('UPDATE entries SET transport_fee=25000');
    await verifyAutomaticBackup(saved.path);
    assert.deepEqual(readFileSync(saved.path), original);
    assert.equal(app.db.prepare('SELECT transport_fee FROM entries').get().transport_fee, 25000);
    const date = new Date(2025, 0, 1);
    const badPath = join(dir, 'test-2025-01-01.sqlite');
    writeFileSync(badPath, 'backup hỏng');
    await assert.rejects(
      createAutomaticBackup(app.db, dbFile, dir, {
        date,
        retention: 1,
        verify: verifyAutomaticBackup,
      }),
      /Không đọc được bản sao lưu/,
    );
    assert.equal(existsSync(saved.path), true);
    assert.equal(readFileSync(badPath, 'utf8'), 'backup hỏng');
  } finally {
    await scheduler?.stop();
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
