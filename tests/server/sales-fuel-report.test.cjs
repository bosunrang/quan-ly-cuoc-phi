'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const XLSX = require('xlsx-js-style');
const { strFromU8, unzipSync } = require('fflate');
const { createSession } = require('../../server/auth.cjs');
const { createApp } = require('../../server/index.cjs');

const period = 'from=2026-11-01&to=2026-11-11';
async function setup(t, prepare) {
  const app = createApp({ dbFile: ':memory:' });
  t.after(() => app.close());
  const { db } = app;
  db.exec(`UPDATE users SET must_change_password=0;
    INSERT INTO users (username,password_hash,password_salt,full_name,created_at,updated_at,must_change_password)
    SELECT 'staff',password_hash,password_salt,'NV',created_at,updated_at,0 FROM users WHERE id=1;
    INSERT INTO user_pages(user_id,page_key) VALUES(2,'sales_fuel');
    INSERT INTO sales_fuel_access(user_id,crm_code) VALUES(2,'KD01');`);
  const insert =
    db.prepare(`INSERT INTO sales_fuel(entry_date,crm_code,full_name,home,vehicle,detail,created_by,created_at)
     VALUES(?,?,'Nguyễn An','',?,?,1,datetime('now'))`);
  const detail = {
    visits: [
      { address: 'A' },
      { address: 'Không tìm thấy', skipped: true },
      { address: 'B' },
      { address: 'C' },
    ],
    distances: [1.25, 2.04],
    distanceKm: 3.3,
    fuelPrice: 20000,
    totalFee: 1650,
  };
  for (let day = 1; day <= 12; day++) {
    const record = day === 1 ? { ...detail, fuelPrice: 18000, totalFee: 1485 } : detail;
    insert.run(
      '2026-11-' + String(day).padStart(2, '0'),
      'KD01',
      'motorcycle',
      JSON.stringify(record),
    );
  }
  insert.run(
    '2026-11-11',
    'KD02',
    'truck',
    JSON.stringify({
      ...detail,
      visits: [{ address: 'Trung tâm' }],
      distances: [1, 2],
      distanceKm: 3,
      totalFee: 4200,
    }),
  );
  prepare?.(db);
  const { port } = await app.listen(0, '127.0.0.1');
  const tokens = [1, 2].map((id) => createSession(db, id).token);
  return async (path, status = 200, staff = false) => {
    const response = await fetch('http://127.0.0.1:' + port + '/api/reports/' + path, {
      headers: { authorization: 'Bearer ' + tokens[staff ? 1 : 0] },
    });
    const data = await response.json();
    assert.equal(response.status, status, data.error);
    return data;
  };
}

test('xăng kinh doanh tính tổng cả kỳ, lọc theo mã CRM, nối qua điểm bỏ qua và giữ giá cũ', async (t) => {
  const get = await setup(t);
  const report = await get('sales-fuel?' + period);
  assert.deepEqual(report.summary, { routes: 12, employees: 2, distanceKm: 39.3, totalFee: 22185 });
  assert.deepEqual(
    report.employees.map((e) => e.code),
    ['KD01', 'KD02'],
  );
  assert.equal(report.pageCount, 2);
  assert.equal(report.items.length, 10);
  assert.deepEqual(
    report.items.slice(0, 3).map(({ date, code }) => [date, code]),
    [
      ['2026-11-11', 'KD01'],
      ['2026-11-11', 'KD02'],
      ['2026-11-10', 'KD01'],
    ],
  );
  assert.equal(report.items.at(-1).date, '2026-11-03');
  const next = await get('sales-fuel?' + period + '&page=2');
  assert.deepEqual(
    next.items.map((row) => row.date),
    ['2026-11-02', '2026-11-01'],
  );
  assert.deepEqual(report.items[0].legs, [
    { order: 1, from: 'A', to: 'B', km: 1.25 },
    { order: 2, from: 'B', to: 'C', km: 2.04 },
  ]);
  assert.equal(next.items[1].fuelPrice, 18000);
  assert.equal(report.items[0].fuelPrice, 20000);
  const first = await get('sales-fuel?' + period + '&code=KD01');
  assert.equal(first.items[0].date, '2026-11-11');
  const filtered = await get('sales-fuel?' + period + '&code=KD01&page=99');
  assert.deepEqual(filtered.summary, {
    routes: 11,
    employees: 1,
    distanceKm: 36.3,
    totalFee: 17985,
  });
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0].date, '2026-11-01');
  const old = await get('sales-fuel?' + period + '&code=KD02');
  assert.equal(old.items[0].vehicle, 'Ô tô');
  assert.equal(old.items[0].legs[1].from, 'Trung tâm');
  await get('sales-fuel?from=2026-11-30&to=2026-11-01', 400);
  await get('sales-fuel?' + period + '&code=%20', 400);
  await get('sales-fuel?' + period + '&employeeId=1', 400);
  await get('print?type=unknown&' + period, 400);
  await get('export?type=sales-fuel&' + period + '&code=NONE', 400);
  for (const path of ['sales-fuel?', 'print?type=sales-fuel&', 'export?type=sales-fuel&']) {
    await get(path + period, 403, true);
  }
});

test('không cộng thiếu khi một ngày ở trang sau bị mất tiền xăng', async (t) => {
  const get = await setup(t, (db) =>
    db.exec(`
    UPDATE sales_fuel SET detail=json_remove(detail,'$.totalFee')
    WHERE crm_code='KD01' AND entry_date='2026-11-01'`),
  );
  await get('sales-fuel?' + period, 400);
  await get('export?type=sales-fuel&' + period, 400);
  await get('print?type=sales-fuel&' + period, 400);
  const valid = await get('sales-fuel?' + period + '&code=KD02');
  assert.equal(valid.summary.totalFee, 4200);
});

test('báo lỗi khi số chặng sai và vẫn cho xem các ngày hợp lệ', async (t) => {
  const get = await setup(t, (db) =>
    db.exec(`
    UPDATE sales_fuel SET detail=json_set(detail,'$.distances',json('[2]'))
    WHERE crm_code='KD01' AND entry_date='2026-11-01'`),
  );
  const failed = await get('sales-fuel?' + period + '&page=2', 400);
  assert.match(failed.error, /KD01.*2026-11-01/);
  const valid = await get('sales-fuel?from=2026-11-02&to=2026-11-02');
  assert.equal(valid.summary.routes, 1);
});

test('Excel và bản in gộp tổng quãng đường theo ngày, xuất đủ kỳ và tách người trùng tên', async (t) => {
  const get = await setup(t);
  const query = '?type=sales-fuel&' + period;
  const file = await get('export' + query + '&code=KD01');
  const buf = Buffer.from(file.contentBase64, 'base64');
  const xml = strFromU8(unzipSync(buf)['xl/worksheets/sheet1.xml']);
  assert.match(xml, /paperSize="9" orientation="landscape"/);
  assert.match(xml, /<sheetView\b[^>]*showGridLines="0"/);
  const book = XLSX.read(buf, { type: 'buffer', cellStyles: true });
  assert.equal(book.SheetNames.length, 1);
  const ws = book.Sheets[book.SheetNames[0]];
  assert.equal(ws['!ref'], 'A1:I40');
  assert.equal(ws['!rows'][0].hpt, 18);
  assert.equal(ws['!rows'][3].hpt, 25.5);
  for (const i of [7, 8, 9, 35, 36, 37, 39, 40]) assert.equal(ws['!rows'][i - 1]?.hpt, undefined);
  assert.equal(ws.A4.v, 'BẢNG CHI TIẾT TIỀN XĂNG NHÂN VIÊN KINH DOANH');
  assert.equal(ws.A9.v, 'Nhân viên: Nguyễn An · KD01');
  assert.deepEqual(
    [...'ABCDEFGHI'].map((c) => ws[c + 11].v),
    ['STT', 'Ngày', 'Điểm đi', 'Điểm đến', 'Phương tiện', 'Km', 'Tổng km', 'Giá xăng', 'Tiền xăng'],
  );
  const ranges = ws['!merges'].map((r) => XLSX.utils.encode_range(r));
  for (const col of 'ABEGHI') assert.ok(ranges.includes(col + '12:' + col + '13'));
  for (const range of ['A4:I4', 'A9:I9', 'F39:I39', 'F40:I40']) assert.ok(ranges.includes(range));
  assert.equal(ws.D12.v, 'B');
  assert.equal(ws.F12.v, 1.25);
  assert.equal(ws.F13.v, 2.04);
  assert.equal(ws.G12.v, 3.3);
  assert.equal(ws.H12.v, 18000);
  assert.equal(ws.I12.v, 1485);
  const labels = ['Tổng quãng đường', 'Tổng tiền xăng', 'TỔNG TIỀN'];
  assert.deepEqual([ws.A35.v, ws.A36.v, ws.A37.v], labels);
  assert.equal(ws.C35.v, 36.3);
  assert.equal(ws.C35.w, '36.3 km');
  assert.equal(ws.C35.f, 'ROUND(SUM(G12:G33),1)');
  assert.equal(ws.C36.f, 'SUM(I12:I33)');
  assert.equal(ws.C37.f, 'C36');
  assert.equal(ws.C37.v, 17985);
  const all = await get('export' + query);
  const summary = XLSX.read(all.contentBase64, { type: 'base64' }).Sheets['Tổng hợp'];
  assert.deepEqual([summary.A14.v, summary.A15.v, summary.A16.v], labels);
  assert.equal(summary.C14.f, 'ROUND(SUM(E11:E12),1)');
  assert.equal(summary.C14.v, 39.3);
  assert.equal(summary.C15.f, 'SUM(G11:G12)');
  assert.equal(summary.C16.f, 'C15');
  assert.equal(summary.C16.v, 22185);
  const print = await get('print' + query);
  assert.deepEqual(
    print.sheets.map((s) => s.name),
    ['Tổng hợp', 'KD01 - Nguyễn An', 'KD02 - Nguyễn An'],
  );
  const cells = print.sheets[1].rows.flatMap((r) => r.cells);
  for (const [sheet, start, km] of [
    [print.sheets[0], 14, '39,3 km'],
    [print.sheets[1], 35, '36,3 km'],
  ]) {
    const totals = sheet.rows.slice(start - 1, start + 2);
    assert.deepEqual(
      totals.map((r) => r.cells[0].value),
      labels,
    );
    assert.equal(totals[0].cells[1].value, km);
    assert.equal(totals[2].cells[1].bold, true);
  }
  assert.equal(cells.find((c) => c.address === 'A35').align, 'left');
  assert.equal(cells.find((c) => c.address === 'C35').align, 'right');
  assert.equal(cells.find((c) => c.address === 'A40').colSpan, 3);
  assert.equal(print.sheets[0].rows[9].cells[0].value, 'STT');
  assert.equal(print.sheets[0].columnWidths.length, 8);
  assert.equal(print.sheets[1].columnWidths.length, 9);
  assert.equal(cells.find((c) => c.address === 'G11').value, 'Tổng km');
  const distance = cells.find((c) => c.address === 'G12');
  assert.equal(distance.rowSpan, 2);
  assert.equal(distance.value, '3,3');
  assert.equal(distance.align, 'center');
  assert.ok(!cells.some((c) => c.address === 'G13'));
  assert.equal(cells.find((c) => c.address === 'H12').value, '18.000');
  assert.equal(cells.find((c) => c.address === 'I12').value, '1.485');
  assert.equal(cells.find((c) => c.address === 'C37').value, '17.985');
  assert.equal(
    print.sheets[0].rows.flatMap((r) => r.cells).find((c) => c.address === 'C16').value,
    '22.185',
  );
});
