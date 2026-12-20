# SPEC-01 · Tài khoản, phiên và hồ sơ

## Vấn đề

Khách cần đặt hoa cho người khác mà vẫn giữ thông tin cá nhân. Hai vai trò có quyền khác nhau trên cùng hệ thống.

## Giải pháp

Dùng hai cửa đăng nhập và một hồ sơ cho mỗi tài khoản. Kiểm tra quyền ở từng yêu cầu.

## User Stories

1. Là khách mới, tôi muốn đăng ký bằng email để có lịch sử mua riêng.
2. Là người đặt, tôi muốn lưu số điện thoại lần đầu để lần sau tự điền.
3. Là khách tặng hoa, tôi muốn địa chỉ người nhận chỉ thuộc đơn đó để giữ địa chỉ mặc định.
4. Là admin, tôi muốn đăng nhập riêng để xử lý đơn.
5. Là chủ tài khoản, tôi muốn đổi mật khẩu để thu hồi quyền truy cập cũ.

## Quyết định triển khai

1. Đăng ký chỉ tạo CUSTOMER. Chuẩn hóa email trước khi kiểm tra duy nhất, kể cả hai yêu cầu đồng thời. Đăng nhập đúng vai trò mới tạo phiên.
2. Áp dụng thời hạn, CSRF, cookie và giới hạn đăng nhập theo kiến trúc. Phiên hết hạn khi đặt thì giữ ý định mua, yêu cầu đăng nhập lại và tính lại giá.
3. Sửa hồ sơ theo danh sách trường cho phép. Điện thoại bắt buộc trước khi đặt. Địa chỉ mặc định đi kèm vùng. Đổi mật khẩu kiểm tra mật khẩu hiện tại, giữ phiên khi sai; khi đúng cập nhật hash và thu hồi mọi phiên trong cùng giao dịch.
4. Bootstrap admin dùng `ADMIN_EMAIL` và `ADMIN_PASSWORD`, chuẩn hóa email và chỉ tạo khi chưa có. Chạy lại không thay mật khẩu ADMIN hiện có; nếu email thuộc CUSTOMER, từ chối khởi động và giữ nguyên vai trò.
5. `/admin/login` dùng cookie CSRF riêng Path `/api/v1/admin` để bảo vệ các API quản trị; phiên dùng cookie chung Path `/api/v1` và hết hạn tuyệt đối sau 8 giờ. API và trang quản trị xác minh role ADMIN.

## Nghiệm thu và kiểm thử

Đối chiếu T01–03, T09, T14 trong ma trận QA. Kiểm tra hành vi qua giao diện với Playwright và kết quả API với PostgreSQL khi có giao dịch. Mẫu HTML chỉ minh họa, chưa có bộ kiểm thử ứng dụng để kế thừa.

1. Đăng ký hai cách viết hoa của một email chỉ tạo một tài khoản.
2. Đổi mật khẩu trên thiết bị A khiến thiết bị B phải đăng nhập lại. Sai mật khẩu hiện tại thì phiên vẫn dùng được.
3. Khách khác không thể đọc hoặc hủy đơn dù biết mã. Hồ sơ không nhận role từ request.

## Ngoài phạm vi

OTP, đăng nhập mạng xã hội, quên mật khẩu qua email.
