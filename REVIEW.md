# REVIEW: H_OFFICE (Huyền Hùng – Quản lý điện nước) V1.1.1

- Ngày: 01/01/2027 | Branch: `main` | Commit: `2d527a8`
- Phạm vi: toàn bộ 17 file trong Git (HTML, CSS, 11 file JS, service worker, manifest, 2 icon). Không sửa mã ứng dụng.
- Kết luận: **FAIL** — Không đạt yêu cầu để dùng lâu dài. Phép tính tiền cơ bản đúng, nhưng 4 lỗi mức HIGH làm sai tiền thu hoặc khiến dữ liệu không sửa được.

> **Cập nhật 01/01/2027 – V1.2.0:** đã sửa H1–H4, M1–M8 và L1–L12; bằng chứng là bộ kiểm thử `python tests/run.py` (37/37 đạt). Vị trí file:dòng bên dưới thuộc bản V1.1.1 (`2d527a8`).
> Giới hạn còn lại: M5 – trình duyệt có thể từ chối giữ dữ liệu lâu dài; M7 – Drive vẫn chỉ là sao lưu, không đồng bộ; L11 – đã thêm CSP nhưng mã truy cập Google vẫn lưu trong `localStorage`. Chưa thử với tài khoản Google thật và iPhone/Safari. 
>
> **Kiểm toán độc lập V1.2.0, lần 1: FAIL** (commit `e30ac0f`). Các phát hiện và cách đã sửa, mỗi mục có kiểm thử riêng:
> - HIGH – mốc giá nhập nhầm tháng không kéo sớm lại được: giá mới nay thay mọi mốc từ tháng đã chọn, có hỏi lại; chặn tháng xa hơn 12 tháng.
> - HIGH – "áp dụng cho tất cả" bỏ sót nơi đã có mốc giá tương lai: nay so với giá đang hiệu lực tại tháng áp dụng.
> - MEDIUM – kết nối lại hoặc đổi tài khoản Drive không gửi dữ liệu ngay: nay luôn gửi một bản.
> - MEDIUM – từ trống sang cho thuê cùng tháng bị gộp vào khách cũ: nay mặc định là khách mới, có ô "Khách cũ quay lại".
> - LOW – văn phòng chưa có hóa đơn mất mốc giá tương lai: đã sửa.
>
> **Kiểm toán độc lập V1.2.0, lần 2: PASS WITH NOTES.** Cả năm lỗi trên đã hết. Còn mở hai điểm mức LOW:
> - N-1 (`js/domain/RentalHistory.js`): khách mới bị đổi nhầm sang Trống rồi đổi lại trong cùng tháng, kèm tích "Khách cũ quay lại", thì bị gộp nợ với khách trước. Không tích ô đó thì đúng.
> - N-2 (`js/backup/DriveManager.js`): đăng nhập Google quá 120 giây sau khi ngắt kết nối thì app có thể báo "đã lưu" trước khi gửi bản đầu tiên; lần lưu kế tiếp sẽ gửi.
>
> Đã thử nâng cấp từ V1.1.1 trên cùng hồ sơ trình duyệt: dữ liệu, công nợ, bộ nhớ offline và file sao lưu cũ đều dùng được.

> **V1.3.0 (01/01/2027):** đã sửa N-1 và N-2; thêm văn phòng chỉ dùng điện hoặc chỉ dùng nước; nhập và đổi địa chỉ Google Drive trong Cài đặt. Kiểm thử 50/50 đạt, đã thử nâng cấp từ V1.2.0.
> Kiểm toán độc lập: lần 1 FAIL (1 HIGH, 1 MEDIUM, 2 LOW, đều đã sửa), lần 2 **PASS WITH NOTES**. Còn mở, đều ở `js/domain/OfficeManager.js`:
> - N-3 (MEDIUM): văn phòng đang tạm tắt điện hoặc nước không nhận giá mới khi "áp dụng cho tất cả". Khi bật lại phải kiểm tra và nhập lại giá.
> - N-4 (LOW): tắt rồi bật lại loại chưa từng lập hóa đơn thì giá mới nhất thay cả giá các tháng trước mốc đã đặt.

> **V1.3.1 (01/01/2027):** đã sửa N-3 và N-4. Kiểm toán độc lập: PASS WITH NOTES; hai điểm về hộp xác nhận thay lịch giá đã sửa tiếp, kiểm toán lại đạt. Kiểm thử 54/54 đạt. Còn hai giới hạn mức LOW, chấp nhận:
> - Hủy rồi lập lại một kỳ cũ sau khi bật thêm điện hoặc nước có thể dùng giá trước đó; giá hiện ngay trên form nhập chỉ số.
> - Giá 0 đặt cố ý cho loại chưa từng lập hóa đơn sẽ được thay bằng giá đang lưu khi tắt rồi bật lại.

> **V1.4.0 (01/01/2027):** thêm thanh toán một phần. Kiểm toán độc lập lần 1: PASS WITH NOTES (1 MEDIUM, 2 LOW); cả ba đã sửa: gõ số tiền kiểu `500.000`, ghi trùng giữa hai cửa sổ, cửa sổ phiên bản cũ còn mở. Ô Tiền thuê và Đơn giá cũng đã hiểu đúng cách viết `3.500`. Kiểm thử 60/60 đạt, đã thử nâng cấp từ V1.3.1.
> Giới hạn LOW: cửa sổ V1.3.1 còn mở khi nâng cấp không biết các lần trả một phần; cần đóng và mở lại app.
> Kiểm toán lần 3: PASS WITH NOTES. Giới hạn LOW: sửa tay một giá cũ có từ 3 chữ số lẻ (ví dụ `3.333,333`) thì phần lẻ bị gộp thành hàng nghìn; số mới hiện ngay trên ô.

> **V1.4.1 (02/01/2027):** ô chỉ số điện, nước hiểu đúng cách viết `1.500` và `150,7`; chỉ số trên màn hình và bản in cũng hiện theo cách này. Kiểm thử 62/62 đạt. Kiểm toán lần 1: PASS WITH NOTES (2 MEDIUM), cả hai đã sửa: ô nhập không tự thêm dấu chấm để sửa số không bị hiểu nhầm; chỉ số trên bản in và khi thay đồng hồ hiện đúng kiểu mới. Kiểm toán lần 2: PASS.

## 1. Tóm tắt

| Mã | Mức | Vấn đề | Bằng chứng | Trạng thái |
|---|---|---|---|---|
| H1 | HIGH | Hóa đơn đã lưu không sửa, không hủy được; nhập sai kỳ đầu làm kẹt văn phòng | Chạy thử | Đã sửa V1.2.0 |
| H2 | HIGH | Không đổi được đơn giá điện, nước sau hóa đơn đầu tiên | Chạy thử | Đã sửa V1.2.0 |
| H3 | HIGH | Nợ của khách cũ bị tính vào thông báo của khách mới | Chạy thử | Đã sửa V1.2.0 |
| H4 | HIGH | Phòng trống vẫn tự điền và tính tiền thuê | Chạy thử | Đã sửa V1.2.0 |
| M1 | MEDIUM | Tự động sao lưu có thể ngừng mà người dùng không biết | Chạy thử một phần, đọc mã | Đã sửa V1.2.0 |
| M2 | MEDIUM | Chỉ giữ 20 bản tự động, mỗi lần lưu tạo một bản | Chạy thử | Đã sửa V1.2.0 |
| M3 | MEDIUM | File phục hồi sai cấu trúc được chấp nhận và làm hỏng danh mục | Chạy thử | Đã sửa V1.2.0 |
| M4 | MEDIUM | Phục hồi thay toàn bộ dữ liệu mà không tự tạo bản dự phòng | Đọc mã | Đã sửa V1.2.0 |
| M5 | MEDIUM | Không yêu cầu trình duyệt giữ dữ liệu lâu dài | Đọc mã | Đã sửa V1.2.0 |
| M6 | MEDIUM | Hóa đơn cũ đổi tên theo khách mới | Chạy thử | Đã sửa V1.2.0 |
| M7 | MEDIUM | Nhiều thiết bị dùng chung Drive không được phân biệt | Đọc mã | Đã sửa V1.2.0 |
| M8 | MEDIUM | Không có kiểm thử tự động | Kiểm tra repo | Đã sửa V1.2.0 |
| L1–L12 | LOW | Xem mục 4 | | Đã sửa V1.2.0 |

## 2. Mức HIGH

### H1. Hóa đơn đã lưu không sửa, không hủy được
- **Vị trí:** `js/BillingManager.js:10`, `js/BillingManager.js:24`, `js/app.js:19`. Không có chức năng sửa hoặc xóa hóa đơn ở bất kỳ đâu.
- **Tái hiện:**
  - Nhập nhầm 1500 thay vì 150 rồi lưu: số tiền sai cố định. Kỳ sau nhập đúng 200 thì bị chặn vì nhỏ hơn chỉ số cũ.
  - Kỳ đầu tiên không bị giới hạn. Đã lưu được kỳ `2099-01`; sau đó nhập `2026-01` báo "Không thể chèn kỳ trước hóa đơn đã lưu". Cũng không có chức năng xóa văn phòng để làm lại.
- **Đường vòng hiện tại:** phục hồi bản sao lưu cũ (mất dữ liệu nhập sau đó), hoặc khai báo "thay đồng hồ" không đúng sự thật.
- **Đề xuất:** cho hủy hóa đơn **mới nhất** của văn phòng khi chưa thanh toán, có xác nhận và lưu lý do. Cảnh báo khi kỳ đầu tiên nằm sau tháng hiện tại.

### H2. Không đổi được đơn giá sau hóa đơn đầu tiên
- **Vị trí:** `js/OfficeManager.js:16-18`.
- **Tái hiện:** có một hóa đơn, đổi giá điện 3000 thành 3500: "Văn phòng đã có hóa đơn. Không thể sửa thông số gốc tại đây." Không có màn hình khác để sửa.
- **Ảnh hưởng:** khi giá điện, nước hoặc phụ phí thay đổi, mọi kỳ sau vẫn tính theo giá cũ.
- **Nhận xét:** mỗi hóa đơn đã lưu giá riêng, nên đổi giá cho kỳ sau không làm thay đổi hóa đơn cũ. Kho `tariffs` (khóa `officeId` + `effectiveMonth`) đã có trong database nhưng không module nghiệp vụ nào dùng.
- **Đề xuất:** dùng `tariffs` để lưu bảng giá theo tháng hiệu lực. Chỉ tiếp tục khóa hai chỉ số ban đầu.

### H3. Nợ của khách cũ bị tính cho khách mới
- **Vị trí:** `js/ReportManager.js:8`, `js/PdfManager.js:14-15`. Công nợ chỉ gom theo `officeId`, bỏ qua `rentalStart` dù hóa đơn đã lưu trường này.
- **Tái hiện:** khách cũ nợ kỳ 01/2026 là 5.215.000 đ. Đánh dấu "Khách thuê mới" từ 02/2026 rồi xuất PDF. Thông báo gửi khách mới ghi "Công nợ kỳ trước 5.215.000 đ", tổng phải trả **10.430.000 đ** thay vì 5.215.000 đ.
- **Đề xuất:** PDF chỉ cộng nợ cùng đợt thuê; màn hình tổng hợp tách riêng "nợ của khách cũ". Cần có mã đợt thuê, vì `rentalStart` cũng đổi khi chỉ đổi trạng thái.

### H4. Phòng trống vẫn tính tiền thuê
- **Vị trí:** `js/BillingManager.js:13` (`rent` luôn lấy từ văn phòng), `js/app.js:19`.
- **Tái hiện:** phòng "Đang trống", tiền thuê 5.000.000 đ. Form tự điền 5.000.000; nhập 50 kWh và 5 m³ rồi lưu thì hóa đơn là 5.215.000 đ và vào thẳng công nợ.
- **Yếu tố làm nặng thêm:** các kỳ bắt buộc liên tiếp (`BillingManager.js:11`), nên phòng trống vẫn phải nhập hàng tháng.
- **Đề xuất:** mặc định tiền thuê 0 khi `VACANT`. Cần quyết định ai chịu điện nước lúc phòng trống (mục 6).

## 3. Mức MEDIUM

### M1. Tự động sao lưu có thể ngừng trong im lặng
- **Vị trí:** `js/DriveManager.js:8`, `js/AutoBackupManager.js:5`, `index.html` (`autoStatus` chỉ có ở trang Cài đặt).
- Mã truy cập có hạn theo `expires_in`. Mỗi lần mở trang chỉ thử tự nối lại **một lần** (`autoAttempted`) và không xuất phát từ thao tác bấm, nên trình duyệt có thể chặn cửa sổ Google.
- Đã xác nhận: khi chưa kết nối và có dữ liệu chờ, trang chủ không có cảnh báo. Chưa thử với tài khoản Google thật.
- **Đề xuất:** hiện cảnh báo và nút "Kết nối lại" ngay trang chủ.

### M2. Lịch sử sao lưu tự động bị đẩy ra rất nhanh
- **Vị trí:** `js/DriveManager.js:13`, `js/AutoBackupManager.js:3`.
- Khi đang kết nối, mỗi lần lưu thường tạo ngay một bản. Một buổi nhập hơn 20 thay đổi có thể đẩy hết các bản tự động của những ngày trước vào thùng rác. Thử với 25 bản: 5 bản cũ nhất bị chuyển đi. Bản sao lưu thủ công không bị ảnh hưởng.
- **Đề xuất:** gom thay đổi trong vài phút; giữ theo ngày và tháng (ví dụ 7 bản ngày, 12 bản tháng).

### M3. Kiểm tra file phục hồi chưa đủ
- **Vị trí:** `js/BackupManager.js:7-9`.
- `rentalHistory` là chuỗi, `alerts` là số, hoặc `electricUsed` không khớp chỉ số đều được chấp nhận. Một văn phòng có `rentalHistory` hỏng làm danh mục trống, báo `(office.rentalHistory || []).filter is not a function`, và tự động sao lưu không khởi động (`app.js:51`).
- **Đề xuất:** kiểm tra kiểu của `rentalHistory`, `meters`, `alerts`, `reason`, `paidDate`; kiểm tra lại tiêu thụ và tiền theo chỉ số.

### M4. Phục hồi không có đường lui
- **Vị trí:** `js/app.js:45`, `js/app.js:47`, `js/app.js:49`.
- App chỉ hỏi "đã sao lưu chưa", rồi xóa toàn bộ. File hợp lệ nhưng rỗng (0 văn phòng) cũng được `validate` chấp nhận. Việc ghi nằm trong một transaction, nên lỗi giữa chừng không làm mất dữ liệu cũ; rủi ro là chọn nhầm file.
- **Đề xuất:** tự tải xuống bản hiện tại trước khi phục hồi; hiện ngày tạo của file trong hộp xác nhận.

### M5. Dữ liệu cục bộ có thể bị trình duyệt dọn
- Dữ liệu gốc chỉ nằm trong IndexedDB và mã không gọi `navigator.storage.persist()`. Trình duyệt có thể dọn khi thiếu dung lượng hoặc theo chính sách riêng.
- **Đề xuất:** gọi `persist()` khi khởi động và hiện kết quả ở Cài đặt. Việc này không thay thế sao lưu.

### M6. Hóa đơn cũ không giữ tên tại thời điểm lập
- **Vị trí:** `js/BillingManager.js:22`, `js/app.js:36-37`.
- Hóa đơn không lưu mã và tên. Đổi tên khi có khách mới thì hóa đơn 01/2026 của khách cũ cũng hiện và in tên khách mới.
- **Đề xuất:** lưu `officeCode`, `officeName` vào hóa đơn; hóa đơn cũ dùng tên hiện tại làm dự phòng.

### M7. Nhiều thiết bị dùng chung Drive
- **Vị trí:** `js/DriveManager.js:11-13`.
- Bản sao lưu không ghi thiết bị nguồn. Hai máy dùng chung giới hạn 20 bản, và phục hồi sẽ thay thế chứ không gộp dữ liệu.
- **Đề xuất:** thêm mã thiết bị, dọn theo từng thiết bị, ghi rõ trên giao diện rằng đây là sao lưu, không phải đồng bộ.

### M8. Không có kiểm thử tự động
- Repo không có test, README hay SPEC. Nhiều hàm dồn trên một dòng dài (`app.js:19`, `app.js:49`), khó đọc và khó xem thay đổi.
- **Đề xuất:** thêm test cho `BillingManager`, `ConsumptionManager`, `ReportManager`, `BackupManager` trước khi sửa H1–H4; định dạng lại mã trong commit riêng.

## 4. Mức LOW

| Mã | Vị trí | Vấn đề |
|---|---|---|
| L1 | `OfficeManager.js:21` | Chọn "Chưa xác định", hoặc đổi tháng hiệu lực mà giữ trạng thái, bị bỏ qua nhưng vẫn báo "Đã lưu" (đã chạy thử). |
| L2 | `PdfManager.js:12-13` | PDF không ghi việc thay đồng hồ. Khách thấy "100 / 20" nhưng tiêu thụ 50 kWh (đã chạy thử). |
| L3 | `ConsumptionManager.js:3` | Phòng trống dùng 500 kWh vẫn không có cảnh báo (đã chạy thử); có thể bỏ sót rò rỉ hoặc dùng trộm. |
| L4 | `PaymentManager.js:6` | Chấp nhận ngày thanh toán 2020 cho hóa đơn 2026 (đã chạy thử). |
| L5 | `ReportManager.js:6` | "Công nợ đến kỳ" dùng trạng thái thanh toán hiện tại, không phải công nợ tại thời điểm đó. Nên ghi rõ trên giao diện. |
| L6 | `app.js:15`, `app.js:23` | Trạng thái ở danh mục theo tháng của trang nhập chỉ số và không vẽ lại khi đổi tháng. |
| L7 | `app.js:19`, `app.js:21` | Vừa mở form đã hiện lỗi đỏ "Nhập đủ hai chỉ số mới." (đã chạy thử). |
| L8 | `app.js:49` | Bấm nút Drive khi đang tự sao lưu thì không có phản hồi. |
| L9 | `service-worker.js:1-5` | Bản offline chỉ cập nhật khi đổi tên `CACHE` bằng tay. Mạng yếu không có thời gian chờ tối đa; lỗi HTTP 5xx không chuyển sang bản lưu. |
| L10 | `DatabaseManager.js:7-14` | `onupgradeneeded` không xét phiên bản cũ. Tăng version lên 2 mà giữ nguyên mã này sẽ lỗi vì kho đã tồn tại. |
| L11 | `DriveManager.js:7`, `index.html` | Mã truy cập Google lưu trong `localStorage` và trang chưa có CSP. Rủi ro thấp: quyền chỉ là `drive.file`, mã có hạn, chưa thấy lỗi XSS. |
| L12 | `DatabaseManager.js:33` | Hai tab cùng lưu một kỳ: dữ liệu không bị ghi đè, nhưng có thể hiện lỗi tiếng Anh `Key already exists in the object store.` |

Ngoài repo, `D:\H_OFFICE\manifest.json` là bản trùng hoàn toàn và có vẻ thừa.

## 5. Điểm đạt

- Tính tiền đúng với ca mẫu: 50 kWh × 3.000, phụ phí 10%, 5 m³ × 10.000 và 5.000.000 tiền thuê ra 5.215.000 đ.
- Chặn hóa đơn trùng kỳ và chặn bỏ cách kỳ.
- Dữ liệu người dùng được đưa lên màn hình và PDF bằng `textContent`; không tìm thấy điểm chèn HTML.
- Không thấy mật khẩu hoặc client secret trong mã. `client_id` của Google là thông tin công khai.
- Phục hồi dùng một transaction; cập nhật thanh toán đọc và ghi trong cùng transaction.
- Bản sao lưu do app tạo trong lần thử vượt qua `validate`; đủ 17 mục được lưu cho chế độ offline.

## 6. Cần chủ dự án quyết định

1. Hủy hóa đơn: chỉ kỳ mới nhất chưa thanh toán, hay cả hóa đơn đã thanh toán?
2. Đơn giá mới: áp dụng cho từng văn phòng hay tất cả cùng lúc?
3. Nợ khách cũ: giữ riêng để theo dõi, hay cho phép xóa nợ?
4. Phòng trống: điện nước có tính thành công nợ, hay chỉ ghi chỉ số?
5. Có cần ghi nhận thanh toán một phần không? Hiện chỉ có đã trả hoặc chưa trả.

## 7. Thứ tự sửa đề xuất

1. Thêm test cho phần tính tiền và công nợ (M8).
2. H3, H4: đang làm sai số tiền thu.
3. H2, rồi H1.
4. M3, M4, M1, M2, M5: an toàn dữ liệu.
5. M6, M7 và nhóm LOW.

Trước khi sửa: xuất một bản sao lưu thủ công. Mỗi lần phát hành phải đổi tên `CACHE` trong `service-worker.js`.

## 8. Cách kiểm tra và giới hạn

- Đọc toàn bộ mã; chạy các module và giao diện thật trong Chrome headless với hồ sơ tạm, dữ liệu giả và chặn mạng ngoài.
- Chưa kiểm tra: Google Drive với tài khoản thật, iPhone/Safari, in PDF ra file, mở app khi mất mạng hoàn toàn, máy chủ triển khai, dữ liệu thật.
- Người đọc mã và người chạy thử là cùng một phiên; chưa có kiểm toán độc lập lần hai.
