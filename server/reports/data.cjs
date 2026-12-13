'use strict';

const { canSeeEveryone } = require('../permissions.cjs');
const { badRequest, isIsoDate } = require('../http.cjs');

function filters(query, allowAll = false) {
  const from = String(query.from ?? '').trim();
  const to = String(query.to ?? '').trim();
  const employeeId = String(query.employeeId ?? '').trim();
  const all = allowAll && String(query.all ?? '') === '1';
  if (all) {
    if (employeeId && (!Number.isInteger(Number(employeeId)) || Number(employeeId) < 1)) {
      throw badRequest('Nhân viên không hợp lệ.');
    }
    return { from: '', to: '', employeeId: employeeId ? Number(employeeId) : null, all: true };
  }
  if (!isIsoDate(from) || !isIsoDate(to)) throw badRequest('Vui lòng chọn khoảng ngày hợp lệ.');
  if (from > to) throw badRequest('Từ ngày không thể sau đến ngày.');
  if (employeeId && (!Number.isInteger(Number(employeeId)) || Number(employeeId) < 1)) {
    throw badRequest('Nhân viên không hợp lệ.');
  }
  return {
    from,
    to,
    employeeId: employeeId ? Number(employeeId) : null,
    ...(allowAll ? { all: false } : {}),
  };
}

/**
 * Nhân viên chỉ được xuất báo cáo cho hồ sơ nhân viên liên kết với tài khoản
 * của họ. Không tin employeeId do máy trạm gửi lên, vì URL có thể bị sửa tay.
 */
function reportInputForUser(db, user, input) {
  if (canSeeEveryone(user)) return input;
  const employee = db
    .prepare('SELECT id FROM employees WHERE user_id = ? AND is_active = 1')
    .get(user.id);
  return { ...input, employeeId: Number(employee?.id ?? -1) };
}

/**
 * Nhân viên để chọn trong bộ lọc: người đang làm và người đã nghỉ nhưng còn
 * phiếu hoặc kỳ tính xăng, để Admin vẫn xuất được báo cáo các tháng cũ.
 */
function filterEmployees(db) {
  return db
    .prepare(
      `SELECT id, full_name, is_active FROM employees
        WHERE is_active = 1
           OR EXISTS (SELECT 1 FROM entries WHERE employee_id = employees.id)
           OR EXISTS (SELECT 1 FROM fuel_records
                       WHERE employee_id = employees.id AND status = 'active')
        ORDER BY is_active DESC, full_name COLLATE NOCASE`,
    )
    .all()
    .map((item) => ({
      id: Number(item.id),
      fullName: item.is_active ? item.full_name : `${item.full_name} (đã nghỉ)`,
    }));
}

/** Danh sách nhân viên báo cáo trong đúng phạm vi mà người dùng được xem. */
function reportCatalog(db, employeeId = null) {
  if (employeeId === null) return { employees: filterEmployees(db) };
  const employees = db
    .prepare('SELECT id, full_name FROM employees WHERE id = ? AND is_active = 1')
    .all(employeeId);
  return {
    employees: employees.map((item) => ({ id: Number(item.id), fullName: item.full_name })),
  };
}

function reportData(db, input) {
  const where = ['e.entry_date >= ?', 'e.entry_date <= ?'];
  const params = [input.from, input.to];
  if (input.employeeId) {
    where.push('e.employee_id = ?');
    params.push(input.employeeId);
  }
  const entries = db
    .prepare(
      `SELECT e.*,
            COALESCE((
              SELECT province_city FROM misa_rows
               WHERE customer_key = e.customer_key
                 AND province_city <> ''
               ORDER BY document_date DESC, id DESC LIMIT 1
            ), '') AS province_city,
            COALESCE((
              SELECT delivery_point FROM carriers
               WHERE id = e.carrier_id
            ), '') AS carrier_delivery_point,
            (SELECT customer_name FROM customers WHERE id = e.customer_id) AS customer_route_name
       FROM entries e
      WHERE ${where.join(' AND ')}
      ORDER BY e.entry_date ASC, e.id ASC`,
    )
    .all(...params);
  // Cùng quy ước với lịch sử tiền xăng: kỳ thuộc tháng chứa ngày kết thúc.
  const fuelWhere = ["f.status = 'active'", 'f.period_to >= ?', 'f.period_to <= ?'];
  const fuelParams = [input.from, input.to];
  if (input.employeeId) {
    fuelWhere.push('f.employee_id = ?');
    fuelParams.push(input.employeeId);
  }
  const fuels = db
    .prepare(
      `SELECT f.*
       FROM fuel_records f
      WHERE ${fuelWhere.join(' AND ')}
      ORDER BY f.period_from ASC, f.id ASC`,
    )
    .all(...fuelParams);
  const fuelLegsByRecordId = new Map();
  if (fuels.length) {
    const fuelRecordIds = fuels.map((fuel) => fuel.id);
    const placeholders = fuelRecordIds.map(() => '?').join(', ');
    const fuelLegs = db
      .prepare(
        `SELECT fuel_record_id, sequence_no, from_name, to_name, distance_km, to_customer_id, to_carrier_id
         FROM fuel_record_legs
        WHERE fuel_record_id IN (${placeholders})
        ORDER BY fuel_record_id, sequence_no`,
      )
      .all(...fuelRecordIds);
    fuelLegs.forEach((leg) => {
      const legs = fuelLegsByRecordId.get(leg.fuel_record_id) || [];
      legs.push({
        from: leg.from_name,
        to: leg.to_name,
        km: Number(leg.distance_km),
        ...(leg.to_customer_id ? { toCustomerId: leg.to_customer_id } : {}),
        ...(leg.to_carrier_id ? { toCarrierId: leg.to_carrier_id } : {}),
      });
      fuelLegsByRecordId.set(leg.fuel_record_id, legs);
    });
  }
  // Nhân viên đã nghỉ vẫn có trang riêng nếu còn phiếu/kỳ xăng trong khoảng
  // báo cáo; nếu không, tổng của báo cáo sẽ lệch với Tổng quan và danh sách phiếu.
  const employeeIds = new Set(
    [...entries, ...fuels].map((row) => row.employee_id).filter((id) => id != null),
  );
  const employees = db
    .prepare('SELECT id, full_name, is_active FROM employees ORDER BY full_name COLLATE NOCASE')
    .all()
    .filter(
      (employee) =>
        employee.is_active || employeeIds.has(employee.id) || employee.id === input.employeeId,
    );
  // Phiếu/kỳ xăng không gắn nhân viên (dữ liệu cũ, hoặc sau khi xóa nhóm dữ
  // liệu nhân viên) được gom vào một trang riêng thay vì bị bỏ khỏi báo cáo.
  if (!input.employeeId && [...entries, ...fuels].some((row) => row.employee_id == null)) {
    employees.push({ id: null, full_name: 'Chưa gán nhân viên', is_active: 0 });
  }
  const company =
    db.prepare('SELECT company_name, company_address FROM app_settings WHERE id = 1').get() || {};
  return { entries, fuels, fuelLegsByRecordId, employees, company };
}

module.exports = { filters, reportInputForUser, filterEmployees, reportCatalog, reportData };
