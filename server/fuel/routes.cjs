'use strict';

const { normalizeSearchText } = require('../db.cjs');
const { salesRouteKey } = require('../../shared/sales-address.mjs');
const { cleanText } = require('./calculation.cjs');

const CACHE_LIMIT = 500;
const VIETMAP_TIMEOUT_MS = 15_000;
const vietmapRouteCache = new Map();
const vietmapPlaceCache = new Map();
const pendingPlaces = new Map();

function cacheResult(cache, key, value) {
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  return value;
}

function routeKey(from, to) {
  return `${normalizeSearchText(from)}>${normalizeSearchText(to)}`;
}

function roundedKilometers(meters) {
  const value = Number(meters);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round((value / 1000) * 10) / 10;
}

function vietmapUrl(path, params) {
  const url = new URL(path, 'https://maps.vietmap.vn');
  for (const [name, value] of params) url.searchParams.append(name, value);
  return url;
}

async function vietmapJson(url, failureMessage, signal = AbortSignal.timeout(VIETMAP_TIMEOUT_MS)) {
  const response = await fetch(url, { signal });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = cleanText(
      Array.isArray(payload?.messages) ? payload.messages.join(', ') : payload?.message,
      300,
    );
    throw Object.assign(new Error(detail || failureMessage), { providerStatus: response.status });
  }
  return payload;
}

async function salesAddressSuggestions(text, apiKey, signal) {
  if (text.length < 3) return [];
  if (!apiKey) throw new Error('Chưa cấu hình VietMap.');
  const matches = await vietmapJson(
    vietmapUrl('/api/autocomplete/v4', [
      ['apikey', apiKey],
      ['text', text],
      ['display_type', '5'],
    ]),
    'Không lấy được gợi ý từ VietMap.',
    signal,
  );
  if (!Array.isArray(matches)) throw new Error('Phản hồi VietMap không hợp lệ.');
  const suggestions = new Map();
  for (const match of matches) {
    const address = typeof match?.display === 'string' ? match.display.trim() : '';
    const refId = match?.ref_id;
    if (
      !address ||
      address.length > 500 ||
      typeof refId !== 'string' ||
      !refId.trim() ||
      refId.length > 4096
    )
      continue;
    suggestions.set(refId, { address, refId });
    if (suggestions.size === 5) break;
  }
  return [...suggestions.values()];
}

async function vietmapCoordinates(address, apiKey, refId) {
  const key = refId
    ? JSON.stringify(['ref', refId])
    : JSON.stringify(['text', address.trim().toLowerCase()]);
  const cached = vietmapPlaceCache.get(key);
  if (cached) return cached;
  // Hai chặng liên tiếp chỉ cần tra tọa độ điểm chung một lần.
  if (pendingPlaces.has(key)) return pendingPlaces.get(key);
  const request = refId ? resolvePlace(refId, apiKey) : lookupPlace(address, apiKey);
  pendingPlaces.set(key, request);
  try {
    return cacheResult(vietmapPlaceCache, key, await request);
  } finally {
    pendingPlaces.delete(key);
  }
}

async function searchRef(address, apiKey, signal) {
  const matches = await vietmapJson(
    vietmapUrl('/api/search/v4', [
      ['apikey', apiKey],
      ['text', address],
      ['display_type', '5'],
    ]),
    'VietMap không tìm được địa chỉ',
    signal,
  );
  const refId = cleanText(Array.isArray(matches) ? matches[0]?.ref_id : '', 1000);
  if (!refId) throw new Error('VietMap không tìm được địa chỉ');
  return refId;
}

async function lookupPlace(address, apiKey) {
  return resolvePlace(await searchRef(address, apiKey), apiKey);
}

async function resolvePlace(refId, apiKey, signal) {
  const place = await vietmapJson(
    vietmapUrl('/api/place/v4', [
      ['apikey', apiKey],
      ['refid', refId],
    ]),
    'VietMap không lấy được tọa độ địa chỉ',
    signal,
  );
  const lat = Number(place?.lat ?? Number.NaN);
  const lng = Number(place?.lng ?? Number.NaN);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    throw new Error('VietMap không lấy được tọa độ địa chỉ');
  }
  return { lat, lng };
}

async function vietmapRouteDistance(
  from,
  to,
  apiKey,
  forceRefresh = false,
  vehicle = 'car',
  sales = null,
) {
  const key = sales
    ? salesRouteKey(vehicle, from, to, sales.fromRef, sales.toRef)
    : routeKey(from, to);
  const cached = vietmapRouteCache.get(key);
  if (cached && !forceRefresh) return cached;

  const [origin, destination] = await Promise.all([
    vietmapCoordinates(from, apiKey, sales?.fromRef),
    vietmapCoordinates(to, apiKey, sales?.toRef),
  ]);
  const meters = await routeMeters(origin, destination, apiKey, vehicle);
  const km = sales && meters === 0 ? 0 : roundedKilometers(meters);
  if (km === null || (!sales && !km)) throw new Error('VietMap không trả về quãng đường');
  return cacheResult(vietmapRouteCache, key, {
    km,
    source: 'VietMap',
    estimated: false,
  });
}

async function routeMeters(origin, destination, apiKey, vehicle, signal) {
  const payload = await vietmapJson(
    vietmapUrl('/api/route/v4', [
      ['apikey', apiKey],
      ['point', `${origin.lat},${origin.lng}`],
      ['point', `${destination.lat},${destination.lng}`],
      ['vehicle', vehicle],
      ['points_encoded', 'true'],
    ]),
    'VietMap không thể tính tuyến đường',
    signal,
  );
  const detail = cleanText(
    Array.isArray(payload?.messages) ? payload.messages.join(', ') : payload?.messages,
    300,
  );
  if (payload?.code && payload.code !== 'OK') {
    throw new Error(detail || 'VietMap không thể tính tuyến đường');
  }
  return payload?.paths?.[0]?.distance;
}

// Thử trực tiếp từng dịch vụ bằng địa điểm công cộng, không đọc hoặc ghi bộ nhớ đệm.
async function checkVietMapConnection(apiKey) {
  const signal = AbortSignal.timeout(VIETMAP_TIMEOUT_MS);
  const address = 'Chợ Bến Thành, Hồ Chí Minh';
  let step = 'gợi ý địa chỉ';
  try {
    const suggestions = await salesAddressSuggestions(address, apiKey, signal);
    if (!suggestions.length) throw new Error();
    step = 'tìm địa chỉ';
    const ref = await searchRef(address, apiKey, signal);
    step = 'lấy tọa độ';
    const origin = await resolvePlace(ref, apiKey, signal);
    step = 'tính quãng đường';
    const meters = await routeMeters(origin, { lat: 10.7798, lng: 106.699 }, apiKey, 'car', signal);
    if (!Number.isFinite(meters) || meters <= 0) throw new Error();
    return { ok: true };
  } catch (error) {
    // Chỉ trả thông báo đã định sẵn, không gửi lỗi gốc có thể chứa khóa.
    const status = error.providerStatus;
    if (status === 401)
      return { ok: false, message: 'VietMap từ chối khóa (401). Hãy kiểm tra lại khóa API.' };
    if (status === 403 || status === 423)
      return {
        ok: false,
        message: `VietMap từ chối yêu cầu ${step} (${status}). Hãy kiểm tra quyền và hạn mức của khóa.`,
      };
    if (status === 429)
      return {
        ok: false,
        message: 'VietMap đang giới hạn số yêu cầu (429). Vui lòng thử lại sau.',
      };
    if (signal.aborted || error.name === 'TimeoutError')
      return { ok: false, message: 'VietMap phản hồi quá lâu. Vui lòng thử lại.' };
    if (error instanceof TypeError)
      return { ok: false, message: 'Không kết nối được với VietMap. Hãy kiểm tra mạng máy chủ.' };
    return { ok: false, message: `VietMap chưa trả về kết quả khi ${step}. Vui lòng thử lại sau.` };
  }
}

function saveRouteLegs(db, recordId, legs, at) {
  const saveLeg = db.prepare(
    'INSERT INTO fuel_record_legs (fuel_record_id, sequence_no, from_name, to_name, distance_km, to_customer_id, to_carrier_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const saveDistance = db.prepare(
    `INSERT INTO route_distances
       (from_name, to_name, from_key, to_key, distance_km, source, updated_at)
     VALUES (?, ?, ?, ?, ?, 'record', ?)
     ON CONFLICT(from_key, to_key) DO UPDATE SET
       from_name = excluded.from_name, to_name = excluded.to_name,
       distance_km = excluded.distance_km, source = excluded.source,
       updated_at = excluded.updated_at`,
  );
  legs.forEach((leg, index) => {
    saveLeg.run(
      recordId,
      index + 1,
      leg.from,
      leg.to,
      leg.km,
      leg.toCustomerId ?? null,
      leg.toCarrierId ?? null,
    );
    // Km trên phiếu (kể cả người dùng sửa tay) là dữ liệu lộ trình chuẩn
    // của ứng dụng và được tái sử dụng ở kỳ sau.
    saveDistance.run(
      leg.from,
      leg.to,
      normalizeSearchText(leg.from),
      normalizeSearchText(leg.to),
      leg.km,
      at,
    );
  });
}

function saveVietmapDistance(db, from, to, distanceKm) {
  db.prepare(
    `INSERT INTO route_distances
       (from_name, to_name, from_key, to_key, distance_km, source, updated_at)
     VALUES (?, ?, ?, ?, ?, 'vietmap', ?)
     ON CONFLICT(from_key, to_key) DO UPDATE SET
       from_name = excluded.from_name, to_name = excluded.to_name,
       distance_km = excluded.distance_km, source = excluded.source,
       updated_at = excluded.updated_at`,
  ).run(
    from,
    to,
    normalizeSearchText(from),
    normalizeSearchText(to),
    distanceKm,
    new Date().toISOString(),
  );
}

async function estimateRoute({ db, from, to, vietmapApiKey, forceRefresh = false }) {
  const fromKey = normalizeSearchText(from);
  const toKey = normalizeSearchText(to);
  if (!forceRefresh) {
    const saved = db
      .prepare('SELECT distance_km FROM route_distances WHERE from_key = ? AND to_key = ?')
      .get(fromKey, toKey);
    if (saved) {
      return { km: saved.distance_km, source: 'Chặng đã lưu trong ứng dụng', estimated: false };
    }
    const reverseSaved = db
      .prepare('SELECT distance_km FROM route_distances WHERE from_key = ? AND to_key = ?')
      .get(toKey, fromKey);
    if (reverseSaved) {
      return {
        km: reverseSaved.distance_km,
        source: 'Chặng ngược đã lưu trong ứng dụng',
        estimated: false,
      };
    }
  }
  if (!vietmapApiKey) {
    throw new Error('Chưa cấu hình VIETMAP_API_KEY trên máy chủ.');
  }
  const result = await vietmapRouteDistance(from, to, vietmapApiKey, forceRefresh);
  saveVietmapDistance(db, from, to, result.km);
  return result;
}

// Chặng kinh doanh tách riêng theo chiều đi, phương tiện và địa điểm đã chọn.
async function salesRouteDistance(from, to, apiKey, vehicle, refs = {}, forceRefresh = false) {
  if (!apiKey) throw new Error('Chưa cấu hình VIETMAP_API_KEY trên máy chủ.');
  return vietmapRouteDistance(from, to, apiKey, forceRefresh, vehicle, refs);
}

module.exports = {
  estimateRoute,
  saveRouteLegs,
  salesRouteDistance,
  salesAddressSuggestions,
  checkVietMapConnection,
};
