'use strict';

const { transaction } = require('../db.cjs');
const { writeAudit } = require('../audit.cjs');
const { badRequest, notFound } = require('../http.cjs');
const { load, readRateInput } = require('./validation.cjs');
const { listRateHistory } = require('./rate-history.cjs');

function ensureAssignment(db, carrierId, customerId) {
  const row = db
    .prepare('SELECT 1 FROM carrier_customers WHERE carrier_id = ? AND customer_id = ?')
    .get(carrierId, customerId);
  if (!row) throw badRequest('Khách hàng này chưa được gán cho nhà xe.');
}

function toRateApi(row) {
  return {
    id: row.id,
    spec: row.spec,
    isDefault: Boolean(row.is_default),
    transportFee: row.transport_fee,
    gateFee: row.gate_fee,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function isUniqueConstraint(error) {
  return error?.code === 'ERR_SQLITE_CONSTRAINT_UNIQUE' || error?.errcode === 2067;
}

function registerRateRoutes(router, page) {
  router.get('/api/carriers/:id/customers/:customerId/rates/history', async (c) => {
    c.requirePage(page);
    const carrier = load(c.db, Number(c.params.id));
    const customerId = Number(c.params.customerId);
    ensureAssignment(c.db, carrier.id, customerId);
    return listRateHistory(c.db, carrier.id, customerId, Number(c.query.page));
  });

  router.get('/api/carriers/:id/customers/:customerId/rates', async (c) => {
    c.requirePage(page);
    const carrier = load(c.db, Number(c.params.id));
    const customerId = Number(c.params.customerId);
    ensureAssignment(c.db, carrier.id, customerId);
    const rows = c.db
      .prepare(
        `SELECT * FROM carrier_customer_rates
       WHERE carrier_id = ? AND customer_id = ?
       ORDER BY is_default ASC, spec COLLATE NOCASE, id`,
      )
      .all(carrier.id, customerId);
    return { items: rows.map(toRateApi) };
  });

  router.post('/api/carriers/:id/customers/:customerId/rates', async (c) => {
    c.requirePage(page);
    const carrier = load(c.db, Number(c.params.id));
    const customerId = Number(c.params.customerId);
    ensureAssignment(c.db, carrier.id, customerId);
    const input = readRateInput(c.body);
    const at = new Date().toISOString();
    return transaction(c.db, () => {
      try {
        const result = c.db
          .prepare(
            `INSERT INTO carrier_customer_rates
             (carrier_id, customer_id, spec, spec_key, is_default, transport_fee, gate_fee, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            carrier.id,
            customerId,
            input.spec,
            input.specKey,
            Number(input.isDefault),
            input.transportFee,
            input.gateFee,
            input.note,
            at,
            at,
          );
        const rate = c.db
          .prepare('SELECT * FROM carrier_customer_rates WHERE id = ?')
          .get(Number(result.lastInsertRowid));
        writeAudit(c.db, c.user, 'carrier.rate.create', 'carrier_customer_rate', rate.id, {
          carrierId: carrier.id,
          customerId,
          rate: toRateApi(rate),
        });
        return toRateApi(rate);
      } catch (error) {
        if (isUniqueConstraint(error)) {
          throw badRequest('Quy cách này đã có mức cước cho nhà xe và khách hàng đã chọn.');
        }
        throw error;
      }
    });
  });

  router.patch('/api/carriers/:id/customers/:customerId/rates/:rateId', async (c) => {
    c.requirePage(page);
    const carrier = load(c.db, Number(c.params.id));
    const customerId = Number(c.params.customerId);
    ensureAssignment(c.db, carrier.id, customerId);
    const before = c.db
      .prepare(
        'SELECT * FROM carrier_customer_rates WHERE id = ? AND carrier_id = ? AND customer_id = ?',
      )
      .get(Number(c.params.rateId), carrier.id, customerId);
    if (!before) throw notFound('Không tìm thấy mức cước.');
    const input = readRateInput(c.body);
    return transaction(c.db, () => {
      try {
        c.db
          .prepare(
            `UPDATE carrier_customer_rates SET spec = ?, spec_key = ?, is_default = ?, transport_fee = ?, gate_fee = ?, note = ?, updated_at = ? WHERE id = ?`,
          )
          .run(
            input.spec,
            input.specKey,
            Number(input.isDefault),
            input.transportFee,
            input.gateFee,
            input.note,
            new Date().toISOString(),
            before.id,
          );
        const after = c.db
          .prepare('SELECT * FROM carrier_customer_rates WHERE id = ?')
          .get(before.id);
        writeAudit(c.db, c.user, 'carrier.rate.update', 'carrier_customer_rate', before.id, {
          carrierId: carrier.id,
          customerId,
          before: toRateApi(before),
          after: toRateApi(after),
        });
        return toRateApi(after);
      } catch (error) {
        if (isUniqueConstraint(error)) {
          throw badRequest('Quy cách này đã có mức cước cho nhà xe và khách hàng đã chọn.');
        }
        throw error;
      }
    });
  });

  router.delete('/api/carriers/:id/customers/:customerId/rates/:rateId', async (c) => {
    c.requirePage(page);
    const carrier = load(c.db, Number(c.params.id));
    const customerId = Number(c.params.customerId);
    ensureAssignment(c.db, carrier.id, customerId);
    const before = c.db
      .prepare(
        'SELECT * FROM carrier_customer_rates WHERE id = ? AND carrier_id = ? AND customer_id = ?',
      )
      .get(Number(c.params.rateId), carrier.id, customerId);
    if (!before) throw notFound('Không tìm thấy mức cước.');
    return transaction(c.db, () => {
      c.db.prepare('DELETE FROM carrier_customer_rates WHERE id = ?').run(before.id);
      writeAudit(c.db, c.user, 'carrier.rate.delete', 'carrier_customer_rate', before.id, {
        carrierId: carrier.id,
        customerId,
        rate: toRateApi(before),
      });
      return { ok: true };
    });
  });
}

module.exports = { registerRateRoutes };
