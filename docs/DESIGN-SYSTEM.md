# Quy tắc CSS toàn ứng dụng

Hai tệp trong `src/styles/foundation/` quản lý giá trị giao diện.
`tokens.css` chứa màu, kiểu chữ và kích thước thành phần dùng chung.
`layout-tokens.css` chứa các kích thước bố cục của ứng dụng.
Các vai trò chữ, màu tương tác, thanh tiêu đề và dropdown theo app Hợp đồng.
Nền trang theo QC Lab. Thân thẻ dùng nền trắng `--panel`.
Đầu thẻ dùng màu nền của Cài đặt (`#FBFCFD`). Hàng tên cột dùng nền xám xanh (`#EDF2F4`).
Bố cục di động giữ các điều chỉnh dành cho thao tác chạm của app Cước phí.

## Token và cascade

- Đầu thẻ dùng `--panel-head-bg` tham chiếu đến `var(--header-bg)`.
  Hàng tên cột dùng `--table-head-bg` tham chiếu đến `var(--color-gray-100)`,
  kể cả trong hộp thoại và lịch sử cước. Giữ màu bộ lọc và chân bảng độc lập với tiêu đề.
- Dải tên bảng ngay trên hàng tên cột dùng nền trắng `--table-title-bg`.
  Quy tắc áp dụng tự động cho `header` hoặc `.panel-header` ngay trước
  `.table-scroll`. Dùng `.table-title` để giữ nền trắng cả khi đang tải hoặc
  chưa có dữ liệu, như “Bảng cước đã thiết lập”. Tiêu đề biểu mẫu độc lập
  dùng `.form-title` với `--panel-head-bg` như “Thêm quy cách” và Cài đặt.
  Cả hai dùng đường kẻ dưới `var(--border-width) solid var(--line)`.
- Thanh lọc và khung tìm kiếm trên bảng luôn dùng nền trắng. Đặt
  `--filter-bg` bằng `var(--color-white)`. Thanh lọc dùng `--table-filter-bg`
  trong `shared/data-pages.css`, khung tìm kiếm dùng `--table-search-bg`
  trong `shared/forms.css`. Cả hai tham chiếu trực tiếp đến `var(--filter-bg)`.
  Khi thêm bảng mới, dùng lại `.catalog-toolbar` hoặc đưa thanh lọc vào
  nhóm quy tắc chung và đánh dấu khung tìm kiếm bằng `data-focus-frame`.
- Chân bảng luôn dùng nền trắng. Trong `tokens.css`, đặt `--footer-bg` bằng
  `var(--color-white)`. Cả `--table-footer-bg` và `--pagination-footer-bg`
  đều tham chiếu trực tiếp đến `var(--footer-bg)`. Dùng `--table-footer-bg`
  cho dòng tổng, kết quả tính xăng và thanh thao tác dưới bảng, kể cả trong
  hộp thoại. Dùng `--pagination-footer-bg` cho thanh phân trang.
- Bảng chi tiết mở rộng và bảng xem trước khi nhập Excel cũng dùng
  `.table-scroll` và `.data-table`. Nền ô do `shared/data-pages.css` quản lý.
  Danh sách dạng bảng dùng `--table-row-bg` cho dòng thường, `--table-row-hover`
  khi rê chuột và `--table-row-selected` khi chọn. Giữ dấu hiệu nhận biết trạng
  thái riêng cho dòng đã hủy và mục bị vô hiệu hóa.
- Màu nền tảng `--color-*` chỉ dùng để định nghĩa token vai trò trong
  `tokens.css`. Component dùng vai trò: `--panel`, `--text-body`, `--line`,
  `--status-*`, `--chart-*`, `--sidebar-*`… Không khai màu hex, hàm màu thô
  hoặc tên màu trong CSS/JSX. `transparent`, `currentColor`, màu hệ thống
  trong chế độ forced colors và `color-mix()` từ token được phép.
  Chỉ nhóm `--color-*` chứa mã `#RGB` hoặc `#RRGGBB`. Bộ kiểm chuẩn hóa
  mã ngắn và chặn hai màu gốc có khoảng cách Euclid trong RGB từ 0 đến 5
  trên thang 0–255. Đây là quy ước giảm màu gần trùng. Độ tương phản chữ
  và nền được kiểm tra riêng. Dùng `color-mix()` với `transparent` để
  tạo màu lớp phủ và bóng từ bảng màu.
- Kích thước cố định của cột, bộ lọc, bảng, hộp thoại và ngăn trượt lấy
  từ token theo vai trò. Dùng lại token thành phần khi phù hợp. Khai báo
  `--layout-*` mới trên `:root` trong `layout-tokens.css` khi có nhu cầu
  riêng, đặt tên theo mục đích sử dụng, tránh đặt tên theo số pixel.
  Ví dụ ô tìm kiếm dùng `width: min(var(--layout-filter-search), 100%)`.
- Cỡ chữ dùng đúng một `--type-*`; không cộng/trừ px trong `calc()`.
  Độ đậm chỉ có `--weight-normal/medium/semibold/bold` (400/500/600/700).
  Dãn dòng dùng `--line-*`, bo góc dùng `--radius*`.
- Gap, padding và margin lấy từ thang `--space-*` hoặc token component.
  Các giá trị 0, auto và khoảng âm tính từ token được phép. Thang khoảng cách
  gồm 2/4/6/8/10/12/14/16/20/24/32px; không thêm token chỉ để giữ số lẻ cũ.
- Viền thường dùng `--border-width` (1px), viền đậm dùng `--border-width-strong` (2px).
  Viền trái ô thống kê dùng `--border-stat-width` (3px). Nhà xe đang chọn
  dùng `--border-list-selected-width` cùng độ dày. Vạch đánh dấu quyền
  đang chọn dùng `--border-accent-width` (4px).
  Giãn chữ dùng `--tracking-*`, thứ tự lớp dùng
  `--z-*` hoặc `--table-sticky-level`. Dùng `--control-disabled-opacity`
  cho control bị vô hiệu hóa và `--opacity-*` cho các mức mờ khác.
- Hover/focus dùng `--motion-fast`, chuyển layout dùng `--motion-layout`,
  biểu tượng đang tải dùng `--motion-spin`. `prefers-reduced-motion` hạ cả
  ba về 0 trong file token.
- Không khai lại token nền tảng trong feature, không dùng `!important`.
  Ngoại lệ duy nhất là utility `.visually-hidden` trong `foundation/base.css`,
  với đúng các thuộc tính ẩn trực quan để giữ nội dung cho trình đọc màn hình.
- Mọi CSS nạp đúng một lần qua `styles/index.css`: foundation → shell →
  shared → feature → responsive → typography. `main.tsx` nhập file này;
  các feature không tự import CSS. CSS mới phải được thêm vào đồ thị import.

### Điểm ngắt màn hình

Toàn app dùng ba mốc. `@media` chỉ được viết `(max-width: Mpx)` hoặc
`(min-width: M+1px)`, có thể ghép bằng `and`:

| Mốc | Áp dụng khi | Khung ứng dụng |
|---|---|---|
| 1320px | Laptop 1280 trở xuống | Thanh bên chỉ còn biểu tượng |
| 900px | Máy tính bảng, cửa sổ hẹp | Thanh bên thành nút menu, bảng chuyển dạng điện thoại |
| 640px | Điện thoại | Nội dung dồn một cột |

Màn hình 1366 trở lên dùng bố cục đầy đủ. Biến CSS không dùng được trong
`@media`, nên ba mốc nằm trong `tools/check-ui-standards.cjs` và bảng này.
Khi thêm quy tắc co giãn, chọn mốc nhỏ nhất không bé hơn độ rộng cần đổi bố
cục. Chỉ thêm mốc mới khi cả app cần, và sửa bộ kiểm cùng bảng này.

Truy vấn `@container` đo kích thước của thành phần. Điều kiện truy vấn
không nhận `var()`. Bộ kiểm giới hạn tên và mốc theo từng tệp trong
`CONTAINER_WIDTHS` và `CONTAINER_HEIGHTS`. Quy tắc bên trong vẫn dùng token.
Ở bố cục hai cột, khi vùng tính xăng `fuel-workspace` cao tối đa 600px,
phần thiết lập cuộn cùng lộ trình để giữ kết quả và nút lưu trong tầm nhìn.

Cửa sổ kết nối máy trạm chạy trước khi máy chủ sẵn sàng. Electron nạp
`tokens.css` cùng `electron/setup.css` từ gói cài đặt. Màn hình này chỉ có
thể tham chiếu các biến trong hai tệp đó.

## Thành phần dùng chung

| Thành phần | Quy tắc |
| --- | --- |
| Chữ | Gốc 100%, cỡ bằng rem; nội dung/ô nhập/nút 14, bảng/nhãn 13.5, ghi chú 13, tiêu đề khối 16, hộp thoại 18, trang 24, KPI 30px ở gốc 16px |
| Thanh đầu trang | Cao 82px, đệm trái 28px và phải 24px. Tiêu đề 24px/700, dòng 1.25 và màu `--ink`. Mô tả 13.5px màu `--muted`, cách 3px. Nội dung có đệm 24px 24px 16px |
| Điều hướng | Nhãn nhóm 11px, mục 14.5px. Chữ nhỏ trên tiêu đề dùng overline 10.5px |
| Dropdown | `shared/dropdowns.css` quản lý select và các danh sách gợi ý. Mục cao tối thiểu 32px, hover nền `--surface-hover-subtle` chữ `--teal`. Trên màn hình rộng tối đa 640px, gợi ý khách hàng và địa điểm dùng `--control-height-touch` (44px), lựa chọn giao hàng dùng `--option-height` (48px). Giữ select hệ thống khi thiếu base-select |
| Control | Cao 36px, gọn 32px, nút nhỏ 28px; mục tiêu chạm 44px; bo 7px, đệm ngang 10px |
| Field | Nhãn cách ô nhập 6px, giữa các field 16px theo cả hai chiều |
| Bảng | Mọi bảng có `.data-table` trong `.table-scroll`; header/hàng thường tối thiểu 40/44px, đệm 8×12/12×12px, đầu cột đậm 700 |
| Bảng gọn | Thêm `.is-compact` cho xem trước Excel: 30/36px, đệm dọc 4px, giữ cùng typography |
| Chân bảng | Dòng tổng trong `tfoot` và thanh thao tác dưới bảng dùng nền trắng `--table-footer-bg`. Thanh phân trang dùng cùng màu qua `--pagination-footer-bg` và giữ viền trên 1px. |
| Bảng có ô nhập | Thêm `.is-editable`: hàng tối thiểu 52px |
| Số và tiền | Dùng `.table-number` cho tiêu đề và ô dữ liệu để căn phải, dùng chữ số có độ rộng bằng nhau và giữ số trên một dòng. |
| Hiển thị tiền | Dùng `formatMoney` để phân cách hàng nghìn, không thêm `đ` sau số tiền. Đặt đơn vị tính trong nhãn như `Giá xăng (đ/lít)`. |
| Trạng thái | `shared/ui/StatusPill`, chỉ success/warning/info/neutral/danger; feature không ghi đè màu/viền/nền |
| Nút đóng × | Hộp thoại và ngăn trượt dùng `.dialog-close`. Khi rê chuột hoặc nhấn, nền, viền và biểu tượng lần lượt dùng `--status-danger-bg`, `--status-danger-border` và `--status-danger-text`. |
| Focus | Một vòng 2px, điều khiển ghép gắn `data-focus-frame`; không xoá outline trong feature |
| Cuộn | `foundation/scrollbars.css` quản lý mọi vùng cuộn theo cả hai trục; header/footer hộp thoại nằm ngoài `.dialog-body` |

Chiều cao hàng bảng là mức tối thiểu để chữ lớn hoặc nội dung nhiều dòng làm
hàng giãn tự nhiên. Header khai `scope`, vùng cuộn có nhãn và nhận focus để
cuộn bằng bàn phím. Trạng thái chọn/hover dùng token bảng chung.

CSS từng màn hình quyết định cách xếp cột và phân chia không gian. Có thể
dùng `0`, `auto`, `%`, `fr`, đơn vị theo màn hình hoặc vùng chứa. Độ dài
cố định trong `calc()`, `minmax()`, `repeat()` và giá trị dự phòng của
`var()` vẫn phải lấy từ token. TSX có thể tính tỷ lệ cột biểu đồ và tọa độ
popup theo dữ liệu. CSS in báo cáo trong `public/report-print.css` và các
bộ xuất Excel có đơn vị và bố cục riêng, nằm ngoài hệ CSS giao diện.

### Viền trái ô thống kê

`shared/stat-cards.css` quản lý viền cho `.stat-overview > article` và các
ô `article` hoặc `button` trong `.import-summary`. Dùng viền trái liền 3px
bo theo góc thẻ, ba cạnh còn lại 1px. Không vẽ thêm dải màu bằng `::before`.

Thẻ thống kê dùng nền trắng `--panel` như thẻ nội dung. Phân biệt các nhóm
bằng `--stat-accent` (viền trái), `--stat-frame` (ba cạnh còn lại) và màu biểu tượng.
Trong `.import-summary`, `--stat-surface` đặt nền biểu tượng. Bộ lọc Excel
đang chọn đổi màu khung và giữ nguyên độ dày viền trái. Màn hình mới
dùng cấu trúc trên và chỉ tùy chỉnh bố cục trong CSS của màn hình.
Với thẻ một dòng ở Nhập chi phí và Cước chênh lệch, thêm
`.stat-overview-compact` cạnh `.stat-overview` để dùng chung đệm dọc.

### Danh mục và nhập Excel

Khách hàng, Nhân viên, MISA và Cước chênh lệch dùng chung `.catalog-panel` và
`Pagination` có `range`. Đặt bộ lọc và phân trang ngoài `.table-scroll`
để giữ chúng cố định khi cuộn. Khách hàng, Nhân viên và MISA dùng `.catalog-toolbar`
và `.catalog-search`. Đặt chiều rộng các cột theo
nội dung và để các cột văn bản dài tự chia khoảng trống.

Ba màn nhập Excel dùng `ImportFile`, `ImportSummary`, `ImportRowBadge`
và `ImportPreviewLimit` trong `src/shared/ui/ImportSummary.tsx`. Chỉ truyền
`onFilter` cùng `filter` nếu màn hình hỗ trợ lọc. Nhóm sẵn sàng tính cả
dòng cập nhật. Số dòng xem trước phụ thuộc bộ lọc và giới hạn hiển thị.
Nút xác nhận luôn dùng tổng số dòng có thể ghi của cả tệp.

## Kiểm tra bắt buộc

`npm run ui:check` chạy bộ kiểm và các tình huống thử của chính bộ kiểm:

- Quét đệ quy toàn bộ CSS/TS/TSX, gồm feature, shared và foundation.
- Phân tích CSS bằng PostCSS; phân tích JSX bằng AST, kiểm giá trị trong
  biến, nhánh điều kiện, object spread, CSS inline và màu SVG.
- Chặn màu, khoảng cách, chữ, bo góc, chuyển động và kích thước bố cục
  viết trực tiếp, kể cả số React quy đổi thành px trong style JSX.
  Chặn việc dùng màu gốc trong component, xoá focus và ghi đè nhịp bảng
  hoặc màu trạng thái. Các quy tắc màu và kích thước nằm trong
  `tools/ui-token-rules.cjs`.
- Phát hiện token thiếu trong CSS và chuỗi tĩnh TS/TSX. Lần theo chuỗi
  tham chiếu từ giao diện và Electron để nhận diện cả nhóm token không dùng.
- Báo thuộc tính trùng trong cùng quy tắc, vòng lặp token, ghi đè sai phạm vi,
  CSS thiếu import hoặc nạp lặp và bảng thiếu lớp chuẩn hoặc scope.
- Chỉ cho phép `@media` theo ba mốc chung 640/900/1320px; truy vấn không
  theo độ rộng (in, giảm chuyển động, màu cưỡng bức) vẫn được dùng.
- Kiểm tra cả ô bảng có lớp riêng và chiều cao control trong JSX.
  Giá trị tạo hoàn toàn lúc chạy vẫn cần kiểm tra trực tiếp trên giao diện.
- Khóa các kích thước control/bảng/focus/spacing và thang độ đậm. Test
  `tests/style-system.test.ts` kiểm thang rem và tương phản màu nền tảng.

`npm run lint` kiểm định dạng CSS, TypeScript và các tệp kiểm thử TSX.
Biome báo thứ tự độ ưu tiên của selector ở mức thông tin. Bộ kiểm riêng
chặn ghi đè token, dùng sai nhóm token và vi phạm quy tắc `!important`.

Lệnh `npm run ui:check` nằm đầu `npm run check`, vì vậy CI chặn vi phạm mới. Khi cần đổi
chuẩn dùng chung, sửa token, kiểm thử và tài liệu cùng nhau; không thêm
ngoại lệ theo từng màn hình để làm kiểm tra xanh.
