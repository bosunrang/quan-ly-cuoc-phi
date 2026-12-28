'use strict';

const { createHmac, randomBytes } = require('node:crypto');
const { transaction } = require('../db.cjs');
const { segmentKind, isMissingLocation, salesRouteKey } = require('../../shared/sales-address.mjs');
const {
  badRequest,
  conflict,
  forbidden,
  isIsoDate,
  notFound,
  IMPORT_MAX_BODY_BYTES,
} = require('../http.cjs');
const { canSeeEveryone } = require('../permissions.cjs');
const { writeAudit } = require('../audit.cjs');
const { calculateFuelTotal, FUEL_TYPES } = require('../fuel/calculation.cjs');
const { consumptionProfiles, listFuelPrices } = require('../fuel/records.cjs');
const { fetchPetrolimexPrices } = require('../fuel/online-prices.cjs');
const { preparePrices, finishPriceSync } = require('../fuel/price-sync.cjs');
const { salesAddressSuggestions, salesRouteDistance } = require('../fuel/routes.cjs');

const { salesEmployee, salesMembers } = require('../fuel/employees.cjs');
const { dates } = require('../validation.cjs');
const { nextVersion, requireVersion } = require('../record-version.cjs');
const PAGE = 'sales_fuel';
// Xác nhận km của từng chặng để khi lưu không phải gọi VietMap lần hai.
// Chỉ dùng cho bản nháp đang mở, không lưu chữ ký vào lịch sử.
const distanceKey = randomBytes(32);
function distanceProof(code, vehicle, from, to, km) {
  return createHmac('sha256', distanceKey)
    .update(JSON.stringify([code, vehicle, from.address, from.refId, to.address, to.refId, km]))
    .digest('base64url');
}

// Chỉ thay địa chỉ trong tuyến. Giờ và thứ tự luôn theo lượt check-in gốc.
function routeAddress({ address, checkout_address }) {
  if (!isMissingLocation(address)) return address;
  const checkout = checkout_address.trim().replace(/\s+/g, ' ');
  if (!isMissingLocation(checkout)) return checkout;
  return /[\p{L}]/u.test(address) ? address : 'Chưa xác định vị trí';
}

function allowedPoint(source, visit) {
  const address = routeAddress(source);
  return (
    isMissingLocation(address) || (visit.address === address && !visit.skipped && !visit.refId)
  );
}

function checkPersonalRoute(day, detail, source) {
  if (source.some((v, i) => !allowedPoint(v, detail.visits[i])))
    throw forbidden('Chỉ được sửa hoặc bỏ qua điểm CRM không tìm thấy vị trí.');
  const points = detail.visits.filter((visit) => !visit.skipped);
  for (const [i, km] of detail.distances.entries()) {
    const from = points[i];
    const to = points[i + 1];
    const kind = segmentKind(from.address, to.address, from.refId, to.refId);
    if (kind === 'unresolved') throw badRequest('Hãy sửa hoặc bỏ qua điểm không tìm thấy vị trí.');
    if (kind === 'same') continue; // prepareDay đã kiểm tra km bằng 0.
    if (day.proofs?.[i] !== distanceProof(day.code, day.vehicle, from, to, km))
      throw badRequest('Số km chưa được VietMap xác nhận. Hãy tải lại trang và cập nhật km.');
  }
}

function ownCode(c) {
  c.requirePage(PAGE);
  if (canSeeEveryone(c.user)) return null;
  const code = c.db
    .prepare('SELECT crm_code FROM sales_fuel_access WHERE user_id=?')
    .get(c.user.id)?.crm_code;
  if (!code) throw forbidden('Tài khoản chưa liên kết mã CRM. Hãy liên hệ quản trị viên.');
  const profile = salesEmployee(c.db, code);
  if (!profile || (profile.userId != null && profile.userId !== c.user.id))
    throw forbidden(
      'Chưa có hồ sơ kinh doanh đang hoạt động cho tài khoản này. Hãy liên hệ quản trị viên.',
    );
  if (c.query.code && c.query.code !== code) throw forbidden();
  return code;
}

function requireAdmin(c) {
  c.requirePage(PAGE);
  if (!canSeeEveryone(c.user)) throw forbidden();
}

function initialDate(db, code) {
  // Ưu tiên ngày gần nhất còn cần tính. Nếu đã lưu hết, mở ngày CRM mới nhất.
  return (
    db
      .prepare(`SELECT v.visit_date AS date FROM crm_visits v
    WHERE v.crm_code=? AND NOT EXISTS (
      SELECT 1 FROM sales_fuel s WHERE s.crm_code=v.crm_code AND s.entry_date=v.visit_date
    ) GROUP BY v.visit_date HAVING COUNT(*)>=2 ORDER BY v.visit_date DESC LIMIT 1`)
      .get(code)?.date ??
    db.prepare('SELECT MAX(visit_date) AS date FROM crm_visits WHERE crm_code=?').get(code).date
  );
}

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
      address: field(visit.address, 1000),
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

function saveDays(db, user, rows, own) {
  if (!Array.isArray(rows) || !rows.length) throw badRequest('Chưa có lộ trình để lưu.');
  return transaction(db, () => {
    const profiles = consumptionProfiles(db);
    const priceQuery = e10PriceQuery(db);
    const checkIns =
      db.prepare(`SELECT full_name, visit_time, address, checkout_address FROM crm_visits
      WHERE crm_code=? AND visit_date=? ORDER BY visit_time, id`);
    // Giữ cột home rỗng để tương thích với tệp SQLite và bản sao lưu cũ.
    const insert = db.prepare(`INSERT INTO sales_fuel
      (entry_date, crm_code, full_name, home, vehicle, detail, created_by, created_at)
      VALUES (?, ?, ?, '', ?, ?, ?, ?) ON CONFLICT(entry_date, crm_code) DO NOTHING`);
    const at = new Date().toISOString();
    const checkedEmployees = new Set();
    let saved = 0;
    for (const day of rows) {
      if (own && day?.code !== own) throw forbidden();
      const { code, name, detail } = prepareDay(day, profiles, priceQuery);
      if (!checkedEmployees.has(code) && !salesEmployee(db, code))
        throw conflict(
          'Nhân viên không còn trong danh sách kinh doanh đang hoạt động. Hãy tải lại trang.',
        );
      checkedEmployees.add(code);
      // Cho phép sửa địa chỉ để tra bản đồ, nhưng không bỏ sót lượt mới nhập từ máy khác.
      const source = checkIns.all(code, day.date);
      if (
        source.length !== detail.visits.length ||
        source[0].full_name !== name ||
        source.some((v, i) => v.visit_time !== detail.visits[i].time)
      ) {
        throw conflict('Dữ liệu check-in đã thay đổi. Hãy tải lại lộ trình mới.');
      }
      if (own) checkPersonalRoute(day, detail, source);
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

// Cả tự điền và tra mới đều phải kiểm tra đúng các lượt CRM của tài khoản.
function distanceReader(db, own) {
  const lookup = db.prepare('SELECT distance_km FROM sales_route_distances WHERE route_key=?');
  const checkIns =
    own &&
    db.prepare(`SELECT address, checkout_address FROM crm_visits
    WHERE crm_code=? AND visit_date=? ORDER BY visit_time,id`);
  const days = new Map();
  return (body) => {
    const from = field(body?.from, 1000);
    const to = field(body?.to, 1000);
    if (isMissingLocation(from) || isMissingLocation(to))
      throw badRequest('Chưa xác định được vị trí. Hãy sửa địa chỉ, nhập km hoặc bỏ qua điểm.');
    const vehicle = body.vehicle;
    const mode = vehicleMode(vehicle);
    const refs = { fromRef: placeRef(body.fromRef), toRef: placeRef(body.toRef) };
    if (own) {
      const { date, fromIndex: start, toIndex: end } = body;
      if (
        !isIsoDate(date) ||
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        start >= end
      )
        throw badRequest('Chặng check-in không hợp lệ.');
      if (!days.has(date)) days.set(date, checkIns.all(own, date));
      const visits = days.get(date);
      if (
        end >= visits.length ||
        !allowedPoint(visits[start], { address: from, refId: refs.fromRef }) ||
        !allowedPoint(visits[end], { address: to, refId: refs.toRef }) ||
        visits.slice(start + 1, end).some((v) => !isMissingLocation(routeAddress(v)))
      )
        throw forbidden('Chỉ được tra chặng giữa các điểm check-in hợp lệ của mình.');
    }
    const key = salesRouteKey(vehicle, from, to, refs.fromRef, refs.toRef);
    return { key, from, to, vehicle, mode, refs, saved: lookup.get(key) };
  };
}

function confirmedDistance(own, { vehicle, from, to, refs }, km) {
  const result = { km, source: 'VietMap', estimated: false };
  if (own)
    result.proof = distanceProof(
      own,
      vehicle,
      { address: from, refId: refs.fromRef },
      { address: to, refId: refs.toRef },
      km,
    );
  return result;
}

async function fetchAndStoreDistance(db, vietmap, { from, to, mode, refs, key }) {
  let result;
  try {
    // Khi chưa có trong SQLite hoặc quản trị viên yêu cầu tra mới, bỏ qua bộ nhớ tạm.
    result = await salesRouteDistance(from, to, await vietmap.get(), mode, refs, true);
  } catch (cause) {
    throw badRequest(
      cause.name === 'TimeoutError'
        ? 'VietMap phản hồi quá lâu.'
        : 'VietMap không trả về km. Kiểm tra địa chỉ, khóa API và hạn mức.',
    );
  }
  db.prepare(`INSERT INTO sales_route_distances (route_key,distance_km,updated_at)
    VALUES (?,?,?) ON CONFLICT(route_key) DO UPDATE SET
    distance_km=excluded.distance_km,updated_at=excluded.updated_at`).run(
    key,
    result.km,
    new Date().toISOString(),
  );
  return result.km;
}

function register(router) {
  // Mỗi máy chủ công ty chỉ tra một lần khi nhiều máy cùng yêu cầu một chặng.
  // Quyền đọc và xác nhận km vẫn được kiểm tra riêng cho từng tài khoản.
  const pendingDistances = new Map();
  router.get('/api/sales-fuel/price-sync', async (c) => {
    ownCode(c);
    const status = await finishPriceSync(c.db);
    return { ...status, prices: listFuelPrices(c.db, FUEL_TYPES[0]) };
  });

  router.get('/api/sales-fuel', async (c) => {
    const own = ownCode(c);
    const { db } = c;
    let { from, to } = c.query;
    if (own && !from && !to) {
      from = to = initialDate(db, own);
      if (!from)
        throw badRequest('Chưa có lượt check-in cho mã CRM của bạn. Hãy liên hệ quản trị viên.');
    }
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw badRequest('Khoảng ngày không hợp lệ.');
    const sync = await preparePrices(
      db,
      fetchPetrolimexPrices,
      c.query.backgroundPrices === '1',
      from,
    );
    const days = [];
    const code = own ?? (c.query.code || '');
    const profile = code ? salesEmployee(db, code) : null;
    if (code && !profile) throw badRequest('Vui lòng chọn nhân viên kinh doanh đang hoạt động.');
    if (code) {
      const visits = db
        .prepare(`SELECT full_name AS name, visit_date AS date, visit_time AS time, address, checkout_address
        FROM crm_visits WHERE crm_code=? AND visit_date BETWEEN ? AND ? ORDER BY visit_date, visit_time,id`)
        .iterate(code, from, to);
      for (const visit of visits) {
        const { name, date, time } = visit;
        if (days.at(-1)?.date !== date) days.push({ name, date, code, visits: [] });
        days.at(-1).visits.push({ time, address: routeAddress(visit) });
      }
    }
    return {
      days,
      ...sync,
      ...(own && { ownCode: own, from, to }),
      members: own ? [{ code, name: profile.name }] : salesMembers(db),
      employees: profile ? [{ code, vehicle: profile.vehicle }] : [],
      defaults: db
        .prepare(`SELECT crm_code AS code, full_name AS name, vehicle FROM sales_fuel
        WHERE crm_code=? ORDER BY entry_date DESC LIMIT 1`)
        .all(code),
      existing: db
        .prepare(`SELECT crm_code AS code, entry_date AS date FROM sales_fuel
        WHERE crm_code=? AND entry_date BETWEEN ? AND ?`)
        .all(code, from, to),
      prices: listFuelPrices(db, FUEL_TYPES[0]),
      profiles: consumptionProfiles(db),
      configured: Boolean(await c.vietmap.get()),
    };
  });

  router.post('/api/sales-fuel/suggestions', async (c) => {
    ownCode(c);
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

  // Đọc theo lô khi mở tuyến hoặc sửa điểm. Tuyệt đối không gọi VietMap ở đây.
  router.post('/api/sales-fuel/known-distances', async (c) => {
    const own = ownCode(c);
    const legs = c.body.legs;
    if (!Array.isArray(legs) || legs.length > 64) throw badRequest('Danh sách chặng không hợp lệ.');
    const read = distanceReader(c.db, own);
    return legs.map((body) => {
      const leg = read(body);
      return leg.saved ? confirmedDistance(own, leg, leg.saved.distance_km) : null;
    });
  });

  router.post('/api/sales-fuel/distance', async (c) => {
    const own = ownCode(c);
    if (own && c.body.forceRefresh) throw forbidden('Chỉ quản trị viên được tra lại km đã lưu.');
    const leg = distanceReader(c.db, own)(c.body);
    if (!c.body.forceRefresh && leg.saved) {
      return confirmedDistance(own, leg, leg.saved.distance_km);
    }
    let request = pendingDistances.get(leg.key);
    if (!request) {
      request = fetchAndStoreDistance(c.db, c.vietmap, leg).finally(() =>
        pendingDistances.delete(leg.key),
      );
      pendingDistances.set(leg.key, request);
    }
    return confirmedDistance(own, leg, await request);
  });

  router.post(
    '/api/sales-fuel',
    async (c) => {
      return saveDays(c.db, c.user, c.body.rows, ownCode(c));
    },
    { page: PAGE, maxBodyBytes: IMPORT_MAX_BODY_BYTES },
  );

  router.get('/api/sales-fuel/history', async (c) => {
    const own = ownCode(c);
    const code = own ?? c.query.code;
    const { month, date } = c.query;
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
        .prepare(
          `${select} WHERE entry_date BETWEEN ? AND ? ${own ? 'AND crm_code=?' : ''} ${order}`,
        )
        .all(`${month}-01`, `${month}-31`, ...(own ? [own] : []))
        .map(unpack);
    }
    const members = own ? [] : salesMembers(c.db, true);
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
      requireAdmin(c);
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
    requireAdmin(c);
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
