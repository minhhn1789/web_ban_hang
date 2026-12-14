# Nhà Hoa · Hướng dẫn cho agent

Ứng dụng bán hoa theo mẫu, giao trong một thành phố, thu COD. Giao diện và thông báo cho người dùng bằng tiếng Việt.

## Bắt đầu

1. Kiểm tra trạng thái Git và mã hiện có. Làm việc ở gốc repository. Bỏ qua bản đóng gói và thư mục giải nén Nha-Hoa-MVP-* khi tìm mã hoặc sửa tài liệu.
2. Đọc [SRS](YEU-CAU.md) cho phạm vi, [thuật ngữ](GLOSSARY.md) cho nghiệp vụ. Khi triển khai toàn dự án, theo [kế hoạch](docs/06-PLAN.md). Khi sửa một tính năng, đọc dòng tương ứng bên dưới cùng các hợp đồng liên quan.
3. Dùng [mặc định bàn giao](BAT-DAU.md) cho chi tiết chưa chốt. SRS quyết định phạm vi. Mẫu HTML chỉ tham khảo bố cục, ảnh và màu. Nếu gặp mâu thuẫn ảnh hưởng tiền, quyền hoặc tồn kho, nêu tình huống cụ thể để chốt.

| Công việc | Đọc trước | Ca kiểm tra |
|---|---|---|
| Docker, bootstrap, seed, migration | [Kiến trúc](docs/01-ARCH.md) | T20 |
| Xác thực, phân quyền, hồ sơ | [SPEC-01](docs/specs/01-auth.md) | T01–03, T09, T14 |
| Danh mục, ảnh, quản lý mẫu, cửa hàng | [SPEC-02](docs/specs/02-catalog.md) | T04–06, T19, T21 |
| Giỏ, đăng nhập giữa luồng, Mua ngay | [SPEC-03](docs/specs/03-cart.md) | T07–08 |
| Đặt hàng, phí giao, cạnh tranh tồn | [SPEC-04](docs/specs/04-checkout.md) | T09–13, T21 |
| Hủy, giao lại, COD, hoàn tồn | [SPEC-05](docs/specs/05-orders.md) | T14–17 |
| Dashboard, tra cứu khách, cấu hình phí | [SPEC-06](docs/specs/06-admin.md) | T17–19 |

## Khi triển khai

- Đổi dữ liệu theo [schema và giao dịch](docs/02-DATA.md) và [quyết định lưu đơn](docs/adr/0001-du-lieu-don-hang.md). Dùng migration Prisma bảo toàn đơn cũ. Chạy seed demo riêng.
- Đổi API theo [REST](docs/04-API.md). Cập nhật Zod, OpenAPI và client cùng lượt. Express xác thực quyền, tính tiền và kiểm tra trạng thái trên dữ liệu mới nhất. Không lấy quyền, giá chuẩn hoặc userId từ trình duyệt.
- Dựng trang theo [UI](docs/03-UI.md). Dùng API thật cho đăng nhập, đơn và quản trị. Chỉ lưu dữ liệu giỏ tối thiểu ở trình duyệt. Giữ bí mật trong môi trường và ngoài Git.

## Trước khi bàn giao

Đối chiếu [QA](docs/05-QA.md). Dùng lệnh thực tế từ manifest và Compose. Khi triển khai mới, cung cấp các lệnh đó trong README. Chạy các ca liên quan trong môi trường cô lập. Khi bàn giao toàn bộ, xác minh docker compose up --build, build, kiểm tra kiểu và T01–T21. Báo kết quả đã chạy, phần chưa xác minh và lý do. Giữ dữ liệu vận hành tách khỏi kiểm thử.
