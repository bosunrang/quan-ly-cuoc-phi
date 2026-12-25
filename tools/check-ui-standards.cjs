'use strict';

const { readFileSync, readdirSync } = require('node:fs');
const { dirname, relative, resolve } = require('node:path');
const { parse } = require('@babel/parser');
const postcss = require('postcss');
const { roleContract } = require('./ui-roles.cjs');
const { collectClasses, classNames } = require('./ui-classes.cjs');

const {
  TOKEN_FILE,
  LAYOUT_FILE,
  RAW_COLOR,
  tokenNames,
  withoutTokenNames,
  hasRawColor,
  tokenViolation,
  rawLayoutSize,
} = require('./ui-token-rules.cjs');

const ROOT = resolve(__dirname, '..');
const STAT_CARDS = 'src/styles/shared/stat-cards.css';
const IMPORT_SUMMARY = 'src/styles/shared/import-summary.css';
const DIALOG_BACKGROUNDS = new Map([
  ['.dialog-header', 'var(--panel-head-bg)'],
  ['.mobile-search-head', 'var(--panel-head-bg)'],
  ['.vn-date-head', 'var(--panel-head-bg)'],
  ['.dialog-footer', 'var(--footer-bg)'],
  ['.mobile-search-footer', 'var(--footer-bg)'],
  ['.vn-date-foot', 'var(--footer-bg)'],
]);
function targetsDialogBar(selector) {
  const target = selector.split(/[\s>+~]+/).at(-1);
  return target.match(/\.[\w-]+/g)?.some((name) => DIALOG_BACKGROUNDS.has(name));
}
const REDUCED_MOTION = new Map([
  ['--button-hover-lift', '0px'],
  ['--motion-fast', '0ms'],
  ['--motion-layout', '0ms'],
  ['--motion-spin', '0ms'],
]);
const STAT_CARD_SELECTOR =
  /\.(?:[\w-]+-(?:overview|stats)(?:-compact)?|import-summary)(?:\.[\w-]+)*(?:\s*>\s*|\s+)(?:article|button|\*|\.is-[\w-]+)(?:[:.[][^ >]*)?$/;
const TABLE_CELL = /(?:^|[\s>+~])(?:th|td)(?:\[[^\]]+\]|[.#:][\w-]+(?:\([^)]*\))?)*$/;
const SUGGESTION_BUTTON =
  /(?:\.entry-customer-option\b|\.(?:entry-delivery-options|fuel-location-menu)\s+button)(?:[:.[][^ >]*)?$/;
const COLOR_PROPERTY =
  /(?:color$|^(?:--|background|border|outline|fill$|stroke$|stop-color$|box-shadow$|text-shadow$|text-decoration$|filter$))/;
const SPACE_PROPERTY = /^(?:(?:scroll-)?(?:margin|padding)(?:-|$)|(?:row-|column-)?gap$)/;
const HIDDEN = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  padding: '0',
  margin: '-1px',
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  'white-space': 'nowrap',
  border: '0',
};
const CONTRACT = {
  '--icon-size-xs': '10px',
  '--icon-size-sm': '14px',
  '--icon-size-md': '16px',
  '--icon-size-lg': '20px',
  '--icon-size-xl': '24px',
  '--intro-icon-size': 'var(--icon-size-xl)',
  '--control-icon-size': 'var(--icon-size-md)',
  '--type-root': '100%',
  '--type-overline': '0.65625rem',
  '--type-nav-section': '0.6875rem',
  '--type-page-title': 'var(--type-heading-lg)',
  '--type-field-label': 'var(--type-body-sm)',
  '--type-table': 'var(--type-body-sm)',
  '--type-input-value': 'var(--type-body)',
  '--type-button': 'var(--type-body)',
  '--line-heading': '1.25',
  '--line-body': '1.55',
  '--topbar-height': '82px',
  '--topbar-padding-start': '28px',
  '--topbar-title-gap': '3px',
  '--select-padding-end': '28px',
  '--color-teal-275': '#97c8c6',
  '--color-teal-350': '#68aeab',
  '--focus-border-soft': 'var(--color-teal-275)',
  '--line-hover': 'var(--color-teal-350)',
  '--focus-color': 'var(--teal)',
  '--header-bg': 'var(--color-gray-10)',
  '--panel-head-bg': 'var(--header-bg)',
  '--surface-subtle': 'var(--color-gray-25)',
  '--table-title-bg': 'var(--panel-head-bg)',
  '--table-head-bg': 'var(--color-gray-100)',
  '--table-row-bg': 'var(--panel)',
  '--filter-bg': 'var(--color-white)',
  '--table-filter-bg': 'var(--filter-bg)',
  '--table-search-bg': 'var(--filter-bg)',
  '--footer-bg': 'var(--color-white)',
  '--table-footer-bg': 'var(--footer-bg)',
  '--pagination-footer-bg': 'var(--footer-bg)',
  '--table-body-text': 'var(--color-gray-775)',
  '--table-row-hover': 'color-mix(in srgb, var(--table-row-selected) 53.5%, var(--table-row-bg))',
  '--table-row-divider': 'color-mix(in srgb, var(--line-soft) 93%, var(--color-blue-500))',
  '--table-row-selected': 'var(--color-teal-125)',
  '--table-row-indicator': 'inset var(--border-list-selected-width) 0 0 var(--teal)',
  '--table-head-padding-y': '8px',
  '--table-cell-padding-y': 'var(--space-3)',
  '--table-cell-padding-y-compact': 'var(--space-1)',
  '--table-cell-padding-x': 'var(--space-3)',
  '--control-height': '36px',
  '--control-height-sm': '32px',
  '--control-height-touch': '44px',
  '--option-height': '48px',
  '--control-padding-x': '10px',
  '--space-label': '6px',
  '--space-4': '16px',
  '--radius-control': '7px',
  '--table-header-height': '40px',
  '--table-row-height': '44px',
  '--table-header-height-compact': '30px',
  '--table-row-height-compact': '36px',
  '--table-row-height-input': '52px',
  '--focus-width': '2px',
  '--focus-offset': '2px',
  '--scrollbar-size': '10px',
  '--border-width': '1px',
  '--border-width-strong': '2px',
  '--border-stat-width': '3px',
  '--border-list-selected-width': 'var(--border-stat-width)',
  '--radius-check': '4px',
  '--tracking-page': '-0.035em',
  '--tracking-heading': '-0.015em',
  '--motion-layout': '200ms',
  '--motion-fast': '150ms',
  '--weight-normal': '400',
  '--weight-medium': '500',
  '--weight-semibold': '600',
  '--weight-bold': '700',
};

// Ba mốc màn hình chung: điện thoại, máy tính bảng/cửa sổ hẹp, laptop. Biến CSS
// không dùng được trong @media nên mốc được giữ ở đây và trong DESIGN-SYSTEM.md.
const BREAKPOINTS = [640, 900, 1320];
const NON_WIDTH_MEDIA =
  /^(?:print|\(\s*(?:forced-colors:\s*active|prefers-reduced-motion:\s*reduce|display-mode:\s*standalone)\s*\))$/;

function breakpointViolation(params) {
  const query = params.trim().toLowerCase();
  if (NON_WIDTH_MEDIA.test(query)) return null;
  const valid = query.split(/\s+and\s+/).every((part) => {
    const match = /^\(\s*(min|max)-width\s*:\s*(\d+)px\s*\)$/.exec(part);
    if (!match) return false;
    const width = Number(match[2]);
    return BREAKPOINTS.includes(match[1] === 'max' ? width : width - 1);
  });
  if (valid) return null;
  const max = BREAKPOINTS.join('/');
  const min = BREAKPOINTS.map((width) => width + 1).join('/');
  return `@media chỉ dùng mốc chung: max-width ${max}px hoặc min-width ${min}px`;
}

// CSS không hỗ trợ var() trong điều kiện @container. Giới hạn theo từng
// thành phần để không biến các mốc này thành mốc toàn màn hình.
const CONTAINER_WIDTHS = new Map([
  ['src/styles/shared/stat-cards.css', ['stat-overview', 1280, 1680]],
  ['src/features/dashboard/dashboard.css', ['dash-cost', 480]],
  ['src/features/carriers/carrier.css', ['', 360]],
  ['src/features/entries/entries-overview.css', ['', 930, 1120]],
  ['src/features/reports/reports.css', ['', 620]],
  ['src/features/fuel/fuel-responsive.css', ['', 420, 510, 620, 700, 820]],
]);
const CONTAINER_HEIGHTS = new Map([
  ['src/features/fuel/fuel-responsive.css', ['fuel-workspace', 600]],
  ['src/features/users/users.css', ['user-page', 600]],
]);
function validContainer(file, params) {
  const match = /^(?:([\w-]+)\s+)?\(\s*max-(width|height)\s*:\s*(\d+)px\s*\)$/.exec(params.trim());
  if (!match) return false;
  const limits = match[2] === 'height' ? CONTAINER_HEIGHTS : CONTAINER_WIDTHS;
  const [name, ...sizes] = limits.get(file) ?? [];
  return name === (match[1] ?? '') && sizes.includes(Number(match[3]));
}

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : [path];
  });
}

function nonzeroNumber(value) {
  return [
    ...withoutTokenNames(value).matchAll(/(?<![\w.-])[+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?/gi),
  ].some((match) => Number(match[0]) !== 0);
}

function rawControlHeight(property, value) {
  return (
    /^(?:min-)?(?:height|block-size)$/.test(property) && nonzeroNumber(value.replace(/\b100%/g, ''))
  );
}

const FOUNDATION_NAME =
  /^--(?:layout-|type-|weight-|space-|radius(?:-|$)|motion-|status-|color-|tracking-|border-|z-|opacity-|shadow-|control-|table-|line(?:-|$)|surface-|text-|teal(?:-|$)|focus-|scrollbar-)/;
function isScopedOverride(file, name) {
  return (
    (file === 'src/styles/foundation/base.css' &&
      ['--focus-color', '--focus-border-soft'].includes(name)) ||
    (file === 'src/styles/foundation/scrollbars.css' &&
      ['--scrollbar-track', '--scrollbar-thumb', '--scrollbar-thumb-hover'].includes(name)) ||
    (file === 'src/styles/shared/data-pages.css' && name === '--table-cell-padding-y')
  );
}

function designValue(property, value) {
  const refs = tokenNames(value);
  if (rawLayoutSize(property, value)) return 'kích thước bố cục phải dùng token';
  if (
    SPACE_PROPERTY.test(property) &&
    refs.some(
      (name) =>
        !(property.startsWith('scroll-') && name === '--table-header-height') &&
        !/^--(?:space-|control-padding-|nav-padding-|table-cell-padding-|topbar-(?:padding-|title-gap$)|head-padding-y$|select-padding-|dialog-edge$|calendar-(?:padding|gap)$)/.test(
          name,
        ),
    )
  )
    return 'không dùng token khác vai trò làm khoảng cách';
  if (
    /^border-(?:[a-z]+-)*radius$/.test(property) &&
    refs.some((name) => !/^--radius(?:-|$)/.test(name))
  )
    return 'bo góc phải dùng token radius';
  if (
    property === 'letter-spacing' &&
    !/^(?:0|inherit|normal|var\(--tracking-[\w-]+\))$/.test(value)
  )
    return 'giãn chữ phải dùng token tracking';
  if (
    property === 'z-index' &&
    !/^(?:auto|0|var\(--(?:z-[\w-]+|table-sticky-level)\))$/.test(value)
  )
    return 'thứ tự lớp phải dùng token z-index';
  if (
    property === 'opacity' &&
    !/^(?:0|1|inherit|var\(--(?:opacity-[\w-]+|control-disabled-opacity)\))$/.test(value)
  )
    return 'độ mờ phải dùng token';
  if (
    /^(?:border(?:-(?:left|right|top|bottom|block|inline|start|end|width))*|outline(?:-width|-offset)?|box-shadow|text-shadow)$/.test(
      property,
    )
  ) {
    const lengths =
      withoutTokenNames(value).match(
        /(?<![\w.-])[+-]?(?:\d*\.)?\d+(?:px|r?em|pt|vw|vh|vmin|vmax|%)\b/gi,
      ) ?? [];
    if (
      lengths.some((part) => Number.parseFloat(part) !== 0) ||
      (/^(?:border.*width|outline-width|outline-offset)$/.test(property) &&
        /^[+-]?(?:\d*\.)?\d+$/.test(value) &&
        Number(value) !== 0) ||
      /\b(?:thin|medium|thick)\b/.test(withoutTokenNames(value))
    )
      return 'độ dày viền và bóng đổ phải dùng token';
    if (refs.some((name) => /^--(?:layout-|space-|type-|radius|weight-|motion-)/.test(name)))
      return 'viền phải dùng token đúng vai trò';
  }
  if (property.startsWith('--') && /(?:\d|\.)\d*m?s\b/i.test(withoutTokenNames(value)))
    return 'biến cục bộ phải tham chiếu token thay vì khai báo kích thước thô';

  if (
    /(?:color$|^(?:background|fill|stroke)$)/.test(property) &&
    refs.some((name) =>
      /^--(?:layout-|space-|type-|radius|weight-|motion-|tracking-|z-|border-width|line-(?:compact|normal|body|heading)$)/.test(
        name,
      ),
    )
  )
    return 'màu phải dùng token đúng vai trò';
  if (COLOR_PROPERTY.test(property) && hasRawColor(value)) return 'màu phải lấy từ token vai trò';
  if (SPACE_PROPERTY.test(property) && nonzeroNumber(value)) return 'khoảng cách phải dùng token';
  if (
    property === 'font-size' &&
    !/^(?:var\(--(?:type-[\w-]+|stat-(?:label|value)-font-size)\)|inherit)$/.test(value)
  )
    return 'cỡ chữ phải dùng một token trong thang';
  if (
    property === 'font-weight' &&
    !/^(?:var\(--weight-(?:normal|medium|semibold|bold)\)|inherit)$/.test(value)
  )
    return 'độ đậm phải dùng một trong bốn token';
  if (
    property === 'line-height' &&
    !/^(?:var\(--line-(?:none|compact|snug|body|heading)\)|inherit|normal)$/.test(value)
  )
    return 'dãn dòng phải dùng token';
  if (property === 'font' && value !== 'inherit')
    return 'không dùng font shorthand để vượt qua thang chữ';
  if (property === 'font-family' && !/^(?:var\(--(?:sans|mono)\)|inherit)$/.test(value))
    return 'phông chữ giao diện phải dùng token chung';
  if (/^border-(?:[a-z]+-)*radius$/.test(property) && nonzeroNumber(value))
    return 'bo góc phải dùng token';
  if (
    /^(?:transition|animation)(?:-duration|-delay)?$/.test(property) &&
    /\b\d*\.?\d+m?s\b/.test(value)
  )
    return 'chuyển động phải dùng token thời gian';
  return null;
}

function auditStyles(files, { checkContract = false } = {}) {
  const errors = [];
  const missingDialogBars = new Set(DIALOG_BACKGROUNDS.keys());
  const statSelectors = new Set([
    '.stat-overview > article',
    '.import-summary > :is(article, button)',
  ]);
  const definitions = new Set();
  const references = [];
  const tokens = new Map();
  const contract = roleContract();
  const palette = new Map();
  const reducedMotion = new Set();
  const localDefinitions = [];
  for (const { path, css } of files) {
    const file = path.replaceAll('\\', '/');
    const isTokens = file === TOKEN_FILE || file === LAYOUT_FILE;
    const report = (node, message) =>
      errors.push(`${file}:${node.source?.start.line ?? 1}: ${message}`);
    let root;
    try {
      root = postcss.parse(css, { from: file });
    } catch (error) {
      errors.push(error.message);
      continue;
    }
    root.walkAtRules('media', (node) => {
      const violation = breakpointViolation(node.params);
      if (violation) report(node, violation);
    });
    root.walkAtRules('container', (node) => {
      if (!validContainer(file, node.params))
        report(node, `@container chưa có mốc cho thành phần này: ${node.params}`);
    });
    root.walkRules((rule) => {
      contract.inspect(rule, report);
      const declared = new Set();
      for (const node of rule.nodes) {
        if (node.type !== 'decl') continue;
        const name = node.prop.startsWith('--') ? node.prop : node.prop.toLowerCase();
        if (declared.has(name))
          report(node, `thuộc tính khai báo trùng trong cùng quy tắc: ${name}`);
        declared.add(name);
      }
    });
    root.walkDecls((node) => {
      const property = node.prop.toLowerCase();
      const selector = node.parent.selector ?? '';
      const fontFace = node.parent.type === 'atrule' && node.parent.name === 'font-face';
      const hidden =
        file === 'src/styles/foundation/base.css' &&
        selector === '.visually-hidden' &&
        HIDDEN[property] === node.value;
      if (isTokens) {
        const scope = node.parent.parent;
        if (selector !== ':root' || !node.prop.startsWith('--')) {
          report(node, 'tệp token chỉ chứa biến trên :root');
        } else if (scope.type !== 'root') {
          if (
            file !== TOKEN_FILE ||
            scope.name !== 'media' ||
            scope.params !== '(prefers-reduced-motion: reduce)' ||
            REDUCED_MOTION.get(node.prop) !== node.value.trim()
          ) {
            report(node, `ghi đè token không hợp lệ: ${node.prop}`);
          } else {
            reducedMotion.add(node.prop);
          }
        }
      }
      if (node.prop.startsWith('--')) {
        definitions.add(node.prop);
        if (isTokens && selector === ':root' && node.parent.parent.type === 'root') {
          if (tokens.has(node.prop)) report(node, `token khai báo trùng: ${node.prop}`);
          const violation = tokenViolation(file, node.prop, node.value, palette);
          if (violation) report(node, violation);
          tokens.set(node.prop, node.value);
        } else if (!isTokens && !isScopedOverride(file, node.prop)) {
          localDefinitions.push({ node, report });
        }
      }
      const refs = tokenNames(node.value);
      for (const name of refs) references.push({ name, node, report, isTokens });
      if (node.important && !hidden) report(node, 'không dùng !important để ghi đè hệ giao diện');
      if (isTokens || fontFace || hidden) return;
      if (
        rawControlHeight(property, node.value) &&
        node.parent.selectors?.some((item) =>
          /(?:^|[\s>+~])(?:input|select|textarea|button|\.button|\.icon-button|\.row-action|\.search-box)(?:\[[^\]]+\]|[.#:][\w-]+(?:\([^)]*\))?)*$/.test(
            item,
          ),
        )
      )
        report(node, 'kích thước control phải dùng token');
      if (RAW_COLOR.test(node.value.replace(/url\([^)]*\)/g, '')))
        report(node, 'màu và bóng đổ phải lấy từ tokens.css');
      if (
        ['width', 'height', 'inline-size', 'block-size'].includes(property) &&
        node.parent.selectors?.some((q) =>
          /(?:^|[\s>+~(])(?:svg|\.lucide)(?:[:.[)]|$)/.test(q.split(/\s+|>/).at(-1)),
        ) &&
        !/^var\(--(?:icon-size-(?:xs|sm|md|lg|xl)|control-icon-size|intro-icon-size)\)$/.test(
          node.value,
        )
      )
        report(node, 'kích thước SVG phải theo thang icon');
      const violation = designValue(property, node.value);
      if (violation) report(node, `${property}: ${violation}`);
      if (/^background(?:-color|-image)?$/.test(property)) {
        for (const item of node.parent.selectors ?? []) {
          if (!targetsDialogBar(item)) continue;
          if (
            file === 'src/styles/shared/forms.css' &&
            node.parent.parent.type === 'root' &&
            property === 'background' &&
            DIALOG_BACKGROUNDS.get(item) === node.value
          )
            missingDialogBars.delete(item);
          else report(node, 'nền đầu và chân hộp thoại, ngăn trượt do forms.css quản lý');
        }
      }
      if (
        file === STAT_CARDS &&
        property === 'border-left' &&
        /^var\(--border-stat-width\) solid var\(--stat-accent(?:,|\))/.test(node.value)
      ) {
        for (const item of node.parent.selectors) statSelectors.delete(item);
      }
      const statCard = node.parent.selectors?.some((item) => STAT_CARD_SELECTOR.test(item));
      if (
        file !== STAT_CARDS &&
        (refs.includes('--border-stat-width') || (statCard && /^border(?:$|-)/.test(property)))
      )
        report(node, 'viền thẻ thống kê do stat-cards.css quản lý');
      if (
        statCard &&
        property === 'content' &&
        /::?before\b/.test(selector) &&
        node.value !== 'none'
      )
        report(node, 'không vẽ thêm dải màu trước thẻ thống kê');
      if (
        file !== STAT_CARDS &&
        file !== IMPORT_SUMMARY &&
        /^--stat-(?:accent|frame|surface)$/.test(property)
      )
        report(node, 'màu thẻ thống kê chỉ khai báo trong CSS dùng chung');
      if (refs.some((name) => name.startsWith('--color-')))
        report(node, 'component phải dùng màu vai trò, không dùng màu nền tảng');
      if (
        /^outline(?:-width|-style)?$/.test(property) &&
        /^(?:0|none)$/.test(node.value) &&
        !(
          file === 'src/styles/foundation/base.css' &&
          selector === '[data-focus-frame] > input:focus-visible'
        )
      )
        report(node, 'không xoá vòng focus dùng chung');
      if (
        file.startsWith('src/features/') &&
        node.parent.selectors?.some(
          (item) =>
            /(?:^|[\s>+~])(?:select|option)(?:[:.[][^\s>]*)?$/.test(item) ||
            SUGGESTION_BUTTON.test(item),
        ) &&
        /^(?:appearance|font(?:-.+)?|line-height|(?:min-)?height|padding(?:-.+)?|border(?:-.+)?|color|background(?:-.+)?|box-shadow)$/.test(
          property,
        )
      )
        report(node, 'kiểu dropdown do shared/dropdowns.css quản lý');
      if (
        selector.includes('.status-pill') &&
        COLOR_PROPERTY.test(property) &&
        file !== 'src/styles/shared/components.css'
      )
        report(node, 'feature không được ghi đè màu nhãn trạng thái');
      if (
        file.startsWith('src/features/') &&
        node.parent.selectors?.some((item) => TABLE_CELL.test(item))
      ) {
        if (/^background(?:-color|-image)?$/.test(property))
          report(node, 'nền ô bảng do data-pages.css quản lý');
        if (
          /^(?:height|min-height|font-size|font-weight|letter-spacing|text-transform|line-height|padding(?:-.+)?)$/.test(
            property,
          )
        )
          report(node, 'nhịp bảng và chữ đầu bảng do data-pages.css quản lý');
      }
    });
  }
  for (const { node, report } of localDefinitions)
    if (tokens.has(node.prop) || FOUNDATION_NAME.test(node.prop))
      report(node, `token chỉ khai báo trong tệp nền tảng: ${node.prop}`);
  for (const { name, node, report } of references)
    if (!definitions.has(name)) report(node, `token chưa khai báo: ${name}`);
  function visit(name, stack = []) {
    if (stack.includes(name)) {
      errors.push(`tokens.css: vòng lặp token ${[...stack, name].join(' → ')}`);
      return;
    }
    for (const child of tokenNames(tokens.get(name) ?? ''))
      if (tokens.has(child)) visit(child, [...stack, name]);
  }
  for (const name of tokens.keys()) visit(name);
  if (checkContract) {
    for (const role of contract.missing) errors.push('Thiếu vai trò CSS: ' + role);
    for (const selector of missingDialogBars)
      errors.push(`forms.css: ${selector} phải dùng nền ${DIALOG_BACKGROUNDS.get(selector)}`);
    for (const name of REDUCED_MOTION.keys())
      if (!reducedMotion.has(name)) errors.push(`tokens.css: thiếu giảm chuyển động cho ${name}`);
    for (const selector of statSelectors)
      errors.push(
        `stat-cards.css: ${selector} phải lấy viền trái từ --border-stat-width và --stat-accent`,
      );
    for (const [name, value] of Object.entries(CONTRACT)) {
      if (tokens.get(name) !== value) errors.push(`tokens.css: ${name} phải là ${value}`);
    }
  }
  return { errors, definitions, tokens, references };
}

function walk(node, visitor) {
  if (!node || typeof node !== 'object') return;
  visitor(node);
  for (const [key, value] of Object.entries(node)) {
    if (['loc', 'comments', 'tokens'].includes(key)) continue;
    if (Array.isArray(value)) {
      for (const child of value) walk(child, visitor);
    } else if (value && typeof value === 'object') walk(value, visitor);
  }
}

function cssName(name) {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
function keyName(node) {
  return node?.name ?? node?.value;
}

function auditUi(path, source, definitions = new Set(), used = new Set(), classes) {
  const errors = [];
  const report = (node, message) => errors.push(`${path}:${node.loc?.start.line ?? 1}: ${message}`);
  let tree;
  try {
    tree = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  } catch (error) {
    return [`${path}: ${error.message}`];
  }
  const icons = new Set();
  const bindings = new Map();
  const cssImports = [];
  const checkedRefs = new Set();
  function checkReferences(node, value) {
    for (const name of tokenNames(value)) {
      used.add(name);
      const key = `${node.loc?.start.line}:${name}`;
      if (checkedRefs.has(key)) continue;
      checkedRefs.add(key);
      if (!definitions.has(name)) report(node, `token chưa khai báo: ${name}`);
      if (name.startsWith('--color-')) report(node, 'JSX phải dùng token màu vai trò');
    }
  }
  const cssPath = /\.css(?:[?#]|$)/i;
  walk(tree, (node) => {
    // Cả chuỗi dùng trong hàm tính vị trí popup, không chỉ style ngay trên JSX.
    if (node.type === 'StringLiteral') checkReferences(node, node.value);
    if (node.type === 'TemplateElement') checkReferences(node, node.value.raw);
    if (node.type === 'ImportDeclaration' && node.source.value === 'lucide-react')
      for (const spec of node.specifiers) icons.add(spec.local.name);
    if (node.type === 'ImportDeclaration' && cssPath.test(node.source.value))
      cssImports.push(node.source.value);
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init)
      bindings.set(node.id.name, node.init);
  });
  if (
    path === 'src/main.tsx' &&
    (cssImports.length !== 1 || cssImports[0] !== './styles/index.css')
  ) {
    errors.push(`${path}: phải nạp đúng một điểm nhập ./styles/index.css`);
  }
  function values(node, seen = new Set()) {
    if (!node) return [];
    if (['StringLiteral', 'NumericLiteral'].includes(node.type)) return [String(node.value)];
    if (
      node.type === 'UnaryExpression' &&
      ['-', '+'].includes(node.operator) &&
      node.argument.type === 'NumericLiteral'
    )
      return [String(node.argument.value)];
    if (node.type === 'TemplateLiteral') {
      // Giữ đơn vị đi kèm số để phân biệt phần trăm với px do React tự thêm.
      const text = node.quasis.map((part) => part.value.cooked ?? part.value.raw);
      const parts = node.expressions.map((part) => values(part, seen));
      if (parts.every((choices) => choices.length === 1))
        return [parts.reduce((result, [part], i) => result + part + text[i + 1], text[0])];
      return [
        text.join(''),
        ...parts.flatMap((choices, i) => choices.map((part) => text[i] + part + text[i + 1])),
      ];
    }
    if (node.type === 'Identifier' && bindings.has(node.name) && !seen.has(node.name))
      return values(bindings.get(node.name), new Set([...seen, node.name]));
    if (node.type === 'BinaryExpression' && node.operator === '+') {
      const a = values(node.left, seen),
        b = values(node.right, seen);
      return a.length === 1 && b.length === 1 ? [a[0] + b[0]] : [...a, ...b];
    }
    if (node.type === 'ConditionalExpression')
      return [...values(node.consequent, seen), ...values(node.alternate, seen)];
    if (node.type === 'LogicalExpression')
      return [...values(node.left, seen), ...values(node.right, seen)];
    if (
      [
        'TSAsExpression',
        'TSSatisfiesExpression',
        'TSNonNullExpression',
        'ParenthesizedExpression',
      ].includes(node.type)
    )
      return values(node.expression, seen);
    return [];
  }
  let control = false;
  let icon = false;
  function check(property, expression) {
    if (icon && ['width', 'height', 'inline-size', 'block-size'].includes(property))
      report(expression, 'không ghi đè cỡ icon bằng style JSX');
    if (FOUNDATION_NAME.test(property) || (property.startsWith('--') && definitions.has(property)))
      report(expression, `không ghi đè token trong JSX: ${property}`);
    for (const value of values(expression)) {
      if (control && rawControlHeight(property, value))
        report(expression, 'kích thước control phải dùng token');
      if (/^outline(?:-width|-style)?$/.test(property) && /^(?:0|none)$/.test(value)) {
        report(expression, 'không xoá vòng focus dùng chung');
      }
      const violation = designValue(property, value);
      if (violation) report(expression, `${property}: ${violation}`);
      checkReferences(expression, value);
    }
  }
  function style(node, seen = new Set()) {
    if (!node) return;
    if (node.type === 'Identifier' && bindings.has(node.name) && !seen.has(node.name))
      return style(bindings.get(node.name), new Set([...seen, node.name]));
    if (node.type === 'ObjectExpression')
      for (const prop of node.properties) {
        if (prop.type === 'SpreadElement') style(prop.argument, seen);
        else if (prop.type === 'ObjectProperty') {
          const name = keyName(prop.key);
          if (typeof name === 'string') check(cssName(name), prop.value);
        }
      }
    if (node.type === 'ConditionalExpression') {
      style(node.consequent, seen);
      style(node.alternate, seen);
    }
    if (node.type === 'LogicalExpression') {
      style(node.left, seen);
      style(node.right, seen);
    }
    if (
      [
        'TSAsExpression',
        'TSSatisfiesExpression',
        'TSNonNullExpression',
        'ParenthesizedExpression',
      ].includes(node.type)
    )
      style(node.expression, seen);
  }
  function attribute(node) {
    const name = keyName(node.name);
    const value =
      node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
    if (name === 'className' && classes) {
      for (const cls of classNames(value, bindings))
        if (!classes.has(cls)) report(value, 'class JSX thiếu CSS: .' + cls);
    }
    if (name === 'data-icon' && !['xs', 'sm', 'lg', 'xl'].includes(value?.value))
      report(value, 'cỡ icon không thuộc thang');
    if (icon && ['size', 'width', 'height'].includes(name))
      report(value, 'cỡ icon phải dùng thang data-icon');
    if (name === 'style') style(value);
    else if (['fill', 'stroke', 'color', 'stopColor', 'floodColor', 'lightingColor'].includes(name))
      check(cssName(name), value);
  }
  function spreadAttributes(node, seen = new Set()) {
    if (!node) return;
    if (node.type === 'Identifier' && bindings.has(node.name) && !seen.has(node.name))
      return spreadAttributes(bindings.get(node.name), new Set([...seen, node.name]));
    if (node.type === 'ObjectExpression') {
      for (const prop of node.properties) {
        if (prop.type === 'SpreadElement') spreadAttributes(prop.argument, seen);
        else if (prop.type === 'ObjectProperty') attribute({ name: prop.key, value: prop.value });
      }
    } else if (node.type === 'ConditionalExpression') {
      spreadAttributes(node.consequent, seen);
      spreadAttributes(node.alternate, seen);
    } else if (node.type === 'LogicalExpression') {
      spreadAttributes(node.left, seen);
      spreadAttributes(node.right, seen);
    } else if (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression') {
      spreadAttributes(node.expression, seen);
    }
  }
  walk(tree, (node) => {
    if (
      node.type === 'ImportDeclaration' &&
      cssPath.test(node.source.value) &&
      path !== 'src/main.tsx'
    )
      report(node, 'CSS chỉ nạp qua styles/index.css');
    const dynamicSource =
      node.type === 'ImportExpression'
        ? node.source
        : node.type === 'CallExpression' && node.callee.type === 'Import'
          ? node.arguments[0]
          : null;
    if (dynamicSource && values(dynamicSource).some((value) => cssPath.test(value)))
      report(node, 'CSS chỉ nạp qua styles/index.css');
    if (node.type !== 'JSXOpeningElement') return;
    const tag = node.name.name;
    icon = tag === 'svg' || tag === 'Icon' || icons.has(tag);
    control = ['input', 'select', 'textarea', 'button'].includes(tag);
    for (const attr of node.attributes) {
      if (attr.type === 'JSXAttribute') attribute(attr);
      else if (attr.type === 'JSXSpreadAttribute') spreadAttributes(attr.argument);
    }
    const attributes = new Map(
      node.attributes
        .filter((attr) => attr.type === 'JSXAttribute')
        .map((attr) => [keyName(attr.name), attr.value]),
    );
    if (
      tag === 'table' &&
      !values(attributes.get('className')?.expression ?? attributes.get('className')).some(
        (value) => value.split(/\s+/).includes('data-table'),
      )
    )
      report(node, 'mọi bảng giao diện phải dùng data-table');
    if (tag === 'th' && !attributes.has('scope')) report(node, 'đầu bảng phải khai báo scope');
    if (tag === 'style') report(node, 'không nhúng CSS ngoài điểm nhập chung');
  });
  return errors;
}

// Đi từ nơi sử dụng tới các token phụ thuộc. Hai token chỉ trỏ vào nhau
// hoặc một chuỗi alias không được giao diện sử dụng vẫn là mã thừa.
function unusedTokens(tokens, used) {
  const reachable = new Set(used);
  for (const name of reachable)
    for (const dependency of tokenNames(tokens.get(name) ?? '')) reachable.add(dependency);
  return [...tokens.keys()].filter((name) => !reachable.has(name));
}

function auditProject(root = ROOT) {
  const files = sourceFiles(resolve(root, 'src'));
  const styles = files
    .filter((file) => file.endsWith('.css'))
    .map((file) => ({
      path: relative(root, file).replaceAll('\\', '/'),
      css: readFileSync(file, 'utf8'),
    }));
  const { errors, definitions, tokens, references } = auditStyles(styles, { checkContract: true });
  const used = new Set(references.filter((ref) => !ref.isTokens).map(({ name }) => name));
  const classes = new Set();
  for (const { css } of styles) collectClasses(css, classes);
  const visited = new Set();
  const byPath = new Map(styles.map((file) => [resolve(root, file.path), file]));
  function imports(file) {
    const absolute = resolve(root, file);
    if (visited.has(absolute)) {
      errors.push(`${file}: CSS nạp lặp hoặc vòng lặp import`);
      return;
    }
    visited.add(absolute);
    const source = byPath.get(absolute);
    if (!source) {
      errors.push(`${file}: không tìm thấy CSS được import`);
      return;
    }
    let sheet;
    try {
      sheet = postcss.parse(source.css);
    } catch {
      // auditStyles đã ghi nhận lỗi cú pháp kèm vị trí.
      return;
    }
    sheet.walkAtRules('import', (rule) => {
      const target = /['"]([^'"]+)['"]/.exec(rule.params)?.[1];
      if (target) imports(resolve(dirname(absolute), target));
      else errors.push(`${file}: đường dẫn CSS phải là chuỗi trong dấu nháy`);
    });
  }
  imports('src/styles/index.css');
  for (const file of byPath.keys())
    if (!visited.has(file)) errors.push(`${relative(root, file)}: chưa nạp trong styles/index.css`);
  for (const file of files.filter((file) => /\.tsx?$/.test(file))) {
    const source = readFileSync(file, 'utf8');
    errors.push(
      ...auditUi(relative(root, file).replaceAll('\\', '/'), source, definitions, used, classes),
    );
  }
  // Cửa sổ kết nối chạy trước máy chủ, chỉ nạp được token nền tảng.
  const desktop = sourceFiles(resolve(root, 'electron'))
    .filter((file) => file.endsWith('.css'))
    .map((file) => ({
      path: relative(root, file).replaceAll('\\', '/'),
      css: readFileSync(file, 'utf8'),
    }));
  const theme = styles.find((file) => file.path === TOKEN_FILE);
  if (theme) {
    const setup = auditStyles([theme, ...desktop]);
    errors.push(...setup.errors);
    for (const { name, isTokens } of setup.references) if (!isTokens) used.add(name);
  }
  for (const name of unusedTokens(tokens, used))
    errors.push(`tokens.css: token chưa được dùng ${name}`);
  if (
    !JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).build.files.includes(
      TOKEN_FILE,
    )
  )
    errors.push('package.json: thiếu token cho cửa sổ kết nối Electron');
  return { errors, cssCount: styles.length + desktop.length };
}

module.exports = { auditStyles, auditUi, auditProject, unusedTokens, BREAKPOINTS };
if (require.main === module) {
  const { errors, cssCount } = auditProject();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else console.log(`Đạt chuẩn UI: ${cssCount} stylesheet và toàn bộ TS/TSX dùng chung token.`);
}
