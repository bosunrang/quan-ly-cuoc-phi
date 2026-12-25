'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createApp } = require('../../server/index.cjs');

test('CRM nhập nhiều lô, loại trùng và giữ đúng thứ tự khi đọc từ cuối chỉ mục', async (t) => {
  const app = createApp({ dbFile: ':memory:', allowDevLogin: true });
  t.after(() => app.close());
  app.db.exec('UPDATE users SET must_change_password=0');
  const { port } = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}/api`;
  const login = await fetch(`${base}/dev-login`, { method: 'POST' });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  async function crm(query, body) {
    const response = await fetch(`${base}/crm${query}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, 200, result.error);
    return result;
  }
  const rows = Array.from({ length: 2013 }, (_, i) => ({
    code: i % 2 ? 'KD1' : 'KD2',
    name: i % 2 ? 'An' : 'Binh',
    date: i % 3 ? '2026-12-15' : '2026-12-16',
    time: i % 5 ? '12:00:00' : '08:00:00',
    address: `Đà Nẵng ${i}`,
  }));
  assert.deepEqual((await crm('')).members, []);
  const body = { fileName: 'crm.xlsx', rows: [...rows, rows[0]] };
  assert.deepEqual(await crm('/import', body), { added: rows.length, duplicates: 1 });
  assert.deepEqual(await crm('/import', body), { added: 0, duplicates: rows.length + 1 });
  const ordered = rows
    .slice()
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        a.name.localeCompare(b.name) ||
        a.time.localeCompare(b.time),
    );
  for (const [filter, expected] of [
    ['search=da+nang', ordered],
    ['search=da', ordered],
    [
      'code=KD1&search=nang&from=2026-12-16',
      ordered.filter((r) => r.code === 'KD1' && r.date === '2026-12-16'),
    ],
  ]) {
    const pages = Math.ceil(expected.length / 50);
    for (const page of [1, pages - 1, pages, pages + 1]) {
      const result = await crm(`?${filter}&page=${page}`);
      const actualPage = Math.min(page, pages);
      assert.equal(result.count, expected.length);
      assert.equal(result.page, actualPage);
      assert.equal(result.members.length, 2);
      assert.deepEqual(
        result.items.map((r) => r.address),
        expected.slice((actualPage - 1) * 50, actualPage * 50).map((r) => r.address),
      );
    }
  }
});
