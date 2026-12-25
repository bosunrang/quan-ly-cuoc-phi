'use strict';
// Hàm độc lập chạy trong cửa sổ Electron. Ghép lớp nền và độ đục từ con tới cha.
module.exports = async function scan(roles, state) {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true }),
    colors = new Map();
  function parse(s) {
    if (!colors.has(s)) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = s;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      colors.set(s, [r, g, b, a / 255]);
    }
    return colors.get(s);
  }
  const hex = (a) =>
    '#' +
    a
      .slice(0, 3)
      .map((v) => Math.round(v).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  const over = (x, y) => {
    const a = x[3] + y[3] * (1 - x[3]);
    return a === 0
      ? [0, 0, 0, 0]
      : [0, 1, 2].map((i) => (x[i] * x[3] + y[i] * y[3] * (1 - x[3])) / a).concat(a);
  };
  const lum = (a) =>
    a
      .slice(0, 3)
      .map((n) => Math.round(n) / 255)
      .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const styles = new Map(),
    style = (e) => {
      if (!styles.has(e)) styles.set(e, getComputedStyle(e));
      return styles.get(e);
    };
  // Kiểm tra chữ sáng trên vùng sáng nhất lấy mẫu từ họa tiết và lớp nền navy.
  const sidebar = document.querySelector('.sidebar');
  let sidebarBg;
  if (sidebar?.offsetWidth) {
    const s = style(sidebar);
    const image = new Image();
    const url = /^url\("([^"]+)"\)$/.exec(s.backgroundImage)?.[1];
    if (!url) throw Error('Thiếu ảnh nền thanh điều hướng');
    image.src = url;
    await image.decode();
    const sample = document.createElement('canvas');
    sample.width = 64;
    sample.height = 48;
    const ctx = sample.getContext('2d');
    ctx.fillStyle = s.backgroundColor;
    ctx.fillRect(0, 0, sample.width, sample.height);
    ctx.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
    sidebarBg = parse(s.backgroundColor);
    for (let i = 0; i < pixels.length; i += 4) {
      const pixel = [pixels[i], pixels[i + 1], pixels[i + 2], 1];
      if (lum(pixel) > lum(sidebarBg)) sidebarBg = pixel;
    }
  }
  function measure(el, fg) {
    let f = parse(fg),
      b = [0, 0, 0, 0],
      opacity = 1;
    for (let node = el; node; node = node.parentElement) {
      const s = style(node);
      const pattern = node === sidebar && sidebarBg;
      if (!pattern && s.backgroundImage !== 'none' && b[3] < 1) return null;
      const bg = pattern || parse(s.backgroundColor);
      f = over(f, bg);
      b = over(b, bg);
      f[3] *= +s.opacity;
      b[3] *= +s.opacity;
      opacity *= +s.opacity;
    }
    if (!opacity) return null;
    f = over(f, [255, 255, 255, 1]);
    b = over(b, [255, 255, 255, 1]);
    const l1 = lum(f),
      l2 = lum(b);
    return {
      fg: hex(f),
      bg: hex(b),
      opacity,
      ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
    };
  }
  const root = document.querySelector('.dialog') || document.body;
  // Đọc giá trị đã tính từ :root, độc lập với mọi biến bị ghi đè trong trang.
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const cache = new Map(),
    fail = new Set();
  function expected(prop, token) {
    const key = prop + token;
    if (!cache.has(key)) {
      if (!getComputedStyle(document.documentElement).getPropertyValue('--' + token))
        throw Error('Thiếu token ' + token);
      probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none';
      probe.style.setProperty(prop, 'var(--' + token + ')');
      cache.set(key, getComputedStyle(probe).getPropertyValue(prop));
    }
    return cache.get(key);
  }
  const visible = (n) => n.getClientRects().length && style(n).visibility === 'visible';
  const all = (q) => [...root.querySelectorAll(q)].filter(visible);
  function compare(n, props, selector) {
    for (const [prop, token] of Object.entries(props)) {
      const key = prop === 'background' ? 'background-color' : prop;
      const want = expected(key, token),
        got = style(n).getPropertyValue(key);
      if (got !== want)
        fail.add(selector + ' / ' + prop + ' phải là --' + token + ' (' + want + '), nhận ' + got);
    }
  }
  function check(q, props) {
    for (const n of all(q)) compare(n, props, q);
  }
  const mobile = innerWidth < 641;
  for (const [q, props] of Object.entries(roles)) check(q, props);
  check('.dialog-header', {
    'padding-top': mobile ? 'space-3' : 'space-4',
    'padding-left': mobile ? 'space-4' : 'space-5',
  });
  check('.pagination-footer', {
    'padding-left': 'space-3',
    'padding-top': 'space-2',
    'min-height': mobile ? 'pagination-height-touch' : 'pagination-height',
  });
  check('.data-table th:not(.entry-col-fee)', { 'padding-left': 'table-cell-padding-x' });
  check('.data-table thead th', { 'border-bottom-color': 'table-head-border' });
  check('.entry-list-table :is(.entry-col-fee, .entry-money)', {
    'padding-left': 'table-cell-padding-x-money',
    'padding-right': 'table-cell-padding-x-money',
  });
  check('.data-table tbody tr[aria-selected="true"] td', { background: 'table-row-selected' });
  const fullTable =
    '.mobile-record-table-toggle > button:is([aria-expanded=true],[aria-pressed=true])';
  check(fullTable + ':not(:hover,:active)', {
    color: 'text-accent',
    background: 'table-row-selected',
  });
  check(`.button.secondary:enabled:not(.fuel-consumption-action,${fullTable},:hover,:active)`, {
    color: 'text-button',
  });
  const disabled = '.button:is(.primary,.secondary,.danger):disabled';
  check(disabled, { background: 'surface-muted', color: 'muted' });
  for (const n of all(disabled))
    if (style(n).opacity !== '1') fail.add('Không làm mờ chữ trên nút đã khóa');
  check('.dash-daily > div > small', { 'font-size': 'type-caption' });
  check('.fuel-leg-fee strong,.fuel-record-amounts strong', { 'font-weight': 'weight-bold' });
  check('.user-table td strong', { color: 'ink' });
  check('.settings-form-body label,.settings-brand-fields label,.settings-field-label', {
    color: 'text-subtle',
  });
  if (mobile) {
    check(
      ':is(.settings-form-body,.settings-brand-fields) input:not([type=file]),.employee-picker input',
      {
        'font-size': 'type-input-touch',
      },
    );
    check('.employee-picker input,.fuel-leg > label > input', { height: 'control-height-touch' });
  }
  check('.button.primary:enabled:not(:hover,:active)', { background: 'teal', color: 'on-accent' });
  check('.button.danger:enabled:not(:hover,:active)', {
    background: 'danger-action',
    color: 'on-accent',
  });
  for (const n of all('.row-action')) {
    const touch = mobile || n.closest('.mobile-record-actions');
    compare(n, { height: touch ? 'control-height-touch' : 'control-height-sm' }, '.row-action');
  }
  check('.mobile-record-card[open]>summary', { background: 'table-row-selected' });
  check('.mobile-record-card[open] .mobile-record-summary-copy > span', { color: 'muted' });
  check('.dash-monthly-bars .standard,.dash-variance-legend .standard', {
    background: 'chart-gate',
  });
  check('.dash-monthly-bars .actual,.dash-variance-legend .actual', {
    background: 'chart-transport',
  });
  check('.fuel-history-list article.is-voided:not(:hover, :focus-within)', {
    background: 'surface-subtle',
  });
  check('.fuel-history-list article.is-voided:is(:hover, :focus-within)', {
    background: 'table-row-hover',
  });
  check('.fuel-history-main .fuel-history-status', { color: 'status-danger-text' });
  check('.carrier-choice.is-selected', { background: 'table-row-selected' });
  check('.data-table tbody tr:not(:last-child) td', { 'border-bottom-color': 'table-row-divider' });
  for (const n of all('.stat-overview article[data-tone]')) {
    const tone = n.dataset.tone;
    compare(n, { 'border-left-color': 'status-' + tone + '-text' }, 'thẻ ' + tone);
    compare(
      n.querySelector('.stat-icon'),
      { color: 'status-' + tone + '-text', background: 'status-' + tone + '-bg' },
      'icon ' + tone,
    );
  }
  for (const n of all('.tone-text')) {
    const tone = n.closest('[data-tone]')?.dataset.tone;
    compare(n, { color: 'status-' + tone + '-text' }, 'chữ ' + tone);
  }
  for (const n of all(
    '.report-variance-table .tone-text,.mobile-record-card .tone-text,.dash-monthly-variance .tone-text',
  )) {
    const sign = n.textContent.trim()[0];
    const want = sign === '+' ? 'danger' : sign === '-' ? 'success' : 'neutral';
    if (n.dataset.tone !== want) fail.add('Màu chênh lệch sai dấu ' + n.textContent);
  }
  for (const n of all('.fuel-history-list .is-voided'))
    if (style(n).opacity !== '1') fail.add('Không làm mờ bản ghi hủy');
  const iconSizes = ['xs', 'sm', 'md', 'lg', 'xl'].map((k) => expected('width', 'icon-size-' + k));
  for (const n of all('svg.lucide,.row-action svg')) {
    const s = style(n);
    if (!iconSizes.includes(s.width) || s.width !== s.height)
      fail.add('Icon ' + n.getAttribute('class') + ' ngoài thang ' + s.width + ' × ' + s.height);
  }
  if (state === 'hover') {
    const q =
      'tbody tr:hover td:first-child,.carrier-choice:hover,.fuel-history-list article:hover';
    const items = all(q);
    if (!items.length) fail.add('Không trỏ được vào dòng');
    for (const n of items) {
      compare(n, { background: 'table-row-hover' }, q);
      if (style(n).boxShadow !== 'none' || parseFloat(style(n).borderLeftWidth) > 1)
        fail.add('Rê chuột không thêm vạch trái');
    }
    check('tbody tr:hover td', { background: 'table-row-hover' });
  }
  if (state === 'focus') {
    const item = root.querySelector(
      'tr:has(:focus-visible) td:first-child,article:has(:focus-visible)',
    );
    if (!item) fail.add('Không có dòng nhận tiêu điểm bàn phím');
    else
      compare(
        item,
        { background: 'table-row-hover', 'box-shadow': 'table-row-indicator' },
        'tiêu điểm',
      );
  }
  if (root.querySelector('.dash-costs')) {
    const chart = root.querySelector('.dash-donut');
    if (!chart || !style(chart).backgroundImage.includes('repeating-linear-gradient'))
      fail.add('Thiếu họa tiết tiền xăng');
    for (const key of ['transport', 'gate', 'other', 'fuel']) {
      const selector = '.dash-costs .' + key;
      if (!all(selector).length) fail.add('Thiếu chú giải ' + key);
      const rule =
        key === 'fuel'
          ? { 'background-image': 'chart-fuel-pattern' }
          : { background: 'chart-' + key };
      check(selector + ',.dash-bar .' + key, rule);
    }
  }
  const placeholder = expected('color', 'text-faint');
  probe.remove();
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
    fail.add('Tràn chiều ngang trang');
  for (const alert of all('.form-alert.is-error'))
    if (!(root.querySelector('.fuel-record-summary') && alert.textContent.startsWith('Đã hủy')))
      fail.add('Lỗi tải dữ liệu ' + alert.textContent.slice(0, 50));

  let samples = 0;
  for (const el of root.querySelectorAll('*')) {
    if (
      !visible(el) ||
      el.closest('.visually-hidden,option,:disabled,[aria-disabled="true"]') ||
      (el.closest('details:not([open])') && !el.closest('summary'))
    )
      continue;
    const svg = el.tagName === 'svg',
      pl = el.matches(
        'input[placeholder]:placeholder-shown,textarea[placeholder]:placeholder-shown',
      );
    const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (
      !svg &&
      !pl &&
      !text &&
      !el.matches('select,input:not([type=hidden],[type=checkbox],[type=radio]),textarea')
    )
      continue;
    const s = pl ? getComputedStyle(el, '::placeholder') : style(el);
    if (pl && s.color !== placeholder) fail.add('Màu gợi ý ngoài chuẩn ' + s.color);
    const data = measure(el, s.color);
    if (!data) continue;
    samples++;
    const min =
      svg ||
      parseFloat(s.fontSize) >= 24 ||
      (parseFloat(s.fontSize) >= 18.667 && +s.fontWeight >= 700)
        ? 3
        : 4.5;
    if (data.ratio < min)
      fail.add(
        [
          el.parentElement.className,
          el.getAttribute('class') || el.tagName,
          data.fg,
          data.bg,
          data.ratio.toFixed(2) + ' < ' + min,
        ].join(' '),
      );
  }
  if (samples === 0) fail.add('Không đo được nội dung');
  return { samples, fail: [...fail] };
};
