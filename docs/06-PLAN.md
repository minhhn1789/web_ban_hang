# Kế hoạch triển khai

Mỗi mốc phải chạy lại được từ repository. Hoàn thành một luồng xuyên suốt từ dữ liệu tới UI rồi mới đánh dấu đạt. Các mã T dẫn tới [ma trận nghiệm thu](05-QA.md).

| Mốc | Công việc và sản phẩm bàn giao | Điều kiện qua mốc |
|---|---|---|
| 1. Nền tảng | Monorepo, Dockerfile, Compose, .env.example, PostgreSQL, Prisma migration, volume, bootstrap và seed demo, skeleton ứng dụng | Khởi động sạch và seed lặp lại được, T20 phần khởi tạo |
| 2. Phiên và hồ sơ | Đăng ký, hai cổng đăng nhập, CSRF, guard, hồ sơ, đổi mật khẩu | T01–03, tài khoản khách không có quyền admin |
| 3. Cửa hàng | Quản trị danh mục, ảnh và mẫu, phí giao. Trang chủ, tìm kiếm, chi tiết, phân trang | T04–06, kiểm tra ảnh và phí lưu qua restart |
| 4. Mua hoa | Giỏ, Mua ngay, preview, đặt COD, xác nhận, lịch sử và giao dịch tồn | T07–13, T21 |
| 5. Vận hành | Chuyển trạng thái, hủy, sửa người nhận, hoàn tồn, lịch sử, khách hàng và tổng quan | T14–18 |
| 6. Bàn giao | Hoàn thiện responsive, kiểm thử hồi quy, OpenAPI, Swagger, README và hướng dẫn demo | T01–21 và toàn bộ checklist nghiệm thu |

## Truy vết 62 quyết định

| Vòng và câu | Nơi triển khai | Kiểm tra |
|---|---|---|
| 1 · Q1–10 | Mục tiêu, mẫu hoa, danh mục, tài khoản, quà tặng, hủy, vùng và stack trong SRS | T01, T05, T07, T09, T14, T20 |
| 2 · Q11–15 | Trang chủ, bộ lọc, ẩn mẫu và nhóm trong UI và API | T04–06, T19 |
| 2 · Q16–23 | Giỏ, điện thoại, ngày, COD, địa chỉ, xử lý đơn trong UI và DATA | T07–17 |
| 2 · Q24–26 | Tổng quan, khách hàng và phí trong SRS và API | T18 |
| 3 · Q27–33 | Cấu trúc, Docker, admin và phiên trong ARCH | T01–03, T20 |
| 3 · Q34–41 | Schema, mã, lịch sử, giá và xung đột trong DATA và API | T10–17, T21 |
| 3 · Q42–43 | Adminer và demo trong ARCH | T20 và kiểm tra profile tools |
| 4 · Q44–49 | Giao diện khách, tìm kiếm, giỏ, hoãn yêu thích trong UI và SRS | T04, T07–09, T19 |
| 4 · Q50–53 | Quản trị, bảng và ảnh trong UI và API | T05–06, T18–19 |
| 4 · Q54–57 | REST, phản hồi, Swagger và validation trong API | T01–18 và đối chiếu OpenAPI |
| 4 · Q58–60 | COD, tồn ngày tương lai và lý do trong DATA | T10, T14–17 |
| 4 · Q61–62 | Kiểm thử và bàn giao trong QA | T01–21 và checklist |
