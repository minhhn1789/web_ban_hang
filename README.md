# Nhà Hoa

NH-01 cung cấp trang trạng thái React và API Express đọc PostgreSQL bằng Prisma. Xem [kế hoạch](docs/07-TICKETS.md) cho các tính năng tiếp theo. Chưa có dữ liệu demo, tài khoản quản trị, vùng giao hay Adminer.

## Khởi động

Cần Docker Engine có Compose v2 hoặc Docker Desktop chạy Linux containers. Tại gốc repo, sao chép `.env.example` thành `.env` (PowerShell dùng `Copy-Item .env.example .env`). Đặt mật khẩu PostgreSQL riêng bằng chữ và số ngẫu nhiên trước lần chạy đầu. Compose nội suy `DATABASE_URL` từ ba biến PostgreSQL. Các giá trị admin và phiên chỉ là mẫu dành cho các ticket sau. Giữ tệp riêng ngoài Git.

```sh
docker compose up --build
```

- Mở [Nhà Hoa](http://localhost:5173). Trang gọi [health qua proxy](http://localhost:5173/api/v1/health) mỗi 5 giây, tự phục hồi khi kết nối trở lại.
- [Express](http://localhost:3000/api/v1/health) trả 200 khi truy vấn thành công, 503 nếu PostgreSQL lỗi. [Swagger UI](http://localhost:3000/api/docs/) và [OpenAPI](http://localhost:3000/api/openapi.json) chỉ bật trong development.
- PostgreSQL chỉ mở trong mạng Compose. Backend đợi DB sẵn sàng rồi chạy `prisma migrate deploy` trước khi phục vụ. Migration đầu chuẩn bị schema public, chưa tạo bảng nghiệp vụ.
- Sửa mã trong `frontend/src` hoặc `backend/src` để tự tải lại. Khi đổi dependency hoặc migration, chạy lại với `--build`.
- Dừng bằng `docker compose down`. Lệnh này giữ volume `postgres_data` và `product_images`. Giữ nguyên tên dự án và cấu hình DB để dùng lại dữ liệu.

## T20 trong môi trường riêng

Dừng dự án khác dùng cổng 5173 và 3000 trước. Tạo `.env.test` từ mẫu với mật khẩu thử riêng. Các lệnh dưới dùng tên dự án riêng để cô lập cả hai volume. Chờ trang báo đã kết nối trước khi chạy test.

```sh
docker compose -p nh01test --env-file .env.test up --build -d
docker compose -p nh01test --env-file .env.test exec backend npm run typecheck
docker compose -p nh01test --env-file .env.test exec backend npm run build
docker compose -p nh01test --env-file .env.test exec backend npm test
docker compose -p nh01test --env-file .env.test exec frontend npm run typecheck
docker compose -p nh01test --env-file .env.test exec frontend npm run build
docker compose -p nh01test --env-file .env.test exec frontend npx playwright install --with-deps chromium
docker compose -p nh01test --env-file .env.test exec frontend npm test
```

Kiểm tra mất kết nối bằng `docker compose -p nh01test --env-file .env.test stop postgres`. Chờ trang báo lỗi, chạy `docker compose -p nh01test --env-file .env.test start postgres` và kiểm tra trang tự báo đã kết nối.

Kiểm tra lưu trữ bằng cách tạo tệp đánh dấu trong volume ảnh và đối chiếu thời điểm áp dụng migration trước và sau khi tạo lại container. Chờ backend sẵn sàng sau mỗi lần khởi động.

```sh
docker compose -p nh01test --env-file .env.test exec backend touch /app/images/nh01-test
docker compose -p nh01test --env-file .env.test exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT finished_at FROM _prisma_migrations"'
docker compose -p nh01test --env-file .env.test up -d --force-recreate
docker compose -p nh01test --env-file .env.test exec backend ls /app/images/nh01-test
docker compose -p nh01test --env-file .env.test exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT finished_at FROM _prisma_migrations"'
docker compose -p nh01test --env-file .env.test down
```

## Kết quả NH-01

Đã kiểm tra cấu hình Compose với tệp mẫu. Trên Windows dùng Node 24, PostgreSQL 17.7 cô lập và Edge, đã chạy thành công migration hai lần, build và kiểm tra kiểu hai ứng dụng, hai ca Vitest/Supertest (200, 503) và một ca Playwright (proxy thật, giả lập 503 rồi khôi phục proxy). Đã dừng và khởi động lại PostgreSQL thật, kiểm tra qua proxy thấy HTTP 200 → 503 → 200. Máy kiểm thử thiếu Docker Engine nên chưa xác minh build image, khởi động Compose, tự tải lại trong container hay độ bền volume. Phần T20 về seed, mật khẩu, phí và upload thuộc các ticket sau.
