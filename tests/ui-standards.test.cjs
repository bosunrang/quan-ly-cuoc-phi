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
  assert.deepEqual(cssErrors('.flexible input { height: 100%; min-height: 0; }'), []);
  assert.ok(
    cssErrors('.field input { height: 100%; }').some((e) => e.includes('var(--control-height)')),
  );
  assert.ok(auditUi('src/Example.tsx', '<input style={{outline: "none"}} />;').length);
  assert.ok(auditUi('src/features/example/Example.tsx', 'import "./example.css";').length);
  assert.ok(auditUi('src/main.tsx', 'export {};').some((error) => error.includes('điểm nhập')));
});

test('đầu ngăn trượt theo nền đầu thẻ, chân ngăn và hộp thoại cùng màu trắng', () => {
  for (const rule of [
    '.dialog-drawer .dialog-header { background: var(--surface-subtle) }',
    '.dialog-drawer .dialog-header { background: transparent }',
    '.dialog:has(.data-table, .carrier-rate-list) .dialog-footer { background-color: inherit }',
    '.user-dialog .dialog-header, .dialog-footer { background-image: none }',
    '.mobile-search-head { background: transparent }',
    '.mobile-search[open] .mobile-search-footer { background: inherit }',
    '.vn-date-picker .vn-date-head { background-color: transparent }',
    '.vn-date-foot { background: inherit }',
  ]) {
    for (const path of ['src/styles/shared/forms.css', 'src/features/example/example.css'])
      assert.ok(
        cssErrors(rule, path).some((error) => error.includes('nền đầu và chân hộp thoại')),
        rule,
      );
  }
  assert.deepEqual(
    cssErrors(`
      .dialog-drawer .dialog-footer { flex-wrap: wrap }
      .dialog-header .dialog-close:hover, .dialog-footer button { background: transparent }
      .vn-date-head button, .mobile-search-head button { background: transparent }
    `),
    [],
  );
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

test('giữ màu nền ô tiêu đề, dữ liệu và dòng tổng trong CSS dùng chung', () => {
  for (const rule of [
    '.orders thead th { background: transparent }',
    '.orders tbody td.amount { background-color: inherit }',
    '.orders tfoot td { background-image: none }',
  ]) {
    assert.ok(
      cssErrors(rule).some((error) => error.includes('nền ô bảng')),
      rule,
    );
  }
  assert.deepEqual(cssErrors('.orders td .badge { background: transparent }'), []);
});

test('bảng JSX yêu cầu data-table và scope của đầu cột', () => {
  assert.ok(auditUi('src/Example.tsx', '<table className="old-data-table" />').length);
  assert.ok(cssErrors('.report th.table-number { padding: 0 }').length);
  assert.ok(cssErrors('.report td[data-row="1"] { font-weight: inherit }').length);
  assert.deepEqual(cssErrors('.report th.table-number { width: 12% }'), []);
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
    css: ':root { --color-ink: #111; --color-line: #ccc; --ink: var(--color-ink); --line-strong: var(--color-line); --space-1:4px; --radius:8px; --border-width:1px; }',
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
  assert.ok(auditUi('src/test.tsx', '<div style={{height: 38}} />').length);
});

test('màu gốc là mã hex riêng biệt, màu vai trò và bóng phải tham chiếu bảng màu', () => {
  const theme = 'src/styles/foundation/tokens.css';
  const errors = (css) => cssErrors(`:root { --color-white: #fff; ${css} }`, theme);
  for (const rule of [
    '--panel: #123456',
    '--panel: red',
    '--panel: var(--color-white, hsl(0 0% 100%))',
    '--shadow-card: 0 1px 2px rgb(20 36 46 / 3%)',
    '--color-gray: #ffffff80',
    '--color-gray: rgba(0,0,0,.3)',
    '--color-gray: #FFFFFF',
    '--color-gray: #fcfbff',
  ])
    assert.ok(errors(rule).length, rule);
  assert.deepEqual(
    errors(`
    --color-gray: #f9fbfc;
    --panel: var(--color-white);
    --shadow-card: 0 1px 2px color-mix(in srgb, var(--color-gray) 20%, transparent);
  `),
    [],
  );
});

test('token bố cục chỉ định nghĩa trong layout-tokens và dùng được trong phép tính', () => {
  const layout = 'src/styles/foundation/layout-tokens.css';
  const theme = 'src/styles/foundation/tokens.css';
  const tokens = {
    path: layout,
    css: ':root { --layout-column: 120px; --layout-grid: minmax(var(--layout-column), 1fr) auto; }',
  };
  assert.ok(cssErrors(tokens.css, theme).length);
  assert.ok(cssErrors(':root { --layout-panel: #ffaabb }', layout).length);
  assert.ok(cssErrors(':root { --ink: 40px }', layout).length);
  assert.ok(cssErrors('.test { --layout-new: inherit }').length);
  assert.ok(
    auditStyles([tokens, { path: theme, css: ':root { --space-3: var(--layout-column) }' }]).errors
      .length,
  );
  assert.deepEqual(
    auditStyles([
      tokens,
      {
        path: 'src/example.css',
        css: `
    .test { width: calc(100% - var(--layout-column)); height: 100dvh; inset: 0;
      min-inline-size: 0px; flex: 1 0 auto; grid-template-columns: var(--layout-grid); }
    .test > div { grid-template-columns: repeat(3, minmax(0, 1fr)); flex: 1; }
  `,
      },
    ]).errors,
    [],
  );
});

test('bắt độ dài cố định trong lưới, flex, vị trí, hàm lồng và biến cục bộ', () => {
  for (const rule of [
    'WIDTH: 100px',
    'min-block-size: 7rem',
    'max-inline-size: 3ch',
    'left: -2.5px',
    'inset-block-end: 1em',
    'inset: 0 .5rem',
    'flex: 1 0 400px',
    'flex-basis: 4cm',
    'column-width: 15em',
    'grid-template-columns: repeat(2, minmax(12rem, 1fr))',
    'grid-auto-rows: 2lh',
    'height: clamp(10px, 30vh, 100%)',
    'width: var(--local, 120px)',
    'max-height: calc(100dvh - 1e2px)',
    '--size: 24ch',
  ])
    assert.ok(
      cssErrors(`.x { --local: 50%; ${rule} }`).some((err) => err.includes('bố cục')),
      rule,
    );
});

test('kiểm kích thước cố định trong JSX, cho phép tỉ lệ và tọa độ theo dữ liệu', () => {
  const source = `
    const box = {minWidth: 320, insetInlineStart: -3, gridTemplateColumns: '1fr 140px'};
    <div style={{...box, height: active ? "100%" : "20rem", width: '10' + 'px'}} />;
  `;
  const errors = auditUi('src/example.tsx', source);
  for (const name of [
    'min-width',
    'inset-inline-start',
    'grid-template-columns',
    'height',
    'width',
  ])
    assert.ok(
      errors.some((err) => err.includes(name + ':')),
      name,
    );
  assert.deepEqual(
    auditUi('src/example.tsx', '<div style={{flex: 1, width: "50%", height: 0, left: point.x}}/>'),
    [],
  );
});

test('JSX giữ đơn vị khi kiểm tra số trong chuỗi nội suy', () => {
  const sample = (unit) =>
    auditUi(
      'src/example.tsx',
      `const n = 25;
      <div style={{width: \`\${n}${unit}\`, height: \`\${active ? 75 : 50}${unit}\`}} />`,
    );
  assert.deepEqual(sample('%'), []);
  assert.deepEqual(sample('dvh'), []);
  for (const name of ['width', 'height'])
    assert.ok(
      sample('px').some((err) => err.includes(name + ':')),
      name,
    );
});

test('mốc container theo đúng thành phần, độc lập với mốc màn hình', () => {
  const sheet = 'src/features/dashboard/dashboard.css';
  const rule = '@container dash-cost (max-width: 480px) { .x { display:grid } }';
  assert.deepEqual(cssErrors(rule, sheet), []);
  assert.ok(cssErrors(rule).length);
  assert.ok(cssErrors(rule.replace('480px', '481px'), sheet).length);
  assert.ok(cssErrors(rule.replace('dash-cost', 'other'), sheet).length);
  const fuel = 'src/features/fuel/fuel-responsive.css';
  const compact = '@container fuel-workspace (max-height: 600px) { .x { display:block } }';
  assert.deepEqual(cssErrors(compact, fuel), []);
  assert.ok(cssErrors(compact, sheet).length);
  assert.ok(cssErrors(compact.replace('600px', '601px'), fuel).length);
  assert.ok(cssErrors(compact.replace('max-height', 'max-width'), fuel).length);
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

test('đối chiếu JSX tĩnh, nhánh, template và spread với selector thực', () => {
  const { collectClasses } = require('../tools/ui-classes.cjs');
  const classes = new Set();
  collectClasses('.one, :is(.two,.three){color:var(--ink)} .empty{} /* .ghost{} */', classes);
  const check = (source) => auditUi('sample.tsx', source, new Set(), new Set(), classes);
  assert.deepEqual(
    check(`const base="one"; <div className={\`\${base} \${active ? "two" : "three"}\`} />`),
    [],
  );
  const errors = check(
    'const group={className: "one ghost"}; <><div {...group}/><i className={active ? "empty" : "two"}/><b className={["one",active && "lost"].filter(Boolean).join(" ")}/></>',
  );
  for (const name of ['ghost', 'empty', 'lost'])
    assert.ok(
      errors.some((x) => x.includes('.' + name)),
      name,
    );
});
test('icon dùng token kể cả khi import đổi tên hoặc truyền qua spread', () => {
  const icon = (source) => auditUi('a.tsx', 'import {Truck as Van} from "lucide-react"; ' + source);
  assert.deepEqual(icon('<Van data-icon="lg"/>'), []);
  assert.ok(icon('const props={size:17}; <Van {...props}/>').length);
  assert.ok(icon('<Van data-icon="huge"/>').length);
  assert.ok(icon('<svg width="18"/>').length);
  assert.ok(
    icon('<Van style={{width:"var(--space-4)"}}/>').some((error) => error.includes('cỡ icon')),
  );
  assert.ok(
    cssErrors('.custom > svg{width:var(--space-3)}').some((error) => error.includes('thang icon')),
  );
});
test('chặn nhầm vai trò dù token có cùng giá trị', () => {
  assert.ok(
    cssErrors('.button{font-size:var(--type-body)}').some((e) =>
      e.includes('phải dùng var(--type-button)'),
    ),
  );
  assert.ok(
    cssErrors('.table-title{background:var(--panel)}').some((e) =>
      e.includes('phải dùng var(--table-title-bg)'),
    ),
  );
});
