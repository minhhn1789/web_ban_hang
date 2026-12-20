# Kiến trúc và vận hành

```mermaid
flowchart LR
 B[Trình duyệt] --> F[frontend · Vite 5173]
 F -->|/api và /images| A[backend · Express 3000]
 A -->|Prisma| P[(postgres)]
 A --> I[(product_images)]
 P --> V[(postgres_data)]
 D[Adminer · tùy chọn] --> P
```

## Biên trách nhiệm

- frontend/src đặt trang trong pages, khung khách và admin trong layouts, UI dùng chung trong components. features quản lý giỏ, checkout và nghiệp vụ từng khu vực. hooks, services, types chứa logic dùng chung, client REST và kiểu dữ liệu. URL giữ bộ lọc, trang và sắp xếp. Vite proxy API và ảnh đến backend qua tên dịch vụ Docker. Trình duyệt dùng URL tương đối.
- backend/src/modules gồm auth, users, categories, products, orders, shipping, dashboard. Router nhận request, middleware xác thực và kiểm tra dữ liệu bằng Zod, service áp quy tắc, Prisma truy cập PostgreSQL. Tập trung chuyển trạng thái vào một service cho cả khách và admin. Các thao tác tạo đơn và preview dùng chung phép tính.
- backend/prisma chứa schema, migrations và seed. Dùng một ứng dụng Express. Lưu ảnh bằng volume, DB lưu khóa ảnh. Tên tệp do máy chủ sinh. Chỉ phục vụ tệp đã xử lý. Nếu ghi DB thất bại, dọn ảnh mới. Sau commit mới dọn ảnh cũ không còn tham chiếu.

## Xác thực

1. Hai cửa đăng nhập kiểm tra đúng vai trò. Băm Argon2id, giới hạn đăng nhập sai theo IP và tài khoản, lỗi đăng nhập chung. Chính sách MVP cho đăng nhập khách là 5 lần sai mỗi IP và mỗi email đã chuẩn hóa trong 15 phút; lần tiếp theo trả 429. Bộ đếm hiện ở bộ nhớ từng tiến trình, hết hạn sau 15 phút hoặc mất khi tiến trình khởi động lại. Từ chối trường role khi đăng ký.
2. Tạo mã phiên ngẫu nhiên mới khi đăng nhập, chỉ lưu SHA-256 của mã trong PostgreSQL. Cookie HttpOnly, SameSite=Lax, Path=/api/v1, Secure khi HTTPS. Hết hạn tuyệt đối sau 7 ngày với khách hoặc 8 giờ với admin. Đăng xuất hủy phiên và xóa cookie. Đổi mật khẩu xác minh mật khẩu cũ, thu hồi các phiên và yêu cầu đăng nhập lại.
3. Đề xuất token CSRF ký gắn với phiên hoặc cookie tạm trước đăng nhập. GET /auth/me cấp token kể cả khi chưa đăng nhập. Mọi POST/PATCH dùng X-CSRF-Token và kiểm tra nguồn gửi hợp lệ. Lấy token mới khi đổi phiên. Không lưu token phiên trong localStorage.
4. Từng API kiểm tra quyền. Truy vấn đơn khách theo cả user_id và id. Chỉ xuất các trường được phép, loại băm, mã phiên, lý do nội bộ khỏi phản hồi khách. Không ghi mật khẩu hoặc dữ liệu giao hàng vào log.

## Hợp đồng chạy Docker cần triển khai

| Dịch vụ | Thiết lập |
|---|---|
| frontend | Dockerfile riêng, 5173, HMR, gọi backend:3000 trong mạng Compose |
| backend | Dockerfile riêng, 3000 chỉ trong mạng Compose, tự tải lại mã nguồn, volume product_images |
| postgres | Nội bộ 5432, healthcheck, volume postgres_data |
| adminer | Profile tools, chỉ 127.0.0.1:8080, kết nối host postgres |

Cung cấp .env.example gồm POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, SESSION_SECRET, APP_ORIGIN, TZ, NODE_ENV. Dùng giá trị giả, bỏ .env khỏi Git. Dùng lockfile, ghim phiên bản tương thích. Tách dependency Linux trong container khỏi thư mục nguồn host.

Sau khi điền .env, lệnh mục tiêu tại gốc là `docker compose up --build`. Đợi DB sẵn sàng, áp dụng migration đã lưu, khởi tạo ba vùng phí 0 và một admin nếu chưa tồn tại. Chạy lại giữ nguyên phí đã chỉnh và mật khẩu. Không nâng quyền email khách trùng admin. Dừng khởi tạo và báo lỗi cấu hình rõ ràng nếu có xung đột. Không tự reset dữ liệu. Bootstrap admin chuẩn hóa email, chỉ băm mật khẩu khi tạo lần đầu; thay `ADMIN_PASSWORD` không đổi mật khẩu đã lưu.

Chỉ Vite là ingress HTTP từ host vào API trong Compose: cổng 5173 được bind về loopback, cổng backend 3000 không publish ra host, và Vite proxy gửi `/api` đến dịch vụ backend. Express tin đúng một proxy hop vì Vite bật `xfwd` và thêm địa chỉ socket peer ở cuối `X-Forwarded-For`; mọi đường triển khai khác phải giữ backend không thể truy cập trực tiếp từ caller không tin cậy hoặc cấu hình trust proxy theo ingress thực tế.

- Backend khởi động chỉ chạy migration, seed vùng và bootstrap admin; không nạp dữ liệu demo. `docker compose exec backend npm run seed:demo` là lệnh riêng cho môi trường phát triển, chạy lại không nhân bản hoặc trừ tồn lần hai. Trên DB mới có 1 admin, 5 khách, 5 danh mục, 20 mẫu ảnh WebP, 10 đơn và 3 vùng. Bộ mẫu có mẫu hết hàng, mẫu ẩn, nhiều trạng thái và lịch sử hợp lệ.
- `docker compose --profile tools up -d adminer` bật Adminer trên `127.0.0.1:8080`; không publish ra interface mạng khác. Swagger UI ở http://localhost:5173/api/docs qua Vite proxy, chỉ trong development. Cửa hàng ở http://localhost:5173 và quản trị ở /admin/login.
- README cần chỉ cách khởi động, dùng demo, chạy test, dừng bằng `docker compose down`, tạo lại container và kiểm tra volume. Test dùng DB và thư mục ảnh độc lập.
