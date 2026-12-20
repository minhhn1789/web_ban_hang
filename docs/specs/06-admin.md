# SPEC-06 · Tổng quan, khách hàng và phí giao

## Vấn đề

Admin cần biết đơn nào cần xử lý, số tiền hàng đã thu và mức phí áp dụng cho đơn mới.

## Giải pháp

Tổng hợp từ đơn và sản phẩm hiện có, cho tra cứu khách ở chế độ chỉ đọc và chỉnh phí ba vùng.

## User Stories

1. Là admin, tôi muốn thấy số đơn chờ để ưu tiên xử lý.
2. Là admin, tôi muốn tra khách bằng số điện thoại để xem lịch sử mua.
3. Là admin, tôi muốn sửa phí từng vùng để áp dụng cho đơn tiếp theo.

## Quyết định triển khai

1. Tính doanh thu từ subtotal của COMPLETED. Đếm PENDING, tổng mẫu và mẫu hết hàng kể cả đang ẩn. Lấy 5 đơn mới nhất.
2. Chỉ liệt kê CUSTOMER, lọc tên, email, điện thoại và ngày đăng ký theo giờ Asia/Ho_Chi_Minh trước khi phân trang 10 dòng. Chi tiết chỉ đọc, không trả dữ liệu xác thực và cho mở đơn liên quan.
3. Chỉ cho sửa fee nguyên không âm. Vùng mặc định 0 đồng. Không cập nhật hồi tố. Checkout đang mở cần xác nhận lại khi phí đổi.

## Nghiệm thu và kiểm thử

Đối chiếu T17–19 trong ma trận QA. Kiểm tra hành vi qua giao diện với Playwright và kết quả API với PostgreSQL khi có giao dịch. Mẫu HTML chỉ minh họa, chưa có bộ kiểm thử ứng dụng để kế thừa.

1. Đơn hoàn thành 980.000 cộng phí 30.000 chỉ tăng doanh thu 980.000. Đơn đóng thất bại không cộng tiền.
2. Khách thứ 11 xuất hiện ở trang 2, danh sách không chứa admin. Tài khoản khách không truy cập được API quản trị.
3. Đổi phí LC giữ nguyên FL, TL và mọi đơn đã chốt. Khởi động lại vẫn giữ phí mới.

## Ngoài phạm vi

Khóa khách hàng, thêm vùng, báo cáo nâng cao.
