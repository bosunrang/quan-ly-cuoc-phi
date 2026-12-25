'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { canSeeEveryone, ownEmployeeScopeId } = require('../permissions.cjs');
const { badRequest, notFound, isIsoDate } = require('../http.cjs');
const { recipientList } = require('./catalog.cjs');
const { misaOrderUsage, dateOffset, formatQuantity, shortProductName } = require('./misa.cjs');
const { PAGE, toApi, loadOwned } = require('./records.cjs');

const MAX_LIMIT = 500;

function registerEntryQueries(router) {
  router.get('/api/entries', async (c) => {
    c.requirePage(PAGE);

    const params = [];
    const where = ['1 = 1'];

    // Nhân viên xem mọi phiếu được giao cho hồ sơ nhân viên của mình, kể cả
    // phiếu do Admin nhập hộ. Quyền sửa/xóa vẫn chỉ dựa vào người tạo phiếu.
    if (!canSeeEveryone(c.user)) {
      where.push('e.employee_id = ?');
      params.push(ownEmployeeScopeId(c.db, c.user));
    } else if (c.query.createdBy) {
      where.push('e.created_by = ?');
      params.push(Number(c.query.createdBy));
    }

    if (canSeeEveryone(c.user) && c.query.employeeId) {
      const employeeId = Number(c.query.employeeId);
      if (!Number.isInteger(employeeId) || employeeId < 1) {
        throw badRequest('Nhân viên phụ trách không hợp lệ.');
      }
      where.push('e.employee_id = ?');
      params.push(employeeId);
    }

    if (c.query.from && !isIsoDate(c.query.from)) {
      throw badRequest('Từ ngày không hợp lệ.');
    }
    if (c.query.from) {
      where.push('e.entry_date >= ?');
      params.push(c.query.from);
    }
    if (c.query.to && !isIsoDate(c.query.to)) {
      throw badRequest('Đến ngày không hợp lệ.');
    }
    if (c.query.to) {
      where.push('e.entry_date <= ?');
      params.push(c.query.to);
    }
    // Tìm không phân biệt dấu, hoa/thường và Đ/đ như trang Khách hàng. Chuẩn
    // hóa cũng bỏ ký tự đặc biệt nên "%" hay "_" không còn khớp mọi phiếu.
    const search = normalizeSearchText(String(c.query.search ?? '').slice(0, 100));
    const shortMatch = 'instr(customer, ?) OR instr(carrier, ?) OR instr(recipient, ?)';
    const filters = where.join(' AND ');
    let clause = filters;
    if (search.length >= 3) {
      // Cụm từ nguyên văn giữ cách tìm một phần tên, cả khi có dấu cách.
      clause += ' AND e.id IN (SELECT rowid FROM entry_search WHERE entry_search MATCH ?)';
      params.push(`"${search}"`);
    } else if (search) {
      // Trigram cần ít nhất ba ký tự. Tên ngắn vẫn tìm được trên dữ liệu đã chuẩn hóa.
      clause += ` AND e.id IN (SELECT rowid FROM entry_search WHERE ${shortMatch})`;
      params.push(search, search, search);
    }

    const limit = Math.min(Math.max(Number(c.query.limit) || 25, 1), MAX_LIMIT);
    const offset = Math.max(Number(c.query.offset) || 0, 0);

    const summary = c.db
      .prepare(
        `SELECT COUNT(*) AS count, COALESCE(SUM(e.total_fee + e.other_fee), 0) AS total,
                COALESCE(SUM(e.transport_fee + e.gate_fee), 0) AS shipping_total
           FROM entries e WHERE ${clause}`,
      )
      .get(...params);
    // Khi từ khóa ngắn khớp nhiều phiếu, tránh quét lại toàn bộ bảng tìm kiếm
    // để lấy một trang đầu. Giữ nguyên các điều kiện quyền và bộ lọc trước đó.
    if (search && search.length < 3 && summary.count > 2000 && offset < 500) {
      clause = `${filters} AND EXISTS (SELECT 1 FROM entry_search WHERE rowid=e.id AND (${shortMatch}))`;
    }
    // Lấy id của trang trước (MATERIALIZED để LIMIT/OFFSET dạng tham số vẫn
    // chỉ đọc đúng một trang), rồi mới nối bảng.
    const rows =
      offset >= summary.count
        ? []
        : c.db
            .prepare(
              `WITH page AS MATERIALIZED (
         SELECT e.id FROM entries e
          WHERE ${clause}
          ORDER BY e.entry_date DESC, e.id DESC
          LIMIT ? OFFSET ?
       )
       SELECT e.*, u.full_name AS created_by_name, employees.full_name AS employee_name
           FROM entries e
           JOIN users u ON u.id = e.created_by
           LEFT JOIN employees ON employees.id = e.employee_id
          WHERE e.id IN (SELECT id FROM page)
          ORDER BY e.entry_date DESC, e.id DESC`,
            )
            .all(...params, limit, offset);

    return {
      items: rows.map((row) => toApi(row, c.user)),
      count: Number(summary.count),
      total: Number(summary.total),
      shippingTotal: Number(summary.shipping_total),
      scope: canSeeEveryone(c.user) ? 'all' : 'own',
    };
  });

  // Chỉ trả về cờ cảnh báo, không làm lộ phiếu của người khác. Nhân viên cần
  // thấy ngay ô giải trình khi trùng ngày gửi và khách hàng; Admin được phép
  // chủ động lưu nên không bị nhắc cảnh báo này.
  router.get('/api/entries/duplicate-check', async (c) => {
    c.requirePage(PAGE);
    const entryDate = String(c.query.entryDate ?? '').trim();
    const customer = String(c.query.customer ?? '').trim();
    const deliveryMethod = c.query.deliveryMethod ?? 'carrier';
    if (!['carrier', 'direct'].includes(deliveryMethod))
      throw badRequest('Hình thức giao không hợp lệ.');
    const excludedEntryId = Number(c.query.excludeId) || 0;
    if (
      canSeeEveryone(c.user) ||
      !isIsoDate(entryDate) ||
      !customer ||
      !Number.isInteger(excludedEntryId) ||
      excludedEntryId < 0
    ) {
      return { duplicate: false };
    }
    const duplicate = c.db
      .prepare(
        `SELECT 1 FROM entries
        WHERE entry_date = ?
          AND customer_key = ?
          AND delivery_method = ?
          AND id <> ?
        LIMIT 1`,
      )
      .get(entryDate, normalizeSearchText(customer), deliveryMethod, excludedEntryId);
    return { duplicate: Boolean(duplicate) };
  });

  router.get('/api/entries/form-options', async (c) => {
    c.requirePage(PAGE);
    const customers = c.db
      .prepare(
        `SELECT customers.id, customers.customer_name,
              COALESCE(NULLIF(customers.customer_code, ''), (
                SELECT customer_code FROM misa_rows
                 WHERE misa_rows.customer_key = customers.customer_key
                   AND customer_code <> ''
                 ORDER BY document_date DESC, id DESC LIMIT 1
              ), '') AS customer_code,
              COALESCE(
                (
                  SELECT province_city FROM misa_rows
                   WHERE customers.customer_code <> ''
                     AND misa_rows.customer_code = customers.customer_code COLLATE NOCASE
                     AND province_city <> ''
                   ORDER BY document_date DESC, id DESC LIMIT 1
                ),
                (
                  SELECT province_city FROM misa_rows
                   WHERE misa_rows.customer_key = customers.customer_key
                     AND province_city <> ''
                   ORDER BY document_date DESC, id DESC LIMIT 1
                ),
                ''
              ) AS province_city
         FROM customers
        ORDER BY customers.customer_name COLLATE NOCASE, customers.id`,
      )
      .all();
    const employees = c.db
      .prepare(
        `SELECT employees.id, employees.user_id, employees.full_name
       FROM employees
       WHERE employees.is_active = 1
       ORDER BY employees.full_name COLLATE NOCASE, employees.id`,
      )
      .all();
    const carriers = c.db
      .prepare(
        `SELECT id, name FROM carriers
       WHERE is_active = 1
       ORDER BY name COLLATE NOCASE, id`,
      )
      .all();
    return {
      currentUserId: c.user.id,
      currentUserName: c.user.full_name,
      isAdmin: canSeeEveryone(c.user),
      customers: customers.map((row) => ({
        id: row.id,
        name: row.customer_name,
        customerCode: row.customer_code,
        provinceCity: row.province_city,
      })),
      carriers: canSeeEveryone(c.user)
        ? carriers.map((row) => ({ id: row.id, name: row.name }))
        : [],
      employees: employees.map((row) => ({ id: row.id, userId: row.user_id, name: row.full_name })),
    };
  });

  router.get('/api/entries/customer-context', async (c) => {
    c.requirePage(PAGE);
    const customerId = Number(c.query.customerId);
    const customer = c.db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
    if (!customer) throw notFound('Không tìm thấy khách hàng.');
    const carriers = c.db
      .prepare(
        `SELECT carriers.id, carriers.name
       FROM carrier_customers INNER JOIN carriers ON carriers.id = carrier_customers.carrier_id
       WHERE carrier_customers.customer_id = ? AND carriers.is_active = 1
       ORDER BY carriers.name COLLATE NOCASE, carriers.id`,
      )
      .all(customer.id);
    const preferred = carriers.find(
      (carrier) => normalizeSearchText(carrier.name) === normalizeSearchText(customer.carrier),
    );
    return {
      customer: {
        id: customer.id,
        name: customer.customer_name,
        recipient: customer.recipient,
        address: customer.address,
      },
      carriers,
      recipients: recipientList(customer.recipient),
      defaultCarrierId: preferred?.id ?? (carriers.length === 1 ? carriers[0].id : null),
    };
  });

  router.get('/api/entries/misa-orders', async (c) => {
    c.requirePage(PAGE);
    const customerId = Number(c.query.customerId);
    const endDate = String(c.query.endDate ?? '').trim();
    if (!isIsoDate(endDate)) throw badRequest('Ngày gửi không hợp lệ.');
    const excludedEntryId = c.query.excludeId == null ? 0 : Number(c.query.excludeId);
    if (!Number.isSafeInteger(excludedEntryId) || excludedEntryId < 0) {
      throw badRequest('Phiếu giao hàng không hợp lệ.');
    }
    if (excludedEntryId) loadOwned(c.db, c.user, excludedEntryId);
    const customer = c.db
      .prepare('SELECT customer_name, customer_code FROM customers WHERE id = ?')
      .get(customerId);
    if (!customer) throw notFound('Không tìm thấy khách hàng.');
    const readRowsBy = (column, value) =>
      c.db
        .prepare(
          `SELECT document_date, product_name, SUM(quantity_sold) AS quantity
       FROM misa_rows
       WHERE document_date BETWEEN ? AND ? AND ${column} = ? COLLATE NOCASE
         AND vn_normalize(product_name) <> 'nhiet ke'
       GROUP BY document_date, product_name
       ORDER BY document_date DESC, product_name COLLATE NOCASE`,
        )
        .all(dateOffset(endDate, -19), endDate, value);
    // Mã khách hàng là khóa liên kết ổn định với MISA. Chỉ quay về
    // so khớp tên cho dữ liệu cũ/chưa có mã, hoặc khi mã chưa tồn tại trong MISA.
    let rows = customer.customer_code ? readRowsBy('customer_code', customer.customer_code) : [];
    if (!rows.length) {
      rows = readRowsBy('customer_key', normalizeSearchText(customer.customer_name));
    }
    const groups = new Map();
    for (const row of rows) {
      const key = row.document_date;
      const items = groups.get(key)?.items ?? [];
      items.push({ productName: row.product_name, quantity: Number(row.quantity) });
      groups.set(key, { documentDate: row.document_date, documentCode: '', items });
    }
    const used = misaOrderUsage(
      c.db,
      customerId,
      normalizeSearchText(customer.customer_name),
      dateOffset(endDate, -19),
      endDate,
      excludedEntryId,
    );
    return {
      items: [...groups.values()].map(({ documentDate, documentCode, items }) => ({
        documentDate,
        documentCode,
        used: used.has(documentDate),
        usedOn: used.get(documentDate) ?? null,
        items,
        totalQuantity: items.reduce((total, item) => total + item.quantity, 0),
        note: items
          .map((item) => `${formatQuantity(item.quantity)} ${shortProductName(item.productName)}`)
          .join(' + '),
      })),
    };
  });

  router.get('/api/entries/rates', async (c) => {
    c.requirePage(PAGE);
    const customerId = Number(c.query.customerId);
    const carrierId = Number(c.query.carrierId);
    const assigned = c.db
      .prepare('SELECT 1 FROM carrier_customers WHERE carrier_id = ? AND customer_id = ?')
      .get(carrierId, customerId);
    if (!assigned) throw badRequest('Nhà xe chưa được gán cho khách hàng này.');
    const rows = c.db
      .prepare(
        `SELECT id, spec, is_default, transport_fee, gate_fee, note
       FROM carrier_customer_rates WHERE carrier_id = ? AND customer_id = ?
       ORDER BY is_default ASC, spec COLLATE NOCASE, id`,
      )
      .all(carrierId, customerId);
    return {
      items: rows.map((row) => ({
        id: row.id,
        spec: row.spec,
        isDefault: Boolean(row.is_default),
        transportFee: row.transport_fee,
        gateFee: row.gate_fee,
        note: row.note,
      })),
    };
  });
}

module.exports = { registerEntryQueries };
