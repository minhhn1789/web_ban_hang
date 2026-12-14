# SPEC-03 · Giỏ hàng và Mua ngay

## Vấn đề

Khách có thể chọn hoa trước khi đăng nhập hoặc dùng chung trình duyệt với người khác.

## Giải pháp

Tách giỏ vãng lai, giỏ từng tài khoản và ý định mua ngay của tab hiện tại.

## User Stories

1. Là khách vãng lai, tôi muốn thêm, sửa và xóa mẫu để chuẩn bị đơn.
2. Là khách quay lại, tôi muốn gộp giỏ sau đăng nhập để giữ lựa chọn.
3. Là người mua, tôi muốn mua nhanh một bó để giữ các mẫu khác cho lần sau.

## Quyết định triển khai

1. Giỏ chỉ lưu ID và số lượng nguyên dương. Đọc lại giá và tình trạng qua API. Không giữ tồn. Mẫu ẩn vẫn cho xóa khỏi giỏ.
2. Gộp theo ID sau đăng nhập khách, cộng số lượng đúng một lần. Xóa nguồn sau khi lưu thành công. Khi không đủ hàng, giữ yêu cầu và cho sửa.
3. Mua ngay giữ riêng qua bước đăng nhập. Quay lại hoặc đặt lỗi giữ giỏ. Đăng xuất tách giỏ và xóa ý định mua riêng của phiên cũ.

## Nghiệm thu và kiểm thử

Đối chiếu T07–08 trong ma trận QA. Kiểm tra hành vi qua giao diện với Playwright và kết quả API với PostgreSQL khi có giao dịch. Mẫu HTML chỉ minh họa, chưa có bộ kiểm thử ứng dụng để kế thừa.

1. Giỏ tài khoản có 2 bó, giỏ khách có 1 cùng mẫu. Đăng nhập rồi tải lại vẫn là 3. Nếu tồn chỉ 2, yêu cầu sửa trước khi đặt.
2. Mua ngay 1 bó khi giỏ có 3 bó cùng mẫu thì đơn chỉ có 1 và giỏ vẫn có 3.
3. Hai tài khoản trên cùng trình duyệt không nhìn thấy giỏ nhau qua giao diện.

## Ngoài phạm vi

Đồng bộ giỏ nhiều thiết bị và API giỏ hàng.
