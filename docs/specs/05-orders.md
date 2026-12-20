# SPEC-05 · Vòng đời đơn và hoàn tồn

## Vấn đề

Cửa hàng phải xử lý hủy, giao lại và hoa hỏng mà không cộng tồn hay doanh thu hai lần.

## Giải pháp

Dùng bảng chuyển trạng thái trong thiết kế dữ liệu làm chuẩn cho API và các nút thao tác.

## User Stories

1. Là chủ đơn, tôi muốn hủy khi chờ xác nhận để đặt lại nếu nhập sai.
2. Là admin, tôi muốn sửa người nhận trước giao để xử lý sai địa chỉ.
3. Là admin, tôi muốn giao lại hoặc đóng đơn để kết thúc lần giao thất bại.
4. Là khách, tôi muốn xem tiến trình để biết tình trạng đơn.

## Quyết định triển khai

1. Khóa đơn và kiểm tra quyền, bước chuyển, lý do và trạng thái hiện tại. Ghi lịch sử cùng thay đổi tồn. Chỉ sửa người nhận trong cùng vùng ở PENDING hoặc PROCESSING.
2. Hủy hợp lệ hoàn tồn một lần. Mỗi đơn được giao lại tối đa hai lần; giao lại không trừ thêm. Đóng thất bại cần quyết định hoàn toàn đơn hoặc không hoàn. Mọi thao tác hủy của admin, giao thất bại và đóng đều cần lý do.
3. Hoàn thành cần xác nhận thu đủ COD. Chỉ admin xem ghi chú nội bộ. Đơn kết thúc không chuyển tiếp.

## Nghiệm thu và kiểm thử

Đối chiếu T14–17 trong ma trận QA. Kiểm tra hành vi qua giao diện với Playwright và kết quả API với PostgreSQL khi có giao dịch. Mẫu HTML chỉ minh họa, chưa có bộ kiểm thử ứng dụng để kế thừa.

1. Khách hủy cùng lúc admin xác nhận chỉ một hành động thành công. Tồn khớp trạng thái cuối.
2. Giao lại lần một và hai được chấp nhận; lần ba bị từ chối theo lịch sử trạng thái đã lưu. Mỗi lần giao thất bại vẫn được ghi lý do. Giao lại không đổi tồn hoặc paidAt; thiếu xác nhận COD không ghi doanh thu.
3. Đóng thất bại với restock=false hợp lệ, bỏ trường này bị từ chối. Gửi lặp không hoàn tồn lần hai.

## Ngoài phạm vi

Hoàn từng phần, đổi trả, đổi vùng trên đơn đã tạo.
