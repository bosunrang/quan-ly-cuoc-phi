'use strict';

const { canSeeEveryone, ownEmployeeScopeId } = require('../permissions.cjs');
const { badRequest, isIsoDate, localIsoDate } = require('../http.cjs');
const { fuelScope, fuelCosts } = require('../reports/costs.cjs');
const { STANDARD_FEE_SQL, VARIANCE_WHERE } = require('../reports/variance.cjs');

const PAGE = 'dashboard';

function readPeriod(query) {
  const today = localIsoDate();
  const defaultFrom = `${today.slice(0, 7)}-01`;
  const from = query.from ? String(query.from) : defaultFrom;
  const to = query.to ? String(query.to) : today;
  if (!isIsoDate(from) || !isIsoDate(to)) throw badRequest('Khoảng ngày không hợp lệ.');
  if (from > to) throw badRequest('Khoảng ngày không hợp lệ.');
  return { from, to };
}

function employeeFilter(db, user, query) {
  // Nhân viên xem số liệu của hồ sơ nhân viên liên kết với tài khoản, kể cả
  // phiếu Admin nhập hộ — cùng phạm vi với Danh sách phiếu và Báo cáo.
  if (!canSeeEveryone(user)) {
    return ownEmployeeScopeId(db, user);
  }
  if (!query.employeeId) return null;
  const employeeId = Number(query.employeeId);
  if (!Number.isInteger(employeeId) || employeeId < 1) {
    throw badRequest('Nhân viên không hợp lệ.');
  }
  if (!db.prepare('SELECT id FROM employees WHERE id = ? AND is_active = 1').get(employeeId)) {
    throw badRequest('Nhân viên không hoạt động hoặc không tồn tại.');
  }
  return employeeId;
}

function register(router) {
  router.get('/api/dashboard', async (c) => {
    c.requirePage(PAGE);
    const period = readPeriod(c.query);
    const employeeId = employeeFilter(c.db, c.user, c.query);
    const fuelWhere = fuelScope({ ...period, employeeId });
    const clause =
      'e.entry_date BETWEEN ? AND ?' + (employeeId == null ? '' : ' AND e.employee_id = ?');
    const params = [period.from, period.to];
    if (employeeId != null) params.push(employeeId);

    const customers = c.db
      .prepare(`SELECT COUNT(DISTINCT e.customer) AS count FROM entries e WHERE ${clause}`)
      .get(...params).count;
    // Dùng cùng tập phiếu để tính chi phí theo ngày và chênh lệch ròng theo tháng.
    const entriesByDay = c.db
      .prepare(
        `SELECT e.entry_date AS day, COUNT(*) AS entries,
          SUM(e.transport_fee) AS transport, SUM(e.gate_fee) AS gate,
          COUNT(*) FILTER (WHERE ${VARIANCE_WHERE}) AS changed,
          SUM(${STANDARD_FEE_SQL}) FILTER (WHERE ${VARIANCE_WHERE}) AS standard,
          SUM(e.transport_fee) FILTER (WHERE ${VARIANCE_WHERE}) AS actual
         FROM entries e WHERE ${clause} GROUP BY e.entry_date ORDER BY e.entry_date`,
      )
      .all(...params);
    const daily = new Map();
    const monthly = new Map();
    let entries = 0;
    let transport = 0;
    let gate = 0;
    for (const row of entriesByDay) {
      entries += row.entries;
      transport += row.transport;
      gate += row.gate;
      daily.set(row.day, {
        day: row.day,
        transport: row.transport,
        gate: row.gate,
        other: 0,
        fuel: 0,
      });
      if (!row.changed) continue;
      const month = row.day.slice(0, 7);
      const totals = monthly.get(month) ?? {
        month,
        entries: 0,
        standardFee: 0,
        actualFee: 0,
        difference: 0,
      };
      totals.entries += row.changed;
      totals.standardFee += row.standard;
      totals.actualFee += row.actual;
      totals.difference = totals.actualFee - totals.standardFee;
      monthly.set(month, totals);
    }
    const monthlyVariance = [...monthly.values()];
    const fuelRecords = c.db
      .prepare(
        `SELECT f.period_to AS day, f.total_fee, f.extra_costs
         FROM fuel_records f WHERE ${fuelWhere.sql}`,
      )
      .iterate(...fuelWhere.params);
    const employees = canSeeEveryone(c.user)
      ? c.db
          .prepare(
            'SELECT id, full_name FROM employees WHERE is_active = 1 ORDER BY full_name COLLATE NOCASE',
          )
          .all()
      : [];
    let fuel = 0;
    let other = 0;
    for (const row of fuelRecords) {
      const current = daily.get(row.day) ?? {
        day: row.day,
        transport: 0,
        gate: 0,
        other: 0,
        fuel: 0,
      };
      const costs = fuelCosts(row);
      current.fuel += costs.fuel;
      current.other += costs.other;
      fuel += costs.fuel;
      other += costs.other;
      daily.set(row.day, current);
    }
    return {
      scope: canSeeEveryone(c.user) ? 'all' : 'own',
      period,
      employees: employees.map((row) => ({ id: row.id, name: row.full_name })),
      summary: {
        entries,
        customers,
        transport,
        gate,
        other,
        fuel,
        total: transport + gate + other + fuel,
        varianceEntries: monthlyVariance.reduce((sum, row) => sum + row.entries, 0),
        varianceAmount: monthlyVariance.reduce((sum, row) => sum + row.difference, 0),
      },
      monthlyVariance,
      daily: [...daily.values()]
        .sort((a, b) => a.day.localeCompare(b.day))
        .map((row) => ({ ...row, total: row.transport + row.gate + row.other + row.fuel })),
    };
  });
}

module.exports = { register };
