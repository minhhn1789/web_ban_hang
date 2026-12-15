# Nhà Hoa

NH-02 bổ sung vùng giao FL, LC, TL. Trang chủ tải phí hiện tại từ API và cho thử lại nếu tải lỗi. Vùng mới bắt đầu phí 0; chạy lại bootstrap giữ phí đã chỉnh. Xem [kế hoạch](docs/07-TICKETS.md) cho các tính năng tiếp theo.

## Khởi động

Cần Docker Engine có Compose v2 hoặc Docker Desktop chạy Linux containers. Tại gốc repo, sao chép `.env.example` thành `.env` (PowerShell dùng `Copy-Item .env.example .env`). Đặt mật khẩu PostgreSQL riêng bằng chữ và số ngẫu nhiên trước lần chạy đầu. Compose nội suy `DATABASE_URL` từ ba biến PostgreSQL. Các giá trị admin và phiên chỉ là mẫu dành cho các ticket sau. Giữ tệp riêng ngoài Git.

```sh
docker compose up --build
```

- Mở [Nhà Hoa](http://localhost:5173). Trang gọi [health qua proxy](http://localhost:5173/api/v1/health) mỗi 5 giây và tải [phí giao](http://localhost:5173/api/v1/shipping-zones) qua proxy.
- [Express](http://localhost:3000/api/v1/health) trả 200 khi truy vấn thành công, 503 nếu PostgreSQL lỗi. [Swagger UI](http://localhost:3000/api/docs/) và [OpenAPI](http://localhost:3000/api/openapi.json) chỉ bật trong development.
- PostgreSQL chỉ mở trong mạng Compose. Backend đợi DB sẵn sàng rồi chạy `prisma migrate deploy`, `npm run seed:shipping` trước khi phục vụ. Seed tạo các vùng còn thiếu với phí 0 và không ghi đè phí có sẵn.
- Sửa mã trong `frontend/src` hoặc `backend/src` để tự tải lại. Khi đổi dependency hoặc migration, chạy lại với `--build`.
- Dừng bằng `docker compose down`. Lệnh này giữ volume `postgres_data` và `product_images`. Giữ nguyên tên dự án và cấu hình DB để dùng lại dữ liệu.

## Kiểm tra vùng giao NH-02

Trong môi trường test cô lập sau khi khởi động Compose, chạy `docker compose exec backend npm run seed:shipping` nhiều lần để xác nhận seed có thể chạy lại. Bộ API kiểm tra ba mã vùng, phí mặc định và seed lần hai khi phí LC đã đổi; Playwright kiểm tra trạng thái tải, lỗi, thử lại và định dạng VND.

```sh
docker compose exec backend npm test
docker compose exec frontend npm test
```

### Kết quả đã chạy cho NH-02

Trong PostgreSQL thử nghiệm cục bộ, đã chạy `npm run generate`, `npm run typecheck`, `npm run build`, `npm run migrate`, `npm run seed:shipping` và `npm test` ở backend. Cả 5 API tests đạt, gồm hai ca seed chạy lại giữ nguyên phí LC đã sửa, phản hồi 200 có đúng ba vùng, OpenAPI khớp phản hồi, và lỗi PostgreSQL trả 503 tiếng Việt.

Ở frontend, `npm run typecheck`, `npm run build` và `npm test` đều đạt. Hai Playwright tests xác nhận phí lấy qua proxy, trạng thái tải/lỗi, thử lại và định dạng VND. `docker compose --env-file .env.example config --services` trả về ba dịch vụ postgres, backend và frontend.

Môi trường chưa có Docker Engine nên chưa chạy container bằng `docker compose up --build`. Vì module đơn hàng chưa được triển khai, tác động phí mới lên đơn sau này và việc giữ nguyên phí trong đơn cũ chưa thể xác minh ở ticket này.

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
