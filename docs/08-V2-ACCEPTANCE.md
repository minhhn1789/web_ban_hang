# V2 · Trạng thái nghiệm thu

## Kết quả của lượt triển khai V2-12

Đây là trạng thái môi trường hiện tại, không phải biên bản đạt nghiệm thu toàn bộ:

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Kiểm tra 22 trang và 404 bằng Playwright ở 390/768/1024/1440 px | Đạt · 4/4 | Chạy với Express và PostgreSQL 17.7 local đã seed demo. |
| Đăng nhập khách/admin bằng bàn phím | Đạt · 1/1 | API thật; cập nhật selector theo nội dung V2. |
| Test 404, cuộn ngang và focus | Đạt · 4/4 | `pnpm --dir frontend exec playwright test tests/not-found.spec.ts`. |
| Build và typecheck frontend/backend | Đạt | `tsc --noEmit`, Vite build và `tsc` backend đều thành công. |
| Mua ngay, đặt COD, giữ giỏ và hủy đơn | Đạt · 1/1 | Playwright dùng database `nha_hoa_acceptance` riêng. |
| Trạng thái tải, rỗng, lỗi, hết hàng và thử lại | Đạt · 6/6 | Playwright kiểm tra trang chủ, giỏ, chi tiết hoa, tổng quan và phí giao admin bằng fixture API. |
| Ảnh trang chủ và bộ sưu tập desktop/mobile | Đạt · 4 ảnh | Playwright đợi ảnh sản phẩm được tải từ API thật. Thư mục tùy chọn `NH_ACCEPTANCE_SCREENSHOTS`, mặc định `frontend/test-results/v2-12/`. |
| Docker Compose, seed demo và T20 kiểm tra volume | T20 chưa xác minh | PostgreSQL local đã áp dụng 8 migrations và seed demo thành công; máy không có Docker CLI/Engine. |
| Tương phản màu bằng kiểm tra thị giác | Kiểm tra một phần | Đã xem trang chủ và bộ sưu tập desktop/mobile, chữ và nút chính rõ trên nền sáng; chưa đánh giá định lượng toàn bộ trạng thái màu. |

Các kết quả cũ trong README là bằng chứng của những lượt/ticket trước, không phải kết quả chạy trên integration branch V2-12. Không dùng chúng để đánh dấu T19 hoặc T20 của nhánh này là đạt.

## Chạy lại khi có môi trường

1. Tạo `.env.test` theo README, dùng riêng mật khẩu, DB và Compose project `nh12test`.
2. Khởi động và seed dữ liệu thử:

   ```powershell
   docker compose -p nh12test --env-file .env.test up --build -d
   docker compose -p nh12test --env-file .env.test exec backend npm run seed:demo
   ```

3. Chạy build/typecheck và suite hồi quy UI. Test thật cần `NH_REAL_ACCEPTANCE=1`, `BASE_URL=http://127.0.0.1:5173` và thông tin admin/khách demo. Trong PowerShell, nạp các giá trị thử từ `.env.test` vào phiên hiện tại mà không in bí mật:

   ```powershell
   $testSettings = @{}
   Get-Content .env.test | ForEach-Object {
     if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') { $testSettings[$Matches[1]] = $Matches[2] }
   }
   $env:ADMIN_EMAIL = $testSettings["ADMIN_EMAIL"]
   $env:ADMIN_PASSWORD = $testSettings["ADMIN_PASSWORD"]
   $env:DEMO_CUSTOMER_PASSWORD = $testSettings["DEMO_CUSTOMER_PASSWORD"]
   $env:NH_REAL_ACCEPTANCE = "1"
   $env:BASE_URL = "http://127.0.0.1:5173"

   docker compose -p nh12test --env-file .env.test exec backend npm run typecheck
   docker compose -p nh12test --env-file .env.test exec backend npm run build
   docker compose -p nh12test --env-file .env.test exec frontend npm run typecheck
   docker compose -p nh12test --env-file .env.test exec frontend npm run build
   docker compose -p nh12test --env-file .env.test exec frontend npm test -- tests/not-found.spec.ts
   docker compose -p nh12test --env-file .env.test exec `
     -e NH_REAL_ACCEPTANCE -e BASE_URL -e ADMIN_EMAIL -e ADMIN_PASSWORD -e DEMO_CUSTOMER_PASSWORD `
     frontend npm test -- tests/real-acceptance.spec.ts
   ```

4. Mở ảnh trong `frontend/test-results/v2-12` để xem trang chủ và bộ sưu tập trên desktop/mobile; Compose mount thư mục này từ frontend container ra host. Kiểm tra thủ công độ tương phản, ảnh nền và focus ở cả bốn độ rộng. Chỉ ghi T20 đạt sau khi chạy được Docker và xác nhận PostgreSQL/ảnh vẫn còn sau recreate container theo checklist trong README.

Không đưa giá trị bí mật vào repo, lệnh lưu lại, log hoặc ảnh. Dừng môi trường thử bằng `docker compose -p nh12test --env-file .env.test down`; chỉ dùng `down -v` khi chủ động muốn xóa volume thử nghiệm.
