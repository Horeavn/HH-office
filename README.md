# H_OFFICE – Huyền Hùng, quản lý điện nước

Ứng dụng web (PWA) quản lý văn phòng cho thuê: chỉ số điện nước, hóa đơn, công nợ, in thông báo. Dữ liệu nằm trên trình duyệt (IndexedDB) và tự sao lưu lên Google Drive. Không cần cài đặt hay biên dịch.

## Tự động lưu Google Drive

1. Vào **Cài đặt → Google Drive**, nhập địa chỉ Google muốn dùng, bấm **Đăng nhập Google Drive** và cấp quyền. Muốn đổi thì nhập địa chỉ khác rồi bấm **Đổi sang tài khoản này**. Mật khẩu chỉ nhập trong cửa sổ của Google; đăng nhập khác địa chỉ đã nhập thì app từ chối.
2. Từ đó, mỗi lần bấm Lưu (văn phòng, hóa đơn, thanh toán), dữ liệu được ghi trên máy rồi ghi lên Drive.
3. Phiên Google có hạn. Khi hết hạn, lần bấm Lưu kế tiếp sẽ mở cửa sổ Google để gia hạn; hãy cho phép cửa sổ bật lên.
4. Mất mạng thì dữ liệu vẫn lưu trên máy và được gửi lên sau.

Mỗi máy có một file tự động mỗi ngày, giữ 30 ngày gần nhất và mỗi tháng một bản trong 12 tháng. Drive là nơi sao lưu, không đồng bộ giữa các máy: chỉ nên nhập liệu trên một máy.

## Quy tắc đang áp dụng

- Đổi giá: sửa giá trong văn phòng và chọn tháng áp dụng; có thể áp dụng cho tất cả. Để trống tháng là không đổi giá. Giá mới thay mọi mốc giá đã đặt từ tháng đó; hóa đơn đã lập giữ giá cũ.
- Hủy hóa đơn: chỉ kỳ mới nhất và chưa thanh toán; có nhật ký trong Cài đặt.
- Cách viết số: dấu chấm ngăn hàng nghìn (`1.500`), dấu phẩy là phần lẻ (`150,7`), áp dụng cho ô tiền và ô chỉ số.
- Thanh toán: ghi được nhiều lần trả cho một hóa đơn, mỗi lần có số tiền và ngày; không nhận quá số còn lại. Công nợ và bản in chỉ tính phần còn lại. Hóa đơn đã ghi nhận tiền thì phải hủy lần trả trước khi hủy hóa đơn.
- Khách mới: nợ của khách cũ được theo dõi riêng, không in vào thông báo của khách mới. Từ trống sang cho thuê được coi là khách mới, trừ khi chọn "Khách cũ quay lại".
- Phòng trống: chỉ ghi chỉ số, không tính tiền.
- Mỗi văn phòng chọn dùng điện, nước hoặc cả hai. Loại không dùng thì không nhập, không tính tiền và không in; thay đổi chỉ áp dụng cho hóa đơn lập sau đó. Nếu tắt rồi bật lại, lượng tiêu thụ trong thời gian tắt được tính vào kỳ đầu tiên sau khi bật.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `js/core` | Database, hàm dùng chung, số phiên bản |
| `js/domain` | Nghiệp vụ: văn phòng, giá, thuê, hóa đơn, thanh toán, báo cáo |
| `js/backup` | File sao lưu, Google Drive, tự động đồng bộ |
| `js/ui` | Các trang giao diện và bản in |
| `tests` | Kiểm thử tự động |

## Chạy thử và kiểm thử

```powershell
python -m http.server 8000
python tests/run.py
```

Google chỉ cho đăng nhập từ địa chỉ đã khai báo trong Google Cloud Console.

## Phát hành

1. Đổi `APP_VERSION` trong `js/core/version.js` và `VERSION` trong `service-worker.js` cho giống nhau.
2. Thêm file mới (nếu có) vào `ASSETS` trong `service-worker.js`.
3. Chạy `python tests/run.py`; bộ kiểm thử báo lỗi nếu quên bước 1 hoặc 2.
4. Đưa lên nhánh `main`; GitHub Pages tự cập nhật.
