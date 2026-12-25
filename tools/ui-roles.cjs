'use strict';
// Khóa tên token ngay ở nơi khai báo. Hai vai trò có thể trùng màu hoặc kích thước hôm nay.
const roles = {
  '.field': { gap: 'space-label' },
  '.field input': {
    height: 'control-height',
    background: 'panel',
    color: 'ink',
    'border-radius': 'radius-control',
  },
  '.field textarea': { background: 'panel', color: 'ink', 'border-radius': 'radius-control' },
  '.dialog-body': { gap: 'space-4' },
  '.pagination-range': { gap: 'space-4', 'font-weight': 'weight-normal' },
  '.button > svg': { width: 'control-icon-size', height: 'control-icon-size' },
  '.row-action > svg': { width: 'control-icon-size', height: 'control-icon-size' },
  '.icon-button > svg': { width: 'control-icon-size', height: 'control-icon-size' },
  '.status-pill > svg': { width: 'icon-size-sm', height: 'icon-size-sm' },
  '.dash-variance-legend .standard': { background: 'chart-gate' },
  '.dash-monthly-bars .standard': { background: 'chart-gate' },
  '.dash-monthly-bars .actual': { background: 'chart-transport' },
  '.dash-variance-legend .actual': { background: 'chart-transport' },
  '.topbar h1': { 'font-size': 'type-page-title', 'font-weight': 'weight-bold', color: 'ink' },
  '.field > label': {
    'font-size': 'type-field-label',
    'font-weight': 'weight-semibold',
    color: 'text-subtle',
  },
  '.button': {
    'font-size': 'type-button',
    'font-weight': 'weight-bold',
    height: 'control-height',
    'border-radius': 'radius-control',
    gap: 'space-2',
  },
  '.button.primary': { background: 'teal', color: 'on-accent' },
  '.button.danger': { background: 'danger-action', color: 'on-accent' },
  '.button.primary:hover:not(:disabled, :active)': { background: 'teal-dark' },
  '.button.danger:hover:not(:disabled, :active)': { background: 'danger-action-hover' },
  '.button.primary:active:not(:disabled)': { background: 'accent-pressed' },
  '.button.danger:active:not(:disabled)': { background: 'danger-action-pressed' },
  '.row-action': {
    width: 'control-height-sm',
    height: 'control-height-sm',
    'border-radius': 'radius-icon',
    color: 'muted',
  },
  '.row-action:hover:not(:disabled)': { background: 'surface-accent-hover', color: 'teal' },
  '.panel': { background: 'panel', 'border-radius': 'radius-panel' },
  '.panel-header': {
    background: 'panel-head-bg',
    'min-height': 'panel-heading-height',
    gap: 'space-3',
  },
  '.fuel-section-head': { background: 'panel-head-bg', 'min-height': 'panel-heading-height' },
  '.form-title': { background: 'panel-head-bg' },
  '.table-title': { background: 'table-title-bg' },
  '.table-scroll .data-table': {
    'font-size': 'type-table',
    background: 'table-row-bg',
    '--row-height': 'table-row-height',
    '--header-height': 'table-header-height',
  },
  '.table-scroll .entry-list-table :is(.entry-col-fee, .entry-money)': {
    'padding-inline': 'table-cell-padding-x-money',
  },
  '.table-scroll .data-table th': {
    background: 'table-head-bg',
    color: 'table-head-text',
    'font-size': 'type-table',
    'font-weight': 'weight-bold',
  },
  '.data-table :where(td)': { color: 'table-body-text' },
  '.table-scroll .data-table tbody tr:is(:hover, :focus-within) td': {
    background: 'table-row-hover',
  },
  '.table-scroll .data-table tbody tr[aria-selected="true"] td': {
    background: 'table-row-selected',
  },
  '.table-scroll .data-table tfoot :is(th, td)': { background: 'table-footer-bg' },
  '.pagination': { gap: 'space-2', 'font-size': 'type-caption', color: 'muted' },
  '.pagination-footer': { background: 'pagination-footer-bg', 'min-height': 'pagination-height' },
  '.dialog-header h3': { 'font-size': 'type-dialog-title', 'font-weight': 'weight-bold' },
  '.dialog-header': { background: 'panel-head-bg' },
  '.mobile-search-head': { background: 'panel-head-bg' },
  '.vn-date-head': { background: 'panel-head-bg' },
  '.dialog-footer': { background: 'footer-bg', gap: 'space-2' },
  '.status-pill': {
    'font-size': 'type-caption',
    'font-weight': 'weight-bold',
    'min-height': 'badge-height',
    'border-radius': 'radius-pill',
  },
  '.fuel-history-main .fuel-history-status': { color: 'status-danger-text' },
  '.fuel-history-list article.is-voided': { background: 'surface-subtle' },
  '.carrier-choice.is-selected': { background: 'table-row-selected' },
  '.stat-icon': { color: 'stat-accent', background: 'tone-bg' },
  '.stat-overview > article': { '--stat-accent': 'tone-text', '--stat-frame': 'tone-border' },
};
for (const tone of ['danger', 'warning', 'success', 'info', 'neutral']) {
  const base = 'status-' + tone;
  roles['.status-pill-' + tone] = {
    color: base + '-text',
    background: base + '-bg',
    'border-color': base + '-border',
  };
  roles['[data-tone="' + tone + '"]'] = {
    '--tone-text': base + '-text',
    '--tone-bg': base + '-bg',
    '--tone-border': base + '-border',
  };
}
for (const size of ['xs', 'sm', 'md', 'lg', 'xl']) {
  const key = size === 'md' ? ':where(.lucide)' : ':where(svg[data-icon="' + size + '"])';
  roles[key] = { width: 'icon-size-' + size, height: 'icon-size-' + size };
}

for (const key of ['transport', 'fuel', 'gate', 'other']) {
  roles[':is(.dash-bar, .dash-costs) .' + key] = {
    background: key === 'fuel' ? 'chart-fuel-pattern' : 'chart-' + key,
  };
}
function roleContract() {
  const missing = new Set(
    Object.entries(roles).flatMap(([selector, props]) =>
      Object.keys(props).map((p) => selector + ' / ' + p),
    ),
  );
  function inspect(rule, report) {
    if (rule.parent.type !== 'root') return;
    for (const selector of rule.selectors) {
      const expected = roles[selector];
      if (!expected) continue;
      for (const node of rule.nodes) {
        if (node.type !== 'decl' || !Object.hasOwn(expected, node.prop)) continue;
        const key = selector + ' / ' + node.prop;
        missing.delete(key);
        const value = 'var(--' + expected[node.prop] + ')';
        if (node.value !== value) report(node, key + ' phải dùng ' + value);
      }
    }
  }
  return { inspect, missing };
}
module.exports = { roles, roleContract };
