'use strict';

const TOKEN_FILE = 'src/styles/foundation/tokens.css';
const LAYOUT_FILE = 'src/styles/foundation/layout-tokens.css';
const RAW_COLOR =
  /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)\s*\(/i;
const NAMED_COLORS = new Set(
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(
    ' ',
  ),
);

function tokenNames(value) {
  return [...value.matchAll(/\bvar\(\s*(--[\w-]+)/gi)].map((match) => match[1]);
}

function withoutTokenNames(value) {
  return value.replace(/\bvar\(\s*--[\w-]+/gi, 'var(');
}

function hasRawColor(value) {
  const paint = withoutTokenNames(value).replace(/\burl\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\)/gi, '');
  return (
    RAW_COLOR.test(paint) ||
    (paint.toLowerCase().match(/[-\w]+/g) ?? []).some((word) => NAMED_COLORS.has(word))
  );
}

// Chỉ so sánh màu nền tảng đục. Độ trong suốt thuộc về token vai trò.
const MIN_RGB_DISTANCE = 5;
function paletteViolation(name, value, palette) {
  if (!/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value))
    return `${name} phải là mã màu #RGB hoặc #RRGGBB`;
  const hex = value.length === 4 ? value.replace(/[a-f\d]/gi, '$&$&') : value;
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((part) => Number.parseInt(part, 16));
  for (const [other, channels] of palette) {
    const distance = Math.hypot(...rgb.map((channel, i) => channel - channels[i]));
    if (distance <= MIN_RGB_DISTANCE)
      return `${name} quá gần ${other} (khoảng cách RGB ≤ ${MIN_RGB_DISTANCE}). Hãy dùng lại màu có sẵn`;
  }
  palette.set(name, rgb);
  return null;
}

function tokenViolation(file, name, value, palette) {
  const layout = file === LAYOUT_FILE;
  const refs = tokenNames(value);
  if (layout !== name.startsWith('--layout-'))
    return 'token --layout-* chỉ khai báo trong layout-tokens.css và tệp này chỉ chứa token bố cục';
  if (layout && refs.some((ref) => ref.startsWith('--color-')))
    return 'token bố cục không dùng màu nền tảng';
  if (!layout && refs.some((ref) => ref.startsWith('--layout-')))
    return 'tokens.css phải dùng được độc lập trong cửa sổ kết nối';
  if (name.startsWith('--color-')) return paletteViolation(name, value, palette);
  if (hasRawColor(value)) return `${name} phải lấy màu từ bảng --color-* hoặc token vai trò`;
  return null;
}

// Giữ tỉ lệ linh hoạt (% / fr / viewport / container). Độ dài cố định,
// kể cả trong calc(), minmax() và giá trị dự phòng của var(), đi qua token.
const LAYOUT_PROPERTY =
  /^(?:(?:min-|max-)?(?:width|height|inline-size|block-size)|(?:top|right|bottom|left)|inset(?:-(?:block|inline)(?:-start|-end)?)?|flex(?:-basis)?|grid(?:-template(?:-columns|-rows)?|-auto-(?:columns|rows))?|columns?|column-width|contain-intrinsic-(?:size|width|height|inline-size|block-size))$/;
const FIXED_LENGTH =
  /(?<![\w.])[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?(?:px|r?em|r?ex|r?ch|r?ic|r?cap|r?lh|pt|pc|cm|mm|in|q)\b/gi;

function rawLayoutSize(property, value) {
  const local = property.startsWith('--');
  if (!local && !LAYOUT_PROPERTY.test(property)) return false;
  const lengths = withoutTokenNames(value).match(FIXED_LENGTH) ?? [];
  if (lengths.some((part) => Number.parseFloat(part) !== 0)) return true;
  // React chuyển số thành px, ngoại trừ các hệ số như flex: 1.
  return (
    !local &&
    property !== 'flex' &&
    property !== 'columns' &&
    Number.isFinite(Number(value)) &&
    Number(value) !== 0
  );
}

module.exports = {
  TOKEN_FILE,
  LAYOUT_FILE,
  RAW_COLOR,
  tokenNames,
  withoutTokenNames,
  hasRawColor,
  tokenViolation,
  rawLayoutSize,
};
