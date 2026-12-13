'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  auditStyles,
  auditUi,
  auditProject,
  unusedTokens,
} = require('../tools/check-ui-standards.cjs');

function cssErrors(css, path = 'src/features/example/example.css') {
  return auditStyles([{ path, css }]).errors;
}

test('bắt giá trị thô trong CSS lồng, chữ hoa và fallback; không đọc chú thích', () => {
  const invalid = [
    'color: rebeccapurple',
    'background: rgb(1 2 3)',
    'color: var(--ink, #fff)',
    'FONT-SIZE: 13px',
    'font-size: calc(var(--type-body) + 1px)',
    'font-weight: 650',
    'line-height: 1.3',
    'padding-inline: 12px',
    'gap: var(--space-2, 8px)',
    'border-radius: 9px',
    'transition: color .2s',
    'outline: none',
    'color: inherit !important',
  ];
  for (const declaration of invalid)
    assert.ok(
      cssErrors(`@media (max-width: 640px) { .example { ${declaration} } }`).length,
      declaration,
    );
  assert.deepEqual(
    cssErrors(
      '/* font-size: 9px; color: #fff */ .example { color: currentColor; padding: 0 auto; }',
    ),
    [],
  );
});

test('bắt token thiếu, vòng lặp và khai lại token gốc trong feature', () => {
  assert.ok(
    cssErrors('.example { color: var(--missing); }').some((error) =>
      error.includes('chưa khai báo'),
    ),
  );
  assert.ok(
    cssErrors('.example { --space-2: 10px; }').some((error) => error.includes('chỉ khai báo')),
  );
  assert.ok(
    cssErrors(':root { --a: var(--b); --b: var(--a); }', 'src/styles/foundation/tokens.css').some(
      (error) => error.includes('vòng lặp'),
    ),
  );
});

test('thẻ thống kê dùng viền trái chung, không thêm dải màu hay ghi đè theo màn hình', () => {
  for (const rule of [
    '.stat-overview > article { border-left: none }',
    '.stat-overview-compact > article { border-left: none }',
    '.dashboard-stats article { border-color: currentColor }',
    '.import-summary button:hover { border-inline-start-width: 0 }',
    '.entry-overview article::before { content: "" }',
    '.employee-overview article { --stat-accent: currentColor }',
  ])
    assert.ok(
      cssErrors(rule).some((error) => error.includes('thẻ thống kê')),
      rule,
    );
  assert.deepEqual(cssErrors('.entry-overview article { display: grid }'), []);
  assert.deepEqual(cssErrors('.stat-overview article > small { border: 0 }'), []);
});

test('không ghi đè màu nhãn trạng thái, nhịp bảng hoặc nạp CSS trong feature', () => {
  assert.ok(cssErrors('.example .status-pill { color: inherit; }').length);
  assert.ok(cssErrors('.example th { height: 39px; }').length);
  assert.ok(cssErrors('.field input { height: 38px; }').length);
  assert.deepEqual(cssErrors('.field input { height: 100%; min-height: 0; }'), []);
  assert.ok(auditUi('src/Example.tsx', '<input style={{outline: "none"}} />;').length);
  assert.ok(auditUi('src/features/example/Example.tsx', 'import "./example.css";').length);
  assert.ok(auditUi('src/main.tsx', 'export {};').some((error) => error.includes('điểm nhập')));
});

test('dropdown giữ màu và chữ chung, feature chỉ điều chỉnh bố cục', () => {
  for (const rule of [
    '.filters select { font: inherit }',
    '.field>select:hover { border-color: currentColor }',
    '.field option:checked { background: transparent }',
    'select::picker(select) { padding: 0 }',
    '.entry-delivery-options button { min-height: 0 }',
    '.entry-customer-option:hover { background: transparent }',
    '.fuel-location-menu button { font-weight: inherit }',
  ]) {
    assert.ok(
      cssErrors(rule).some((error) => error.includes('dropdown')),
      rule,
    );
  }
  assert.deepEqual(cssErrors('.filters select { width: 100% }'), []);
  assert.deepEqual(cssErrors('.carrier-choice-select { background: transparent }'), []);
});

test('AST JSX bắt style qua biến, nhánh, spread, chuỗi ghép và SVG', () => {
  const source = `
    const styles = { paddingInline: 7, color: '#' + 'abc' };
    const fallback = { gap: 'var(--space-2, 8px)' };
    <svg fill={ok ? 'currentColor' : 'red'}>
      <div style={active && ({ ...styles, ...fallback, ['borderRadius']: 9 } as React.CSSProperties)} />
      <stop {...{ stopColor: 'hsl(0 0% 0%)' }} />
    </svg>;
  `;
  const errors = auditUi('src/features/example/Example.tsx', source, new Set(['--space-2']));
  for (const property of [
    'padding-inline',
    'color',
    'gap',
    'border-radius',
    'fill',
    'stop-color',
  ]) {
    assert.ok(
      errors.some((error) => error.includes(`${property}:`)),
      property,
    );
  }
});

test('JSX chấp nhận token và hình học dựa trên dữ liệu', () => {
  const source = `
    const gradient = 'conic-gradient(var(--chart-transport) 0 70%, var(--panel) 70% 100%)';
    <svg viewBox="0 0 200 100" fill="currentColor">
      <path stroke="url(#shape)" d="M0 0 L20 10" />
      <div style={{ height: percent + '%', left: position.x, background: gradient,
        margin: 'calc(0px - var(--space-2)) 0', borderRadius: 'var(--radius)',
        color: 'color-mix(in srgb, var(--ink), transparent)' }} />
    </svg>;
  `;
  assert.deepEqual(
    auditUi(
      'src/features/example/Example.tsx',
      source,
      new Set(['--chart-transport', '--panel', '--space-2', '--radius', '--ink']),
    ),
    [],
  );
});

test('bảng JSX yêu cầu data-table và scope của đầu cột', () => {
  assert.ok(auditUi('src/Example.tsx', '<table className="old-data-table" />').length);
  assert.ok(cssErrors('.report th.table-number { padding: 0 }').length);
  assert.ok(cssErrors('.report td[data-row="1"] { font-weight: inherit }').length);
  assert.deepEqual(cssErrors('.report th.table-number { width: 100px }'), []);
  assert.equal(
    auditUi('src/Example.tsx', '<table><thead><tr><th>A</th></tr></thead></table>;').length,
    2,
  );
  assert.deepEqual(
    auditUi(
      'src/Example.tsx',
      '<table className="data-table"><thead><tr><th scope="col">A</th></tr></thead></table>;',
    ),
    [],
  );
});

test('độ dày viền, bóng, độ mờ, giãn chữ và lớp hiển thị dùng token', () => {
  for (const declaration of [
    'border: 1px solid currentColor',
    'border-inline-start: thin solid currentColor',
    'border-bottom-width: 2px',
    'outline-offset: -2px',
    'box-shadow: 0 1px 3px currentColor',
    'letter-spacing: -.025em',
    'opacity: .7',
    'z-index: 999',
    '--custom-height: 33px',
  ])
    assert.ok(cssErrors(`.row { ${declaration} }`).length, declaration);
  assert.deepEqual(
    cssErrors('.row { border: 0; letter-spacing: 0; z-index: auto; opacity: 1; }'),
    [],
  );
});

test('không ghi đè token, khai báo trùng hoặc dùng sai vai trò', () => {
  const theme = {
    path: 'src/styles/foundation/tokens.css',
    css: ':root { --ink: #111; --line-strong:#ccc; --space-1:4px; --radius:8px; --border-width:1px; }',
  };
  const check = (css) => auditStyles([{ path: 'src/features/test.css', css }, theme]).errors;
  for (const rule of [
    '.row { --ink: currentColor }',
    '.row { --radius: 0 }',
    '.row { margin: var(--radius) }',
    '.row { color: var(--space-1) }',
    '.row { border-radius: var(--space-1) }',
    '.row { border: var(--space-1) solid currentColor }',
    '.row { line-height: var(--line-strong) }',
    '.row .button { height: calc(var(--space-1) + 1px) }',
    '.row button { min-height: 34px }',
  ])
    assert.ok(check(rule).length, rule);
  assert.deepEqual(
    check(
      '.row { margin: var(--space-1); border: var(--border-width) solid var(--ink); border-radius: var(--radius); }',
    ),
    [],
  );
  assert.ok(
    cssErrors(':root{--ink:#fff;--ink:#000}', theme.path).some((msg) => msg.includes('trùng')),
  );
});

test('JSX kiểm cả thuộc tính spread lồng nhau, số âm và import động', () => {
  const source = `
    const shared = {style: {marginTop: -8, letterSpacing: '0.05em', zIndex: 5, '--ink': 'inherit'}};
    const props = {...shared};
    <div {...(ok ? props : {})}/>;
    import('./local.css');
  `;
  assert.ok(auditUi('src/example.tsx', "import './local.css?inline';").length);
  const errors = auditUi('src/example.tsx', source, new Set(['--ink']));
  for (const text of ['margin-top', 'letter-spacing', 'z-index', '--ink', 'styles/index.css'])
    assert.ok(
      errors.some((error) => error.includes(text)),
      text,
    );
});

test('chặn khai báo trùng và ghi đè token ngoài phạm vi giảm chuyển động', () => {
  const theme = 'src/styles/foundation/tokens.css';
  assert.ok(cssErrors('.a { display: grid; DISPLAY: flex }').some((msg) => msg.includes('trùng')));
  assert.ok(cssErrors('.a { --ink: red }', theme).length);
  assert.ok(cssErrors('@media (max-width: 640px) { :root { --ink: red } }', theme).length);
  assert.ok(
    cssErrors('@media (prefers-reduced-motion: reduce) { :root { --motion-fast: 1s } }', theme)
      .length,
  );
  assert.deepEqual(
    cssErrors('@media (prefers-reduced-motion: reduce) { :root { --motion-fast: 0ms } }', theme),
    [],
  );
});

test('lần theo chuỗi token đang dùng, bỏ qua chú thích và phát hiện biến thiếu trong hàm TS', () => {
  const tokens = new Map([
    ['--ink', 'var(--color-dark)'],
    ['--color-dark', '#111'],
    ['--old', 'var(--old-base)'],
    ['--old-base', '#eee'],
  ]);
  const used = new Set();
  const source = `// var(--old)
    function popup() { return { color: 'var(--ink)', maxHeight: 'VAR(--missing)' }; }`;
  const errors = auditUi('src/popup.ts', source, new Set(tokens.keys()), used);
  assert.ok(errors.some((msg) => msg.includes('--missing')));
  assert.deepEqual(unusedTokens(tokens, used), ['--old', '--old-base']);
});

test('kiểm chiều cao control cả trong style JSX và thuộc tính logic CSS', () => {
  assert.ok(cssErrors('.row button { min-block-size: 38px }').length);
  assert.ok(auditUi('src/test.tsx', '<button style={{height: 38}} />').length);
  assert.deepEqual(auditUi('src/test.tsx', '<input style={{height: "100%"}} />'), []);
  assert.deepEqual(auditUi('src/test.tsx', '<div style={{height: 38}} />'), []);
});

test('toàn bộ CSS/TS/TSX và đồ thị import của app tuân thủ quy tắc', () => {
  assert.deepEqual(auditProject().errors, []);
});

test('@media chỉ dùng ba mốc chung; truy vấn không theo độ rộng vẫn được phép', () => {
  const breakpointErrors = (query) =>
    cssErrors(`@media ${query} { .example { display: none; } }`).filter((error) =>
      error.includes('mốc chung'),
    );
  for (const query of [
    '(max-width: 640px)',
    '(max-width: 900px)',
    '(max-width: 1320px)',
    '(min-width: 901px)',
    '(min-width: 641px) and (max-width: 900px)',
    '(forced-colors: active)',
    '(prefers-reduced-motion: reduce)',
    'print',
  ])
    assert.deepEqual(breakpointErrors(query), [], query);
  for (const query of [
    '(max-width: 760px)',
    '(min-width: 761px)',
    '(max-width: 40rem)',
    '(width > 600px)',
    'screen and (max-width: 640px)',
    '(max-width: 640px), print',
  ])
    assert.equal(breakpointErrors(query).length, 1, query);
});
