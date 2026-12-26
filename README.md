# Nhà Hoa

NH-01 cung cấp trang trạng thái React và API Express đọc PostgreSQL bằng Prisma. NH-02 bổ sung vùng giao FL, LC, TL; trang chủ tải phí hiện tại từ API và cho thử lại nếu tải lỗi. NH-03 thêm đăng ký khách hàng. NH-04 bổ sung phiên khách. NH-05 thêm bootstrap admin và cửa đăng nhập quản trị riêng. Xem [kế hoạch](docs/07-TICKETS.md) cho các tính năng tiếp theo.

## Khởi động

Cần Docker Engine có Compose v2 hoặc Docker Desktop chạy Linux containers. Tại gốc repo, sao chép `.env.example` thành `.env` (PowerShell dùng `Copy-Item .env.example .env`). Đặt mật khẩu PostgreSQL riêng, `ADMIN_EMAIL` cùng mật khẩu quản trị tối thiểu 10 ký tự, và `SESSION_SECRET` ít nhất 32 ký tự ngẫu nhiên trước lần chạy đầu. Compose nội suy `DATABASE_URL` từ ba biến PostgreSQL. Giữ `.env` riêng ngoài Git.

```sh
docker compose up --build
```

- Mở [Nhà Hoa](http://localhost:5173). Trang gọi [health qua proxy](http://localhost:5173/api/v1/health) mỗi 5 giây và tải [phí giao](http://localhost:5173/api/v1/shipping-zones) qua proxy.
- API và Swagger chỉ đi qua Vite proxy tại [health](http://localhost:5173/api/v1/health), [Swagger UI](http://localhost:5173/api/docs/) và [OpenAPI](http://localhost:5173/api/openapi.json); Express trả 200 khi truy vấn thành công, 503 nếu PostgreSQL lỗi. Cổng backend 3000 không publish ra host. Compose chỉ expose Vite trên loopback; Express tin đúng một proxy hop vì Vite bật `xfwd` và nối địa chỉ socket peer vào cuối `X-Forwarded-For`. Nếu thay topology này, giữ backend ngoài tầm truy cập trực tiếp của caller không tin cậy hoặc cấu hình trust proxy theo ingress thực tế.
- PostgreSQL chỉ mở trong mạng Compose. Backend đợi DB sẵn sàng rồi chạy `prisma migrate deploy`, `npm run seed:shipping` và `npm run seed:admin` trước khi phục vụ. Seed vùng tạo mục còn thiếu với phí 0 và giữ nguyên phí hiện tại. Seed admin tạo tài khoản từ `ADMIN_EMAIL` và `ADMIN_PASSWORD`; lần chạy sau giữ mật khẩu hiện có, không nâng quyền khách nếu email bị trùng.
- Migration tạo bảng nghiệp vụ đã triển khai, gồm `users` với email chuẩn hóa duy nhất.
- Sửa mã trong `frontend/src` hoặc `backend/src` để tự tải lại. Khi đổi dependency hoặc migration, chạy lại với `--build`.
- Dừng bằng `docker compose down`. Lệnh này giữ volume `postgres_data` và `product_images`. Giữ nguyên tên dự án và cấu hình DB để dùng lại dữ liệu.

### Dữ liệu demo và Adminer

Bootstrap lúc backend khởi động chỉ áp dụng migration, bổ sung ba vùng giao và tạo admin từ `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Nó không tạo dữ liệu demo. Trên database phát triển mới, nạp riêng dữ liệu cửa hàng bằng:

```sh
docker compose exec backend npm run seed:demo
```

Seed tạo 5 khách, 5 danh mục, 20 mẫu cùng ảnh WebP, 10 đơn có lịch sử hợp lệ và 3 vùng (cộng admin do bootstrap tạo). Có mẫu ẩn, mẫu hết hàng và đơn ở các trạng thái trong luồng. Chạy lặp lại giữ nguyên đơn, lịch sử và tồn kho. Khách demo dùng mật khẩu `DEMO_CUSTOMER_PASSWORD` trong `.env` (mặc định `HoaDemo!2026`). Tài khoản admin dùng thông tin `.env`. Chỉ chạy seed demo trong database phát triển cô lập.

Kiểm thử seed cần `TEST_DATABASE_URL` trỏ tới một PostgreSQL thử nghiệm đã migrate, cùng `ADMIN_EMAIL` và `ADMIN_PASSWORD` dùng riêng cho DB đó. Từ thư mục `backend`, chạy `npm test -- tests/demo-seed.test.ts`. Nếu thiếu `TEST_DATABASE_URL`, Vitest bỏ qua ca này; đó không phải kết quả T20 đạt.

Để kiểm tra bootstrap admin, đăng nhập và phân quyền với DB thử riêng, chạy từ `backend` khi `TEST_DATABASE_URL` đang trỏ đúng DB đó:

```sh
npm test -- tests/admin-auth.test.ts tests/demo-seed.test.ts
```

Các ca kiểm tra bootstrap tạo admin, lần chạy lại giữ hash hiện tại, không nâng CUSTOMER thành ADMIN, đăng nhập ADMIN thành công, CUSTOMER bị từ chối, CSRF riêng và đăng xuất thu hồi phiên. Thiếu `TEST_DATABASE_URL` khiến các ca cần DB bị skip; không tính là đã xác minh.

Adminer là tùy chọn và chỉ lắng nghe trên máy cục bộ:

```sh
docker compose --profile tools up -d adminer
```

Mở [Adminer](http://localhost:8080), chọn PostgreSQL, máy chủ `postgres`, database/user/password từ `.env`. Tắt Adminer bằng `docker compose --profile tools stop adminer`.

PostgreSQL và ảnh upload/demo dùng volume riêng `postgres_data` và `product_images`. Để kiểm tra độ bền dữ liệu sau khi tải ảnh qua giao diện quản trị và seed demo, ghi lại số hàng / một `imageKey`, rồi chạy:

```sh
docker compose up -d --force-recreate postgres backend
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT count(*) FROM products;"'
docker compose exec backend test -s /app/images/00000000-0000-4000-8000-000000000001.webp
docker compose exec backend test -s /app/images/REPLACE_WITH_UPLOADED_IMAGE_KEY.webp
```

Trước khi chạy lại, ghi số mẫu, phí vùng trong Adminer và `imageKey` của ảnh vừa tải lên. Thay `REPLACE_WITH_UPLOADED_IMAGE_KEY.webp` bằng đúng khóa đó. Sau khi container sẵn sàng, so sánh số mẫu và phí, kiểm tra cả hai lệnh ảnh, rồi đăng nhập admin bằng mật khẩu hiện có. `docker compose down` giữ dữ liệu. Chỉ `docker compose down -v` mới xóa cả hai volume.

Mở `/admin/login` để đăng nhập quản trị. Cửa quản trị cấp cookie CSRF riêng `NH_ADMIN_CSRF` ở `/api/v1/admin/auth`; API vẫn yêu cầu `X-CSRF-Token` và `Origin` cùng nguồn. Phiên admin hết hạn tuyệt đối sau 8 giờ. Khu vực `/admin` kiểm tra role ở API trước khi hiện shell. Có thể chạy `docker compose exec backend npm run seed:admin` để lặp lại bootstrap sau khi cập nhật cấu hình; mật khẩu tài khoản đang tồn tại không bị thay.

#### Chuẩn bị tài khoản trên database thử riêng

Để không chạm vào database vận hành, dùng file `.env.test` không commit và một tên Compose riêng. Tạo file từ mẫu rồi sửa `POSTGRES_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEMO_CUSTOMER_PASSWORD` và `SESSION_SECRET` thành giá trị riêng cho máy thử nghiệm:

```powershell
Copy-Item .env.example .env.test
docker compose -p nh11test --env-file .env.test up --build -d
docker compose -p nh11test --env-file .env.test exec backend npm run seed:demo
```

Backend tự tạo admin từ `ADMIN_EMAIL`/`ADMIN_PASSWORD` lúc khởi động. `seed:demo` thêm khách `khach01@demo.nh.test` đến `khach05@demo.nh.test`, danh mục, mẫu và đơn; mật khẩu khách đến từ `DEMO_CUSTOMER_PASSWORD`. Cả hai loại tài khoản này chỉ dành cho database thử riêng. Đăng nhập admin tại `/admin/login` bằng thông tin trong `.env.test`; không ghi mật khẩu vào ticket, log, ảnh chụp hoặc Git.

Bootstrap chỉ tạo mật khẩu admin khi email chưa có. Sửa `ADMIN_PASSWORD` rồi chạy `seed:admin` **không** đổi mật khẩu đã lưu; hiện không có chức năng đổi mật khẩu admin trong giao diện. Để đổi mật khẩu của tài khoản demo trong database dùng một lần, thay `ADMIN_PASSWORD` trong `.env.test`, rồi chỉ xóa volume của project test đó và dựng lại:

```powershell
docker compose -p nh11test --env-file .env.test down -v
docker compose -p nh11test --env-file .env.test up --build -d
```

Lệnh `down -v` xóa database và ảnh của `nh11test`; không chạy với tên project thường dùng hoặc database cần giữ. Sau khi khởi động lại, chạy lại `seed:demo` nếu cần dữ liệu cửa hàng. Không dùng giá trị trong `.env.example` cho môi trường dùng chung hoặc triển khai.

#### Dữ liệu, hash và lưu trữ

PostgreSQL nằm trong volume `postgres_data`; ảnh upload và ảnh demo là WebP trong volume `product_images` tại `/app/images`. Bảng `products` chỉ giữ `image_key`; backend chỉ phục vụ ảnh nếu khóa còn được một sản phẩm tham chiếu. Giỏ hàng không nằm trong PostgreSQL: trình duyệt lưu `productId` và `quantity` trong `localStorage` (khóa khách `nha-hoa:cart:guest`, khóa tài khoản `nha-hoa:cart:user:<id>`). Ý định Mua ngay và lần gửi đơn đang chờ dùng `sessionStorage` của tab. Trình duyệt không lưu mật khẩu hoặc mã phiên trong các khóa giỏ.

Các bảng nghiệp vụ theo `backend/prisma/schema.prisma`:

| Bảng | Nội dung và liên kết chính |
|---|---|
| `users` | Hồ sơ, role `CUSTOMER`/`ADMIN`; `password_hash` là hash Argon2id, không phải mật khẩu gốc. |
| `sessions` | `user_id` liên kết `users`; `token_hash` là SHA-256 của mã phiên ngẫu nhiên, không lưu mã cookie gốc. |
| `shipping_zones` | Ba vùng FL/LC/TL và phí hiện hành. |
| `categories` | Danh mục và trạng thái hiển thị; một danh mục có nhiều mẫu. |
| `products` | Mẫu hoa, giá, tồn, danh mục và `image_key`. |
| `orders` | Người đặt, vùng và snapshot tiền/phí/người nhận tại lúc đặt. |
| `order_items` | Snapshot mã/tên/giá mỗi dòng, liên kết `orders` và `products`. |
| `order_status_history` | Các bước trạng thái, actor, lý do, ghi chú admin và lựa chọn hoàn tồn. |

Adminer chỉ bật qua profile `tools` và bind trên `127.0.0.1:8080`. Chọn máy chủ `postgres` trong mạng Compose, rồi nhập `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` từ file env của project tương ứng. Trong Adminer, kiểm tra các bảng trên bằng cột cần thiết; truy vấn ví dụ an toàn:

```sql
SELECT id, email, role, created_at FROM users ORDER BY id;
SELECT id, name, price, stock, is_visible FROM products ORDER BY id;
SELECT id, zone_code, status, subtotal, shipping_fee, total FROM orders ORDER BY id;
```

Không chọn `users.password_hash`, không truy vấn/xuất `sessions.token_hash`, và không chia sẻ file env, cookie hay dữ liệu cá nhân. API quản trị chỉ trả các trường hồ sơ được phép theo hợp đồng; không trả mật khẩu, `password_hash`, `token_hash` hoặc mã phiên. Cookie `NH_SESSION` là `HttpOnly`, chứa mã phiên ngẫu nhiên và có hạn tuyệt đối 8 giờ cho admin; PostgreSQL giữ hash mã phiên. Cookie CSRF quản trị `NH_ADMIN_CSRF` tách riêng. Logout thu hồi phiên.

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

## NH-05 · Đăng nhập quản trị

Bootstrap gọi `npm run seed:admin` sau migration mỗi lần backend khởi động. Email được chuẩn hóa chữ thường. Lần đầu tạo user ADMIN với mật khẩu băm Argon2id; lần chạy sau không thay mật khẩu. Nếu email đã thuộc CUSTOMER, bootstrap dừng và báo rõ xung đột, không đổi role. Có thể gọi `docker compose exec backend npm run seed:admin` để kiểm tra lặp lại.

### Danh mục (NH-08)

Quản trị danh mục tại `/admin/categories`. Mã có dạng `DM000001`, phát sinh từ ID và không đổi khi sửa hoặc ẩn/hiện. API công khai `GET /api/v1/categories` chỉ trả danh mục đang hiện; API quản trị `GET`, `POST /api/v1/admin/categories` và `PATCH /api/v1/admin/categories/:id` yêu cầu quyền ADMIN. Ghi dữ liệu yêu cầu CSRF quản trị và Origin cùng nguồn. Ẩn danh mục không xóa nhóm và không sửa trạng thái hiển thị riêng của sản phẩm.

Kiểm tra NH-08: `cd backend; npm test -- tests/categories.test.ts` cần PostgreSQL cô lập qua `TEST_DATABASE_URL`; `cd frontend; npm test -- tests/admin-categories.spec.ts` cần máy chủ frontend cùng API theo `BASE_URL`. Trong lần triển khai NH-08, chưa chạy được: máy hiện tại không có npm hoặc dependencies cục bộ trong `backend/node_modules` và `frontend/node_modules`; chưa xác minh API với PostgreSQL và giao diện với Playwright. Không đánh dấu T05 đạt.

Đăng nhập ở `/admin/login`. API lấy CSRF qua `/api/v1/admin/auth/csrf`, với cookie `NH_ADMIN_CSRF` có Path `/api/v1/admin/auth`; mọi POST vẫn gửi `X-CSRF-Token` và Origin cùng nguồn. Phiên admin dùng `NH_SESSION` có Path `/api/v1`, hết hạn tuyệt đối sau 8 giờ. `/admin` chỉ hiện shell khi API xác nhận phiên ADMIN. Menu có thể thu gọn; đăng xuất thu hồi phiên.

Kiểm thử NH-05 dùng PostgreSQL và Chromium riêng, không reset DB dùng chung:

```powershell
$npmCli = Join-Path $env:TEMP 'nh-runtime-1215\package\bin\npm-cli.js'
$env:DATABASE_URL = "postgresql://postgres@127.0.0.1:54450/nh05_reviewfix"
$env:TEST_DATABASE_URL = $env:DATABASE_URL
cd backend
node $npmCli run generate
node $npmCli run migrate
node $npmCli run seed:shipping
node $npmCli test
node $npmCli run typecheck
node $npmCli run build
cd ../frontend
node $npmCli run typecheck
node $npmCli run build
$env:BASE_URL = "http://127.0.0.1:5174"
$env:CHROMIUM_PATH = "$env:LOCALAPPDATA\ms-playwright\chromium-1200\chrome-win64\chrome.exe"
node $npmCli test
```

### Kết quả đã chạy cho NH-05

Ngày 15-12-2026, dùng Node 24.24.0, PostgreSQL 17.7 trên cluster thử nghiệm ở cổng 54450 với DB mới `nh05_reviewfix`, và Chromium 1200. Đã tạo Prisma client, áp dụng đủ bốn migration và seed ba vùng giao trên DB này. Backend đạt 30/30 test; Playwright đạt 15/15 test. Typecheck và build của cả backend lẫn frontend đều đạt. Kiểm thử API NH-05 bao gồm đăng nhập và cookie admin, trạng thái `/admin/auth/me` (401 khi chưa đăng nhập, 403 với CUSTOMER, 200 với ADMIN), CSRF/logout, bootstrap lặp lại và khách cũ có email viết hoa bị unique index phân biệt thường/hoa.

Không dùng hoặc thay đổi DB `nh04_preview`; các kiểm thử NH-05 chỉ dùng `nh05_reviewfix`. Máy không có Docker Engine nên Docker Compose, `docker compose up --build` và T20 chưa được xác minh. T20 còn gồm chạy `seed:admin` như CLI nhiều lần với đổi `ADMIN_PASSWORD`; ca test hiện chạy trực tiếp logic bootstrap, chưa chạy quy trình container.


## NH-03 · Đăng ký khách hàng

Mở `/register` để tạo tài khoản. API trim họ tên và email, lưu email chữ thường, luôn gán CUSTOMER ở máy chủ, kiểm tra email trùng bằng unique index không phân biệt hoa thường trong PostgreSQL và băm mật khẩu bằng Argon2id. `/api/v1/auth/me` cấp CSRF token ký; POST đăng ký yêu cầu cookie, `X-CSRF-Token` và Origin đúng với `APP_ORIGIN`. Lỗi validation trả trường và thông báo tiếng Việt.

Sau đăng ký, giao diện mở `/login`, báo đăng ký thành công và giữ `next` chỉ khi đó là đường dẫn nội bộ. `/login` xác thực tài khoản CUSTOMER qua API. Sau khi đăng nhập, trang chủ hiển thị tên khách kể cả sau khi tải lại; khách có thể đăng xuất từ trang chủ.

Với môi trường kiểm thử, trỏ `TEST_DATABASE_URL` đến một DB PostgreSQL cô lập đã được migrate. Bộ API chỉ dọn các email bắt đầu bằng `nh03-` và không reset DB. Chạy các ca liên quan:

```sh
cd backend
npm run migrate
npm test -- tests/registration.test.ts
npm run typecheck
npm run build
cd ../frontend
BASE_URL=http://localhost:5173 npm test -- tests/registration.spec.ts
npm run typecheck
npm run build
```

### Kết quả NH-03

Ngày 15-12-2026, dùng Node 24.24.0, PostgreSQL 17.7 trong cluster riêng ở cổng 55432 và Chromium 1200. Migration chạy trên DB sạch. Backend có 8/8 test đạt (2 health, 6 đăng ký); Playwright có 3/3 test đăng ký đạt; kiểm tra kiểu và build cả backend/frontend đạt. Vì máy host không có lệnh `npm`, các lệnh được gọi qua portable npm CLI: `node $npmCli ...`, với `$npmCli` trỏ tới `%TEMP%\nh-runtime-1215\package\bin\npm-cli.js`. Playwright chạy tại `http://127.0.0.1:5174` để tránh đụng máy chủ đang dùng cổng 5173. Không dùng hoặc thay đổi DB có sẵn.

Chưa xác minh Docker Compose hoặc cookie Secure qua HTTPS thật vì môi trường kiểm thử không có Docker Engine. NH-04 bổ sung kiểm thử Secure cookie bằng cấu hình `APP_ORIGIN` HTTPS.

## NH-04 · Đăng nhập và phiên khách

`POST /api/v1/auth/login` nhận email và mật khẩu, chuẩn hóa email, xác minh Argon2id và chỉ cấp phiên cho CUSTOMER. Tài khoản ADMIN nhận cùng lỗi 401 với thông tin đăng nhập sai. Mã phiên 256-bit ngẫu nhiên chỉ gửi trong cookie `NH_SESSION`; PostgreSQL lưu SHA-256 của mã cùng hạn tuyệt đối 7 ngày. Cookie đặt `HttpOnly`, `SameSite=Lax`, `Path=/api/v1`, và `Secure` khi `APP_ORIGIN` hoặc kết nối có HTTPS. `GET /auth/me` đọc người dùng từ phiên DB và luân phiên token CSRF. Đăng nhập và đăng xuất yêu cầu token CSRF cùng Origin của ứng dụng; khi phiên đổi, token CSRF cũng đổi. `POST /auth/logout` thu hồi phiên, hết hạn cookie và cấp token CSRF mới.

Đích `next` được dùng chỉ khi là URL cùng nguồn có đường dẫn nội bộ. Thử đăng nhập sai trả lỗi tiếng Việt chung; chính sách cho phép 5 lần sai trong cửa sổ 15 phút cho mỗi IP nguồn và mỗi email chuẩn hóa, lần kế tiếp trả 429. Bộ đếm hiện ở bộ nhớ từng tiến trình, nên tự mất khi backend khởi động lại và không được chia sẻ giữa nhiều bản backend; đây là giới hạn của bản MVP.

Kiểm thử dùng PostgreSQL riêng, không dùng DB vận hành. PowerShell với DB `nh04_clean_test` đã tạo/migrate:

```powershell
$env:DATABASE_URL = "postgresql://postgres@127.0.0.1:54440/nh04_clean_test"
$env:TEST_DATABASE_URL = $env:DATABASE_URL
cd backend
npm run generate
npm run migrate
npm run seed:shipping
npm test
npm run typecheck
npm run build
```

Để chạy Playwright, khởi động backend với `APP_ORIGIN=http://127.0.0.1:5173`, `SESSION_SECRET` thử nghiệm và cùng `DATABASE_URL`, rồi khởi động Vite. Đặt `BASE_URL=http://127.0.0.1:5173` và `CHROMIUM_PATH` tới Chromium cài sẵn trước khi chạy:

```powershell
cd frontend
npm run typecheck
npm run build
npm test
```

### Kết quả NH-04

Ngày 15-12-2026, dùng Node 24.24.0, PostgreSQL 17.7 trong cluster tạm ở cổng 54441 và DB mới `nh04_reviewfix`, cùng Chromium 1200. Đã tạo client Prisma, áp dụng đủ bốn migration trên DB sạch, chạy seed vùng giao; backend đạt 25/25 Vitest/Supertest tests, gồm đăng nhập, role, CSRF và Origin, xoay token, cookie Secure, hết hạn, đăng xuất với cookie cũ, throttling theo IP/email và OpenAPI. Backend typecheck/build đạt. Toàn bộ frontend suite đạt 12/12 Playwright tests và typecheck/build, gồm form đăng nhập, thông báo lỗi, giữ phiên sau tải lại, đăng xuất và đích nội bộ. Do máy host không có lệnh `npm`, các lệnh chạy qua portable npm CLI `%TEMP%\nh-runtime-1215\package\bin\npm-cli.js`. Mọi ghi dữ liệu thử nghiệm chỉ tới DB `nh04_reviewfix`; test tự dọn tài khoản có tiền tố `nh04-`.

Chưa chạy `docker compose up --build` vì môi trường không có Docker Engine. Thử Secure cookie qua cấu hình HTTPS trong kiểm thử API; chưa kiểm tra qua reverse proxy TLS thật.

## Kết quả NH-01

Đã kiểm tra cấu hình Compose với tệp mẫu. Trên Windows dùng Node 24, PostgreSQL 17.7 cô lập và Edge, đã chạy thành công migration hai lần, build và kiểm tra kiểu hai ứng dụng, hai ca Vitest/Supertest (200, 503) và một ca Playwright (proxy thật, giả lập 503 rồi khôi phục proxy). Đã dừng và khởi động lại PostgreSQL thật, kiểm tra qua proxy thấy HTTP 200 → 503 → 200. Máy kiểm thử thiếu Docker Engine nên chưa xác minh build image, khởi động Compose, tự tải lại trong container hay độ bền volume. Phần T20 về seed, mật khẩu, phí và upload thuộc các ticket sau.
## Kết quả nghiệm thu NH-34

Ngày 20-12-2026, trên Node 24.24.0, PostgreSQL 17.7 cô lập và Chromium 1200. Backend đã chạy `npm run generate`, `npm run typecheck`, `npm run build` và bộ Vitest/Supertest tuần tự `npm test -- --reporter=dot --maxWorkers=1 --no-file-parallelism`: 88/88 test đạt trong 17 file. Frontend đã chạy `npm run typecheck`, `npm run build` và unit tests: 7/7 đạt. Auth regression là một phần trong bộ backend, đạt 28/28 test trong 4 file. Seed demo chạy hai lần trên DB nghiệm thu sạch; dữ liệu được xác nhận gồm 1 admin, 5 khách hàng, 5 danh mục, 20 mẫu hoa, 10 đơn và 3 vùng giao. Health, danh mục, OpenAPI và Swagger trả HTTP 200. Không dùng DB vận hành.

Đã sửa lỗi JSX ở trang tài khoản, kiểu asset Vite, kiểm tra null của giỏ, quyền middleware cho API công khai, cập nhật mẫu chỉ có ảnh, dữ liệu seed, schema danh mục và CSRF khi nhiều yêu cầu đọc phiên chạy đồng thời. Toàn bộ Playwright suite đạt 33/33, không lỗi hoặc bỏ qua, chạy với API thật trên DB PostgreSQL nghiệm thu riêng. Môi trường Playwright dùng `NODE_ENV=test`, `APP_ORIGIN`, `SESSION_SECRET` thử nghiệm hợp lệ dài ít nhất 32 ký tự, cùng `DATABASE_URL`/`TEST_DATABASE_URL` trỏ tới PostgreSQL cô lập; dữ liệu demo đã được seed hai lần. Ca T19 kiểm tra 22 trang và trang 404 ở bốn kích thước 390, 768, 1024 và 1440 px; điều hướng Tab/Enter ở trang đăng nhập khách và admin; trạng thái loading, empty, lỗi mạng và retry; 8 sản phẩm nổi bật, 8 sản phẩm mới và tối đa 4 sản phẩm liên quan; cùng các luồng giỏ hàng, Mua ngay, đặt COD và hủy đơn dùng API thật.

Backend preview đang chạy tại `http://127.0.0.1:3000`, frontend tại `http://127.0.0.1:5174` với dữ liệu demo cô lập. Máy kiểm thử không có Docker CLI/Engine đang chạy hoặc daemon; Docker Compose không kết nối được tới Docker Engine. Vì vậy `docker compose up --build` và T20 (khởi tạo, seed, thay đổi dữ liệu, tạo lại container và xác nhận volume) chưa thể xác minh. Đây chưa phải nghiệm thu toàn bộ; Issue #34 vẫn mở.
