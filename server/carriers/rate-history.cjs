'use strict';

const PAGE_SIZE = 10;

// Nhật ký từ phiếu dùng tên cột SQLite, bảng cước dùng tên trường API.
function snapshot(rate) {
  if (!rate) return null;
  return {
    spec: rate.spec,
    isDefault: Boolean(rate.isDefault ?? rate.is_default),
    transportFee: rate.transportFee ?? rate.transport_fee,
    gateFee: rate.gateFee ?? rate.gate_fee,
    note: rate.note ?? '',
  };
}

function listRateHistory(db, carrierId, customerId, requestedPage) {
  // SQLite có thể cấp lại ID sau khi xóa danh mục hoặc khôi phục dữ liệu.
  const boundary = db
    .prepare(`
    SELECT coalesce(max(id), 0) AS id FROM audit_log
    WHERE (action = 'carrier.delete' AND entity_id = ?)
       OR (action = 'customer.delete' AND entity_id = ?)
       OR action IN ('settings.backup_restore', 'settings.automatic_backup_restore')
       OR (action = 'settings.data_delete' AND EXISTS (
         SELECT 1 FROM json_each(detail, '$.groups') WHERE value IN ('carriers','customers')
       ))
  `)
    .get(String(carrierId), String(customerId)).id;

  // Bản cũ thiếu mã nhà xe/khách hàng khi PATCH. Ghép cả ID và thời điểm tạo
  // với dòng hiện hành hoặc bản chụp lúc xóa, không suy ra từ quy cách hay ID riêng lẻ.
  const known = new Map(
    db
      .prepare(`
    SELECT id, created_at FROM carrier_customer_rates WHERE carrier_id = ? AND customer_id = ?
  `)
      .all(carrierId, customerId)
      .map((rate) => [String(rate.id), rate.created_at]),
  );
  const rows = db
    .prepare(`
    SELECT id, at, username, action, entity_id, detail FROM audit_log
    WHERE entity = 'carrier_customer_rate' AND id > ? AND json_valid(detail)
      AND ((json_extract(detail,'$.carrierId') = ? AND json_extract(detail,'$.customerId') = ?)
        OR (action = 'carrier.rate.update' AND json_extract(detail,'$.carrierId') IS NULL
          AND json_extract(detail,'$.customerId') IS NULL))
    ORDER BY id DESC
  `)
    .iterate(boundary, carrierId, customerId);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const offset = (page - 1) * PAGE_SIZE;
  const items = [];
  let total = 0;
  for (const row of rows) {
    const detail = JSON.parse(row.detail);
    const deleted = row.action === 'carrier.rate.delete';
    if (deleted) known.set(row.entity_id, detail.rate.createdAt);
    if (
      detail.carrierId == null &&
      (!detail.before?.createdAt || known.get(row.entity_id) !== detail.before.createdAt)
    )
      continue;
    const before = snapshot(deleted ? detail.rate : detail.before);
    const after = snapshot(deleted ? null : (detail.after ?? detail.rate));
    if (!before && !after) continue;
    if (!before) known.delete(row.entity_id);
    if (before && after && JSON.stringify(before) === JSON.stringify(after)) continue;
    total++;
    if (total <= offset || items.length === PAGE_SIZE) continue;
    items.push({
      id: row.id,
      at: row.at,
      username: row.username,
      source: row.action.endsWith('_from_entry')
        ? 'entry'
        : row.action.endsWith('_from_excel')
          ? 'excel'
          : 'rates',
      before,
      after,
    });
  }
  return {
    items,
    total,
    page,
    pageSize: PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

module.exports = { listRateHistory };
