'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { canSeeEveryone } = require('../permissions.cjs');
const { badRequest, conflict, isIsoDate } = require('../http.cjs');

const BILL_STATUSES = new Set(['', 'Có bill', 'Không bill']);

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

module.exports = { money, text, readEntryInput, ensureStaffDuplicateReason, readEmployeeId };
