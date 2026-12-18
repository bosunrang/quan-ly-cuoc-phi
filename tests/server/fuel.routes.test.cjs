'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  checkVietMapConnection,
  estimateRoute,
  salesAddressSuggestions,
  salesRouteDistance,
  saveRouteLegs,
} = require('../../server/fuel/routes.cjs');

test('kiểm tra VietMap luôn gọi trực tiếp, nhận diện lỗi định tuyến, hạn mức và mất mạng', async (t) => {
  const requests = [];
  let mode = 'ok';
  t.mock.method(global, 'fetch', async (url) => {
    requests.push(url.pathname);
    assert.equal(url.searchParams.get('apikey'), 'test-check');
    if (mode === 'offline') throw new TypeError('test-check');
    if (mode === 'timeout') throw new DOMException('test-check', 'TimeoutError');
    if (mode === 'limit') return new Response('test-check', { status: 429 });
    if (mode === 'empty') return json([]);
    if (url.pathname === '/api/autocomplete/v4')
      return json([{ display: 'Chợ Bến Thành', ref_id: 'auto:cho' }]);
    if (url.pathname === '/api/search/v4') return json([{ ref_id: 'geocode:cho' }]);
    if (url.pathname === '/api/place/v4') return json({ lat: 10.77, lng: 106.69 });
    assert.equal(url.pathname, '/api/route/v4');
    return json({
      code: mode === 'bad-route' ? 'ZERO_RESULTS' : 'OK',
      paths: [{ distance: 1500 }],
    });
  });
  const check = () => checkVietMapConnection('test-check');
  const paths = ['/api/autocomplete/v4', '/api/search/v4', '/api/place/v4', '/api/route/v4'];
  assert.deepEqual(await check(), { ok: true });
  assert.deepEqual(requests.splice(0), paths);
  for (const [state, pattern] of [
    ['bad-route', /quãng đường/],
    ['limit', /429/],
    ['offline', /mạng/],
    ['timeout', /quá lâu/],
    ['empty', /gợi ý/],
  ]) {
    mode = state;
    const result = await check();
    assert.equal(result.ok, false);
    assert.match(result.message, pattern);
    assert.doesNotMatch(result.message, /test-check/);
    assert.deepEqual(requests.splice(0), mode === 'bad-route' ? paths : paths.slice(0, 1));
  }
});

test('gợi ý VietMap lọc kết quả lỗi, loại trùng và giữ đúng mã đã chọn giữa hai chặng', async (t) => {
  const calls = [];
  const options = Array.from({ length: 7 }, (_, i) => ({
    ref_id: 'auto:abc+' + i,
    display: 'Điểm ' + i,
    ignored: 'không trả về',
  }));
  t.mock.method(global, 'fetch', async (url) => {
    calls.push(url.pathname);
    const params = url.searchParams;
    assert.equal(params.get('apikey'), 'test-only');
    if (url.pathname === '/api/autocomplete/v4') {
      assert.equal(params.get('text'), 'Cầu');
      assert.equal(params.get('display_type'), '5');
      return json([null, {}, { display: 'Thiếu mã' }, options[0], ...options]);
    }
    if (url.pathname === '/api/place/v4') {
      const index = options.findIndex((o) => o.ref_id === params.get('refid'));
      assert.notEqual(index, -1);
      return json({ lat: 10 + index, lng: 106 });
    }
    assert.equal(url.pathname, '/api/route/v4');
    const [a, b] = params.getAll('point');
    return json({ paths: [{ distance: (parseInt(a, 10) * 10 + parseInt(b, 10)) * 1000 }] });
  });
  assert.deepEqual(await salesAddressSuggestions('Cầ', 'test-only'), []);
  assert.equal(calls.length, 0);
  const matches = await salesAddressSuggestions('Cầu', 'test-only');
  assert.deepEqual(
    matches,
    options.slice(0, 5).map(({ display, ref_id }) => ({ address: display, refId: ref_id })),
  );
  const leg = (i, j) =>
    salesRouteDistance('Cùng tên', 'Cùng tên', 'test-only', 'car', {
      fromRef: matches[i].refId,
      toRef: matches[j].refId,
    });
  const results = await Promise.all([leg(0, 1), leg(1, 2)]);
  assert.deepEqual(
    results.map((r) => r.km),
    [111, 122],
  );
  assert.equal((await leg(0, 1)).km, 111);
  assert.equal(calls.filter((path) => path === '/api/place/v4').length, 3);
  assert.equal(calls.filter((path) => path === '/api/route/v4').length, 2);
});

test('kinh doanh tra đúng chiều và phương tiện, dùng lại đúng chặng', async (t) => {
  const requests = [];
  t.mock.method(global, 'fetch', async (url) => {
    if (url.pathname.includes('search')) return json([{ ref_id: url.searchParams.get('text') }]);
    if (url.pathname.includes('place'))
      return json({ lat: url.searchParams.get('refid') === 'Nhà KD' ? 10 : 11, lng: 106 });
    requests.push([url.searchParams.get('vehicle'), ...url.searchParams.getAll('point')]);
    return json({ paths: [{ distance: requests.length * 1000 }] });
  });
  const get = (a, b, vehicle = 'motorcycle') => salesRouteDistance(a, b, 'test', vehicle);
  assert.equal((await get('Nhà KD', 'Khách KD')).km, 1);
  assert.equal((await get('Khách KD', 'Nhà KD')).km, 2);
  assert.equal((await get('Nhà KD', 'Khách KD', 'car')).km, 3);
  assert.equal((await get('Nhà KD', 'Khách KD')).km, 1);
  assert.deepEqual(requests, [
    ['motorcycle', '10,106', '11,106'],
    ['motorcycle', '11,106', '10,106'],
    ['car', '10,106', '11,106'],
  ]);
});

function emptyRouteDatabase() {
  return { prepare: () => ({ get: () => undefined, run: () => undefined }) };
}

function json(payload) {
  return { ok: true, json: async () => payload };
}

test('lấy km VietMap bằng Search, Place rồi Route; API key không trả về client', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (input) => {
    const url = new URL(input);
    calls.push(url);
    if (url.pathname === '/api/search/v4') {
      return json([{ ref_id: `geocode:${url.searchParams.get('text')}` }]);
    }
    if (url.pathname === '/api/place/v4') {
      const refId = url.searchParams.get('refid');
      return json(
        refId.includes('Điểm đi kiểm thử')
          ? { lat: 10.75, lng: 106.67 }
          : { lat: 10.8, lng: 106.72 },
      );
    }
    if (url.pathname === '/api/route/v4') {
      return json({ code: 'OK', paths: [{ distance: 12_345 }] });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const result = await estimateRoute({
      db: emptyRouteDatabase(),
      from: 'Điểm đi kiểm thử',
      to: 'Điểm đến kiểm thử',
      vietmapApiKey: 'private-vietmap-key',
    });
    assert.deepEqual(result, { km: 12.3, source: 'VietMap', estimated: false });
    assert.equal(calls.filter((url) => url.pathname === '/api/search/v4').length, 2);
    assert.equal(calls.filter((url) => url.pathname === '/api/place/v4').length, 2);
    const route = calls.find((url) => url.pathname === '/api/route/v4');
    assert.equal(route.searchParams.getAll('point').join('|'), '10.75,106.67|10.8,106.72');
    assert.equal(route.searchParams.get('vehicle'), 'car');
  } finally {
    global.fetch = originalFetch;
  }
});

test('yêu cầu cấu hình key khi không có km đã lưu', async () => {
  await assert.rejects(
    estimateRoute({
      db: emptyRouteDatabase(),
      from: 'Điểm A chưa lưu',
      to: 'Điểm B chưa lưu',
      vietmapApiKey: '',
    }),
    /VIETMAP_API_KEY/,
  );
});

test('dùng cache chiều ngược khi lộ trình đã được thiết lập', async () => {
  let reads = 0;
  const db = {
    prepare: () => ({
      get: () => {
        reads += 1;
        return reads === 2 ? { distance_km: 7 } : undefined;
      },
      run: () => undefined,
    }),
  };
  const result = await estimateRoute({ db, from: 'A', to: 'B', vietmapApiKey: '' });
  assert.deepEqual(result, {
    km: 7,
    source: 'Chặng ngược đã lưu trong ứng dụng',
    estimated: false,
  });
  assert.equal(reads, 2);
});

test('làm mới km bỏ qua quãng đường đã lưu và gọi lại VietMap', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (input) => {
    const url = new URL(input);
    calls.push(url);
    if (url.pathname === '/api/search/v4') {
      return json([{ ref_id: `geocode:${url.searchParams.get('text')}` }]);
    }
    if (url.pathname === '/api/place/v4') {
      const refId = url.searchParams.get('refid');
      return json(
        refId.includes('Điểm đi đã lưu') ? { lat: 10.7, lng: 106.6 } : { lat: 10.8, lng: 106.7 },
      );
    }
    if (url.pathname === '/api/route/v4') {
      return json({ code: 'OK', paths: [{ distance: 8_900 }] });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  const db = {
    prepare: () => ({
      get: () => ({ distance_km: 7 }),
      run: () => undefined,
    }),
  };

  try {
    const result = await estimateRoute({
      db,
      from: 'Điểm đi đã lưu',
      to: 'Điểm đến đã lưu',
      vietmapApiKey: 'private-vietmap-key',
      forceRefresh: true,
    });
    assert.deepEqual(result, { km: 8.9, source: 'VietMap', estimated: false });
    assert.equal(calls.filter((url) => url.pathname === '/api/route/v4').length, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('km nhập tay trong chứng từ ghi đè cache lộ trình dùng chung', () => {
  const statements = [];
  const db = {
    prepare: (sql) => {
      statements.push(sql);
      return { run: () => undefined };
    },
  };
  saveRouteLegs(db, 1, [{ from: 'A', to: 'B', km: 10 }], '2026-09-21T00:00:00Z');
  assert.equal(statements.length, 2);
  assert.match(statements[0], /fuel_record_legs/);
  assert.match(statements[1], /route_distances/);
});
