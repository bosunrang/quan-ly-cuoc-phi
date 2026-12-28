'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('../../server/index.cjs');
const { createSession } = require('../../server/auth.cjs');
const { openDatabase, SCHEMA_VERSION } = require('../../server/db.cjs');
const { rowsForBackup, restoreData } = require('../../server/settings/backup.cjs');

test('km VietMap tồn tại sau khi mở lại, phân biệt chiều, xe và địa điểm, có thể tra lại', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sales-km-'));
  const dbFile = join(dir, 'test.sqlite');
  let app;
  t.after(async () => {
    await app?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const db = openDatabase(dbFile);
  db.exec('DROP TABLE sales_route_distances; PRAGMA user_version=52');
  db.close();
  const request = global.fetch;
  async function start(sharedDesktop) {
    app = createApp({ dbFile, sharedDesktop });
    assert.equal(
      app.db.prepare('PRAGMA user_version').get().user_version,
      sharedDesktop ? 52 : SCHEMA_VERSION,
    );
    app.db.exec('UPDATE users SET must_change_password=0');
    const { token } = createSession(app.db, 1);
    const { port } = await app.listen(0, '127.0.0.1');
    return async (path, body, method = 'POST') => {
      const response = await request('http://127.0.0.1:' + port + '/api/' + path, {
        method,
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() };
    };
  }
  let count = 0;
  let meters = 2300;
  t.mock.method(global, 'fetch', async (input) => {
    const url = new URL(input);
    if (url.pathname === '/api/search/v4')
      return Response.json([{ ref_id: url.searchParams.get('text') }]);
    if (url.pathname === '/api/place/v4') return Response.json({ lat: 13, lng: 109 });
    if (url.pathname === '/api/route/v4') {
      count++;
      if (count === 1) await new Promise((resolve) => setTimeout(resolve, 60));
      return Response.json({ paths: meters === null ? [] : [{ distance: meters }] });
    }
    throw new Error(url.pathname);
  });
  let call = await start(true);
  assert.equal((await call('settings/vietmap', { key: 'test-sales' }, 'PATCH')).status, 200);
  const leg = { from: 'Kho A', to: 'Kho B', vehicle: 'motorcycle' };
  const distance = (opts = {}) => call('sales-fuel/distance', { ...leg, ...opts });
  const known = () =>
    call('sales-fuel/known-distances', {
      legs: [
        leg,
        { ...leg, from: leg.to, to: leg.from },
        { ...leg, vehicle: 'truck' },
        { ...leg, toRef: 'other' },
      ],
    });
  const simultaneous = await Promise.all([distance(), distance(), distance()]);
  assert.deepEqual(
    simultaneous.map((r) => r.data.km),
    [2.3, 2.3, 2.3],
  );
  assert.equal(count, 1);
  for (const sharedDesktop of [true, false]) {
    await app.close();
    call = await start(sharedDesktop);
    assert.deepEqual(
      (await known()).data.map((r) => r?.km ?? null),
      [2.3, null, null, null],
    );
    assert.equal((await distance()).data.km, 2.3);
    assert.equal(count, 1);
  }
  meters = 3500;
  assert.equal((await distance({ forceRefresh: true })).data.km, 3.5);
  meters = null;
  assert.equal((await distance({ forceRefresh: true })).status, 400);
  assert.equal((await distance()).data.km, 3.5);
  // Số 0 do VietMap trả về là kết quả hợp lệ, khác với chặng chưa từng tra.
  meters = 0;
  assert.equal((await distance({ vehicle: 'truck' })).data.km, 0);
  assert.deepEqual(
    (await known()).data.map((r) => r?.km ?? null),
    [3.5, null, 0, null],
  );
  assert.equal(count, 4);
  const snapshot = rowsForBackup(app.db);
  assert.equal(snapshot.salesDistances.length, 2);
  const restore = (data) =>
    restoreData(app.db, { id: 1, username: 'admin' }, data, 'test.restore', {});
  for (const invalid of [
    { route_key: '{}' },
    { route_key: 'not-json' },
    { distance_km: -1 },
    { updated_at: '' },
  ]) {
    const damaged = structuredClone(snapshot);
    Object.assign(damaged.salesDistances[1], invalid);
    assert.throws(() => restore(damaged), /Quãng đường VietMap/);
    assert.deepEqual(rowsForBackup(app.db).salesDistances, snapshot.salesDistances);
  }
  const older = { ...snapshot };
  delete older.salesDistances;
  restore(older);
  assert.equal(rowsForBackup(app.db).salesDistances.length, 0);
  restore(snapshot);
  assert.deepEqual(rowsForBackup(app.db).salesDistances, snapshot.salesDistances);
  assert.equal((await call('settings/data/delete', { groups: ['fuel'] })).status, 200);
  assert.equal(rowsForBackup(app.db).salesDistances.length, 2);
  assert.equal((await call('settings/data/delete', { groups: ['salesFuel'] })).status, 200);
  assert.equal(rowsForBackup(app.db).salesDistances.length, 0);
});
