'use strict';
const { app, BrowserWindow } = require('electron');
const { setTimeout: wait } = require('node:timers/promises');
const assert = require('node:assert/strict');
const XLSX = require('xlsx-js-style');
const labels = require('../../shared/page-labels.json');
const scan = require('./scan.cjs');
const { roles } = require('../../tools/ui-roles.cjs');
const pages = {
  dashboard: '.dash-costs',
  entries: '.entry-toolbar',
  fuel: '.fuel-layout .fuel-history-list',
  sales_fuel: '.fuel-layout .fuel-history-list',
  reports_employee: '.report-form',
  reports_carrier: '.report-variance-filters',
  reports_sales_fuel: '.sales-report-table',
  customers: '.customer-toolbar',
  carriers: '.carrier-choice',
  employees: '.employee-toolbar',
  misa: '.misa-import-card',
  crm: '.crm-toolbar',
  users: '.user-toolbar',
  settings: '.settings-page',
};
const dialogs = {
  entries: '.entry-create-actions button',
  customers: '.customer-import-card .primary',
  fuel: '.fuel-history-actions button:not(:disabled)',
  sales_fuel: '.fuel-history-actions button',
  carriers: '.carrier-rate-button',
  employees: '.employee-intro .primary',
  users: '.user-intro .primary',
};
const tables = new Set([
  'entries',
  'reports_carrier',
  'reports_sales_fuel',
  'customers',
  'employees',
  'misa',
  'crm',
  'users',
]);
const focusPages = new Set(['entries', 'customers', 'employees', 'users', 'fuel', 'sales_fuel']);
const stable = {};
for (const q of [
  '.dialog-header h3',
  '.dialog-header',
  '.mobile-search-head',
  '.vn-date-head',
  '.dialog-footer',
  '.table-scroll .data-table th',
  '.status-pill',
  '.form-title',
  '.panel',
  '.table-title',
  '.fuel-section-head',
  '.field > label',
  '.field',
  '.row-action > svg',
  '.button > svg',
  '.status-pill > svg',
  ...Object.keys(roles).filter((k) => k.startsWith('.status-pill-')),
])
  stable[q] = roles[q];
stable['.button'] = { 'font-size': 'type-button', 'font-weight': 'weight-bold' };
stable['.button:not(.fuel-consumption-action)'] = { 'border-radius': 'radius-control' };
stable['.fuel-vehicle-option.is-active .fuel-consumption-action'] = {
  background: 'teal',
  color: 'on-accent',
};
stable['.pagination'] = { color: 'muted', 'font-size': 'type-caption' };
stable['.pagination:not(.pagination-range)'] = { gap: 'space-2' };
stable['.pagination-range'] = { gap: 'space-4' };
stable['.pagination-footer'] = { background: 'pagination-footer-bg' };

function sampleWorkbook(page) {
  const rows =
    page === 'crm'
      ? [
          ['Người thực hiện', 'Thời gian check in', 'Địa chỉ check in'],
          ['Nguyễn An (KD999)', '25/12/2026 08:30:00', 'Đà Nẵng'],
        ]
      : [
          ['Ngày chứng từ', 'Tên khách hàng', 'Tên hàng', 'Số lượng', 'Tỉnh/Thành phố'],
          ['25/12/2026', 'Nguyễn An', 'Hàng mẫu', 5, 'Đà Nẵng'],
        ];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Data');
  return XLSX.write(book, { type: 'base64', bookType: 'xlsx' });
}

async function test() {
  console.log('Khởi động Electron');
  assert.deepEqual(Object.keys(pages).sort(), Object.keys(labels).sort());
  const origin = 'http://127.0.0.1:' + process.argv[2];
  const win = new BrowserWindow({
    show: false,
    width: 1366,
    height: 768,
    frame: false,
    useContentSize: true,
    webPreferences: { partition: 'ui-check', backgroundThrottling: false },
  });
  const failures = new Set();
  const wc = win.webContents;
  wc.on('did-fail-load', (_e, code, reason) => failures.add('Lỗi tài liệu ' + code + ' ' + reason));
  const run = (code) => wc.executeJavaScript(code);

  wc.on('render-process-gone', (_e, details) => {
    console.error(details.reason);
    app.exit(1);
  });
  wc.session.webRequest.onBeforeRequest((req, allow) =>
    allow({ cancel: !req.url.startsWith(origin + '/') && !req.url.startsWith('data:') }),
  );

  const command = (method, params) => wc.debugger.sendCommand(method, params);

  let count = 0,
    samples = 0;
  async function until(condition, description = condition) {
    for (let i = 0; i < 120; i++) {
      if (await run(condition)) return;
      await wait(75);
    }
    throw Error('Hết thời gian chờ ' + description);
  }
  const exists = (q) => until('!!document.querySelector(' + JSON.stringify(q) + ')', q);
  async function settle() {
    await run(
      'document.fonts.ready.then(()=>{document.body.getBoundingClientRect();for(const a of document.getAnimations())if(a.effect?.getTiming().iterations===1)a.finish()})',
    );
    await wc.capturePage();
  }
  async function measure(name, state = name) {
    await settle();
    const result = await run(
      '(' + scan.toString() + ')(' + JSON.stringify(stable) + ',' + JSON.stringify(state) + ')',
    );
    count++;
    samples += result.samples;
    for (const text of result.fail) failures.add(name + ' / ' + state + ' / ' + text);
  }
  async function resize(width, height) {
    win.setContentSize(width, height);
    await until('innerWidth===' + width);
    await wait(100);
  }
  const click = async (q) => {
    await exists(q);
    await run('document.querySelector(' + JSON.stringify(q) + ').click()');
  };
  console.log('Mở trang thử nghiệm');
  await win.loadURL(origin + '/#/dashboard');
  wc.debugger.attach();
  await command('Emulation.setFocusEmulationEnabled', { enabled: true });
  await exists('.dash-costs');
  for (const [key, q] of Object.entries(pages)) {
    const nav = '.nav-item[title="' + labels[key] + '"]';
    await click(nav);
    await exists(nav + '[aria-current=page]');
    await exists(q);
    if (tables.has(key)) await exists('.data-table tbody tr:nth-child(2)');
    await until("!document.querySelector('.page-stack [aria-busy=true]')");
    await measure(key);
    if (key === 'crm') {
      const centered = await run(`(() => {
        const table = document.querySelector('.crm-table');
        const headers = [...table.tHead.rows[0].cells];
        return ['Mã CRM', 'Nhân viên', 'Check-in', 'Check-out'].every(label => {
          const index = headers.findIndex(th => th.textContent === label);
          return index >= 0 && [...table.rows].every(row => getComputedStyle(row.cells[index]).textAlign === 'center');
        });
      })()`);
      assert.ok(
        centered,
        'Căn giữa tiêu đề và nội dung các cột Mã CRM, Nhân viên, Check-in và Check-out',
      );
    }
    if (key === 'misa' || key === 'crm') {
      // Chạy qua worker của bản build và API xem trước, đóng trước bước ghi.
      await run(`(() => {
        const input = document.querySelector('.misa-import-card input[type=file]');
        const bytes = Uint8Array.fromBase64('${sampleWorkbook(key)}');
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], 'sample.xlsx'));
        input.files = transfer.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await until(
        "document.querySelector('.dialog tbody')?.textContent.includes('Nguyễn An')",
        'Xem trước ' + key,
      );
      await measure(key, 'workbook');
      await click('.dialog-close');
      await until("!document.querySelector('.dialog')");
    }
    if (key === 'misa') {
      await click('.misa-toolbar button[aria-expanded=false]');
      await exists('.misa-table[data-compact=false]');
      await measure(key, 'expanded');
      await click('.misa-toolbar button[aria-expanded=true]');
      await exists('.misa-table[data-compact=true]');
    }
    if (tables.has(key) || ['fuel', 'sales_fuel', 'carriers'].includes(key)) {
      const point = await run(
        "(()=>{const e=document.querySelector('tbody tr:nth-child(2) td:first-child,.carrier-choice:not(.is-selected),.fuel-history-list article:not(.is-voided)');e.scrollIntoView({block:'center',behavior:'instant'});const r=e.getBoundingClientRect();return {x:Math.round(r.x+15),y:Math.round(r.y+10)}})()",
      );
      await settle();
      wc.sendInputEvent({ type: 'mouseMove', ...point });
      await exists('tbody tr:hover,.carrier-choice:hover,.fuel-history-list article:hover');
      await measure(key, 'hover');
      if (key === 'reports_sales_fuel') {
        const highlighted = await run(`(() => {
          const group = document.querySelector('.sales-report-table tbody:hover');
          const color = getComputedStyle(group.querySelector('tr:hover td')).backgroundColor;
          return group.rows.length > 1 &&
            [...group.querySelectorAll('td')].every(cell => getComputedStyle(cell).backgroundColor === color) &&
            [...document.querySelectorAll('.sales-report-table tbody:not(:hover) td')].every(cell => getComputedStyle(cell).backgroundColor !== color);
        })()`);
        assert.ok(highlighted, 'Rê chuột phải tô đủ các chặng của đúng một lộ trình');
      }
      wc.sendInputEvent({ type: 'mouseMove', x: 1, y: 1 });
    }
    if (key === 'reports_sales_fuel') {
      const orderCentered = await run(`(() => {
        const table = document.querySelector('.sales-report-table table');
        const cells = [table.tHead.rows[0].cells[0], ...Array.from(table.tBodies, group => group.rows[0].cells[0])];
        return cells.every(cell => getComputedStyle(cell).textAlign === 'center');
      })()`);
      assert.ok(orderCentered, 'Tiêu đề và số thứ tự phải cùng căn giữa cột STT');
      const layout = await run(`(() => {
        const table = document.querySelector('.sales-report-table table');
        const headers = table.tHead.rows[0].cells;
        const total = [...headers].findIndex(th => th.textContent === 'Tổng km');
        const width = name => parseFloat(getComputedStyle(table).getPropertyValue(name));
        return {
          compact: headers[1].offsetWidth <= width('--layout-col-date') &&
            headers[2].offsetWidth <= width('--layout-sales-report-employee'),
          activities: headers[4].textContent === 'Điểm đến' && headers[5].textContent === 'Hoạt động' &&
            [...table.querySelectorAll('tbody tr')].every(row =>
              row.querySelector('.sales-report-address + .sales-report-activity')?.textContent.startsWith('Ghé thăm')),
          centered: total > 0 && headers[total-1].textContent === 'Km' &&
            getComputedStyle(headers[total]).textAlign === 'center' &&
            [...table.tBodies].every(group => {
              const cell = group.rows[0].cells[total];
              return cell.rowSpan === group.rows.length && getComputedStyle(cell).textAlign === 'center';
            }),
        };
      })()`);
      assert.ok(layout.centered, 'Tổng km cạnh Km, căn giữa và gộp đủ các chặng trong ngày');
      assert.ok(layout.compact, 'Giữ cột ngày và nhân viên gọn trong bảng kê xăng');
      assert.ok(layout.activities, 'Mỗi chặng hiện hoạt động ngay sau điểm đến');
      await run(`(() => {
        const filter = document.querySelector('.sales-report-filters select');
        filter.value = 'KD1';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await exists('.sales-report-table tbody:only-of-type tr:nth-child(2)');
      await measure(key, 'filtered');
      const borders = await run(`(() => {
        const group = document.querySelector('.sales-report-table tbody');
        const width = cell => getComputedStyle(cell).borderBottomWidth;
        return {
          bottom: [...group.querySelectorAll('td[rowspan], tr:last-child td')].map(width),
          inner: width(group.querySelector('.sales-report-address')),
          footer: getComputedStyle(document.querySelector('.pagination-footer')).borderTopWidth,
        };
      })()`);
      assert.ok(
        borders.bottom.every((width) => width === '0px'),
        'Ô gộp không kẻ thêm viền trên thanh phân trang',
      );
      assert.notEqual(borders.inner, '0px');
      assert.notEqual(borders.footer, '0px');
    }
    if (focusPages.has(key)) {
      const button =
        "document.querySelector('tbody button:enabled,.fuel-history-list button:enabled')";
      await run(button + '.focus()');
      for (const type of ['rawKeyDown', 'keyUp'])
        await command('Input.dispatchKeyEvent', {
          type,
          key: 'Tab',
          code: 'Tab',
          windowsVirtualKeyCode: 9,
        });
      await run(button + '.focus()');
      await measure(key, 'focus');
      await run('document.activeElement.blur()');
    }
    if (dialogs[key]) {
      await click(dialogs[key]);
      await exists('.dialog-header');
      await measure(key, 'dialog');
      await resize(390, 844);
      await exists('.dialog-header');
      await measure(key, 'dialog-mobile');
      if (key === 'users') {
        const sales = '.user-dialog input[aria-label="Tính xăng kinh doanh"]';
        await click(sales);
        await exists('.user-page-picker select');
        await measure(key, 'dialog-sales-mobile');
        await resize(1366, 768);
        await measure(key, 'dialog-sales');
        await click(sales);
        await exists('.user-dialog input[aria-label="Tính xăng giao hàng"]');
      }
      if (key === 'employees') {
        await run(
          "(()=>{const s=document.querySelector('.employee-identity select');s.value='sales';s.dispatchEvent(new Event('change',{bubbles:true}))})()",
        );
        await exists('.employee-picker input');
        await measure(key, 'dialog-sales');
      }
      await resize(1366, 768);
      if (key === 'sales_fuel') {
        await exists('.fuel-record-place .sales-activity-note');
        await click('.fuel-record-drawer .dialog-footer .primary');
        await exists('.sales-address + .sales-activity-note');
        for (const [width, height] of [
          [1366, 768],
          [390, 844],
        ]) {
          await resize(width, height);
          await measure(key, 'notes-' + width);
          const fit =
            await run(`[...document.querySelectorAll('.sales-address')].every((address, i) => {
            const note = address.nextElementSibling;
            if (i > 0 && i % 2 === 0) return !note;
            return note?.textContent.startsWith('Ghé thăm') && note.scrollWidth <= note.clientWidth &&
              note.getBoundingClientRect().top >= address.getBoundingClientRect().bottom;
          })`);
          assert.ok(fit, 'Ghi chú CRM chỉ hiện ở đầu tuyến và các điểm đến, không tràn ngang');
        }
        await click('.fuel-calculator-footer .secondary');
        await resize(1366, 768);
      } else await click('.dialog-close');
      if (key === 'employees') await click('.discard-dialog .danger');
      await until("!document.querySelector('.dialog')");
    }
    await resize(390, 844);
    if (tables.has(key)) {
      await click('.mobile-record-card summary');
      await exists('.mobile-record-card[open]');
    }
    await measure(key, 'mobile');
    if (key === 'reports_sales_fuel') {
      assert.ok(
        await run(
          "document.querySelector('.mobile-record-card[open] dd:last-child').textContent.includes('Ghé thăm')",
        ),
        'Hiện hoạt động của chặng trên điện thoại',
      );
    }
    if (key === 'reports_carrier') {
      const toggle = 'button[aria-controls=variance-filters]';
      await click(toggle);
      await exists('#variance-filters[hidden]');
      await measure(key, 'collapsed');
      await click(toggle);
      await exists('#variance-filters:not([hidden]) label select');
    }
    if (key === 'users') {
      await click('.mobile-record-card[open] summary');
      await resize(320, 640);
      await until(
        `(() => {
        const list = document.querySelector('.user-panel .mobile-record-results');
        return list.children[1].getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom;
      })()`,
        'Đủ chỗ cho hai tài khoản trên màn hình thấp',
      );
      await measure(key, 'compact');
    }
    if (tables.has(key)) {
      await resize(768, 1024);
      await until("document.querySelector('.mobile-record-results')?.clientHeight > 0");
      await measure(key, 'tablet');
      await click('.mobile-record-table-toggle button');
      await until("document.querySelector('.data-table')?.clientHeight > 0");
      await measure(key, 'tablet-full');
      await click('.mobile-record-table-toggle button');
      await until("document.querySelector('.mobile-record-results')?.clientHeight > 0");
    }
    await resize(1366, 768);
    console.log('Đã đo', labels[key]);
  }
  for (const kind of ['customers', 'carriers', 'rates', 'misa', 'crm']) {
    await win.loadURL(origin + '/tests/ui/preview.html?' + kind);
    await exists('.dialog tbody tr');
    await measure('import-' + kind, 'all');
    if (kind !== 'customers') {
      await click('.import-summary button.is-duplicate');
      await exists('.is-duplicate[aria-pressed=true]');
      await measure('import-' + kind, 'duplicate');
    }
  }
  console.log(count + ' trạng thái, ' + samples + ' mẫu chữ và biểu tượng');
  if (failures.size) throw Error([...failures].join('\n'));
}
process.on('uncaughtException', (e) => {
  console.error(e);
  app.exit(1);
});
app
  .whenReady()
  .then(test)
  .then(() => app.exit(0))
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
