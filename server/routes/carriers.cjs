'use strict';

const { transaction } = require('../db.cjs');
const { refreshCustomerCarrier } = require('../carrier-links.cjs');
const { writeAudit } = require('../audit.cjs');
const { badRequest, notFound } = require('../http.cjs');
const { readInput, load } = require('../carriers/validation.cjs');
const { registerExcelRoutes } = require('../carriers/excel.cjs');
const { registerRateRoutes } = require('../carriers/rates.cjs');

const PAGE = 'carriers';

function toApi(row, assignedCustomerIds = []) {
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    phone: row.phone,
    address: row.address,
    deliveryPoint: row.delivery_point,
    schedule: row.schedule,
    note: row.note,
    isActive: Boolean(row.is_active),
    assignedCustomerIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toCustomerApi(row) {
  return {
    id: row.id,
    customerName: row.customer_name,
    customerCode: row.customer_code,
    carrier: row.carrier,
    address: row.address,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function ensureAvailable(db, key, ignoreId = null) {
  const row = ignoreId
    ? db.prepare('SELECT id FROM carriers WHERE carrier_key = ? AND id <> ?').get(key, ignoreId)
    : db.prepare('SELECT id FROM carriers WHERE carrier_key = ?').get(key);
  if (row) throw badRequest('Tên nhà xe này đã có trong danh sách.');
}

function carrierIds(db) {
  const links = db.prepare('SELECT carrier_id, customer_id FROM carrier_customers').all();
  const result = new Map();
  for (const link of links) {
    const ids = result.get(link.carrier_id) ?? [];
    ids.push(link.customer_id);
    result.set(link.carrier_id, ids);
  }
  return result;
}

function register(router) {
  registerExcelRoutes(router, PAGE);
  registerRateRoutes(router, PAGE);

  router.get('/api/carriers', async (c) => {
    c.requirePage(PAGE);
    const rows = c.db
      .prepare('SELECT * FROM carriers ORDER BY is_active DESC, name COLLATE NOCASE')
      .all();
    const ids = carrierIds(c.db);
    const totalCustomers = Number(
      c.db.prepare('SELECT COUNT(*) AS count FROM customers').get().count,
    );
    const linkedCustomers = Number(
      c.db.prepare('SELECT COUNT(DISTINCT customer_id) AS count FROM carrier_customers').get()
        .count,
    );
    return {
      items: rows.map((row) => toApi(row, ids.get(row.id) ?? [])),
      activeCount: rows.filter((row) => row.is_active).length,
      linkCount: Number(
        c.db.prepare('SELECT COUNT(*) AS count FROM carrier_customers').get().count,
      ),
      unassignedCustomerCount: Math.max(0, totalCustomers - linkedCustomers),
    };
  });

  router.get('/api/carriers/:id/customers', async (c) => {
    c.requirePage(PAGE);
    const carrier = load(c.db, Number(c.params.id));
    const rows = c.db
      .prepare(
        `SELECT customers.*
       FROM carrier_customers
       INNER JOIN customers ON customers.id = carrier_customers.customer_id
       WHERE carrier_customers.carrier_id = ?
       ORDER BY customers.customer_name COLLATE NOCASE, customers.id`,
      )
      .all(carrier.id);
    return { items: rows.map(toCustomerApi) };
  });

  router.post('/api/carriers', async (c) => {
    c.requirePage(PAGE);
    const input = readInput(c.body);
    const at = new Date().toISOString();
    return transaction(c.db, () => {
      ensureAvailable(c.db, input.key);
      const result = c.db
        .prepare(
          `INSERT INTO carriers (name, contact, phone, address, delivery_point, schedule, note, is_active, carrier_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.name,
          input.contact,
          input.phone,
          input.address,
          input.deliveryPoint,
          input.schedule,
          input.note,
          Number(input.isActive),
          input.key,
          at,
          at,
        );
      const row = load(c.db, Number(result.lastInsertRowid));
      writeAudit(c.db, c.user, 'carrier.create', 'carrier', row.id, toApi(row));
      return toApi(row);
    });
  });

  router.patch('/api/carriers/:id', async (c) => {
    c.requirePage(PAGE);
    const before = load(c.db, Number(c.params.id));
    const input = readInput(c.body);
    return transaction(c.db, () => {
      ensureAvailable(c.db, input.key, before.id);
      const at = new Date().toISOString();
      c.db
        .prepare(
          'UPDATE carriers SET name = ?, contact = ?, phone = ?, address = ?, delivery_point = ?, schedule = ?, note = ?, is_active = ?, carrier_key = ?, updated_at = ? WHERE id = ?',
        )
        .run(
          input.name,
          input.contact,
          input.phone,
          input.address,
          input.deliveryPoint,
          input.schedule,
          input.note,
          Number(input.isActive),
          input.key,
          at,
          before.id,
        );
      const customerIds = c.db
        .prepare('SELECT customer_id FROM carrier_customers WHERE carrier_id = ?')
        .all(before.id)
        .map((row) => row.customer_id);
      for (const customerId of customerIds) refreshCustomerCarrier(c.db, customerId, at);
      const after = load(c.db, before.id);
      writeAudit(c.db, c.user, 'carrier.update', 'carrier', before.id, {
        before: toApi(before),
        after: toApi(after),
      });
      return toApi(after);
    });
  });

  router.delete('/api/carriers/:id', async (c) => {
    c.requirePage(PAGE);
    const row = load(c.db, Number(c.params.id));
    return transaction(c.db, () => {
      const customerIds = c.db
        .prepare('SELECT customer_id FROM carrier_customers WHERE carrier_id = ?')
        .all(row.id)
        .map((item) => item.customer_id);
      c.db.prepare('DELETE FROM carriers WHERE id = ?').run(row.id);
      const at = new Date().toISOString();
      for (const customerId of customerIds) refreshCustomerCarrier(c.db, customerId, at);
      writeAudit(c.db, c.user, 'carrier.delete', 'carrier', row.id, toApi(row));
      return { ok: true };
    });
  });

  router.patch('/api/carriers/:id/customers', async (c) => {
    c.requirePage(PAGE);
    const carrier = load(c.db, Number(c.params.id));
    const customerIds = [
      ...new Set(
        Array.isArray(c.body.customerIds)
          ? c.body.customerIds.map(Number).filter(Number.isInteger)
          : [],
      ),
    ];
    if (!customerIds.length) throw badRequest('Hãy chọn ít nhất một khách hàng.');
    return transaction(c.db, () => {
      const placeholders = customerIds.map(() => '?').join(', ');
      const existing = c.db
        .prepare(`SELECT id FROM customers WHERE id IN (${placeholders})`)
        .all(...customerIds);
      if (existing.length !== customerIds.length)
        throw badRequest('Có khách hàng không còn tồn tại.');
      const insert = c.db.prepare(
        'INSERT OR IGNORE INTO carrier_customers (carrier_id, customer_id, assigned_at) VALUES (?, ?, ?)',
      );
      const at = new Date().toISOString();
      for (const customerId of customerIds) insert.run(carrier.id, customerId, at);
      for (const customerId of customerIds) refreshCustomerCarrier(c.db, customerId, at);
      writeAudit(c.db, c.user, 'carrier.assign_customers', 'carrier', carrier.id, { customerIds });
      return { ok: true };
    });
  });

  router.delete('/api/carriers/:id/customers/:customerId', async (c) => {
    c.requirePage(PAGE);
    const carrier = load(c.db, Number(c.params.id));
    const result = c.db
      .prepare('DELETE FROM carrier_customers WHERE carrier_id = ? AND customer_id = ?')
      .run(carrier.id, Number(c.params.customerId));
    if (result.changes === 0) throw notFound('Khách hàng này chưa được gán cho nhà xe.');
    refreshCustomerCarrier(c.db, Number(c.params.customerId), new Date().toISOString());
    writeAudit(c.db, c.user, 'carrier.unassign_customer', 'carrier', carrier.id, {
      customerId: Number(c.params.customerId),
    });
    return { ok: true };
  });
}

module.exports = { register };
