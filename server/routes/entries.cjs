'use strict';

const { transaction } = require('../db.cjs');
const { writeAudit } = require('../audit.cjs');
const { canSeeEveryone } = require('../permissions.cjs');
const { badRequest, conflict } = require('../http.cjs');
const {
  text,
  readEntryInput,
  ensureStaffDuplicateReason,
  readEmployeeId,
} = require('../entries/validation.cjs');
const { catalogIdsForEntry } = require('../entries/catalog.cjs');
const {
  currentStandardTransportFee,
  standardTransportFeeFor,
  ensureVarianceReason,
  ensureCarrierRateSavingPermission,
  ensureStaffUsesConfiguredRate,
  syncCustomerDelivery,
} = require('../entries/rates.cjs');
const { ensureMisaOrderAvailable } = require('../entries/misa.cjs');
const { PAGE, toApi, loadOwned, entryValues, savedEntry } = require('../entries/records.cjs');
const { registerEntryQueries } = require('../entries/queries.cjs');

// Gọi trong giao dịch ghi phiếu để đồng bộ danh mục và giá đã chốt cùng lúc.
function resolveEntryDelivery(c, input, checkedFee, at, before = null) {
  ensureMisaOrderAvailable(c.db, c.body, input, before);
  ensureStaffDuplicateReason(c.db, c.user, input, before?.id);
  const delivery = syncCustomerDelivery(c.db, c.user, c.body, input, at);
  const catalog = catalogIdsForEntry(c.db, c.body, input, delivery);
  const standardFee =
    c.body.saveCarrierRate === true
      ? currentStandardTransportFee(c.db, catalog.customerId, catalog.carrierId, input.spec)
      : checkedFee;
  return { catalog, delivery, standardFee };
}

function register(router) {
  registerEntryQueries(router);

  router.post('/api/entries', async (c) => {
    c.requirePage(PAGE);
    ensureCarrierRateSavingPermission(c.user, c.body);
    const input = readEntryInput(c.body);
    const employeeId = readEmployeeId(c.db, c.user, c.body.employeeId);
    ensureStaffUsesConfiguredRate(c.db, c.user, c.body, input);
    const checkedFee = standardTransportFeeFor(c.db, c.body, input);
    ensureVarianceReason(c.body, input, checkedFee);
    const at = new Date().toISOString();

    return transaction(c.db, () => {
      const { catalog, delivery, standardFee } = resolveEntryDelivery(c, input, checkedFee, at);
      const result = c.db
        .prepare(
          `INSERT INTO entries
             (delivery_method, entry_date, customer, carrier, recipient, address, spec, quantity, transport_unit_fee,
              ticket_fee, transport_fee, gate_fee, other_fee_name, other_fee, note, general_note, rate_variance_note, duplicate_reason, bill_status, misa_document_date, misa_document_code, employee_id,
              customer_id, carrier_id, standard_transport_fee, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(...entryValues(input, employeeId, catalog, standardFee), c.user.id, at, at);
      const id = Number(result.lastInsertRowid);
      writeAudit(c.db, c.user, 'entry.create', 'entry', id, {
        ...input,
        employeeId,
        standardTransportFee: standardFee,
        delivery,
      });
      return savedEntry(c.db, c.user, id);
    });
  });

  // Sửa lý do độc lập, giữ nguyên đơn giá đã chốt và các khoản tiền trên phiếu.
  router.patch('/api/entries/:id/variance-note', async (c) => {
    c.requirePage(PAGE);
    return transaction(c.db, () => {
      const row = loadOwned(c.db, c.user, Number(c.params.id));
      if (row.updated_at !== c.body.updatedAt) {
        throw conflict('Phiếu đã thay đổi. Vui lòng đóng bảng và mở lại để xem nội dung mới.');
      }
      if (
        row.delivery_method === 'direct' ||
        row.standard_transport_fee == null ||
        row.transport_fee === row.standard_transport_fee * (row.quantity ?? 1)
      ) {
        throw badRequest('Phiếu không có chênh lệch cước.');
      }
      const rateVarianceNote = text(
        typeof c.body.rateVarianceNote === 'string' ? c.body.rateVarianceNote : '',
        'lý do chênh lệch cước',
        { required: true, max: 1000 },
      );
      const updatedAt = new Date().toISOString();
      c.db
        .prepare('UPDATE entries SET rate_variance_note = ?, updated_at = ? WHERE id = ?')
        .run(rateVarianceNote, updatedAt, row.id);
      writeAudit(c.db, c.user, 'entry.update', 'entry', row.id, {
        before: { rateVarianceNote: row.rate_variance_note },
        after: { rateVarianceNote },
      });
      return { rateVarianceNote, updatedAt };
    });
  });

  router.patch('/api/entries/:id', async (c) => {
    c.requirePage(PAGE);
    ensureCarrierRateSavingPermission(c.user, c.body);
    const before = loadOwned(c.db, c.user, Number(c.params.id));
    const input = readEntryInput(c.body);
    ensureStaffUsesConfiguredRate(c.db, c.user, c.body, input);
    const employeeId = canSeeEveryone(c.user)
      ? readEmployeeId(c.db, c.user, c.body.employeeId, before.employee_id)
      : before.employee_id;
    const checkedFee = standardTransportFeeFor(c.db, c.body, input, before);
    ensureVarianceReason(c.body, input, checkedFee);
    return transaction(c.db, () => {
      const { catalog, delivery, standardFee } = resolveEntryDelivery(
        c,
        input,
        checkedFee,
        new Date().toISOString(),
        before,
      );
      c.db
        .prepare(
          `UPDATE entries SET
             delivery_method = ?, entry_date = ?, customer = ?, carrier = ?, recipient = ?,
             address = ?, spec = ?, quantity = ?, transport_unit_fee = ?, ticket_fee = ?, transport_fee = ?,
             gate_fee = ?, other_fee_name = ?, other_fee = ?, note = ?, general_note = ?, rate_variance_note = ?, duplicate_reason = ?, bill_status = ?, misa_document_date = ?, misa_document_code = ?, employee_id = ?,
             customer_id = ?, carrier_id = ?, standard_transport_fee = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          ...entryValues(input, employeeId, catalog, standardFee),
          new Date().toISOString(),
          before.id,
        );
      writeAudit(c.db, c.user, 'entry.update', 'entry', before.id, {
        before: toApi(before, c.user),
        after: {
          ...input,
          employeeId,
          customerId: catalog.customerId,
          carrierId: catalog.carrierId,
          standardTransportFee: standardFee,
        },
        delivery,
      });
      return savedEntry(c.db, c.user, before.id);
    });
  });

  router.delete('/api/entries/:id', async (c) => {
    c.requirePage(PAGE);
    const row = loadOwned(c.db, c.user, Number(c.params.id));
    return transaction(c.db, () => {
      c.db.prepare('DELETE FROM entries WHERE id = ?').run(row.id);
      writeAudit(c.db, c.user, 'entry.delete', 'entry', row.id, toApi(row, c.user));
      return { ok: true };
    });
  });
}

module.exports = { register };
