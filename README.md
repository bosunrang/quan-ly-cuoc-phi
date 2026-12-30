# Quản lý cước phí

Ứng dụng quản lý cước phí giao hàng dùng chung cho nhiều máy trong mạng nội bộ.
Admin cài ứng dụng trên máy chính; nhân viên vào bằng trình duyệt trên máy của họ.

Stack giống Marketing App: **React 19 + TypeScript + Vite + Electron**, dữ liệu
lưu bằng SQLite tích hợp sẵn trong Node (`node:sqlite`).

## Đang có gì

Ứng dụng đã có kiểm thử cho: đăng nhập, phiên làm việc, phân quyền theo thẻ,
giới hạn dữ liệu theo người tạo, nhập cước, tính giá xăng, danh mục khách
hàng/nhà xe/bảng cước, báo cáo cước nhân viên và báo cáo chênh lệch cước nhà
xe. File MISA luôn được kiểm tra và xem trước; chỉ các dòng hợp lệ, chưa trùng
mới được ghi vào SQLite.

## Chạy môi trường phát triển

```bash
npm install
```

Mở hai terminal:

```bash
npm run server:dev
```

Lệnh phát triển này chỉ lắng nghe trên máy cục bộ và tự đăng nhập bằng tài khoản
Admin để làm giao diện nhanh. Muốn kiểm tra đầy đủ màn đăng nhập và phân quyền,
chạy server mặc định ở chế độ bảo mật:

```bash
npm run server
```

```bash
npm run dev
```

Giao diện chạy ở `http://localhost:5173` và tự chuyển tiếp `/api` sang server ở
cổng 3100. Lần chạy đầu tiên, đăng nhập bằng `admin` / `admin`; ứng dụng sẽ bắt
buộc đặt mật khẩu mới trước khi cho phép thao tác dữ liệu.

Nếu bản desktop ở cổng 3100 chưa hỗ trợ lịch sử cước, máy chính có thể đặt
`LOCAL_CARRIER_DB` trong tệp `.env` thành đường dẫn tuyệt đối tới đúng tệp SQLite
mà bản desktop đang dùng. Khi đó Vite chỉ nghe trên `127.0.0.1` và dùng toàn bộ
API của dự án với quyền của phiên đăng nhập hiện tại. Máy chủ web có thể thêm
các bảng CRM, hồ sơ nhân viên, xăng kinh doanh, km VietMap và liên kết tài khoản vào dữ liệu desktop phiên bản 48–52 mà vẫn giữ phiên bản gốc.
Để sao lưu cả lịch sử này, dùng mục sao lưu của web hoặc bản sao SQLite.
Xóa biến này khi đổi công ty hoặc sau khi cập nhật bản desktop.

Khi lập phiếu, số lượng mặc định là 1. **Thành tiền cước = đơn giá vận chuyển ×
số lượng**; phí vào cổng và phí khác được cộng một lần theo phiếu. Chênh lệch
đối chiếu thành tiền thực tế với **đơn giá chuẩn đã chốt × số lượng**. Ví dụ,
50.000 đồng × 5 thùng = 250.000 đồng, không phát sinh chênh lệch nếu đơn giá
chuẩn cũng là 50.000 đồng. Lưu bảng cước từ phiếu chỉ lưu đơn giá.
Khi cước thực tế cao hơn hoặc thấp hơn cước chuẩn theo số lượng, phiếu cần có
lý do chênh lệch, trừ khi lưu đơn giá mới vào bảng cước nhà xe. Cước bằng giá
chuẩn không cần lý do. Báo cáo chênh lệch trên màn hình hiển thị ngày mới nhất
ở trên. File Excel sắp ngày tăng dần và đánh số thứ tự theo ngày. Các phiếu
cùng ngày được nhóm theo nhân viên, sau đó theo nhà xe. Mỗi phiếu giữ một
dòng riêng cho khách hàng, quy cách, tiền cước và ghi chú.

Trong **Nhà xe → Bảng cước đơn vị**, thẻ **Lịch sử thay đổi cước** chỉ hiển thị
thay đổi của nhà xe và khách hàng đang chọn. Mỗi dòng cho biết tổng chuẩn,
mức chênh lệch khi sửa, người thực hiện và thời điểm. Mở dòng để xem nguồn
cập nhật và các trường đã thay đổi. Khi thêm hoặc xóa, dòng chi tiết hiển thị
các khoản cước của quy cách đó. Lịch sử
chỉ đọc, gồm thao tác trực tiếp, lưu giá từ phiếu gửi hàng và nhập mới từ Excel.
Những lần nhập Excel cũ chỉ có số lượng tổng hợp nên không có chi tiết từng dòng.
Khi khôi phục dữ liệu, lịch sử hiển thị từ lần khôi phục gần nhất để tránh ghép
nhầm mã nhà xe hoặc khách hàng giữa hai bộ dữ liệu.

Hai nút **Gửi nhà xe** và **Giao trực tiếp** mở biểu mẫu tương ứng. Giao trực
tiếp không cần nhà xe hoặc bảng giá: nhập đơn vị nhận hàng và sản phẩm;
quy cách cố định là **Tất cả**, phí trên phiếu tự về 0, Bill để trống. Báo cáo
ghép hàng giao trực tiếp với điểm đến là đơn vị nhận hàng, vẫn giữ km và tiền xăng. Chọn địa điểm
trong danh mục khi nhập lộ trình để lưu mã liên kết; lộ trình cũ đối chiếu theo
tên. Phiếu cũ có thể đổi **Hình thức giao** trong form sửa phiếu.

Nhóm đơn MISA đã chọn và lưu trên phiếu được đánh dấu **Đã được dùng** kèm ngày
gửi và không thể chọn lại cho phiếu khác, kể cả khác ngày, nhân viên hoặc hình
thức giao. Danh sách đang gom theo khách hàng và ngày chứng từ. Sửa phiếu vẫn
giữ được đơn hiện tại; đổi đơn hoặc xóa phiếu sẽ mở lại đơn cũ nếu không còn
phiếu nào sử dụng. Phiếu nhập sản phẩm thủ công không có liên kết MISA thì
không tự suy đoán đơn đã dùng.

Báo cáo Excel và PDF có cột **Phương tiện**, lấy từ từng lượt tính xăng đã lưu.
Các lượt liền kề trong cùng ngày có phương tiện hoặc giá xăng giống nhau được
gộp ô tương ứng; tiền xăng cộng và gộp thành một ô cho cả ngày. Giá xăng **0**
hợp lệ cho xe công ty; lượt đó đóng góp 0 vào tổng tiền xăng. Chi phí khác vẫn
tách riêng. Phiếu chưa khớp lộ trình để dấu **-** ở phương tiện và giá xăng,
không tự suy đoán phương tiện.

Tìm điểm đi/đến hiển thị tối đa **20 kết quả phù hợp nhất**, ưu tiên tên khớp
chính xác, đầu tên và phần tên có chứa từ khóa trước kết quả theo địa chỉ.
Hỗ trợ gõ tiếng Việt không dấu và tìm theo điểm giao của nhà xe.

Nhân viên được sửa định mức lít/km bằng nút bút chì ở **Xe máy** hoặc **Ô tô**
và chọn giá xăng cho từng lượt. **Tự động** là mặc định, dùng giá E10 vùng 1
có hiệu lực vào **Đến ngày**. Chọn **Xe công ty: 0** để chỉ tính các chi phí
khác. Khi sửa một lượt cũ, ứng dụng giữ giá đã lưu cho đến khi đổi lựa chọn
giá hoặc đổi ngày kết thúc. Thay đổi của nhân viên không ghi đè cấu hình chung.

Muốn chạy như bản thật (một cổng duy nhất):

```bash
npm run build
npm run server
```

Rồi mở `http://localhost:3100`.

## Xăng kinh doanh

### Nhân viên tự tính xăng

Trong **Nhân viên → Thêm nhân viên**, chọn **Giao hàng** hoặc **Kinh doanh**.
Hồ sơ kinh doanh cần mã CRM. Chọn mã đã có để điền họ tên còn trống hoặc
nhập mã mới trước khi có check-in. Nếu chọn tài khoản liên kết, hồ sơ và
thẻ tính xăng kinh doanh của tài khoản phải dùng cùng một mã CRM. Danh sách
lập tuyến và bộ lọc lịch sử của mỗi thẻ chỉ hiện nhân viên đang hoạt động
thuộc đúng bộ phận. Hồ sơ cũ chưa có bộ phận được tính là giao hàng.
Quản trị viên vẫn xem được các lần tính xăng đã lưu trước khi đổi bộ phận.

Sau khi nhập dữ liệu CRM, quản trị viên vào **Người dùng → Thêm người dùng**
hoặc **Sửa người dùng**, chọn thẻ **Tính xăng kinh doanh**, chọn đúng tên và mã
CRM rồi lưu. Nếu tài khoản đã liên kết với hồ sơ kinh doanh, app chọn sẵn mã
CRM từ hồ sơ. Mỗi mã chỉ liên kết với một tài khoản. Quyền **Tính xăng kinh doanh**
đi kèm **Báo cáo → Xăng kinh doanh**, kể cả với tài khoản đã cấp trước đây.
Bỏ cấp thẻ sẽ gỡ cả hai quyền và giữ nguyên hồ sơ, lịch sử. Nhân viên đang đăng
nhập cần tải lại trang để thấy thẻ mới.
Các quyền khác từng cấp cho tài khoản này không có hiệu lực khi thuộc bộ phận kinh doanh.

1. Mở **Tính xăng kinh doanh**. App ưu tiên ngày gần nhất chưa lưu có ít nhất
   hai lượt check-in. Có thể đổi khoảng ngày, loại xe và vùng giá.
2. Nếu địa chỉ check-in không xác định, app lấy địa chỉ check-out của cùng lượt.
   Chỉ những điểm vẫn chưa xác định được vị trí mới cho sửa địa chỉ hoặc
   **Bỏ qua**. Giữ ít nhất hai điểm mỗi ngày. Các thay đổi chỉ áp dụng cho
   tuyến tính xăng, dữ liệu CRM gốc vẫn được giữ nguyên.
3. App tự điền km đã ghi nhớ cho chặng trùng. Bấm **Cập nhật km** để tra
   các chặng còn thiếu bằng VietMap. Trước khi tra, ngày chưa tính xong hiện
   **Chờ tính**. Sau khi tra, nếu có lỗi, bấm dòng ghi ngày, số chặng và
   điểm đi → điểm đến trong cảnh báo để chuyển đến đúng chặng cần xử lý. Nhân viên
   không thể nhập hoặc sửa km. Nếu tra không được một địa chỉ hợp lệ,
   hãy liên hệ quản trị viên.
4. Kiểm tra quãng đường và tiền xăng rồi bấm **Lưu tính xăng**. Nếu chỉ
   22 trong 23 ngày đủ dữ liệu, bấm **Lưu 22 ngày đã tính**. Ngày còn thiếu
   và lý do sẽ hiện trên màn hình. Xử lý rồi lưu tiếp ngày đó. Nhân viên
   chỉ xem lịch sử của mã CRM đã liên kết. Chỉ quản trị viên có thể sửa
   hoặc xóa tuyến đã lưu, cập nhật đơn giá và định mức chung.

### Quản trị viên nhập CRM và quản lý lộ trình

1. Quản trị viên vào **Danh mục → Dữ liệu CRM → Chọn file CRM**. Chọn file
   `.xlsx` có các cột **Người thực hiện** dạng `Họ tên (Mã CRM)`, **Thời gian check in**
   và **Địa chỉ check in** trên trang tính đầu tiên. Kiểm tra rồi xác nhận nhập.
   Các dòng trùng mã, ngày, giờ và địa chỉ check-in chỉ được lưu một lần.
2. Trong **Nhân viên**, chọn bộ phận **Kinh doanh** và điền đúng mã CRM.
   Các mã chỉ có trong báo cáo CRM chưa xuất hiện trong danh sách lập tuyến.
3. Vào **Vận hành → Tính xăng kinh doanh**. Gõ tên có dấu, không dấu hoặc mã CRM
   để tìm nhân viên. Chọn nhân viên, **Từ ngày** và **Đến ngày**.
   Chọn cùng một ngày để tính riêng ngày đó. App nhớ khoảng ngày đã chọn và
   lập tuyến riêng cho từng ngày, từ lần check-in đầu tiên đến lần cuối cùng
   theo thứ tự thời gian. Bảy lượt check-in tạo sáu chặng. Ngày chỉ có một
   lượt được bỏ qua. App chỉ dùng địa chỉ check-out khi check-in chưa xác định
   được vị trí. Quãng đường được tính theo từng chặng, độc lập với số km của CRM.
4. Chọn **Cập nhật km còn thiếu (VietMap)** để tra riêng từng chiều hoặc nhập km
   từng chặng. Chọn **Vùng 1** (mặc định) hoặc **Vùng 2** rồi **Lưu tính xăng**.
   App tự đồng bộ giá E10 RON 95-III của cả hai vùng từ Petrolimex và dùng mốc
   giá có hiệu lực cho từng ngày đi. Nếu thiếu giá của vùng đã chọn, hãy bổ sung
   trong **Cập nhật giá xăng**. Nếu không kết nối được với Petrolimex, app
   hiện cảnh báo và dùng giá đã lưu. Khi lấy giá online, hãy chọn giá của
   vùng cần dùng để điền cả ngày hiệu lực lẫn đơn giá.
   Lịch sử lưu cả vùng và đơn giá đã dùng.
   Mỗi chặng hiển thị điểm đi, điểm đến, số km và tiền xăng. Giờ và địa chỉ
   của hai điểm được lấy theo thứ tự các lượt được giữ lại trong ngày.
   Khi sửa điểm đi hoặc điểm đến, nhập từ 3 ký tự rồi dừng gõ để xem tối đa
   5 gợi ý VietMap. Nhấp vào địa chỉ hoặc dùng phím ↑, ↓ và Enter để chọn.
   Nhấn Esc để đóng gợi ý và tiếp tục nhập tay. Bấm **Cập nhật km còn thiếu (VietMap)**
   để tra đường theo đúng địa điểm đã chọn. Điểm chung giữa hai chặng
   được cập nhật ở cả hai nơi. Địa chỉ sửa chỉ được lưu trong lộ trình tính xăng,
   dữ liệu CRM gốc vẫn giữ nguyên.
   Nếu CRM báo “Không tìm thấy vị trí”, app để trống km của các chặng liên quan.
   Bạn có thể sửa địa chỉ, nhập km thủ công hoặc bỏ qua điểm. Hai địa chỉ thật
   trùng nhau liên tiếp vẫn được tính 0 km. Khi sửa lịch sử, hãy kiểm tra lại các
   chặng chưa xác định vị trí mà bản cũ từng tự điền 0 km.
   Chọn **Bỏ qua** để nối hai điểm còn lại trước và sau lượt check-in đó.
   Ví dụ, bỏ D sẽ thay C → D và D → E bằng C → E. Bấm **Cập nhật km còn thiếu**
   hoặc nhập km cho chặng mới. Giữ ít nhất hai điểm mỗi ngày. Chọn **Khôi phục**
   để đưa điểm trở lại đúng vị trí. Với tuyến đã lưu, vào **Lịch sử → Sửa lộ trình**
   trước khi khôi phục.
5. Mỗi mã CRM được lưu một tuyến mỗi ngày. Trong **Lịch sử**, lọc theo nhân viên
   và khoảng ngày để xem, sửa hoặc xóa các tuyến đã lưu. Khi sửa, app tính lại theo
   định mức hiện tại và giá có hiệu lực vào ngày đi. Khi lưu hoặc hủy chỉnh sửa,
   app trả lại lộ trình đang nhập dở. Nếu số lượt hoặc giờ check-in thay đổi
   trước khi lưu mới, chọn lại nhân viên để tải dữ liệu CRM mới nhất.

Lịch sử này được sao lưu riêng và không cộng vào báo cáo cước giao hàng.

### Ghi nhớ km kinh doanh

App ghi nhớ km ngay khi VietMap trả kết quả, kể cả khi chưa lưu tiền xăng.
Các nhân viên dùng chung cơ sở dữ liệu có thể dùng lại km nếu trùng địa chỉ
đi và đến, chiều đi, phương tiện và mã địa điểm đã chọn. Tiền xăng được tính
theo giá của ngày đi và định mức áp dụng. Km nhập tay và lịch sử cũ chưa rõ
nguồn km không được dùng để tự điền.

Quản trị viên có thể bấm **Tra lại km** tại điểm đến khi đường đi thay đổi.
Kết quả mới chỉ thay km ghi nhớ khi tra thành công. Các lộ trình đã lưu vẫn
giữ nguyên cho đến khi quản trị viên sửa và lưu lại. Km ghi nhớ được sao lưu
cùng dữ liệu và sẽ bị xóa nếu xóa nhóm dữ liệu xăng kinh doanh trong Cài đặt.

Ở cả hai thẻ tính xăng, bộ lọc **Lịch sử** độc lập với ngày lập tuyến.
Để trống cả hai ngày để xem toàn bộ lịch sử của nhân viên đã chọn.
Nếu chỉ chọn một mốc, ứng dụng lọc từ ngày đó trở đi hoặc đến hết ngày đó.
Với phiếu giao hàng kéo dài nhiều ngày, chỉ cần một ngày thuộc khoảng lọc
là phiếu sẽ xuất hiện. **Xóa lọc ngày** vẫn giữ nhân viên đang chọn.

### Báo cáo xăng kinh doanh

Vào **Báo cáo → Xăng kinh doanh** và chọn khoảng ngày. Nhân viên chỉ được xem,
in và xuất Excel cho mã CRM đã liên kết. Quản trị viên có thể chọn một hoặc tất cả nhân viên.
Cột **Km** hiển thị từng chặng. Cột **Tổng km** ngay bên cạnh hiển thị
tổng km của mỗi nhân viên trong ngày, gộp một ô trên bảng, Excel và bản in PDF.
Mỗi lộ trình đã lưu được tính một lần theo mã CRM và ngày đi. Báo cáo giữ đơn
giá và số tiền tại thời điểm lưu. Tổng km cộng các quãng đường đã làm tròn
theo ngày, nên có thể chênh nhẹ với tổng các chặng hiển thị đến hai chữ số thập phân.

**Xuất Excel** và **In / Lưu PDF** lấy toàn bộ kỳ đã lọc, kể cả các trang sau.
Khi quản trị viên chọn tất cả nhân viên, báo cáo có thêm bảng tổng hợp kèm từng bảng kê riêng theo mã CRM.
Cuối mỗi bảng có **Tổng quãng đường**, **Tổng tiền xăng** và **TỔNG TIỀN**.
Excel hiển thị đơn vị km ở dòng tổng quãng đường và giữ giá trị số để tính toán.
Tài khoản kinh doanh xem lộ trình của mình trong **Tính xăng kinh doanh → Lịch sử**.

## Tính quãng đường bằng VietMap

Quản trị viên mở **Cài đặt → Kết nối VietMap**, nhập *Services key* rồi bấm
**Kiểm tra kết nối** để thử khóa trước khi lưu. Để trống ô nhập nếu muốn thử
khóa đang dùng. Mỗi lần kiểm tra gửi tối đa 4 yêu cầu đến VietMap để thử gợi ý,
tìm địa chỉ, lấy tọa độ và tính km bằng địa điểm công cộng. App dừng ở bước gặp lỗi.
Bấm **Lưu khóa** để áp dụng khóa mới cho cả giao hàng và kinh doanh từ lần
tra tiếp theo, không cần mở lại app.

Khóa được lưu riêng cho từng công ty trên máy chủ, cạnh tệp dữ liệu, với
đuôi `.vietmap.key`. Trên Windows, khóa được mã hóa theo tài khoản chạy
máy chủ. Khóa không nằm trong bản sao lưu dữ liệu. Khi chuyển máy hoặc đổi
tài khoản Windows, hãy nhập lại khóa tại Cài đặt.

Nếu chưa lưu khóa trong Cài đặt, app dùng biến môi trường `VIETMAP_API_KEY`
trên máy chủ. Không đưa khóa vào mã giao diện hoặc cấu hình máy nhân viên.

Khi phát triển, chạy PowerShell ở thư mục dự án:

```powershell
$env:VIETMAP_API_KEY = "key-cua-ban"
npm run server:dev
```

Với bản Electron đã cài, đặt biến môi trường Windows một lần trên máy chủ,
sau đó đóng hẳn và mở lại ứng dụng:

```powershell
setx VIETMAP_API_KEY "key-cua-ban"
```

Máy chủ dùng Autocomplete v4 để gợi ý địa chỉ khi chỉnh sửa lộ trình kinh doanh.
Khi tra km, máy chủ dùng mã địa điểm đã chọn với Place v4 để lấy tọa độ.
Với địa chỉ nhập tay, máy chủ tìm địa điểm bằng Search v4 trước khi lấy tọa độ.
Route v4 tính quãng đường theo phương tiện đã chọn. Nếu VietMap từ chối truy cập,
hãy kiểm tra khóa và quyền sử dụng các dịch vụ trên máy chủ.

## Kiểm thử

```bash
npm run check
```

Lệnh này kiểm tra token và class JSX, chạy Biome, TypeScript, Vitest, kiểm thử
máy chủ và đo giao diện thực tế bằng Electron. Bước `npm run check:server`
quét cú pháp các tệp JavaScript trong `electron`, `server`, `shared`, `tools`
và `public`. Bước `npm run test:server` tự tìm các tệp `*.test.cjs` bên dưới
`tests/server`.

Chạy `npm run hooks:install` một lần trên bản sao mới để bật kiểm tra trước
commit cho kho này. Dùng `npm run ui:check` để kiểm tra tĩnh và
`npm run ui:render` để đo 14 thẻ với dữ liệu thử riêng. Xem
[quy tắc giao diện](docs/DESIGN-SYSTEM.md) để thêm thành phần hoặc thẻ mới.
Phép thử nhập Excel tạo hai tệp mẫu cho MISA và CRM, mở màn hình xem trước
qua worker của bản dựng rồi đóng hộp thoại trước khi ghi dữ liệu.

Test máy chủ tập trung vào ranh giới quyền: nhân viên không vào được màn hình
quản trị, không thấy phiếu người khác, không sửa được phiếu người khác, và không
lách được bằng cách gửi thêm tham số.

## Đóng gói bản cài đặt

```bash
npm run dist
```

Kết quả nằm trong `release/`. Bộ cài tạo sẵn shortcut Desktop và Start Menu.

## Phát hành và tự động cập nhật

Ứng dụng Windows đã cài đặt sẽ tự kiểm tra GitHub Releases sau khi mở. Khi có
bản mới, ứng dụng tải nền và hỏi người dùng có muốn cài đặt ngay hay không.
Mã nguồn và các bộ cài được phát hành tại
[`bosunrang/quan-ly-cuoc-phi`](https://github.com/bosunrang/quan-ly-cuoc-phi).

Trước khi phát hành, kiểm tra phiên bản trong `package.json` và
`package-lock.json`, chạy `npm run check` và commit các thay đổi. Đẩy
nhánh `main` trước, sau đó chỉ đẩy tag của phiên bản cần phát hành.
Với phiên bản 4.1.7, chạy lần lượt các lệnh sau.

```bash
git push origin main
git tag -a v4.1.7 -m "v4.1.7"
git push origin refs/tags/v4.1.7
```

GitHub Actions sẽ kiểm tra lại mã nguồn, đóng gói Windows và tạo GitHub
Release. Kiểm tra bản phát hành mới nhất có đủ bộ cài `.exe`, tệp
`.exe.blockmap` và `latest.yml`. Giữ ba tệp từ cùng một lần đóng gói vì
`latest.yml` chứa mã kiểm tra toàn vẹn của bộ cài.

## Cách dùng trong văn phòng

1. Cài bộ cài trên **máy chính**, mở ứng dụng lên và đăng nhập.
2. Vào mục Người dùng, tạo tài khoản cho từng nhân viên và tick thẻ họ được
   vào. Có thể cấp thêm **Báo cáo cước gửi hàng**; máy trạm xuất Excel và
   in/lưu PDF theo cùng mẫu với máy chủ, nhưng chỉ cho hồ sơ nhân viên gắn với
   tài khoản đó.
3. Chuột phải icon dưới khay hệ thống → *Địa chỉ cho máy nhân viên* để lấy địa chỉ.
4. Trên máy nhân viên, mở Edge vào địa chỉ đó. Muốn có icon Desktop thì chọn
   menu `...` → *Ứng dụng* → *Cài đặt trang này dưới dạng ứng dụng*.

Lưu ý vận hành:

- **Máy chính phải bật** thì máy nhân viên mới làm việc được. Đóng cửa sổ ứng
  dụng không sao — nó chỉ thu nhỏ xuống khay và server vẫn chạy.
- **Tự chạy khi bật máy**: chuột phải icon dưới khay → tick *Khởi động cùng
  Windows*. Mỗi công ty tick riêng; máy chạy chung Nam Hưng Việt và NAVIVA thì
  tick ở cả hai. Khi Windows đăng nhập, ứng dụng tự mở đúng công ty và nằm dưới
  khay, không hỏi chọn công ty. Mở bằng tay vẫn hỏi như cũ, nút chọn sẵn là
  công ty mở lần trước trên máy đó.
- Ứng dụng chỉ tự chạy **sau khi Windows đã đăng nhập**. Nếu máy chính phải
  gõ mật khẩu lúc mở máy, sau khi mất điện hay Windows tự cập nhật vẫn cần
  người đăng nhập; muốn máy tự vào thì bật tự đăng nhập của Windows (Win+R →
  `netplwiz`) — cân nhắc vì ai ngồi vào máy cũng dùng được.
- Lần đầu chạy, Windows Firewall sẽ hỏi. Chọn cho phép ở **mạng Private**.
- Nên đặt IP tĩnh cho máy chính để địa chỉ không đổi.
- **Sao lưu tự động**: máy chủ tạo một snapshot SQLite mỗi ngày trong thư mục
  `data/backups` cạnh cơ sở dữ liệu và giữ 14 bản gần nhất. Máy chủ thử khôi phục
  bản trong ngày trên một bản sao tạm, kiểm tra tính toàn vẹn, liên kết, số dòng
  và chỉ mục tìm kiếm. Nếu kiểm tra thất bại, máy chủ giữ các bản cũ và thử lại
  trong lượt kiểm tra tiếp theo sau 6 giờ. Xem kết quả và khôi phục ngay trong
  **Cài đặt → Bản sao lưu tự động** (app tự chụp dữ liệu hiện tại trước khi
  khôi phục). Có thể tiếp tục dùng nút **Xuất backup** để lưu thêm một bản ở
  nơi khác.
- **Log lỗi**: ghi theo ngày vào thư mục `logs` của từng công ty, giữ 30 ngày.
  Mở nhanh bằng chuột phải icon dưới khay → *Mở thư mục log…*. Khi báo lỗi, gửi
  kèm file log của ngày đó.
- Khi cần copy thủ công file `cost-app.sqlite` lúc ứng dụng đang chạy, copy cả
  file `-wal` nếu có.
- Không chuyển cổng (port forwarding) thẳng ra Internet. Truy cập từ xa dùng
  Cloudflare Tunnel chạy trên máy chính, nên bật thêm Cloudflare Access.

### Nhiều công ty trên cùng hệ thống

Khi mở app desktop, chọn đúng công ty trước khi đăng nhập. Mỗi lựa chọn dùng
database và cấu hình máy chủ riêng:

- **Nam Hưng Việt**: giữ dữ liệu hiện có, cổng 3100.
- **NAVIVA GROUP**: cổng 3101 khi chạy cùng máy với Nam Hưng Việt.
- **Tường Khuê** và **Winbio**: cổng 3100 trên máy chủ riêng của từng miền.

Khi dùng Cloudflare Tunnel trên **cùng một máy chủ**, tạo một Public Hostname
cho từng công ty và trỏ về đúng cổng localhost. Không cho hai hostname cùng
trỏ vào một cổng, vì khi đó chúng sẽ luôn mở cùng một dữ liệu. Ví dụ cấu hình
ingress của một tunnel:

```yaml
ingress:
  - hostname: cuocphi-nam-hung-viet.example.com
    service: http://127.0.0.1:3100
  - hostname: cuocphi-naviva.example.com
    service: http://127.0.0.1:3101
  - service: http_status:404
```

Một tunnel có thể có nhiều hostname; chỉ cần chạy **một** tiến trình
`cloudflared` với cấu hình trên. Trong Cloudflare Zero Trust, đặt các Public
Hostname tương ứng nếu cấu hình trực tiếp trên Dashboard.

Các máy trạm chỉ cần chọn công ty tương ứng rồi nhập địa chỉ máy chủ của công
ty đó ở lần kết nối đầu tiên. Cập nhật ứng dụng chỉ đổi mã chương trình; không
trộn các database công ty.

Xem [ARCHITECTURE.md](ARCHITECTURE.md) trước khi thêm màn hình mới.
