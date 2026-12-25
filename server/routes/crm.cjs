'use strict';
const { transaction, normalizeSearchText, databaseVersion } = require('../db.cjs');
const { isIsoDate, badRequest, IMPORT_MAX_BODY_BYTES } = require('../http.cjs');
const { writeAudit } = require('../audit.cjs');
const { text, dates } = require('../validation.cjs');

const PAGE = 'crm';
const fields = `crm_code AS code, full_name AS name, visit_date AS date, visit_time AS time,
  address, activity, checkout_at AS checkoutAt, checkout_address AS checkoutAddress`;

const memberLists = new WeakMap();
function members(db) {
  const version = databaseVersion(db);
  const cached = memberLists.get(db);
  if (cached?.version === version) return cached.items;
  const items = db
    .prepare(`SELECT codes.crm_code AS code, (
      SELECT full_name FROM crm_visits WHERE crm_code=codes.crm_code
      ORDER BY visit_date DESC, visit_time DESC, id DESC LIMIT 1
    ) AS name FROM (SELECT DISTINCT crm_code FROM crm_visits) codes ORDER BY name, code`)
    .all();
  memberLists.set(db, { version, items });
  return items;
}

function inspectRows(db, rows) {
  if (!Array.isArray(rows) || !rows.length) throw badRequest('File không có lượt check-in.');
  const seen = new Set();
  const check = db.prepare(
    'SELECT 1 FROM crm_visits WHERE crm_code=? AND visit_date=? AND visit_time=? AND address=?',
  );
  const names = new Map();
  return rows.map((item, index) => {
    if (
      !isIsoDate(item?.date) ||
      typeof item.time !== 'string' ||
      !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(item.time)
    )
      throw badRequest(`Ngày hoặc giờ check-in không hợp lệ ở dòng ${index + 1}.`);
    const code = text(item.code, 'mã CRM', { required: true, max: 100 }).toUpperCase();
    const name = text(item.name, 'tên nhân viên', { required: true, max: 200 });
    const address = text(item.address, 'địa chỉ check-in', { max: 500 }).replace(/\s+/g, ' ');
    if (names.has(code) && names.get(code) !== name)
      throw badRequest(`Mã ${code} có nhiều tên trong cùng tệp.`);
    names.set(code, name);
    const values = [code, item.date, item.time, address];
    const key = JSON.stringify(values);
    const duplicate = seen.has(key) || Boolean(check.get(...values));
    seen.add(key);
    return {
      code,
      name,
      address,
      date: item.date,
      time: item.time,
      activity: text(item.activity, 'hoạt động', { max: 1000 }),
      checkoutAt: text(item.checkoutAt, 'giờ check-out', { max: 32 }),
      checkoutAddress: text(item.checkoutAddress, 'địa chỉ check-out', { max: 1000 }),
      status: duplicate ? 'duplicate' : 'ready',
    };
  });
}

function register(router) {
  router.get('/api/crm', async (c) => {
    c.requirePage(PAGE);
    const [from, to] = dates(c.query);
    const values = [from, to];
    let where = 'WHERE visit_date BETWEEN ? AND ?';
    if (c.query.code) {
      where += ' AND crm_code=?';
      values.push(c.query.code);
    }
    const query = normalizeSearchText(c.query.search).slice(0, 150);
    // Trigram cần ít nhất ba ký tự. Từ ngắn vẫn tìm chuỗi con trên văn bản đã bỏ dấu.
    const match = query.length >= 3 ? 'crm_search MATCH ?' : 'instr(search_text, ?) > 0';
    const term = query.length >= 3 ? `"${query}"` : query;
    const all = !c.query.from && !c.query.to && !c.query.code;
    const search = ` AND id IN (SELECT rowid FROM crm_search WHERE ${match})`;
    const atVisit =
      ' AND EXISTS (SELECT 1 FROM crm_search WHERE rowid=crm_visits.id AND instr(search_text, ?) > 0)';
    let count;
    if (!query && all) {
      count = c.db.prepare('SELECT count(*) AS n FROM crm_visits').get().n;
    } else if (query && all) {
      count = c.db.prepare(`SELECT count(*) AS n FROM crm_search WHERE ${match}`).get(term).n;
      // Với nhiều kết quả, duyệt theo thứ tự hiển thị và dừng ngay khi đủ một trang.
      where += count > 2000 ? atVisit : search;
      values.push(count > 2000 ? query : term);
    } else {
      if (query) {
        // Khoanh vùng theo nhân viên trước khi dò địa chỉ phổ biến.
        where += c.query.code ? atVisit : search;
        values.push(c.query.code ? query : term);
      }
      count = c.db.prepare(`SELECT count(*) AS n FROM crm_visits ${where}`).get(...values).n;
    }
    const pageSize = 50;
    const page = Math.max(
      1,
      Math.min(Math.ceil(count / pageSize), parseInt(c.query.page, 10) || 1),
    );
    // Đọc từ đầu gần nhất của chỉ mục, kể cả khi trang cuối chưa đủ 50 dòng.
    const start = (page - 1) * pageSize;
    const size = Math.min(pageSize, count - start);
    const tail = count - start - size;
    const backwards = tail < start;
    const order = backwards
      ? 'visit_date ASC,full_name DESC,visit_time DESC,id DESC'
      : 'visit_date DESC,full_name,visit_time,id';
    const items =
      count === 0
        ? []
        : c.db
            .prepare(`SELECT id, ${fields} FROM crm_visits ${where}
      ORDER BY ${order} LIMIT ? OFFSET ?`)
            .all(...values, size, backwards ? tail : start);
    if (backwards) items.reverse();
    const lastImport = c.db
      .prepare(
        'SELECT source_file AS fileName, imported_at AS importedAt FROM crm_visits ORDER BY id DESC LIMIT 1',
      )
      .get();
    return { items, count, page, pageSize, members: members(c.db), lastImport: lastImport ?? null };
  });

  const options = { page: PAGE, maxBodyBytes: IMPORT_MAX_BODY_BYTES };
  router.post(
    '/api/crm/preview',
    async (c) => {
      c.requirePage(PAGE);
      return { statuses: inspectRows(c.db, c.body.rows).map((r) => r.status) };
    },
    options,
  );
  router.post(
    '/api/crm/import',
    async (c) => {
      c.requirePage(PAGE);
      const file = text(c.body.fileName, 'tên tệp', { required: true, max: 300 });
      return transaction(c.db, () => {
        const rows = inspectRows(c.db, c.body.rows);
        const at = new Date().toISOString();
        // Một câu lệnh cho mỗi lô để SQLite gộp cập nhật chỉ mục FTS.
        const batchSize = 80;
        const statement = (n) =>
          c.db.prepare(`INSERT INTO crm_visits
        (crm_code,full_name,visit_date,visit_time,address,activity,checkout_at,checkout_address,source_file,imported_at,imported_by)
        VALUES ${Array(n).fill('(?,?,?,?,?,?,?,?,?,?,?)').join(',')}
        ON CONFLICT(crm_code,visit_date,visit_time,address) DO NOTHING`);
        const ready = rows.filter((row) => row.status === 'ready');
        const batch = ready.length >= batchSize ? statement(batchSize) : null;
        let added = 0;
        for (let i = 0; i < ready.length; i += batchSize) {
          const part = ready.slice(i, i + batchSize);
          const insert = part.length === batchSize ? batch : statement(part.length);
          const values = part.flatMap((row) => [
            row.code,
            row.name,
            row.date,
            row.time,
            row.address,
            row.activity,
            row.checkoutAt,
            row.checkoutAddress,
            file,
            at,
            c.user.id,
          ]);
          added += insert.run(...values).changes;
        }
        const result = { added, duplicates: rows.length - added };
        writeAudit(c.db, c.user, 'crm.import', PAGE, null, result);
        return result;
      });
    },
    options,
  );
}

module.exports = { register, members, dates };
