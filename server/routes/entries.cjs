'use strict';

const { normalizeSearchText, transaction } = require('../db.cjs');
const { ensureCustomerCarrier, refreshCustomerCarrier } = require('../carrier-links.cjs');
const { writeAudit } = require('../audit.cjs');
const { canSeeEveryone } = require('../permissions.cjs');
const { HttpError, badRequest, conflict, notFound, isIsoDate } = require('../http.cjs');

const PAGE = 'entries';
const MAX_LIMIT = 500;
const DEFAULT_SPEC_KEY = '__all__';
const BILL_STATUSES = new Set(['', 'Có bill', 'Không bill']);

// ---------------------------------------------------------------- kiểm tra

function text(value, field, { max = 200, required = false } = {}) {
  const result = String(value ?? '').trim();
  if (required && !result) throw badRequest(`Vui lòng nhập ${field}.`);
  if (result.length > max) {
    throw badRequest(`${field} không được dài quá ${max} ký tự.`);
  }
  return result;
}

function money(value, field) {
  const result = Number(value ?? 0);
  if (!Number.isFinite(result) || !Number.isInteger(result)) {
    throw badRequest(`${field} phải là số nguyên (đơn vị đồng).`);
  }
  if (result < 0) throw badRequest(`${field} không được âm.`);
  if (result > 1_000_000_000_000) throw badRequest(`${field} vượt quá giới hạn.`);
  return result;
}

function billStatus(value) {
  const result = text(value, 'Bill', { max: 20, required: true });
  if (!BILL_STATUSES.has(result)) throw badRequest('Bill chỉ được chọn Có bill hoặc Không bill.');
  return result;
}

function readEntryInput(body) {
  const deliveryMethod = body.deliveryMethod ?? 'carrier';
  if (!['carrier', 'direct'].includes(deliveryMethod))
    throw badRequest('Hình thức giao không hợp lệ.');
  const direct = deliveryMethod === 'direct';
  const quantity = body.quantity == null || body.quantity === '' ? null : Number(body.quantity);
  if (quantity !== null && (!Number.isSafeInteger(quantity) || quantity <= 0)) {
    throw badRequest('Số lượng phải là số nguyên lớn hơn 0.');
  }
  const entryDate = String(body.entryDate ?? '').trim();
  if (!isIsoDate(entryDate)) {
    throw badRequest('Ngày không hợp lệ (cần dạng YYYY-MM-DD).');
  }
  const misaDocumentDate = text(body.misaDocumentDate, 'Ngày chứng từ MISA', { max: 10 });
  if (misaDocumentDate && !isIsoDate(misaDocumentDate)) {
    throw badRequest('Ngày chứng từ MISA không hợp lệ.');
  }
  const transportUnitFee = direct
    ? 0
    : body.transportUnitFee == null
      ? null
      : money(body.transportUnitFee, 'Đơn giá vận chuyển');
  const transportFee = money(
    transportUnitFee == null ? body.transportFee : transportUnitFee * (quantity ?? 1),
    'Cước vận chuyển',
  );
  const otherFee = direct ? 0 : money(body.otherFee, 'Chi phí khác');
  const otherFeeName = direct ? '' : text(body.otherFeeName, 'tên chi phí khác', { max: 200 });
  if (otherFee > 0 && !otherFeeName) {
    throw badRequest('Vui lòng nhập tên chi phí khác.');
  }
  if (otherFeeName && otherFee === 0) {
    throw badRequest('Vui lòng nhập số tiền chi phí khác.');
  }
  return {
    deliveryMethod,
    entryDate,
    customer: text(body.customer, 'tên khách hàng', { required: true }),
    carrier: direct ? '' : text(body.carrier, 'nhà xe', { required: true }),
    recipient: text(body.recipient, 'người nhận'),
    address: text(body.address, 'địa chỉ', { max: 400 }),
    spec: direct ? 'Tất cả' : text(body.spec, 'quy cách', { required: true }),
    quantity,
    transportUnitFee,
    ticketFee: direct ? 0 : money(body.ticketFee, 'Phí vé'),
    transportFee,
    gateFee: direct ? 0 : money(body.gateFee, 'Phí cổng'),
    otherFeeName,
    otherFee,
    note: text(body.note, 'sản phẩm', { max: 1000, required: true }),
    generalNote: text(body.generalNote, 'ghi chú', { max: 1000 }),
    rateVarianceNote: direct
      ? ''
      : text(body.rateVarianceNote, 'lý do chênh lệch cước', { max: 1000 }),
    duplicateReason: text(body.duplicateReason, 'lý do nhập trùng', { max: 1000 }),
    billStatus: direct ? '' : billStatus(body.billStatus),
    misaDocumentDate,
    misaDocumentCode: text(body.misaDocumentCode, 'Số chứng từ MISA', { max: 100 }),
  };
}

/**
 * Nhân viên gửi lại cùng ngày cho cùng khách hàng thường là nhập nhầm hai lần.
 * Vẫn cho phép lưu khi có giải trình, không xét danh sách mặt hàng.
 */
function ensureDuplicateReason(db, input, excludedEntryId = 0) {
  const duplicate = db
    .prepare(
      `SELECT id FROM entries
      WHERE entry_date = ?
        AND customer_key = ?
        AND delivery_method = ?
        AND id <> ?
      ORDER BY id DESC
      LIMIT 1`,
    )
    .get(
      input.entryDate,
      normalizeSearchText(input.customer),
      input.deliveryMethod,
      excludedEntryId,
    );
  if (!duplicate) {
    input.duplicateReason = '';
    return;
  }
  if (!input.duplicateReason) {
    throw conflict(
      'Đã có phiếu cùng ngày gửi và khách hàng. Vui lòng nhập lý do nếu vẫn cần lưu phiếu này.',
    );
  }
}

/** Quản trị viên được quyền chủ động lưu phiếu trùng; nhân viên thì phải giải trình. */
function ensureStaffDuplicateReason(db, user, input, excludedEntryId = 0) {
  if (!canSeeEveryone(user)) ensureDuplicateReason(db, input, excludedEntryId);
}

function readEmployeeId(db, user, value, currentEmployeeId = null) {
  if (!canSeeEveryone(user)) {
    const employee = db
      .prepare('SELECT id FROM employees WHERE user_id = ? AND is_active = 1')
      .get(user.id);
    if (!employee) {
      throw badRequest('Tài khoản này chưa được liên kết với nhân viên đang hoạt động.');
    }
    return employee.id;
  }
  if (value === null || value === undefined || value === '') {
    throw badRequest('Vui lòng chọn nhân viên phụ trách.');
  }
  const id = Number(value);
  if (!Number.isInteger(id)) throw badRequest('Nhân viên không hợp lệ.');
  // Sửa phiếu cũ của nhân viên đã nghỉ: giữ nguyên người phụ trách vẫn hợp lệ,
  // để Admin sửa lỗi nhập liệu mà không phải gán phiếu sang người khác.
  if (currentEmployeeId !== null && id === currentEmployeeId) return id;
  const employee = db.prepare('SELECT id FROM employees WHERE id = ? AND is_active = 1').get(id);
  if (!employee) throw badRequest('Nhân viên không hoạt động hoặc không tồn tại.');
  return id;
}

function customerForEntry(db, body, customerName) {
  const requestedId = Number(body.customerId);
  const customer =
    Number.isInteger(requestedId) && requestedId > 0
      ? db.prepare('SELECT * FROM customers WHERE id = ?').get(requestedId)
      : db
          .prepare('SELECT * FROM customers WHERE customer_key = ?')
          .get(normalizeSearchText(customerName));
  if (!customer) return null;
  if (normalizeSearchText(customer.customer_name) !== normalizeSearchText(customerName)) {
    throw badRequest('Khách hàng không khớp với dữ liệu đã chọn.');
  }
  return customer;
}

/** Một nhóm MISA trên form là toàn bộ hàng của khách trong một ngày chứng từ. */
function misaOrderUsage(db, customerId, customerKey, from, to, excludedEntryId = 0) {
  const rows = db
    .prepare(
      `SELECT misa_document_date, entry_date FROM entries
       WHERE (customer_id = ? OR (customer_id IS NULL AND customer_key = ?))
         AND misa_document_date BETWEEN ? AND ? AND id <> ?
       ORDER BY entry_date DESC, id DESC`,
    )
    .all(customerId, customerKey, from, to, excludedEntryId);
  const used = new Map();
  for (const row of rows) {
    if (!used.has(row.misa_document_date)) used.set(row.misa_document_date, row.entry_date);
  }
  return used;
}

/** Kiểm tra trong giao dịch ghi, áp dụng cho cả Admin và mọi hình thức giao hàng. */
function ensureMisaOrderAvailable(db, body, input, before = null) {
  if (!input.misaDocumentDate) return;
  const customerId = customerForEntry(db, body, input.customer)?.id ?? null;
  const customerKey = normalizeSearchText(input.customer);
  const sameCustomer = before?.customer_id
    ? before.customer_id === customerId
    : before?.customer_key === customerKey;
  // Phiếu cũ giữ nguyên đơn đã chọn vẫn sửa được, kể cả dữ liệu từng bị nhập trùng.
  if (before && sameCustomer && before.misa_document_date === input.misaDocumentDate) return;
  const usedOn = misaOrderUsage(
    db,
    customerId,
    customerKey,
    input.misaDocumentDate,
    input.misaDocumentDate,
    before?.id ?? 0,
  ).get(input.misaDocumentDate);
  if (usedOn) {
    throw new HttpError(
      409,
      `Đơn MISA ngày ${input.misaDocumentDate.split('-').reverse().join('/')} đã được dùng trong phiếu giao hàng ngày ${usedOn.split('-').reverse().join('/')}. Vui lòng chọn đơn khác.`,
      'MISA_ORDER_USED',
    );
  }
}

/** Nhà xe của phiếu: theo mã đã chọn trên form, hoặc theo tên khi chưa có mã. */
function carrierForEntry(db, body, carrierName) {
  const requestedId = Number(body.carrierId);
  const carrier =
    Number.isInteger(requestedId) && requestedId > 0
      ? db.prepare('SELECT id, name FROM carriers WHERE id = ?').get(requestedId)
      : db
          .prepare('SELECT id, name FROM carriers WHERE carrier_key = ?')
          .get(normalizeSearchText(carrierName));
  if (!carrier) return null;
  if (normalizeSearchText(carrier.name) !== normalizeSearchText(carrierName)) {
    throw badRequest('Nhà xe không khớp với dữ liệu đã chọn.');
  }
  return carrier;
}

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

function recipientList(value) {
  const seen = new Set();
  return String(value ?? '')
    .split(/[;,\n]+/)
    .map((item) => item.trim())
    .filter((item) => {
      const key = normalizeSearchText(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function appendRecipient(existing, next) {
  const values = recipientList(existing);
  const key = normalizeSearchText(next);
  if (key && !values.some((value) => normalizeSearchText(value) === key)) {
    values.push(next);
  }
  return values.join(', ');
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

/** Mã danh mục lưu trên phiếu; null khi khách hàng/nhà xe chưa có trong danh mục. */
function catalogIdsForEntry(db, body, input, delivery) {
  return {
    customerId: delivery?.customerId ?? customerForEntry(db, body, input.customer)?.id ?? null,
    carrierId:
      input.deliveryMethod === 'direct'
        ? null
        : (delivery?.carrierId ?? carrierForEntry(db, body, input.carrier)?.id ?? null),
  };
}

function dateOffset(iso, offset) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function formatQuantity(value) {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);
}

function shortProductName(value) {
  const name = String(value ?? '').trim();
  const match = /\(([^()]+)\)/.exec(name);
  return (match?.[1] ?? name).trim();
}

function toApi(row, user) {
  const canManage = canSeeEveryone(user) || row.created_by === user.id;
  return {
    id: row.id,
    deliveryMethod: row.delivery_method ?? 'carrier',
    entryDate: row.entry_date,
    customer: row.customer,
    carrier: row.carrier,
    recipient: row.recipient,
    address: row.address,
    spec: row.spec,
    quantity: row.quantity ?? null,
    transportUnitFee: row.transport_unit_fee ?? null,
    ticketFee: row.ticket_fee,
    transportFee: row.transport_fee,
    standardTransportFee:
      row.standard_transport_fee == null ? null : Number(row.standard_transport_fee),
    gateFee: row.gate_fee,
    otherFeeName: row.other_fee_name,
    otherFee: row.other_fee,
    totalFee: Number(row.total_fee) + Number(row.other_fee),
    note: row.note,
    generalNote: row.general_note,
    rateVarianceNote: row.rate_variance_note,
    duplicateReason: row.duplicate_reason,
    billStatus: row.bill_status || '',
    misaDocumentDate: row.misa_document_date,
    misaDocumentCode: row.misa_document_code,
    createdBy: row.created_by,
    createdByName: row.created_by_name ?? null,
    employeeId: row.employee_id ?? null,
    customerId: row.customer_id ?? null,
    carrierId: row.carrier_id ?? null,
    employeeName: row.employee_name ?? null,
    canEdit: canManage,
    canDelete: canManage,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Đọc một phiếu và kiểm tra quyền chạm vào nó.
 * Nhân viên chỉ được sửa/xóa phiếu do chính mình tạo.
 */
function loadOwned(db, user, id) {
  const row = db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
  if (!row) throw notFound('Không tìm thấy phiếu.');
  if (!canSeeEveryone(user) && row.created_by !== user.id) {
    // Cùng thông báo với "không tìm thấy" để không lộ sự tồn tại của phiếu.
    throw notFound('Không tìm thấy phiếu.');
  }
  return row;
}

// ---------------------------------------------------------------- route

function register(router) {
  router.get('/api/entries', async (c) => {
    c.requirePage(PAGE);

    const params = [];
    const where = ['1 = 1'];

    // Nhân viên xem mọi phiếu được giao cho hồ sơ nhân viên của mình, kể cả
    // phiếu do Admin nhập hộ. Quyền sửa/xóa vẫn chỉ dựa vào người tạo phiếu.
    if (!canSeeEveryone(c.user)) {
      const employee = c.db
        .prepare('SELECT id FROM employees WHERE user_id = ? AND is_active = 1')
        .get(c.user.id);
      where.push('e.employee_id = ?');
      params.push(employee?.id ?? -1);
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
    if (search) {
      where.push(
        '(vn_normalize(e.customer) LIKE ? OR vn_normalize(e.carrier) LIKE ? OR vn_normalize(e.recipient) LIKE ?)',
      );
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    const clause = where.join(' AND ');
    const limit = Math.min(Math.max(Number(c.query.limit) || 25, 1), MAX_LIMIT);
    const offset = Math.max(Number(c.query.offset) || 0, 0);

    // Lấy id của trang trước (MATERIALIZED để LIMIT/OFFSET dạng tham số vẫn
    // chỉ đọc đúng một trang), rồi mới nối bảng.
    const rows = c.db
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

    const summary = c.db
      .prepare(
        `SELECT COUNT(*) AS count, COALESCE(SUM(e.total_fee + e.other_fee), 0) AS total
           FROM entries e WHERE ${clause}`,
      )
      .get(...params);

    return {
      items: rows.map((row) => toApi(row, c.user)),
      count: Number(summary.count),
      total: Number(summary.total),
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

  router.post('/api/entries', async (c) => {
    c.requirePage(PAGE);
    ensureCarrierRateSavingPermission(c.user, c.body);
    const input = readEntryInput(c.body);
    const employeeId = readEmployeeId(c.db, c.user, c.body.employeeId);
    ensureStaffUsesConfiguredRate(c.db, c.user, c.body, input);
    let standardFee = standardTransportFeeFor(c.db, c.body, input);
    ensureVarianceReason(c.body, input, standardFee);
    const at = new Date().toISOString();

    return transaction(c.db, () => {
      ensureMisaOrderAvailable(c.db, c.body, input);
      ensureStaffDuplicateReason(c.db, c.user, input);
      const delivery = syncCustomerDelivery(c.db, c.user, c.body, input, at);
      const catalog = catalogIdsForEntry(c.db, c.body, input, delivery);
      // Vừa lưu bảng cước từ phiếu: mức vừa nhập là giá chuẩn của phiếu này.
      if (c.body.saveCarrierRate === true) {
        standardFee = currentStandardTransportFee(
          c.db,
          catalog.customerId,
          catalog.carrierId,
          input.spec,
        );
      }
      const result = c.db
        .prepare(
          `INSERT INTO entries
             (delivery_method, entry_date, customer, carrier, recipient, address, spec, quantity, transport_unit_fee,
              ticket_fee, transport_fee, gate_fee, other_fee_name, other_fee, note, general_note, rate_variance_note, duplicate_reason, bill_status, misa_document_date, misa_document_code, employee_id,
              customer_id, carrier_id, standard_transport_fee, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.deliveryMethod,
          input.entryDate,
          input.customer,
          input.carrier,
          input.recipient,
          input.address,
          input.spec,
          input.quantity,
          input.transportUnitFee,
          input.ticketFee,
          input.transportFee,
          input.gateFee,
          input.otherFeeName,
          input.otherFee,
          input.note,
          input.generalNote,
          input.rateVarianceNote,
          input.duplicateReason,
          input.billStatus,
          input.misaDocumentDate,
          input.misaDocumentCode,
          employeeId,
          catalog.customerId,
          catalog.carrierId,
          standardFee,
          c.user.id,
          at,
          at,
        );
      const id = Number(result.lastInsertRowid);
      writeAudit(c.db, c.user, 'entry.create', 'entry', id, {
        ...input,
        employeeId,
        standardTransportFee: standardFee,
        delivery,
      });
      const row = c.db
        .prepare(
          `SELECT e.*, u.full_name AS created_by_name, employees.full_name AS employee_name
             FROM entries e JOIN users u ON u.id = e.created_by
             LEFT JOIN employees ON employees.id = e.employee_id WHERE e.id = ?`,
        )
        .get(id);
      return toApi(row, c.user);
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
    let standardFee = standardTransportFeeFor(c.db, c.body, input, before);
    ensureVarianceReason(c.body, input, standardFee);
    return transaction(c.db, () => {
      ensureMisaOrderAvailable(c.db, c.body, input, before);
      ensureStaffDuplicateReason(c.db, c.user, input, before.id);
      const delivery = syncCustomerDelivery(c.db, c.user, c.body, input, new Date().toISOString());
      const catalog = catalogIdsForEntry(c.db, c.body, input, delivery);
      if (c.body.saveCarrierRate === true) {
        standardFee = currentStandardTransportFee(
          c.db,
          catalog.customerId,
          catalog.carrierId,
          input.spec,
        );
      }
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
          input.deliveryMethod,
          input.entryDate,
          input.customer,
          input.carrier,
          input.recipient,
          input.address,
          input.spec,
          input.quantity,
          input.transportUnitFee,
          input.ticketFee,
          input.transportFee,
          input.gateFee,
          input.otherFeeName,
          input.otherFee,
          input.note,
          input.generalNote,
          input.rateVarianceNote,
          input.duplicateReason,
          input.billStatus,
          input.misaDocumentDate,
          input.misaDocumentCode,
          employeeId,
          catalog.customerId,
          catalog.carrierId,
          standardFee,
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
      const row = c.db
        .prepare(
          `SELECT e.*, u.full_name AS created_by_name, employees.full_name AS employee_name
             FROM entries e JOIN users u ON u.id = e.created_by
             LEFT JOIN employees ON employees.id = e.employee_id WHERE e.id = ?`,
        )
        .get(before.id);
      return toApi(row, c.user);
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
