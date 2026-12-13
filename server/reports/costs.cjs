'use strict';

// Tổng quan và bảng kê chỉ ghi nhận kỳ còn hiệu lực, vào ngày kết thúc.
function fuelScope({ from, to, employeeId }) {
  const where = ["f.status = 'active'", 'f.period_to >= ?', 'f.period_to <= ?'];
  const params = [from, to];
  if (employeeId != null) {
    where.push('f.employee_id = ?');
    params.push(employeeId);
  }
  return { sql: where.join(' AND '), params };
}

function readExtras(value) {
  try {
    const items = JSON.parse(value || '[]');
    if (!Array.isArray(items)) return [];
    return items
      .map((item) => ({
        name: String(item?.name ?? '').trim(),
        amount: Number(item?.amount),
        legIndex: Number.isInteger(Number(item?.legIndex)) ? Number(item.legIndex) : 0,
      }))
      .filter(
        (item) =>
          item.name && Number.isFinite(item.amount) && item.amount > 0 && item.legIndex >= 0,
      );
  } catch {
    return [];
  }
}

// Tổng đã chốt trên kỳ bao gồm chi phí khác và đã làm tròn cho cả lộ trình.
function fuelCosts(record) {
  const extraCosts = readExtras(record.extra_costs);
  const other = extraCosts.reduce((sum, item) => sum + item.amount, 0);
  return { extraCosts, other, fuel: Math.max(0, Number(record.total_fee) - other) };
}

module.exports = { fuelScope, fuelCosts };
