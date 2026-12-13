'use strict';

const { canSeeEveryone } = require('../permissions.cjs');
const { notFound } = require('../http.cjs');

const PAGE = 'entries';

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

// INSERT và UPDATE dùng chung thứ tự trường, từ delivery_method tới standard_transport_fee.
function entryValues(input, employeeId, catalog, standardFee) {
  return [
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
  ];
}

function savedEntry(db, user, id) {
  const row = db
    .prepare(
      `SELECT e.*, u.full_name AS created_by_name, employees.full_name AS employee_name
             FROM entries e JOIN users u ON u.id = e.created_by
             LEFT JOIN employees ON employees.id = e.employee_id WHERE e.id = ?`,
    )
    .get(id);
  return toApi(row, user);
}

module.exports = { PAGE, toApi, loadOwned, entryValues, savedEntry };
