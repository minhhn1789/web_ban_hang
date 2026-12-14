# SPEC-04 · Đặt hoa, phí giao và tồn kho

## Vấn đề

Giá và tồn có thể thay đổi giữa lúc xem và đặt. Mất phản hồi dễ khiến khách gửi lại đơn.

## Giải pháp

Xem trước tiền, xác nhận COD rồi tạo đơn nguyên tử theo khóa lần đặt.

## User Stories

1. Là người đặt, tôi muốn chọn người nhận, vùng và ngày để tặng hoa đúng nơi.
2. Là người đặt, tôi muốn biết người nhận trả bao nhiêu để quyết định trước khi đặt.
3. Là khách, tôi muốn thử lại sau mất mạng để nhận đúng một mã đơn.
4. Là cửa hàng, tôi muốn trừ tồn cả đơn giao tương lai để tránh bán vượt.

## Quyết định triển khai

1. Kiểm tra hồ sơ, ngày từ hôm nay đến +30, vùng FL/LC/TL, địa chỉ và lời thiệp. Hiện rõ người nhận trả COD. Preview không tạo đơn.
2. So từng đơn giá và phí với preview. Thay đổi cần xác nhận lại dù tổng bằng nhau. Backend tính lại và lưu bản sao dữ liệu đơn.
3. Kiểm tra khóa theo chủ đơn trước kiểm tra tồn cho lần gửi lại. Ghi đơn, chi tiết, lịch sử ban đầu và trừ tồn cùng giao dịch. Xóa giỏ theo nguồn mua sau khi nhận thành công.

## Nghiệm thu và kiểm thử

Đối chiếu T09–13, T21 trong ma trận QA. Kiểm tra hành vi qua giao diện với Playwright và kết quả API với PostgreSQL khi có giao dịch. Mẫu HTML chỉ minh họa, chưa có bộ kiểm thử ứng dụng để kế thừa.

1. Hai khách đồng thời mua bó cuối chỉ một người thành công. Đơn nhiều mẫu thiếu một dòng không trừ dòng nào.
2. Đã ghi đơn nhưng mất phản hồi, gửi cùng khóa và nội dung trả lại đơn cũ dù tồn bằng 0. Đổi nội dung cùng khóa trả 409.
3. Hai bó 490.000 và phí 30.000 cho tổng 1.010.000 đồng. Sau khi đặt, chỉnh phí không thay đổi đơn cũ.

## Ngoài phạm vi

Thanh toán trực tuyến, giữ hàng trong giỏ, quản lý khung giờ.
