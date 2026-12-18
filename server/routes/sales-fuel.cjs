'use strict';

const { transaction } = require('../db.cjs');
const { segmentKind, isMissingLocation } = require('../../shared/sales-address.mjs');
const { badRequest, conflict, isIsoDate, notFound, IMPORT_MAX_BODY_BYTES } = require('../http.cjs');
const { writeAudit } = require('../audit.cjs');
const { calculateFuelTotal, toFuelPrice, FUEL_TYPES } = require('../fuel/calculation.cjs');
const { consumptionProfiles } = require('../fuel/records.cjs');
const { fetchPetrolimexPrices } = require('../fuel/online-prices.cjs');
const { syncPetrolimexE10PriceWhenDue } = require('../fuel/price-sync.cjs');
const { salesAddressSuggestions, salesRouteDistance } = require('../fuel/routes.cjs');

const { members } = require('./crm.cjs');
const { dates } = require('../validation.cjs');
const { nextVersion, requireVersion } = require('../record-version.cjs');
const PAGE = 'sales_fuel';
const latestPerEmployee = `FROM sales_fuel s
  JOIN (SELECT crm_code, MAX(entry_date) AS entry_date FROM sales_fuel GROUP BY crm_code)
  USING (crm_code, entry_date)`;

function field(value, max = 500) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw badRequest('Thiếu thông tin nhân viên hoặc địa chỉ không hợp lệ.');
  return value.trim();
}

function vehicleMode(vehicle) {
  if (vehicle === 'motorcycle') return 'motorcycle';
  if (vehicle === 'truck') return 'car';
  throw badRequest('Phương tiện không hợp lệ.');
}

function placeRef(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.length > 4096)
    throw badRequest('Mã địa điểm VietMap không hợp lệ.');
  return value;
}

function e10PriceQuery(db) {
  return db.prepare(`SELECT price FROM fuel_prices WHERE fuel_type=? AND region=?
 AND effective_date<=? ORDER BY effective_date DESC LIMIT 1`);
}

function prepareDay(day, profiles, priceQuery) {
  if (
    !isIsoDate(day?.date) ||
    !Array.isArray(day.visits) ||
    day.visits.length < 2 ||
    !Array.isArray(day.distances)
  )
    throw badRequest('Mỗi ngày cần ít nhất hai điểm check-in và đủ chặng giữa các điểm liên tiếp.');
  const code = field(day.code, 100).toUpperCase();
  const name = field(day.name, 200);
  vehicleMode(day.vehicle);
  let previous = '';
  const visits = day.visits.map((visit) => {
    const time = field(visit?.time, 8);
    if (!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time) || time < previous)
      throw badRequest('Giờ check-in không đúng thứ tự.');
    previous = time;
    if (visit.skipped !== undefined && typeof visit.skipped !== 'boolean')
      throw badRequest('Trạng thái bỏ qua điểm không hợp lệ.');
    return {
      time,
      address: field(visit.address),
      refId: placeRef(visit.refId),
      ...(visit.skipped ? { skipped: true } : {}),
    };
  });
  // Giữ đủ lượt để đối chiếu CRM và khôi phục, chỉ tính km giữa các điểm còn lại.
  const active = visits.filter((visit) => !visit.skipped);
  const distances = day.distances;
  if (active.length < 2 || distances.length !== active.length - 1)
    throw badRequest('Cần giữ ít nhất hai điểm và nhập đủ km giữa các điểm còn lại.');
  const confirmed = new Set(Array.isArray(day.manualZeroLegs) ? day.manualZeroLegs : []);
  const manualZeroLegs = [];
  for (const [i, km] of distances.entries()) {
    const from = active[i];
    const to = active[i + 1];
    const kind = segmentKind(from.address, to.address, from.refId, to.refId);
    if (
      !Number.isFinite(km) ||
      km < 0 ||
      !Number.isSafeInteger(Math.round(km * 100)) ||
      Math.round(km * 100) / 100 !== km ||
      (kind === 'same' && km !== 0)
    )
      throw badRequest('Quãng đường không hợp lệ.');
    if (kind === 'unresolved' && km === 0) {
      if (!confirmed.has(i))
        throw badRequest('Chưa xác định được vị trí. Hãy sửa địa chỉ, nhập km hoặc bỏ qua điểm.');
      manualZeroLegs.push(i);
    }
  }
  const profile = profiles[day.vehicle];
  const region = day.region === undefined ? 'region1' : day.region;
  if (day.company === true || !['region1', 'region2'].includes(region))
    throw badRequest('Chọn giá E10 Vùng 1 hoặc Vùng 2.');
  const fuelPrice = priceQuery.get(FUEL_TYPES[0], region, day.date)?.price;
  if (
    !Number.isSafeInteger(fuelPrice) ||
    fuelPrice <= 0 ||
    day.fuelPrice !== fuelPrice ||
    profile.consumptionLiters !== day.consumptionLiters ||
    profile.consumptionBaseKm !== day.consumptionBaseKm
  )
    throw badRequest('Giá xăng hoặc định mức đã thay đổi. Hãy cập nhật giá và tính lại.');
  // Cộng theo đơn vị 0,01 km rồi làm tròn một lần ở cuối ngày.
  const hundredths = distances.reduce((sum, km) => sum + Math.round(km * 100), 0);
  if (!Number.isSafeInteger(hundredths)) throw badRequest('Tổng quãng đường không hợp lệ.');
  const distanceKm = Math.round(hundredths / 10) / 10;
  const totalFee = calculateFuelTotal({ ...profile, distanceKm, fuelPrice });
  if (!Number.isSafeInteger(totalFee)) throw badRequest('Số tiền không hợp lệ.');
  const detail = {
    region,
    visits,
    distances,
    ...(manualZeroLegs.length ? { manualZeroLegs } : {}),
    ...profile,
    fuelPrice,
    distanceKm,
    totalFee,
  };
  return { code, name, detail };
}

function saveDays(db, user, rows) {
  if (!Array.isArray(rows) || !rows.length) throw badRequest('Chưa có lộ trình để lưu.');
  return transaction(db, () => {
    const profiles = consumptionProfiles(db);
    const priceQuery = e10PriceQuery(db);
    const checkIns = db.prepare(`SELECT full_name, visit_time FROM crm_visits
      WHERE crm_code=? AND visit_date=? ORDER BY visit_time, id`);
    // Giữ cột home rỗng để tương thích với tệp SQLite và bản sao lưu cũ.
    const insert = db.prepare(`INSERT INTO sales_fuel
      (entry_date, crm_code, full_name, home, vehicle, detail, created_by, created_at)
      VALUES (?, ?, ?, '', ?, ?, ?, ?) ON CONFLICT(entry_date, crm_code) DO NOTHING`);
    const at = new Date().toISOString();
    let saved = 0;
    for (const day of rows) {
      const { code, name, detail } = prepareDay(day, profiles, priceQuery);
      // Cho phép sửa địa chỉ để tra bản đồ, nhưng không bỏ sót lượt mới nhập từ máy khác.
      const source = checkIns.all(code, day.date);
      if (
        source.length !== detail.visits.length ||
        source[0].full_name !== name ||
        source.some((v, i) => v.visit_time !== detail.visits[i].time)
      ) {
        throw conflict('Dữ liệu check-in đã thay đổi. Hãy chọn lại nhân viên để tải lộ trình mới.');
      }
      saved += insert.run(
        day.date,
        code,
        name,
        day.vehicle,
        JSON.stringify(detail),
        user.id,
        at,
      ).changes;
    }
    writeAudit(db, user, 'sales_fuel.save', PAGE, null, { saved });
    return { saved };
  });
}

function register(router) {
  router.get('/api/sales-fuel', async (c) => {
    c.requirePage(PAGE);
    const { db } = c;
    const { from, to } = c.query;
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw badRequest('Khoảng ngày không hợp lệ.');
    let priceSyncFailed = false;
    try {
      await syncPetrolimexE10PriceWhenDue(db, fetchPetrolimexPrices);
    } catch {
      // Khi mất kết nối, dùng mốc E10 đã lưu của đúng vùng và ngày.
      priceSyncFailed = true;
    }
    const days = [];
    const code = c.query.code || '';
    if (code) {
      const visits = db
        .prepare(`SELECT full_name AS name, visit_date AS date, visit_time AS time,address
        FROM crm_visits WHERE crm_code=? AND visit_date BETWEEN ? AND ? ORDER BY visit_date, visit_time,id`)
        .iterate(code, from, to);
      for (const { name, date, time, address } of visits) {
        if (days.at(-1)?.date !== date) days.push({ name, date, code, visits: [] });
        days.at(-1).visits.push({ time, address });
      }
    }
    return {
      days,
      priceSyncFailed,
      members: members(db),
      // Hồ sơ có mã CRM từ bản cũ chỉ dùng làm phương án dự phòng khi chưa có lịch sử.
      employees: db
        .prepare(`SELECT p.crm_code AS code, p.vehicle
        FROM employee_profiles p JOIN employees e ON e.id=p.employee_id
        WHERE e.is_active=1 AND p.crm_code=?`)
        .all(code),
      defaults: db
        .prepare(`SELECT crm_code AS code, full_name AS name, vehicle FROM sales_fuel
        WHERE crm_code=? ORDER BY entry_date DESC LIMIT 1`)
        .all(code),
      existing: db
        .prepare(`SELECT crm_code AS code, entry_date AS date FROM sales_fuel
        WHERE crm_code=? AND entry_date BETWEEN ? AND ?`)
        .all(code, from, to),
      prices: db
        .prepare('SELECT * FROM fuel_prices WHERE fuel_type=? ORDER BY effective_date DESC')
        .all(FUEL_TYPES[0])
        .map(toFuelPrice),
      profiles: consumptionProfiles(db),
      configured: Boolean(await c.vietmap.get()),
    };
  });

  router.post('/api/sales-fuel/suggestions', async (c) => {
    c.requirePage(PAGE);
    const text = field(c.body.text);
    if (isMissingLocation(text)) return [];
    try {
      return await salesAddressSuggestions(text, await c.vietmap.get());
    } catch (cause) {
      if ([401, 403].includes(cause.providerStatus))
        throw badRequest('VietMap từ chối truy cập. Hãy kiểm tra khóa API trên máy chủ.');
      throw badRequest('Chưa lấy được gợi ý VietMap. Bạn vẫn có thể nhập địa chỉ.');
    }
  });

  router.post('/api/sales-fuel/distance', async (c) => {
    c.requirePage(PAGE);
    const from = field(c.body.from);
    const to = field(c.body.to);
    if (isMissingLocation(from) || isMissingLocation(to))
      throw badRequest('Chưa xác định được vị trí. Hãy sửa địa chỉ, nhập km hoặc bỏ qua điểm.');
    const mode = vehicleMode(c.body.vehicle);
    const refs = { fromRef: placeRef(c.body.fromRef), toRef: placeRef(c.body.toRef) };
    try {
      return await salesRouteDistance(from, to, await c.vietmap.get(), mode, refs);
    } catch (cause) {
      throw badRequest(
        cause.name === 'TimeoutError'
          ? 'VietMap phản hồi quá lâu.'
          : 'VietMap không trả về km. Kiểm tra địa chỉ, khóa API và hạn mức.',
      );
    }
  });

  router.post(
    '/api/sales-fuel',
    async (c) => {
      c.requirePage(PAGE);
      return saveDays(c.db, c.user, c.body.rows);
    },
    { page: PAGE, maxBodyBytes: IMPORT_MAX_BODY_BYTES },
  );

  router.get('/api/sales-fuel/history', async (c) => {
    c.requirePage(PAGE);
    const { month, code, date } = c.query;
    const select = `SELECT id,entry_date AS date,crm_code AS code,full_name AS name,
      vehicle,detail,created_at AS createdAt FROM sales_fuel`;
    const order = 'ORDER BY entry_date DESC, id DESC';
    const unpack = ({ detail, ...row }) => {
      const { company, ...saved } = JSON.parse(detail);
      return { ...saved, ...row, region: saved.region ?? (company ? null : 'region1') };
    };
    if (date !== undefined) {
      if (!code || !isIsoDate(date)) throw badRequest('Cần chọn nhân viên và ngày hợp lệ.');
      const row = c.db.prepare(`${select} WHERE crm_code=? AND entry_date=?`).get(code, date);
      if (!row) throw notFound('Lộ trình không còn trong lịch sử. Hãy chọn lại nhân viên.');
      return unpack(row);
    }
    // Giữ truy vấn theo tháng cho phiên web cũ.
    if (month !== undefined) {
      if (!isIsoDate(`${month}-01`)) throw badRequest('Tháng không hợp lệ.');
      return c.db
        .prepare(`${select} WHERE entry_date BETWEEN ? AND ? ${order}`)
        .all(`${month}-01`, `${month}-31`)
        .map(unpack);
    }
    const members = c.db
      .prepare(`SELECT crm_code AS code,full_name AS name ${latestPerEmployee}
      ORDER BY full_name,crm_code`)
      .all();
    const conditions = code ? ['crm_code=?'] : [];
    const args = code ? [code] : [];
    if (c.query.from || c.query.to) {
      conditions.push('entry_date BETWEEN ? AND ?');
      args.push(...dates(c.query));
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const count = c.db.prepare(`SELECT COUNT(*) AS n FROM sales_fuel ${where}`).get(...args).n;
    const pageSize = 20;
    const page = Math.max(
      1,
      Math.min(Math.ceil(count / pageSize), parseInt(c.query.page, 10) || 1),
    );
    const items = c.db
      .prepare(`${select} ${where} ${order} LIMIT ? OFFSET ?`)
      .all(...args, pageSize, (page - 1) * pageSize)
      .map(unpack);
    return { items, count, page, pageSize, members };
  });

  router.patch(
    '/api/sales-fuel/:id',
    async (c) => {
      c.requirePage(PAGE);
      const { db, body } = c;
      return transaction(db, () => {
        const row = db
          .prepare('SELECT *,created_at AS updated_at FROM sales_fuel WHERE id=?')
          .get(Number(c.params.id));
        if (!row) throw notFound('Không tìm thấy lộ trình.');
        requireVersion(
          row,
          body.createdAt,
          'sales_fuel_conflict',
          'Lộ trình đã thay đổi. Hãy tải lại lịch sử.',
        );
        const day = { ...body, name: row.full_name, code: row.crm_code, date: row.entry_date };
        const price = e10PriceQuery(db);
        const { detail } = prepareDay(day, consumptionProfiles(db), price);
        const original = JSON.parse(row.detail).visits;
        if (
          original.length !== detail.visits.length ||
          original.some((v, i) => v.time !== detail.visits[i].time)
        ) {
          throw badRequest('Không thể thay đổi số lượt hoặc giờ check-in của lộ trình đã lưu.');
        }
        db.prepare("UPDATE sales_fuel SET home='',vehicle=?,detail=?,created_at=? WHERE id=?").run(
          day.vehicle,
          JSON.stringify(detail),
          nextVersion(row),
          row.id,
        );
        writeAudit(db, c.user, 'sales_fuel.update', PAGE, row.id);
        return { saved: 1 };
      });
    },
    { page: PAGE, maxBodyBytes: IMPORT_MAX_BODY_BYTES },
  );

  router.delete('/api/sales-fuel/:id', async (c) => {
    c.requirePage(PAGE);
    return transaction(c.db, () => {
      const id = Number(c.params.id);
      const result = c.db
        .prepare('DELETE FROM sales_fuel WHERE id = ? AND created_at = ?')
        .run(id, c.query.createdAt || '');
      if (!result.changes) throw notFound('Lộ trình đã thay đổi. Hãy tải lại lịch sử.');
      writeAudit(c.db, c.user, 'sales_fuel.delete', PAGE, id);
      return { ok: true };
    });
  });
}

module.exports = { register };
