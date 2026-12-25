'use strict';

const { workerData, parentPort } = require('node:worker_threads');
const { BACKUP_TABLES } = require('./backup-schema.cjs');
const { withBackupCopy, rowsForBackup, restoreData } = require('./backup.cjs');

function checkDatabase(db) {
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') {
    throw new Error('Kiểm tra tính toàn vẹn SQLite không đạt.');
  }
  if (db.prepare('PRAGMA foreign_key_check').get()) {
    throw new Error('Có liên kết dữ liệu không hợp lệ.');
  }
}

// Không nhận kết nối hoặc đường dẫn CSDL đang chạy. Khôi phục bằng đúng
// hàm của màn hình Cài đặt, chỉ trên bản sao tạm còn đủ tài khoản gốc.
withBackupCopy(workerData.file, (db) => {
  checkDatabase(db);
  const admin = db.prepare('SELECT id FROM users WHERE is_admin = 1 LIMIT 1').get();
  const data = rowsForBackup(db);
  restoreData(db, admin, data, 'backup.verify', {});
  checkDatabase(db);
  for (const [key, { table }] of Object.entries(BACKUP_TABLES)) {
    if (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n !== data[key].length) {
      throw new Error(`Sai số dòng sau khi khôi phục bảng ${table}.`);
    }
  }
  for (const [index, key] of [
    ['entry_search', 'entries'],
    ['misa_search', 'misa'],
    ['crm_search', 'crm'],
  ]) {
    db.exec(`INSERT INTO ${index}(${index}) VALUES ('integrity-check')`);
    if (db.prepare(`SELECT COUNT(*) AS n FROM ${index}`).get().n !== data[key].length) {
      throw new Error(`Không dựng được chỉ mục ${index}.`);
    }
  }
});
parentPort.postMessage(true);
