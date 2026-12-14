# Yêu cầu MVP — Website bán hoa

**SRS 1.0 · Đã chốt qua 4 vòng, Q1–Q62.** Mục tiêu vừa học lập trình vừa hướng tới kinh doanh thực tế. Bắt đầu từ [hướng dẫn bàn giao](BAT-DAU.md).

## 1. Mục tiêu và vai trò

- **Khách vãng lai** xem sản phẩm, thêm và sửa giỏ tạm trên trình duyệt, tạo tài khoản và đăng nhập. Giữ giỏ khi chuyển sang đăng nhập để đặt hàng.
- **Khách đã đăng nhập** quản lý giỏ, đặt đơn và xem lại đơn của chính mình. Bắt buộc đăng nhập trước khi đặt đơn.
- **Quản trị viên** đăng nhập qua trang quản trị, quản lý sản phẩm và xử lý đơn hàng.

## 2. Chức năng trong phạm vi

| Mã | Chức năng | Yêu cầu |
|---|---|---|
| KH-00 | Trang chủ | Đầu trang có logo, menu, tìm kiếm, tài khoản và giỏ. Tiếp theo là banner có nút khám phá, danh mục, tối đa 8 mẫu nổi bật do admin chọn và 8 mẫu mới nhất. Chân trang có liên hệ, địa chỉ và mạng xã hội. Banner và chân trang cấu hình cố định. |
| KH-01 | Danh sách sản phẩm | Hiển thị ảnh, tên và giá. Tìm theo tên, lọc theo danh mục và khoảng giá, sắp xếp giá tăng/giảm hoặc mới nhất. Mỗi trang tối đa 12 sản phẩm. |
| KH-02 | Chi tiết sản phẩm | Hiển thị ảnh, tên, mô tả, giá và tình trạng còn hàng. Khách chọn số lượng rồi thêm vào giỏ. Cửa hàng bán đúng mẫu hiển thị, không có tùy chọn đổi hoặc thay hoa. |
| KH-03 | Tài khoản khách | Đăng ký bằng họ tên, email duy nhất, mật khẩu và xác nhận mật khẩu. Đăng nhập, đăng xuất, xem và sửa hồ sơ, đổi mật khẩu. Bắt buộc bổ sung và lưu điện thoại khi đặt lần đầu. Hồ sơ có một địa chỉ mặc định, có thể sửa khi đặt. Địa chỉ người nhận quà chỉ lưu trong đơn. |
| KH-04 | Giỏ hàng | Xem sản phẩm đã chọn, đổi số lượng, xóa sản phẩm và xem tiền hàng. Số lượng phải là số nguyên dương và không vượt tồn kho khi đặt đơn. |
| KH-05 | Đặt đơn | Bắt buộc đăng nhập. Lấy tên và điện thoại người đặt từ hồ sơ. Nhập tên và điện thoại người nhận hoặc chọn “Người nhận là tôi” để tự điền. Chọn FL, LC hoặc TL và nhập địa chỉ chi tiết. Lời nhắn trên thiệp và ghi chú cho cửa hàng là hai trường tùy chọn riêng. |
| KH-06 | Thanh toán và ngày giao | Chọn ngày giao mong muốn từ hôm nay đến 30 ngày sau, tính cả hai mốc. Chỉ dùng COD, lưu vào đơn và hiển thị “Người nhận sẽ thanh toán khi nhận hoa” trước khi xác nhận. |
| KH-07 | Xác nhận và lịch sử đơn | Sau khi đặt thành công, hiển thị mã đơn, sản phẩm, số lượng, số tiền và trạng thái. Khách xem lại các đơn của mình trong tài khoản. |
| QT-01 | Đăng nhập quản trị | Có trang đăng nhập quản trị. Kiểm tra quyền quản trị ở máy chủ cho mọi thao tác quản trị. Không mở đăng ký tài khoản quản trị công khai. |
| QT-02 | Quản lý sản phẩm | Xem, thêm, sửa và ẩn/hiện. Mỗi sản phẩm có mã tự sinh, tên, một danh mục, mô tả, đúng một ảnh, giá, số bó có thể bán, trạng thái hiển thị và tùy chọn đánh dấu nổi bật. |
| QT-03 | Quản lý đơn hàng | Xem danh sách, chi tiết người đặt, người nhận, địa chỉ, lời nhắn, ghi chú, sản phẩm, số lượng và tổng tiền. Quản trị viên cập nhật theo thứ tự **Chờ xác nhận → Đang xử lý → Đang giao → Hoàn thành**. |
| QT-04 | Danh mục | Quản trị viên thêm, sửa, ẩn và hiện danh mục. |
| QT-05 | Tổng quan | Tổng tiền hàng của đơn hoàn thành, số đơn chờ xác nhận, tổng số sản phẩm, số sản phẩm tồn bằng 0 và 5 đơn mới nhất. |
| QT-06 | Khách hàng | Chỉ xem danh sách, thông tin cần thiết và lịch sử mua của từng khách. |
| QT-07 | Phí giao | Chỉ sửa phí của FL, LC, TL. Mức mới áp dụng cho đơn tạo sau khi sửa. |
| KH-08 | Hủy đơn | Khách hủy đơn của mình khi Chờ xác nhận. Quản trị viên được hủy khi Chờ xác nhận hoặc Đang xử lý. Đơn chuyển sang Đã hủy và hoàn tồn đúng một lần. |

## 3. Quy tắc đơn hàng

- Lưu ba vùng FL, LC, TL trong cơ sở dữ liệu. Phí ban đầu mỗi vùng là 0 đồng. Lưu phí theo vùng tại lúc đặt. Hiển thị phí giao và tổng bằng tiền hàng cộng phí giao.
- Giỏ localStorage tách theo khách vãng lai và từng tài khoản. Gộp giỏ vãng lai khi đăng nhập, giữ giỏ tài khoản riêng khi đăng xuất. Giỏ không giữ tồn. Đặt từ giỏ thành công xóa các dòng đã đặt. Mua ngay chỉ đặt mẫu đang xem và giữ nguyên giỏ.
- Mẫu đang hiện có tồn bằng 0 vẫn xuất hiện với nhãn Hết hàng và khóa nút mua. Ẩn danh mục ngừng hiển thị và bán toàn bộ mẫu bên trong. Hiện lại danh mục giữ trạng thái riêng của từng mẫu. Không xóa vĩnh viễn mẫu hoặc danh mục.
- Khách muốn sửa đơn phải hủy khi còn Chờ xác nhận và đặt lại. Admin được sửa thông tin người nhận và địa chỉ khi Chờ xác nhận hoặc Đang xử lý. Khóa sản phẩm và giá trị đơn sau khi tạo.
- Từ Đang giao có thể chuyển sang Giao thất bại. Admin có thể chuyển lại sang Đang giao để giao lại. Giao thất bại không tự hoàn tồn.
- **Sản phẩm:** mỗi mẫu hoa được bán như một mặt hàng riêng. Sản phẩm hết hàng hoặc bị ẩn không thể đặt. Không có tùy chọn thay thành phần của mẫu hoa.
- Máy chủ kiểm tra giá, phí, trạng thái bán và tồn ngay khi tạo đơn. Trừ tồn trong cùng giao dịch kể cả giao ngày tương lai. Thiếu hàng thì từ chối toàn bộ đơn và yêu cầu sửa giỏ.
- **Lịch sử đơn:** lưu tên và đơn giá của từng mặt hàng tại thời điểm đặt. Việc sửa giá hoặc ẩn sản phẩm sau này không làm đổi đơn cũ.
- **Quyền truy cập:** khách chỉ xem đơn của mình. Mật khẩu được băm và không lưu dạng văn bản thường.

### Các quyết định bổ sung ở vòng 3

- Admin chỉ sửa tên, điện thoại người nhận và địa chỉ chi tiết trong cùng vùng trước khi giao. Đổi vùng cần hủy hợp lệ và đặt lại.
- Từ Giao thất bại, admin có thể giao lại hoặc chuyển sang Đã đóng sau giao thất bại. Khi đóng phải chọn hoàn tồn hoặc không hoàn tồn theo tình trạng hoa. Đóng là bước cuối, không tính doanh thu.
- Ghi lịch sử từ lúc tạo đơn và mỗi lần đổi trạng thái, gồm trạng thái, thời điểm, người thực hiện, ghi chú tùy chọn. Khách xem tiến trình đơn của mình. Chỉ admin xem ghi chú nội bộ.
- Lưu mã, tên, đơn giá, số lượng, thành tiền từng dòng, phí giao, người đặt, người nhận và địa chỉ tại lúc đặt. Sửa hồ sơ hoặc danh mục sản phẩm không làm thay đổi đơn đã tạo.
- Nếu giá hoặc phí giao thay đổi, dừng tạo đơn, hiển thị giá mới và yêu cầu xác nhận lại. Khóa nút trong khi gửi. Backend dùng Idempotency-Key để một lần đặt gửi lại chỉ sinh một đơn và trừ tồn một lần.

## 4. Ngoài phạm vi MVP

- Thanh toán trực tuyến, cổng thanh toán, đối soát và hoàn tiền.
- Quản lý lịch, khung giờ và sức chứa giao hàng. Lọc hoa theo màu hoặc loại.
- Đặt hàng không cần tài khoản và thông báo tự động qua email, SMS hoặc Zalo. Xác nhận đơn hiển thị trên web.
- Đổi trả, hoàn tiền, khôi phục mật khẩu qua email, OTP và đăng nhập mạng xã hội.
- Yêu thích, khuyến mãi, tích điểm, biến thể bó hoa và phân quyền nhân viên chi tiết.

## 5. Yêu cầu chạy bằng Docker

- Dùng **Docker Compose**. Giao diện React, Vite, TypeScript và Tailwind CSS. Backend monolith Node.js, Express, TypeScript và Prisma. Một cơ sở dữ liệu PostgreSQL. Dùng Playwright cho kiểm thử giao diện.
- Bàn giao **Dockerfile**, **compose.yaml**, **.env.example** và **README** hướng dẫn thiết lập, khởi tạo dữ liệu và cổng truy cập.
- Sau khi chuẩn bị tệp môi trường theo README, chạy bằng lệnh `docker compose up --build`. Các bước khởi tạo bảng và tạo tài khoản quản trị ban đầu phải có hướng dẫn rõ ràng.
- Lưu PostgreSQL và ảnh sản phẩm bằng volume để dừng hoặc tạo lại container vẫn giữ dữ liệu. Dùng biến môi trường cho mật khẩu và cấu hình nhạy cảm. Không đưa thông tin đăng nhập thật vào mã nguồn.
- Có dữ liệu mẫu tối thiểu để chạy thử luồng xem hoa, đặt đơn và xử lý đơn. Có thể dùng các ảnh mẫu có sẵn trong thư mục `prototype/`.

### Kiến trúc và vận hành

- Monorepo gồm frontend/ và backend/ với Dockerfile riêng, docs/, prototype/, compose.yaml, .env.example và README.md tại gốc. Frontend tổ chức theo components, pages, layouts, features, hooks, services và types. Backend có prisma/ và src/ gồm modules (auth, users, products, categories, orders, shipping, dashboard), middlewares, config, utils. Giao tiếp REST API, kiểm tra đầu vào bằng Zod.
- Ba dịch vụ phát triển gồm frontend (5173), backend (3000) tự tải lại khi sửa mã và postgres chỉ trong mạng Docker. Volume postgres_data và product_images. Máy chạy chỉ cần Docker có Compose. Adminer tùy chọn qua profile phát triển tại localhost:8080.
- Tạo admin đầu tiên từ email và mật khẩu trong biến môi trường khi khởi tạo database. Lần chạy sau giữ mật khẩu hiện có. Dữ liệu demo tách riêng, chạy lại không trùng. Bộ demo có tổng cộng 1 admin, 5 khách, 5 danh mục, 20 mẫu hoa, 10 đơn và 3 vùng.

### Dữ liệu và xác thực

- Tám bảng gồm users, sessions, categories, products, shipping_zones, orders, order_items và order_status_history. ID số tự tăng. Mã hiển thị theo ID như SP000001, DH000001, DM000001, chấp nhận khoảng trống.
- Bảng users chung cho CUSTOMER và ADMIN. Đăng ký công khai chỉ tạo CUSTOMER. Hai trang đăng nhập /login và /admin/login. Backend kiểm tra vai trò và quyền sở hữu ở từng API.
- Chuẩn hóa email thành chữ thường, duy nhất. Mật khẩu tối thiểu 10 ký tự, băm Argon2id. Đổi mật khẩu cần mật khẩu hiện tại và thu hồi các phiên cũ. Giới hạn lần đăng nhập sai và bảo vệ CSRF.
- Phiên lưu trong PostgreSQL, khách 7 ngày, admin 8 giờ. Cookie HttpOnly, SameSite và Secure trên HTTPS.

## 6. Quy tắc bổ sung và nghiệm thu vòng 4

- Tìm tên không phân biệt hoa thường và dấu tiếng Việt. Chi tiết hiển thị tình trạng còn/hết, ẩn số tồn thực tế. Tối đa 4 mẫu liên quan cùng danh mục, loại mẫu hiện tại.
- Hoàn thành đơn COD yêu cầu admin xác nhận đã thu đủ tổng tiền. Doanh thu chỉ cộng tiền hàng đơn hoàn thành, loại phí giao.
- Khách hủy có thể bỏ trống lý do. Admin bắt buộc nêu lý do khi hủy, đánh dấu giao thất bại hoặc đóng sau thất bại. Lý do nội bộ chỉ hiển thị cho admin.
- Mỗi mẫu có đúng một ảnh. Sharp xử lý và lưu WebP. Quy tắc ảnh, 22 trang và bộ lọc trong [UI/UX](docs/03-UI.md).
- Các phụ lục về [dữ liệu](docs/02-DATA.md), [API và kiểm tra đầu vào](docs/04-API.md) và [nghiệm thu](docs/05-QA.md) là thành phần của đặc tả. Bàn giao mã chạy được cùng hướng dẫn, tài liệu API và kết quả kiểm thử thực tế.

Mẫu HTML hiện có trong `prototype/index.html` dùng để tham khảo bố cục. Nếu luồng mẫu khác tài liệu này, dùng tài liệu này làm chuẩn.
