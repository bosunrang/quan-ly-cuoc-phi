'use strict';

const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const { transaction } = require('../db.cjs');
const auth = require('../auth.cjs');
const { writeAudit } = require('../audit.cjs');
const { createSafetyBackup, listAutomaticBackups } = require('../automatic-backup.cjs');
const { RESTORE_MAX_BODY_BYTES, badRequest } = require('../http.cjs');
const { invalidateDefaultOverview } = require('./misa.cjs');
const { readSettings, toApi } = require('../settings/identity.cjs');
const { readVietMapKey } = require('../settings/vietmap.cjs');
const { checkVietMapConnection } = require('../fuel/routes.cjs');
const { GROUPS, CLEAR_ORDER } = require('../settings/backup-schema.cjs');
const {
  clearTables,
  withMisaSearchRebuild,
  rowsForBackup,
  restoreData,
  readSqliteBackup,
} = require('../settings/backup.cjs');

const PAGE = 'settings';

/** Chụp dữ liệu hiện tại trước khi khôi phục, nếu máy chủ có thư mục sao lưu. */
async function safetyBackup(c) {
  if (!c.backups?.dir) return null;
  const result = await createSafetyBackup(c.db, c.backups.dbFile, c.backups.dir);
  return result.fileName;
}

function register(router) {
  // Nhận diện chung được dùng cả ở màn đăng nhập. Tách riêng cấu hình VietMap.
  router.get('/api/settings', async (c) =>
    toApi(c.db.prepare('SELECT * FROM app_settings WHERE id = 1').get()),
  );

  router.patch(
    '/api/settings',
    async (c) => {
      c.requirePage(PAGE);
      const settings = readSettings(c.body);

      return transaction(c.db, () => {
        c.db
          .prepare(
            `UPDATE app_settings SET
             company_name = ?, company_address = ?, display_name = ?,
             tagline = ?, logo_data_url = ?, updated_at = ?
           WHERE id = 1`,
          )
          .run(
            settings.companyName,
            settings.companyAddress,
            settings.displayName,
            settings.tagline,
            settings.logoDataUrl,
            new Date().toISOString(),
          );
        writeAudit(c.db, c.user, 'settings.update', 'settings', 1, {
          ...settings,
          logoDataUrl: settings.logoDataUrl ? '[image]' : null,
        });
        return settings;
      });
    },
    { page: PAGE, maxBodyBytes: 4 * 1024 * 1024 },
  );

  router.get('/api/settings/vietmap', async (c) => {
    c.requirePage(PAGE);
    return c.vietmap.status();
  });

  router.post(
    '/api/settings/vietmap/check',
    async (c) => {
      c.requirePage(PAGE);
      const key = c.body.key === undefined ? await c.vietmap.get() : readVietMapKey(c.body.key);
      if (!key) throw badRequest('Không có khóa VietMap khả dụng. Hãy nhập khóa để kiểm tra.');
      return checkVietMapConnection(key);
    },
    { page: PAGE, maxBodyBytes: 4096 },
  );

  router.patch(
    '/api/settings/vietmap',
    async (c) => {
      c.requirePage(PAGE);
      await c.vietmap.save(c.body.key);
      writeAudit(c.db, c.user, 'settings.vietmap_update', 'settings', 1);
      return { source: 'saved' };
    },
    { page: PAGE, maxBodyBytes: 4096 },
  );

  // Mã chỉ hiện đúng một lần để người quản trị cất ở nơi an toàn.
  router.post('/api/settings/recovery-code', async (c) => {
    c.requirePage(PAGE);
    const code = `NAVIVA-${randomBytes(9).toString('base64url')}`;
    const { hash, salt } = await auth.hashPassword(code);
    transaction(c.db, () => {
      c.db
        .prepare(
          `INSERT INTO admin_recovery_code (id, code_hash, code_salt, created_at)
         VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           code_hash = excluded.code_hash,
           code_salt = excluded.code_salt,
           created_at = excluded.created_at`,
        )
        .run(hash, salt, new Date().toISOString());
      writeAudit(c.db, c.user, 'settings.recovery_code_generate', 'security', 1);
    });
    return { code };
  });

  router.get('/api/settings/backup', async (c) => {
    c.requirePage(PAGE);
    return {
      format: 'cuocphi-backup',
      version: 1,
      createdAt: new Date().toISOString(),
      data: rowsForBackup(c.db),
    };
  });

  router.post(
    '/api/settings/backup/restore',
    async (c) => {
      c.requirePage(PAGE);
      const backup = c.body.backup;
      if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
        throw badRequest('Tệp backup không hợp lệ.');
      }
      if (backup.format !== 'cuocphi-backup' || backup.version !== 1 || !backup.data) {
        throw badRequest('Tệp này không phải backup tương thích của Cước phí.');
      }
      const data = backup.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw badRequest('Dữ liệu backup không hợp lệ.');
      }
      const safety = await safetyBackup(c);
      return restoreData(c.db, c.user, data, 'settings.backup_restore', {
        createdAt: backup.createdAt ?? null,
        safetyBackup: safety,
      });
    },
    { page: PAGE, maxBodyBytes: RESTORE_MAX_BODY_BYTES },
  );

  // Bản sao lưu SQLite máy chủ tự tạo mỗi ngày (và trước mỗi lần khôi phục).
  router.get('/api/settings/automatic-backups', async (c) => {
    c.requirePage(PAGE);
    return {
      enabled: Boolean(c.backups.dir),
      verification: c.backups.verification,
      items: listAutomaticBackups(c.backups.dbFile, c.backups.dir),
    };
  });

  router.post('/api/settings/automatic-backups/restore', async (c) => {
    c.requirePage(PAGE);
    if (!c.backups.dir) throw badRequest('Máy chủ này không bật sao lưu tự động.');
    // Chỉ nhận đúng tên file có trong danh sách, không bao giờ ghép đường dẫn
    // từ dữ liệu gửi lên.
    const fileName = String(c.body.fileName ?? '');
    const item = listAutomaticBackups(c.backups.dbFile, c.backups.dir).find(
      (candidate) => candidate.fileName === fileName,
    );
    if (!item) throw badRequest('Không tìm thấy bản sao lưu đã chọn.');
    const data = readSqliteBackup(join(c.backups.dir, item.fileName));
    const safety = await safetyBackup(c);
    return restoreData(c.db, c.user, data, 'settings.automatic_backup_restore', {
      fileName: item.fileName,
      safetyBackup: safety,
    });
  });

  router.post('/api/settings/data/delete', async (c) => {
    c.requirePage(PAGE);
    const requested = Array.isArray(c.body.groups) ? c.body.groups : [];
    const selected = requested.includes('all')
      ? Object.keys(GROUPS)
      : [...new Set(requested.filter((name) => Object.hasOwn(GROUPS, name)))];
    if (selected.length === 0) throw badRequest('Hãy chọn ít nhất một nhóm dữ liệu để xóa.');

    const result = transaction(c.db, () => {
      const detachedEmployeeLinks = { entries: 0, fuelRecords: 0 };
      // Xóa cả nhóm nhân viên là yêu cầu dọn dữ liệu có chủ ý. Phiếu và lịch sử
      // xăng vẫn được giữ, nhưng không còn trỏ đến danh mục nhân viên đã xóa.
      if (selected.includes('employees')) {
        detachedEmployeeLinks.entries = Number(
          c.db.prepare('UPDATE entries SET employee_id = NULL WHERE employee_id IS NOT NULL').run()
            .changes,
        );
        detachedEmployeeLinks.fuelRecords = Number(
          c.db
            .prepare('UPDATE fuel_records SET employee_id = NULL WHERE employee_id IS NOT NULL')
            .run().changes,
        );
      }
      const tables = new Set(selected.flatMap((name) => GROUPS[name]));
      const clear = () =>
        clearTables(
          c.db,
          CLEAR_ORDER.filter((name) => tables.has(name)),
        );
      if (tables.has('misa')) withMisaSearchRebuild(c.db, clear);
      else clear();
      writeAudit(c.db, c.user, 'settings.data_delete', 'data', null, {
        groups: selected,
        detachedEmployeeLinks,
      });
      return { deleted: selected, detachedEmployeeLinks };
    });
    if (selected.includes('misa')) invalidateDefaultOverview(c.db);
    return result;
  });
}

module.exports = { register };
