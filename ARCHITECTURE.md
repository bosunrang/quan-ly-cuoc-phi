# Kiến trúc

Cùng ngôn ngữ với Marketing App: React + TypeScript + Vite trong vỏ Electron,
tổ chức theo module nghiệp vụ. Component giao diện không tự đọc/ghi dữ liệu.

## Tổng thể

```text
Máy chính (Admin)                        Máy nhân viên
┌─────────────────────────────┐
│ Ứng dụng Electron           │          ┌─────────────┐
│  ├─ server nội bộ ─ SQLite  │◄── LAN ──┤ Trình duyệt │
│  └─ giao diện React ─┐      │          └─────────────┘
└──────────────────────┼──────┘
                       └─ HTTP tới 127.0.0.1
```

Giao diện trong Electron gọi server qua HTTP y hệt máy trạm, nên **chỉ có một
đường dữ liệu duy nhất** cho mọi máy: không có nhánh riêng cho máy chính, không
thể lệch logic phân quyền giữa hai nơi. `preload.cjs` không có hàm nào chạm cơ
sở dữ liệu. Đóng cửa sổ chỉ ẩn xuống khay hệ thống vì server phải chạy tiếp.

## Cấu trúc chuẩn

```text
src/
  app/                  Điều phối ứng dụng, cấu hình trang và điều hướng
    layout/             Header và Sidebar
  domain/               Model và quy tắc nghiệp vụ, không phụ thuộc React
    entries/            Model phiếu cước, kiểm tra hợp lệ, đối chiếu giá và repository
    fuel/               Tính chi phí, tra quãng đường, tìm địa điểm và repository
    sales-fuel/         Ghép chặng CRM, tính km và tiền xăng kinh doanh
    crm/                Đọc các cột check-in, check-out và kiểm tra dữ liệu
    users/              Tài khoản và thẻ được cấp
    auth/               Đăng nhập, phiên
    misa/               Dữ liệu bán hàng MISA và quy ước nhập Excel
    settings/           Nhận diện và cấu hình dùng chung
  features/             Module màn hình độc lập
    auth/               Màn hình đăng nhập và CSS riêng của nó
    entries/            Trang nhập cước
      components/       Bảng và thẻ phiếu, hộp thoại nhập, đơn MISA, nhà xe và phí
    carriers/           Chọn nhà xe, gán khách hàng, quản lý bảng cước và nhập Excel
    fuel/               Lập tuyến, định mức, lịch sử và chi tiết lần tính xăng
    sales-fuel/         Lộ trình theo ngày, xử lý điểm thiếu địa chỉ và tra km
    reports/            Báo cáo gửi hàng, chênh lệch nhà xe và xăng kinh doanh
    users/              Trang người dùng
      components/       Hộp thoại tài khoản và đặt lại mật khẩu
    misa/               Chọn file, kiểm tra trùng và xem trước dữ liệu MISA
    crm/                Xem trước, nhập và lọc các lượt check-in
    settings/           Thông tin đơn vị, logo, sao lưu, khôi phục và xóa theo nhóm
  shared/
    api/                HTTP client duy nhất
    lib/                Định dạng, truy vấn, bộ nhớ trang và vòng đời worker Excel
    ui/                 Dialog, Panel, Field, StatusPill, Alert
  styles/
    index.css           Điểm nhập CSS duy nhất, quy định thứ tự cascade
    foundation/         Token, font, reset và typography
    layout/             App shell và responsive
    shared/             Style component dùng chung
server/                 HTTP + SQLite + phân quyền (chạy độc lập được)
  routes/               Đăng ký API, kiểm tra quyền và điều phối giao dịch
  carriers/             Kiểm tra dữ liệu nhà xe, xử lý Excel và bảng cước
  entries/              Truy vấn phiếu, kiểm tra dữ liệu, bảng cước và đơn MISA
  fuel/                 Tính xăng, quản lý lịch sử, quãng đường và giá nhiên liệu
  reports/              Dữ liệu báo cáo, chênh lệch, bảng Excel và bản in
  settings/             Kiểm tra nhận diện, cấu trúc bản sao lưu và khôi phục dữ liệu
electron/               Vỏ desktop: cửa sổ, khay hệ thống, khởi động server
```

## Quy tắc bắt buộc

1. `styles/foundation/tokens.css` chứa giá trị nền, vai trò và kích thước
   component. `styles/foundation/layout-tokens.css` chứa token `--layout-*`
   cho kích thước bố cục cố định của ứng dụng. CSS nghiệp vụ lấy màu qua
   token vai trò. Khai báo chữ dùng token
   cỡ `rem` với gốc 100%; các vai trò chung nằm trong `foundation/typography.css`.
   Bảng chuẩn dùng `.data-table`: đầu bảng/hàng 40/44 px, bảng gọn 30/36 px,
   hàng có ô nhập 52 px. Hàng được giãn theo nội dung; tiền và số dùng
   `.table-number`. Áp dụng cho toàn app, gồm đăng nhập, dashboard, danh mục,
   báo cáo, cài đặt và mọi hộp thoại xem trước Excel.
   Vòng bàn phím dùng chung 2 px; control ghép đặt `data-focus-frame` lên
   khung. Vùng bảng và thân hộp thoại dùng thanh cuộn chung trong
   `foundation/scrollbars.css`; để tiêu đề và chân hộp thoại ngoài vùng cuộn.
   Khoảng cách, bo góc, độ đậm, dãn dòng và thời gian chuyển động dùng thang
   token chung; không tự viết giá trị mới hoặc dùng `!important` trong feature.
   `npm run ui:check` kiểm toàn bộ CSS/TS/TSX, token thiếu/vòng lặp và đồ thị
   import CSS; lệnh này nằm trong `npm run check` và CI. Chi tiết tại
   [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md).
2. Model, repository và quy tắc nghiệp vụ nằm trong `domain`; UI và state màn
   hình nằm trong `features`.
3. Feature và page **không gọi `fetch` trực tiếp** — chỉ qua repository của
   `domain`, và repository chỉ dùng `shared/api/client`.
4. **Mặc định cấm** ở máy chủ: đường dẫn không nằm trong `PUBLIC_ROUTES` bắt buộc
   có phiên hợp lệ. Quên khai quyền sẽ thành "cấm", không thành "mở toang".
5. **Người tạo lấy từ phiên đăng nhập**, không bao giờ lấy từ dữ liệu gửi lên.
6. **Bộ lọc chủ sở hữu ghép ở máy chủ.** Nhân viên gửi thêm `?createdBy=` cũng vô ích.
7. **Ẩn menu không phải là phân quyền.** Thanh điều hướng chỉ là kết quả hiển thị
   của quyền đã kiểm ở máy chủ.
8. Thẻ `adminOnly` không cấp cho nhân viên được, kể cả khi Admin bấm nhầm.
9. Thao tác đổi dữ liệu chạy trong giao dịch và ghi nhật ký trong cùng giao dịch.
10. CSS riêng của feature đặt cạnh feature đó; CSS nền chỉ import qua `styles/index.css`.
11. Trạng thái dạng nhãn dùng `shared/ui/StatusPill` với đúng năm ngữ nghĩa:
    `success`, `warning`, `info`, `neutral`, `danger`.
12. Schema đổi bằng bước migration mới trong `server/db.cjs`; không sửa bước đã chạy.

## Hướng phụ thuộc

```text
app ──> features ──> domain
 │          │           │
 └────────> shared <────┘

domain  -X-> features        (domain phải chạy được không cần React)
feature -X-> feature khác
shared  -X-> features/domain
electron ──> server          (server không biết gì về Electron)
```

`server/` phải chạy được bằng `node server/start.cjs` mà không cần Electron, để
sau này tách ra máy riêng không phải viết lại.

## Đồng bộ danh sách và chỉnh sửa

- Khi đổi phiên, ứng dụng thay bộ nhớ trang trong RAM. Lỗi quyền từ một yêu cầu của phiên trước không xóa dữ liệu của phiên mới.
- MISA và CRM dùng chung `useWorkbookPreview` và `runWorkbookWorker`. Rời thẻ hoặc chọn tệp khác sẽ dừng worker đang đọc và hủy chờ phản hồi xem trước. Thao tác xác nhận nhập chạy riêng.
- Khi tải lại danh mục xăng giao hàng, chỉ kết quả của lần tải gần nhất được cập nhật danh mục. Lọc lịch sử có thể chạy độc lập. Hai màn hình tính xăng chỉ nhận giá đồng bộ nếu vẫn sử dụng bảng giá đã gửi yêu cầu.
- `useQuery` giữ kết quả gần nhất trong `data` để duy trì các lựa chọn của bộ lọc. Báo cáo chênh lệch dùng `current` cho bảng, số tổng hợp và nút xuất Excel. Chỉ khi tải thành công đúng bộ lọc thì `current` mới có dữ liệu.
- `usePageCount` đưa danh sách phiếu cước và lịch sử xăng về trang cuối còn dữ liệu nếu tổng số bản ghi giảm.
- Khi sửa hoặc xóa phiếu cước và lần tính xăng, gửi `updatedAt` của bản đã mở trong thân yêu cầu PATCH hoặc tham số truy vấn DELETE. Máy chủ kiểm tra quyền và phiên bản trong cùng giao dịch ghi. Khi gặp lỗi 409 với mã `ENTRY_CHANGED` hoặc `FUEL_RECORD_CHANGED`, giao diện tải lại danh sách và giữ nội dung người dùng đang sửa.

- Xăng kinh doanh dùng khóa `salesRouteKey` theo phương tiện, hai địa chỉ có thứ tự và mã địa điểm. `sales_route_distances` chỉ nhận km từ VietMap. Tự điền đọc theo nhóm, không gọi dịch vụ bản đồ. Mỗi lần đọc cho nhân viên, máy chủ kiểm tra lượt CRM và cấp lại xác nhận km theo tài khoản. Khi lưu một phần, mỗi ngày đủ dữ liệu đi kèm xác nhận của chính các chặng trong ngày đó. Mỗi cặp mã CRM và ngày chỉ được lưu một lần.

## Đối chiếu chi phí và xuất báo cáo

- Báo cáo xăng kinh doanh chỉ dành cho quản trị viên. `server/reports/sales-fuel.cjs` đọc lộ trình đã lưu theo mã CRM, dùng cùng `savedRoutePoints` trong `shared/sales-address.mjs` với Lịch sử. Phân trang theo lộ trình, cộng km và tiền xăng theo ngày trên cả kỳ. Excel và bản in dùng chung `sales-fuel-sheet.cjs`.

- Chỉ tính kỳ xăng còn hiệu lực vào ngày kết thúc kỳ. Dùng tổng tiền đã lưu trừ chi phí khác để tách tiền xăng. Tổng quan, Excel và bản in dùng chung quy tắc trong `server/reports/costs.cjs`.
- Chênh lệch ròng là cước thực tế trừ đơn giá chuẩn đã chốt nhân số lượng. Phiếu chưa có giá chuẩn không tham gia chỉ số này.
- Danh sách phiếu dùng `shippingTotal` cho cước và phí cổng, cùng phạm vi với hai khoản tương ứng trên báo cáo. API giữ `total` và `totalFee` bao gồm cả phí vé và phát sinh cũ để tương thích.
- Từ phiên bản CSDL 48, SQLite tạo chỉ mục FTS5 trigram trên ba trường riêng của phiếu. Tên khách, nhà xe và người nhận được chuẩn hóa khi ghi. Từ khóa dưới ba ký tự tra trên nội dung đã chuẩn hóa. Các trigger cập nhật cả khi khôi phục dữ liệu.
- Máy chủ lọc dữ liệu theo quyền trước khi chuyển sang luồng tạo Excel và bản in. Mỗi máy chủ xử lý từng lượt xuất trong một worker riêng, tự đóng sau 30 giây không sử dụng.

## Hai lớp phân quyền

| Lớp | Câu hỏi | Nơi quyết định |
|---|---|---|
| Thẻ | Được mở màn hình nào? | `user_pages` + `c.requirePage(key)` |
| Dòng dữ liệu | Thấy phiếu của ai? | `entries.created_by` + `canSeeEveryone()` |

## Thêm một màn hình mới

1. Thêm một dòng vào `PAGES` trong `server/permissions.cjs`.
2. Tạo `server/routes/<tên>.cjs`; mọi handler mở đầu bằng `c.requirePage('<key>')`.
   Đăng ký route trong `server/index.cjs`.
3. Nếu có bảng mới: thêm bước migration mới vào `server/db.cjs`, tăng `SCHEMA_VERSION`.
4. Thêm `PageId` vào `src/types.ts`, mục vào `src/app/navigation.ts` và
   `src/app/pageConfig.ts`.
5. Tạo `src/domain/<tên>/` (model + repository) và `src/features/<tên>/`.
6. Viết test cho ranh giới quyền của màn hình đó.

Ô tick trong màn hình Người dùng tự sinh từ `PAGES`, không phải sửa tay.

## An toàn

- Mật khẩu băm scrypt với salt riêng; token phiên chỉ lưu bản băm SHA-256.
- Sai mật khẩu 8 lần (cùng tài khoản, cùng máy) hoặc 30 lần (một máy, bất kỳ
  tài khoản) thì khóa 15 phút. Thông báo lỗi và thời gian phản hồi giống nhau
  cho mọi trường hợp sai, để không lộ tài khoản nào có thật.
- Tài khoản do Admin tạo hoặc đặt lại mật khẩu phải tự đặt mật khẩu riêng ở
  lần đăng nhập tới.
- Đổi mật khẩu hoặc bị khóa tài khoản thì mọi phiên đang mở bị cắt.
- Token giữ trong `sessionStorage`, không phải `localStorage`: đóng tab là mất.
- Tự đăng nhập phát triển chỉ nhận yêu cầu loopback trên máy chính; bản Electron
  và `npm run server:secure` không mở đường dẫn này.
- Electron bật `contextIsolation`, `sandbox`, chặn điều hướng ra ngoài.
- Server dùng trong mạng LAN. Mật khẩu truyền dạng HTTP thường, **không chuyển
  cổng (port forwarding) thẳng ra Internet**.
- Truy cập từ xa chỉ qua **Cloudflare Tunnel** chạy trên máy chính (HTTPS ở
  phía Cloudflare). Mọi yêu cầu qua tunnel đến từ 127.0.0.1, nên
  `server/client-address.cjs` lấy IP thật từ `CF-Connecting-IP` (chỉ tin khi
  yêu cầu đến từ chính máy này) và coi yêu cầu có header proxy là *không phải
  máy chính*: khôi phục Admin và tự đăng nhập phát triển không dùng được qua
  tunnel. Nên bật thêm Cloudflare Access để chặn người lạ trước khi tới app.

## Giới hạn đã biết

- Phiếu không có bước duyệt và không khóa sau khi nhập, theo yêu cầu. Máy chủ
  vẫn ghi thao tác vào `audit_log` nội bộ. Ứng dụng không có trang hoặc API
  xem và dọn nhật ký.
- Tổng quan và báo cáo chênh lệch cùng đối chiếu cước thực tế với đơn giá chuẩn
  đã lưu trên phiếu nhân với số lượng. Phiếu chưa có giá chuẩn được bỏ qua.
  Việc thay đổi bảng cước sau đó không làm đổi số liệu đã chốt.
- Mỗi màn hình nhập Excel nhận diện các cột theo mẫu riêng, gồm sổ chi tiết
  bán hàng MISA, báo cáo check-in CRM, danh sách khách hàng và bảng cước nhà xe.
  Chưa có giao diện tự ánh xạ các cột tùy biến.
