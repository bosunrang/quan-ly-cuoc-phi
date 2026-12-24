'use strict';

// Hồ sơ trước khi có bộ phận đều là nhân viên giao hàng.
const deliveryEmployees = `FROM employees e
  LEFT JOIN employee_profiles p ON p.employee_id=e.id
  WHERE e.is_active=1 AND COALESCE(p.department,'delivery')='delivery'`;

const salesEmployees = `FROM employees e JOIN employee_profiles p ON p.employee_id=e.id
  WHERE e.is_active=1 AND p.department='sales' AND NULLIF(trim(p.crm_code),'') IS NOT NULL`;

function salesEmployee(db, code) {
  return db
    .prepare(`SELECT p.crm_code AS code, e.full_name AS name, e.user_id AS userId, p.vehicle
    ${salesEmployees} AND p.crm_code=?`)
    .get(code);
}

function salesMembers(db, historyOnly = false) {
  const hasHistory = 'AND EXISTS (SELECT 1 FROM sales_fuel s WHERE s.crm_code=p.crm_code)';
  return db
    .prepare(`SELECT p.crm_code AS code, e.full_name AS name
    ${salesEmployees} ${historyOnly ? hasHistory : ''}
    ORDER BY e.full_name COLLATE NOCASE, p.crm_code`)
    .all();
}

module.exports = { deliveryEmployees, salesEmployee, salesMembers };
