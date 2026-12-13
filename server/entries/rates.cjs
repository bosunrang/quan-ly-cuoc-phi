'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { ensureCustomerCarrier, refreshCustomerCarrier } = require('../carrier-links.cjs');
const { writeAudit } = require('../audit.cjs');
const { canSeeEveryone } = require('../permissions.cjs');
const { badRequest } = require('../http.cjs');
const { money } = require('./validation.cjs');
const { customerForEntry, carrierForEntry, appendRecipient } = require('./catalog.cjs');

const DEFAULT_SPEC_KEY = '__all__';

/** Giá cước chuẩn theo bảng cước hiện tại; null khi chưa thiết lập. */
function currentStandardTransportFee(db, customerId, carrierId, spec) {
  if (!customerId || !carrierId) return null;
  const rate = db
    .prepare(
      `SELECT transport_fee
       FROM carrier_customer_rates
      WHERE customer_id = ? AND carrier_id = ?
        AND (spec_key = ? OR is_default = 1)
      ORDER BY is_default ASC, id
      LIMIT 1`,
    )
    .get(customerId, carrierId, normalizeSearchText(spec));
  return rate ? Number(rate.transport_fee) : null;
}

/**
 * Giá chuẩn chốt trên phiếu. Sửa phiếu mà không đổi khách hàng, nhà xe hay
 * quy cách thì giữ giá đã chốt lúc lập, để sửa bảng cước về sau không làm
 * đổi chênh lệch của phiếu cũ.
 */
function standardTransportFeeFor(db, body, input, before = null) {
  const customerId = customerForEntry(db, body, input.customer)?.id ?? null;
  if (input.deliveryMethod === 'direct') {
    if (!customerId) throw badRequest('Vui lòng chọn đơn vị nhận hàng trong danh mục khách hàng.');
    return null;
  }
  const carrierId = carrierForEntry(db, body, input.carrier)?.id ?? null;
  if (
    before &&
    body.saveCarrierRate !== true &&
    before.customer_id === customerId &&
    before.carrier_id === carrierId &&
    before.spec_key === normalizeSearchText(input.spec)
  ) {
    return before.standard_transport_fee ?? null;
  }
  return currentStandardTransportFee(db, customerId, carrierId, input.spec);
}

function ensureVarianceReason(body, input, standardFee) {
  // Khi người dùng chủ động lưu lại bảng cước, mức vừa nhập sẽ trở thành giá chuẩn.
  if (body.saveCarrierRate === true) {
    input.rateVarianceNote = '';
    return;
  }
  if (standardFee == null) return;
  if (input.transportFee === standardFee * (input.quantity ?? 1)) {
    input.rateVarianceNote = '';
    return;
  }
  if (!input.rateVarianceNote) {
    throw badRequest('Vui lòng nhập lý do chênh lệch cước với giá thiết lập.');
  }
}

function ensureCarrierRateSavingPermission(user, body) {
  if (body.saveCarrierRate === true && !canSeeEveryone(user)) {
    throw badRequest('Chỉ quản trị viên được lưu bảng cước nhà xe.');
  }
}

/** Nhân viên chỉ được lập phiếu theo quy cách đã có trong bảng giá của Admin. */
function ensureStaffUsesConfiguredRate(db, user, body, input) {
  if (input.deliveryMethod === 'direct') return;
  if (canSeeEveryone(user)) return;
  if (!input.spec) {
    throw badRequest('Vui lòng chọn quy cách đã được quản trị viên thiết lập.');
  }
  const customer = customerForEntry(db, body, input.customer);
  const carrier = carrierForEntry(db, body, input.carrier);
  if (!customer || !carrier) {
    throw badRequest('Vui lòng chọn khách hàng và nhà xe có bảng cước đã thiết lập.');
  }
  const specKey = normalizeSearchText(input.spec);
  const configuredRate = db
    .prepare(
      `SELECT 1 FROM carrier_customer_rates rate
       INNER JOIN carrier_customers assignment
         ON assignment.customer_id = rate.customer_id
        AND assignment.carrier_id = rate.carrier_id
      WHERE rate.customer_id = ? AND rate.carrier_id = ?
        AND (rate.spec_key = ? OR (rate.is_default = 1 AND ? = 'tat ca'))
      LIMIT 1`,
    )
    .get(customer.id, carrier.id, specKey, specKey);
  if (!configuredRate) {
    throw badRequest('Quy cách chưa được quản trị viên thiết lập cho khách hàng và nhà xe này.');
  }
}

/** Lưu hoặc cập nhật đúng một quy cách của cặp khách hàng – nhà xe. */
function saveCarrierRate(db, user, customerId, carrierId, input, at) {
  if (!input.spec) {
    throw badRequest('Vui lòng chọn hoặc nhập quy cách để lưu vào bảng cước nhà xe.');
  }
  const isDefault = normalizeSearchText(input.spec) === 'tat ca';
  const spec = isDefault ? 'Tất cả' : input.spec;
  const specKey = isDefault ? DEFAULT_SPEC_KEY : normalizeSearchText(spec);
  const unitFee = money(
    input.transportUnitFee ?? input.transportFee / (input.quantity ?? 1),
    'Đơn giá vận chuyển',
  );
  const before = db
    .prepare(
      `SELECT * FROM carrier_customer_rates
      WHERE carrier_id = ? AND customer_id = ? AND spec_key = ?`,
    )
    .get(carrierId, customerId, specKey);
  db.prepare(
    `INSERT INTO carrier_customer_rates
       (carrier_id, customer_id, spec, spec_key, is_default, transport_fee, gate_fee, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)
     ON CONFLICT(carrier_id, customer_id, spec_key) DO UPDATE SET
       spec = excluded.spec,
       is_default = excluded.is_default,
       transport_fee = excluded.transport_fee,
       gate_fee = excluded.gate_fee,
       updated_at = excluded.updated_at`,
  ).run(carrierId, customerId, spec, specKey, Number(isDefault), unitFee, input.gateFee, at, at);
  const rate = db
    .prepare(
      `SELECT * FROM carrier_customer_rates
      WHERE carrier_id = ? AND customer_id = ? AND spec_key = ?`,
    )
    .get(carrierId, customerId, specKey);
  writeAudit(
    db,
    user,
    before ? 'carrier.rate.update_from_entry' : 'carrier.rate.create_from_entry',
    'carrier_customer_rate',
    rate.id,
    { carrierId, customerId, before, after: rate },
  );
  return { id: rate.id, spec: rate.spec, transportFee: rate.transport_fee, gateFee: rate.gate_fee };
}

/** Đồng bộ thông tin giao nhận người dùng vừa chỉnh vào danh mục chuẩn. */
function syncCustomerDelivery(db, user, body, input, at) {
  const customer = customerForEntry(db, body, input.customer);
  if (!customer) return;
  if (input.deliveryMethod === 'direct') return { customerId: customer.id, carrierId: null };

  const carrier = ensureCustomerCarrier(db, customer.id, input.carrier, at);

  const recipients = appendRecipient(customer.recipient, input.recipient);
  db.prepare(`UPDATE customers SET recipient = ?, updated_at = ? WHERE id = ?`).run(
    recipients,
    at,
    customer.id,
  );
  const carriers = refreshCustomerCarrier(db, customer.id, at);
  const rate =
    body.saveCarrierRate === true && carrier
      ? saveCarrierRate(db, user, customer.id, carrier.id, input, at)
      : null;
  return { customerId: customer.id, carrierId: carrier?.id ?? null, carriers, recipients, rate };
}

module.exports = {
  currentStandardTransportFee,
  standardTransportFeeFor,
  ensureVarianceReason,
  ensureCarrierRateSavingPermission,
  ensureStaffUsesConfiguredRate,
  syncCustomerDelivery,
};
