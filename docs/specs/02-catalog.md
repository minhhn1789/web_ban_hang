# SPEC-02 · Danh mục, sản phẩm và cửa hàng

## Vấn đề

Khách cần chọn đúng mẫu đang bán. Cửa hàng cần tạm ẩn cả nhóm và giữ trạng thái riêng từng mẫu.

## Giải pháp

Áp dụng chung quy tắc hiển thị cho trang chủ, tìm kiếm, chi tiết, sản phẩm liên quan và kiểm tra đơn.

## User Stories

1. Là admin, tôi muốn tạo mẫu có một ảnh để người mua nhận diện đúng bó.
2. Là admin, tôi muốn ẩn danh mục để dừng bán cả nhóm.
3. Là khách, tôi muốn tìm không dấu và lọc giá để chọn hoa vừa ngân sách.
4. Là khách, tôi muốn thấy nhãn hết hàng để tránh chọn mẫu không còn.

## Quyết định triển khai

1. Hiển thị khi cả mẫu và nhóm đều hiện. Có thể mua khi thêm điều kiện tồn dương. Tách bộ lọc admin khỏi truy vấn công khai.
2. Lọc và sắp xếp ổn định trước phân trang. Trang chủ tối đa 8 nổi bật và 8 mới. Chi tiết tối đa 4 mẫu khác cùng nhóm.
3. Kiểm tra nội dung ảnh, chuyển WebP theo hợp đồng API. Chỉ gỡ ảnh cũ sau khi thay thành công. Dùng version chống ghi đè tồn.

## Nghiệm thu và kiểm thử

Đối chiếu T04–06, T19, T21 trong ma trận QA. Kiểm tra hành vi qua giao diện với Playwright và kết quả API với PostgreSQL khi có giao dịch. Mẫu HTML chỉ minh họa, chưa có bộ kiểm thử ứng dụng để kế thừa.

1. Ẩn rồi hiện lại nhóm chứa một mẫu đã ẩn riêng thì mẫu đó vẫn ẩn.
2. Mẫu hết hàng có trang chi tiết, cả hai nút mua bị khóa, khách không thấy số tồn.
3. Ảnh lỗi không làm mất ảnh cũ. Lưu form tồn đã cũ trả 409 và yêu cầu tải lại.

## Ngoài phạm vi

Xóa vĩnh viễn, nhiều ảnh, biến thể và yêu thích.
