'use strict';

const { transaction } = require('../db.cjs');
const { writeAudit } = require('../audit.cjs');
const { isIsoDate } = require('../http.cjs');
const { E10_PRODUCT } = require('./online-prices.cjs');

const E10_FUEL_TYPE = 'Xăng E10';
const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
const syncState = new WeakMap();

/**
 * Lưu giá Xăng E10 RON 95-III cho cả hai vùng theo ngày điều chỉnh của Petrolimex.
 * Mốc nhập tay cùng ngày được giữ nguyên; nếu Petrolimex đính chính dữ liệu
 * của chính mốc tự động, lần đồng bộ sau sẽ cập nhật lại mốc đó.
 */
async function syncPetrolimexE10Price(db, fetchPrices) {
  const online = await fetchPrices();
  const item = online?.items?.find((item) => item.name === E10_PRODUCT);
  if (
    !isIsoDate(online?.priceDate) ||
    typeof online.source !== 'string' ||
    !online.source.trim() ||
    !Number.isSafeInteger(item?.region1) ||
    item.region1 <= 0
  ) {
    throw new Error('Petrolimex chưa trả về giá Xăng E10 RON 95-III, Vùng 1 hợp lệ.');
  }

  const admin = db
    .prepare('SELECT id FROM users WHERE is_admin = 1 AND is_active = 1 ORDER BY id LIMIT 1')
    .get();
  if (!admin) throw new Error('Không tìm thấy tài khoản quản trị để lưu giá xăng tự động.');

  return transaction(db, () => {
    const first = saveRegion(db, online, admin, 'region1', item.region1);
    if (!Number.isSafeInteger(item.region2) || item.region2 <= 0) return first;
    const second = saveRegion(db, online, admin, 'region2', item.region2);
    return { ...first, changed: first.changed || second.changed };
  });
}

function saveRegion(db, online, admin, region, price) {
  const existing = db
    .prepare('SELECT * FROM fuel_prices WHERE effective_date = ? AND fuel_type = ? AND region = ?')
    .get(online.priceDate, E10_FUEL_TYPE, region);
  const input = {
    effectiveDate: online.priceDate,
    fuelType: E10_FUEL_TYPE,
    region,
    price,
    source: online.source,
    automatic: true,
  };

  if (existing && existing.source !== online.source) {
    return { changed: false, price: existing.price, effectiveDate: online.priceDate };
  }
  if (existing && existing.price === price) {
    return { changed: false, price, effectiveDate: online.priceDate };
  }

  const at = new Date().toISOString();
  let rowId;
  if (existing) {
    db.prepare('UPDATE fuel_prices SET price = ?, source = ?, updated_at = ? WHERE id = ?').run(
      price,
      online.source,
      at,
      existing.id,
    );
    rowId = existing.id;
  } else {
    const inserted = db
      .prepare(
        `INSERT INTO fuel_prices
         (effective_date, fuel_type, region, price, source, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(online.priceDate, E10_FUEL_TYPE, region, price, online.source, admin.id, at, at);
    rowId = Number(inserted.lastInsertRowid);
  }

  writeAudit(db, { username: 'Hệ thống' }, 'fuel.price.upsert', 'fuel_price', rowId, input);
  return { changed: true, price, effectiveDate: online.priceDate };
}

/** Không gọi lại Petrolimex cho mỗi lần đổi trang trong cùng phiên máy chủ. */
function syncPetrolimexE10PriceWhenDue(db, fetchPrices, now = Date.now()) {
  const state = syncState.get(db);
  if (state?.inFlight) return state.inFlight;
  if (state && now - state.lastSuccessAt < AUTO_SYNC_INTERVAL_MS) {
    return Promise.resolve({ changed: false, skipped: true });
  }
  const inFlight = syncPetrolimexE10Price(db, fetchPrices).then(
    (result) => {
      syncState.set(db, { lastSuccessAt: now, inFlight: null });
      return result;
    },
    (error) => {
      syncState.set(db, {
        lastSuccessAt: state?.lastSuccessAt ?? -Infinity,
        lastFailureAt: now,
        inFlight: null,
      });
      throw error;
    },
  );
  syncState.set(db, { lastSuccessAt: state?.lastSuccessAt ?? 0, inFlight });
  return inFlight;
}

// Chỉ trả giá trước cho giao diện có thể nhận kết quả đồng bộ sau đó.
async function preparePrices(db, fetchPrices, background, day) {
  const state = syncState.get(db);
  const hasPrice =
    background &&
    db
      .prepare(
        'SELECT 1 FROM fuel_prices WHERE fuel_type=? AND effective_date<=? AND price>0 LIMIT 1',
      )
      .get(E10_FUEL_TYPE, day);
  if (hasPrice && state?.lastFailureAt && Date.now() - state.lastFailureAt < 60_000)
    return { priceSyncFailed: true };
  const task = syncPetrolimexE10PriceWhenDue(db, fetchPrices);
  if (hasPrice && syncState.get(db)?.inFlight) {
    void task.catch(() => {}); // Lỗi được trả khi giao diện đọc kết quả.
    return { priceSyncPending: true, priceSyncFailed: false };
  }
  try {
    await task;
    return { priceSyncFailed: false };
  } catch {
    return { priceSyncFailed: true };
  }
}

async function finishPriceSync(db) {
  const state = syncState.get(db);
  if (!state?.inFlight) return { priceSyncFailed: Boolean(state?.lastFailureAt) };
  try {
    await state.inFlight;
    return { priceSyncFailed: false };
  } catch {
    return { priceSyncFailed: true };
  }
}

module.exports = {
  syncPetrolimexE10Price,
  syncPetrolimexE10PriceWhenDue,
  preparePrices,
  finishPriceSync,
};
