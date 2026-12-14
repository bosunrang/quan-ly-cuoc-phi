'use strict';

const { transaction } = require('../db.cjs');
const { ensureCustomerCarrier, refreshCustomerCarrier } = require('../carrier-links.cjs');
const { writeAudit } = require('../audit.cjs');
const { IMPORT_MAX_BODY_BYTES } = require('../http.cjs');
const { prepareExcelImport } = require('./excel-preview.cjs');

function registerExcelRoutes(router, page) {
  router.get('/api/carriers/excel-export', async (c) => {
    c.requirePage(page);
    const carriers = c.db
      .prepare(
        `SELECT name, address, delivery_point, phone, schedule, note, is_active
         FROM carriers ORDER BY name COLLATE NOCASE, id`,
      )
      .all();
    const rates = c.db
      .prepare(
        `SELECT carriers.name AS carrier_name, customers.customer_code, customers.customer_name, carrier_customer_rates.spec,
              carrier_customer_rates.transport_fee, carrier_customer_rates.gate_fee, carrier_customer_rates.note
         FROM carrier_customer_rates
         INNER JOIN carriers ON carriers.id = carrier_customer_rates.carrier_id
         INNER JOIN customers ON customers.id = carrier_customer_rates.customer_id
        ORDER BY carriers.name COLLATE NOCASE, customers.customer_name COLLATE NOCASE,
                 carrier_customer_rates.is_default ASC, carrier_customer_rates.spec COLLATE NOCASE`,
      )
      .all();
    return {
      carriers: carriers.map((row) => ({
        name: row.name,
        address: row.address,
        deliveryPoint: row.delivery_point,
        phone: row.phone,
        schedule: row.schedule,
        note: row.note,
        isActive: Boolean(row.is_active),
      })),
      rates: rates.map((row) => ({
        carrierName: row.carrier_name,
        customerCode: row.customer_code,
        customerName: row.customer_name,
        spec: row.spec,
        transportFee: row.transport_fee,
        gateFee: row.gate_fee,
        note: row.note,
      })),
    };
  });

  router.post(
    '/api/carriers/excel/preview',
    async (c) => {
      c.requirePage(page);
      return prepareExcelImport(c.db, c.body);
    },
    { page: page, maxBodyBytes: IMPORT_MAX_BODY_BYTES },
  );

  router.post(
    '/api/carriers/excel/import',
    async (c) => {
      c.requirePage(page);
      const preview = prepareExcelImport(c.db, c.body);
      const at = new Date().toISOString();
      return transaction(c.db, () => {
        const carrierIds = new Map(
          c.db
            .prepare('SELECT id, carrier_key FROM carriers')
            .all()
            .map((row) => [row.carrier_key, row.id]),
        );
        const createCarrier = c.db.prepare(
          `INSERT INTO carriers
           (name, contact, phone, address, delivery_point, schedule, note, is_active, carrier_key, created_at, updated_at)
         VALUES (?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        const updateCarrierDeliveryPoint = c.db.prepare(
          'UPDATE carriers SET delivery_point = ?, updated_at = ? WHERE id = ?',
        );
        for (const carrier of preview.carriers) {
          const existingId = carrierIds.get(carrier.key);
          if (carrier.status === 'ready' && !existingId) {
            const result = createCarrier.run(
              carrier.name,
              carrier.phone,
              carrier.address,
              carrier.deliveryPoint,
              carrier.schedule,
              carrier.note,
              Number(carrier.isActive),
              carrier.key,
              at,
              at,
            );
            carrierIds.set(carrier.key, Number(result.lastInsertRowid));
          } else if (carrier.status === 'update' && existingId) {
            updateCarrierDeliveryPoint.run(carrier.deliveryPoint, at, existingId);
          }
        }
        const assign = c.db.prepare(
          `INSERT INTO carrier_customers (carrier_id, customer_id, assigned_at)
         VALUES (?, ?, ?) ON CONFLICT(carrier_id, customer_id) DO NOTHING`,
        );
        const upsertRate = c.db.prepare(
          `INSERT INTO carrier_customer_rates
           (carrier_id, customer_id, spec, spec_key, is_default, transport_fee, gate_fee, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(carrier_id, customer_id, spec_key) DO NOTHING`,
        );
        const refreshedCustomers = new Set();
        for (const rate of preview.rates) {
          if (rate.status !== 'ready') continue;
          let carrierId = carrierIds.get(rate.carrierKey);
          if (!carrierId) {
            const carrier = ensureCustomerCarrier(c.db, rate.customerId, rate.carrierName, at);
            carrierId = carrier?.id;
            if (!carrierId) continue;
            carrierIds.set(rate.carrierKey, carrierId);
          }
          assign.run(carrierId, rate.customerId, at);
          const inserted = upsertRate.run(
            carrierId,
            rate.customerId,
            rate.spec,
            rate.specKey,
            Number(rate.isDefault),
            rate.transportFee,
            rate.gateFee,
            rate.note,
            at,
            at,
          );
          if (inserted.changes) {
            const { spec, isDefault, transportFee, gateFee, note } = rate;
            writeAudit(
              c.db,
              c.user,
              'carrier.rate.create_from_excel',
              'carrier_customer_rate',
              inserted.lastInsertRowid,
              {
                carrierId,
                customerId: rate.customerId,
                rate: { spec, isDefault, transportFee, gateFee, note, createdAt: at },
              },
            );
          }
          refreshedCustomers.add(rate.customerId);
        }
        for (const customerId of refreshedCustomers) refreshCustomerCarrier(c.db, customerId, at);
        const summary = {
          carriersCreated: preview.carrierSummary.ready,
          carriersUpdated: preview.carrierSummary.update,
          ratesCreated: preview.rateSummary.ready,
          ratesUpdated: 0,
          skipped: preview.carrierSummary.skipped + preview.rateSummary.skipped,
        };
        writeAudit(c.db, c.user, 'carrier.excel.import', 'carrier', null, summary);
        return summary;
      });
    },
    { page: page, maxBodyBytes: IMPORT_MAX_BODY_BYTES },
  );
}

module.exports = { registerExcelRoutes };
