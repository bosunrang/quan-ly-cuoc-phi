# Quy tắc CSS toàn ứng dụng

Hai tệp trong `src/styles/foundation/` quản lý giá trị giao diện.
`tokens.css` chứa màu, kiểu chữ và kích thước thành phần dùng chung.
`layout-tokens.css` chứa các kích thước bố cục của ứng dụng.
Các vai trò chữ, màu tương tác, thanh tiêu đề và dropdown theo app Hợp đồng.
Nền trang và màu bảng theo QC Lab. Thân thẻ dùng nền trắng `--panel`.
Đầu thẻ dùng màu nền của Cài đặt (`#FBFCFD`). Hàng tên cột dùng nền xám xanh (`#EDF2F4`).
Bố cục di động giữ các điều chỉnh dành cho thao tác chạm của app Cước phí.

## Token và cascade

- Hộp thoại ở giữa, ngăn trượt bên phải, tìm kiếm di động và lịch chọn ngày
  dùng chung nền tiêu đề `--panel-head-bg` (`#FBFCFD`) theo QC Lab.
  Tất cả dùng nền thanh thao tác dưới cùng
  màu trắng `--footer-bg` (`#FFFFFF`). Quản lý các nền này tại
  `shared/forms.css`. Giữ nguyên màu khi chuyển thẻ,
  tải dữ liệu hoặc hiển thị bảng trống. Các bảng và biểu mẫu bên trong
  `.dialog-body` vẫn dùng quy tắc riêng bên dưới.
- Đầu thẻ dùng `--panel-head-bg` tham chiếu đến `var(--header-bg)`.
  Hàng tên cột dùng `--table-head-bg` tham chiếu đến `var(--color-gray-100)`,
  kể cả trong hộp thoại và lịch sử cước. Giữ màu bộ lọc và chân bảng độc lập với tiêu đề.
- Dải tên bảng ngay trên hàng tên cột dùng nền `--table-title-bg` (`#FBFCFD`).
  Quy tắc áp dụng tự động cho `header` hoặc `.panel-header` ngay trước
  `.table-scroll`. Dùng `.table-title` để giữ nền này cả khi đang tải hoặc
  chưa có dữ liệu, như “Bảng cước đã thiết lập”. Tiêu đề biểu mẫu độc lập
  dùng `.form-title` với `--panel-head-bg` như “Thêm quy cách” và Cài đặt.
  Dải tên bảng dùng đường kẻ `--table-row-divider`. Tiêu đề biểu mẫu dùng `--line`.
  Chữ tên cột dùng `--table-head-text` (`#536A76`), viền dưới dùng
  `--table-head-border` (`#D9E4E8`). Chữ dữ liệu thường dùng `--table-body-text`
  (`#344B55`). Các trạng thái nghiệp vụ giữ màu riêng.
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
  dùng `--border-list-selected-width` cùng độ dày. Trong hộp thoại người dùng,
  quyền đã cấp có ô tích màu `--teal` và chữ `--teal-dark` đậm vừa.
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
| 900px | Máy tính bảng, cửa sổ hẹp | Thanh bên thành nút menu. Bảy danh sách dùng thẻ và có nút chuyển sang bảng đầy đủ. Cho thu gọn bộ lọc chênh lệch |
| 640px | Điện thoại | Biểu mẫu ưu tiên một cột. Bốn chỉ số xếp hai cột, chuyển một cột nếu số quá dài |

Màn hình 1366 trở lên dùng bố cục đầy đủ. Biến CSS không dùng được trong
`@media`, nên ba mốc nằm trong `tools/check-ui-standards.cjs` và bảng này.
Khi thêm quy tắc co giãn, chọn mốc nhỏ nhất không bé hơn độ rộng cần đổi bố
cục. Chỉ thêm mốc mới khi cả app cần, và sửa bộ kiểm cùng bảng này.

Truy vấn `@container` đo kích thước của thành phần. Điều kiện truy vấn
không nhận `var()`. Bộ kiểm giới hạn tên và mốc theo từng tệp trong
`CONTAINER_WIDTHS` và `CONTAINER_HEIGHTS`. Quy tắc bên trong vẫn dùng token.
Ở bố cục hai cột, khi vùng tính xăng `fuel-workspace` cao tối đa 600px,
phần thiết lập cuộn cùng lộ trình để giữ kết quả và nút lưu trong tầm nhìn.
Khi vùng `user-page` trên điện thoại hoặc máy tính bảng cao tối đa 600px,
ẩn lời dẫn và thu gọn khoảng cách để giữ danh sách và phân trang cùng khung.

### Độ đậm, độ tương phản và mật độ thông tin

- Tên chính trong bảng dùng `--ink`, nhãn trường dùng `--text-subtle`.
  Gợi ý trong ô nhập dùng `--text-faint`. Dòng phụ của thẻ đang mở dùng
  `--muted` để giữ tương phản trên nền đã chọn.
- Nút có chữ bị vô hiệu hóa dùng `--muted` trên `--surface-muted`, viền
  `--line`, độ đục 100%. Nút chỉ có biểu tượng dùng `--control-disabled-opacity`.
- Ô nhập liệu trên điện thoại dùng `--type-input-touch` (16px). Ô chọn CRM,
  nhập km và thao tác bỏ qua điểm có chiều cao chạm tối thiểu 44px.
- Tiền từng chặng và tổng trong chi tiết dùng trực tiếp `--weight-bold` (700).
  Nhãn ngày dùng `--type-caption` (12px). Khi có hơn 14 ngày, chỉ hiện nhãn
  xen kẽ, giữ đủ các cột, ngày và tổng tiền trong mô tả từng cột.
- MISA trên máy tính mặc định hiển thị tối đa hai dòng ở các ô nội dung dài.
  Nút **Xem đủ nội dung** mở toàn bộ dòng. Ở độ rộng đến 900px, cả thẻ
  và bảng đầy đủ đều cho đọc hết nội dung.

Cửa sổ kết nối máy trạm chạy trước khi máy chủ sẵn sàng. Electron nạp
`tokens.css` cùng `electron/setup.css` từ gói cài đặt. Màn hình này chỉ có
thể tham chiếu các biến trong hai tệp đó.

## Mở lại trang và xem trên điện thoại

- Danh sách mặc định được phép hiển thị bản lưu trong RAM thuộc phiên hiện tại khi mở lại, đồng thời tải bản mới. Xóa bộ nhớ khi đổi phiên, bị từ chối quyền hoặc ghi dữ liệu. Không lưu biểu mẫu đang nhập, mật khẩu, khóa dịch vụ hoặc file nhập.
- Dùng `useQuery` với khóa riêng cho từng nguồn dữ liệu. Dùng `current` để hiển thị kết quả đúng bộ lọc và `data` cho danh mục của bộ lọc. Khi lỗi, dừng trạng thái tải và hiển thị nút Thử lại. Chặn các thao tác phụ thuộc quyền hoặc số liệu chưa được xác nhận.
- Các thanh lọc danh sách dùng quy tắc chung tại `shared/data-pages.css`. Đệm trên 10 px, ngang và dưới 12 px, khoảng cách 10 px. Nhãn cách ô nhập 6 px.
- Từ 640 px trở xuống, dùng `ResponsiveTable` cho bảng rộng. Mặc định hiện thẻ có thể mở từng dòng và cho chọn Bảng đầy đủ. Giữ nguyên thao tác, bộ lọc và phân trang của bảng. Tách nút chính khỏi dòng tiêu đề khi thiếu chỗ. Nút thao tác chính và nút từng dòng có vùng bấm tối thiểu 44 px.
- Cụm bốn thẻ thống kê chuyển số xuống hàng riêng khi bề rộng cụm không quá 1680 px. Với bốn cột và cụm không quá 1280 px, để số chiếm trọn chiều ngang của thẻ. Kiểm tra số tiền 10 chữ số và dấu âm tại các mốc chuyển bố cục.

## Thành phần dùng chung

| Thành phần | Quy tắc |
| --- | --- |
| Chữ | Gốc 100%, cỡ bằng rem; nội dung/ô nhập/nút 14, bảng/nhãn 13.5, ghi chú 13, tiêu đề khối 16, hộp thoại 18, trang 24, KPI 30px ở gốc 16px |
| Thanh đầu trang | Cao 82px, đệm trái 28px và phải 24px. Tiêu đề 24px/700, dòng 1.25 và màu `--ink`. Mô tả 13.5px màu `--muted`, cách 3px. Nội dung có đệm 24px 24px 16px |
| Điều hướng | Nhãn nhóm 11px, mục 14.5px. Nền navy `--sidebar` với họa tiết `naviva-sidebar-pattern.png` căn 48% theo chiều ngang như QC Lab. Khi rê chuột phủ trắng 6%, mục đang mở phủ trắng 12% |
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

### Màu bảng, trạng thái và biểu đồ

| Vai trò | Quy tắc chung |
| --- | --- |
| Dòng dữ liệu | Nền trắng, phân cách bằng `--table-row-divider` (`#DCE5E9`). Khi rê chuột, dùng nền `--table-row-hover` (`#EFF8F7`), không thêm vạch trái. Khi điều hướng bằng bàn phím, dùng thêm `--table-row-indicator` cho dòng có `:focus-visible`. Không làm thay đổi chiều rộng cột. |
| Đã chọn hoặc mở | Ưu tiên `--table-row-selected` (`#E2F1F0`) so với nền khi rê chuột. Giữ thêm dấu chọn, vạch cạnh hoặc mũi tên mở. |
| Đã hủy | Giữ nền `--surface-subtle`. Nhãn và lý do hủy dùng `--status-danger-text`. Không áp dụng opacity lên cả bản ghi vì người dùng vẫn cần đọc ngày, quãng đường và số tiền. |
| Cước chênh lệch | Dùng `varianceTone` cho cước thực tế trừ cước thiết lập. Dương là `danger` (đỏ), âm là `success` (xanh ngọc), bằng 0 là `neutral` (xám). Dùng `formatVariance` cho số có dấu trong bảng, thẻ điện thoại, chênh lệch ròng và biểu đồ. Hai nhóm tổng cao hơn và thấp hơn giữ nhãn hướng và số tiền tuyệt đối. |
| Nhập Excel | `ImportRowBadge` và `ImportRowReason` cùng tra trạng thái. Sẵn sàng dùng `success`, cập nhật dùng `info`, trùng dùng `warning`, bỏ qua dùng `neutral`. Dành `danger` cho lỗi chặn thao tác. |
| Biểu đồ | Cước vận chuyển dùng `--chart-transport`, phí cổng dùng `--chart-gate`, chi phí khác dùng `--chart-other`. Tiền xăng dùng `--chart-fuel-pattern` trên cột, vòng và chú giải. Luôn kèm nhãn và số tiền, không dựa riêng vào màu. |

Màu chữ, nền và viền của các phần tử có `data-tone` lấy từ bộ `--status-*`
qua `--tone-text`, `--tone-bg` và `--tone-border`. Dùng `.tone-text` trên
phần tử mang vai trò hoặc con trực tiếp. Khi thêm bảng mới, kiểm tra cả bản
điện thoại và cột dính. Tỷ lệ chữ thường trên nền thực tế tối thiểu 4,5:1,
chữ lớn và biểu tượng cần thiết tối thiểu 3:1. Khi sửa màu, chạy `npm run check`
và kiểm tra trực tiếp các trạng thái thường, rê chuột, bàn phím và đã chọn.

### Viền trái ô thống kê

`shared/stat-cards.css` quản lý viền cho `.stat-overview > article` và các
ô `article` hoặc `button` trong `.import-summary`. Dùng viền trái liền 3px
bo theo góc thẻ, ba cạnh còn lại 1px. Không vẽ thêm dải màu bằng `::before`.

Dùng `StatCard` với `tone` theo nội dung. Viền và biểu tượng cùng vai trò,
`highlight` áp dụng thêm cho số chênh lệch. Không lấy màu theo thứ tự thẻ.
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

## Quy tắc dùng biểu tượng

Dùng 5 cỡ trong `src/styles/foundation/tokens.css`. Biểu tượng Lucide mặc định
dùng 16px. Khi cần cỡ khác, truyền `data-icon` cho biểu tượng, chẳng hạn
`<Truck data-icon="xl" />`. Không truyền `size`, `width`, `height` hay đặt
kích thước bằng `style`. Nút, nhãn trạng thái và khối giới thiệu giữ cỡ theo
vai trò của khung chứa. Thay đổi cỡ biểu tượng không thu nhỏ vùng bấm.

| Thuộc tính | Token | Cỡ | Vị trí |
| --- | --- | --- | --- |
| `xs` | `--icon-size-xs` | 10px | Ký hiệu phụ |
| `sm` | `--icon-size-sm` | 14px | Nhãn, dấu chọn |
| Mặc định | `--icon-size-md` | 16px | Nút, thao tác dòng |
| `lg` | `--icon-size-lg` | 20px | Thanh điều hướng, thẻ số liệu |
| `xl` | `--icon-size-xl` | 24px | Giới thiệu trang, trạng thái trống |

## Kiểm tra vai trò và hiển thị

- Đăng ký các thuộc tính theo tên token trong `tools/ui-roles.cjs`. Ví dụ,
  `.button` phải dùng `--type-button`, kể cả khi `--type-body` có cùng giá trị.
  Hai cột tiền tại Nhập chi phí dùng `--table-cell-padding-x-money` cho cả tên
  cột và số tiền. Các tên cột thông thường dùng `--table-cell-padding-x`.
- `tools/ui-classes.cjs` đối chiếu tên class JSX xác định được với selector có
  khai báo thực. Tên trong chú thích hoặc selector rỗng không được tính. Với
  tên ghép từ dữ liệu lúc chạy, kiểm tra các biến thể trong ca hiển thị.
- `npm run ui:render` tạo bản thử riêng bằng Vite, chạy Electron ẩn trên
  địa chỉ loopback và cơ sở dữ liệu SQLite trong bộ nhớ. Dữ liệu mẫu nằm
  trong `tests/ui/fixtures.cjs`. Năm bảng xem trước nhập Excel dùng component
  thật với dữ liệu mô phỏng. Không cần chạy máy chủ hoặc đăng nhập thủ công.
- `tests/ui/screen.cjs` đối chiếu danh sách thẻ với `shared/page-labels.json`.
  Khi thêm thẻ, phải bổ sung điểm nhận diện khi tải xong và các trạng thái
  đặc thù. Bộ kiểm hiện có 26 lượt mở thẻ ở 1366×768 và 390×844, 10 lần rê
  chuột, 6 lần đưa tiêu điểm vào dòng, 14 lần mở hộp thoại hoặc ngăn trượt
  và 9 trường hợp xem trước tệp nhập. Có thêm 14 lượt kiểm tra dạng thẻ và
  bảng ở 768×1024, cùng các trạng thái mở rộng MISA, thu gọn bộ lọc, thêm
  nhân viên kinh doanh và danh sách tài khoản ở 320×640.
- `tests/ui/scan.cjs` đo CSS sau khi trình duyệt xử lý độ ưu tiên và kế thừa,
  kiểm tra token vai trò, bảng, trạng thái, cỡ icon và tràn ngang toàn trang.
  Phép đo tương phản tính nền và độ đục của các lớp cha, bỏ qua điều khiển bị
  vô hiệu hóa và nền ảnh phức tạp. Riêng thanh điều hướng dùng điểm sáng
  nhất trong mẫu 64×48 của ảnh ghép trên nền navy để kiểm tra chữ và biểu tượng.
  Với SVG, phép đo dùng màu CSS của biểu tượng.
  Kiểm thử màu trong `tests/style-system.test.ts` bổ sung các cặp màu nút khi
  rê, nhấn, lấy nét và màu biểu đồ. Các phép đo này không bao quát mọi tổ hợp
  dữ liệu hoặc thay thế đánh giá khả năng tiếp cận bằng mắt.

## Kiểm tra trước commit và trên CI

Trong mỗi bản sao mới, chạy `npm run hooks:install` một lần để đặt
`core.hooksPath` của kho này thành `.githooks`. Nếu đã có hook riêng, tích hợp
`npm run ui:precommit` vào hook hiện có. Hook kiểm tra bản đã stage của mã
giao diện, chạy kiểm tra tĩnh trên thư mục làm việc và kiểm thử hệ màu.
Thông báo lỗi nêu rõ tệp, dòng hoặc vai trò cần sửa. Hook không tự sửa hay
stage tệp. Nếu chỉ stage một phần thay đổi, cần đưa đủ các token và CSS
liên quan vào cùng commit.

`npm run check` chạy cả kiểm thử hiển thị. GitHub Actions dùng lệnh này khi
push, mở pull request và trước khi đóng gói phát hành. Việc bắt buộc một
kiểm tra phải đạt trước khi hợp nhất do cấu hình bảo vệ nhánh của kho từ xa
quyết định.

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
