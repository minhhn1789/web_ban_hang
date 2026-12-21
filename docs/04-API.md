# Hợp đồng REST · /api/v1

Các đường dẫn bên dưới tương đối với /api/v1. JSON UTF-8, trừ upload multipart. id là số, code là mã hiển thị. Ngày YYYY-MM-DD, thời điểm ISO 8601 kèm múi giờ. Tiền số nguyên VND. Tạo mới trả 201, đọc và cập nhật 200. Phiên và CSRF theo [kiến trúc](01-ARCH.md). Cung cấp OpenAPI và Swagger UI /api/docs trong development, mô tả đầy đủ schema, cookie, header, mẫu và lỗi.

```json
{"success":true,"data":[{"id":1,"name":"Hồng Ban Mai","price":490000}],"meta":{"page":1,"pageSize":12,"total":1,"totalPages":1}}
```

```json
{"success":false,"error":{"code":"OUT_OF_STOCK","message":"Sản phẩm không đủ số lượng.","fields":{"items.0.quantity":"Vui lòng giảm số lượng."}}}
```

meta dùng cho danh sách phân trang. page bắt đầu 1. Thứ tự mặc định mới nhất, thêm id để ổn định nếu trùng. 400 sai cú pháp, 422 VALIDATION_ERROR, 401 UNAUTHENTICATED, 403 FORBIDDEN hoặc CSRF_INVALID, 404 NOT_FOUND cả khi hỏi đơn người khác, 409 xung đột, 413 ảnh quá lớn, 415 sai loại ảnh, 429 quá nhiều lần thử, 500 lỗi nội bộ. Lỗi tiếng Việt, không trả stack trace.

## Tài khoản

| Method và path | Quyền | Đầu vào → data |
|---|---|---|
| POST /auth/register | Công khai | fullName,email,password,confirmPassword → id,fullName,email. Email trùng trả 409. |
| POST /auth/login | Công khai | email,password + CSRF và Origin cùng nguồn → user CUSTOMER, đặt cookie phiên 7 ngày; sai email/mật khẩu hoặc sai vai trò cùng trả 401 |
| GET /admin/auth/csrf | Công khai | Cấp hoặc dùng lại csrfToken còn hiệu lực và cookie HttpOnly NH_ADMIN_CSRF có Path=/api/v1/admin trước đăng nhập quản trị. |
| GET /admin/auth/me | Công khai | → user ADMIN hiện tại hoặc null. Phiên CUSTOMER không được coi là phiên quản trị. |
| POST /admin/auth/login | Công khai | email,password + CSRF riêng và Origin cùng nguồn → user ADMIN, đặt NH_SESSION Path=/api/v1; thời hạn tuyệt đối 8 giờ. Sai email/mật khẩu hoặc sai vai trò cùng trả 401. |
| POST /admin/auth/logout | ADMIN, CSRF riêng và Origin cùng nguồn | Thu hồi phiên quản trị và xóa cookie phiên. |
| GET /auth/me | Công khai | Đọc phiên và cấp hoặc dùng lại token CSRF còn hiệu lực → user gồm id,fullName,email,role hoặc null, csrfToken |
| POST /auth/logout | Khách đăng nhập, CSRF và Origin cùng nguồn | Hủy phiên hiện tại, xóa cookie và xoay token CSRF → loggedOut |
| POST /auth/change-password | Khách đăng nhập, CSRF và Origin cùng nguồn | currentPassword,newPassword,confirmPassword → loggedOut. Mật khẩu mới tối thiểu 10 ký tự, không trim; mật khẩu hiện tại sai trả 401 và giữ phiên. Thành công cập nhật hash và thu hồi mọi phiên trong cùng giao dịch, gồm phiên hiện tại. |
| GET /profile | Khách đăng nhập | → id,fullName,email,phone,defaultAddress,defaultZoneId |
| PATCH /profile | Khách đăng nhập | fullName,phone,defaultAddress,defaultZoneId từng phần → hồ sơ đã lưu |

`GET /profile` và `PATCH /profile` luôn suy ra tài khoản từ phiên; không nhận `userId`, `email` hoặc `role` từ trình duyệt. Email chỉ đọc. Điện thoại khi cập nhật phải gồm 10 chữ số bắt đầu bằng 0. Địa chỉ mặc định dài 5–255 ký tự và phải đi cùng `defaultZoneId` của một vùng FL, LC hoặc TL đang tồn tại; có thể xóa địa chỉ bằng cách gửi cả hai trường là `null`.

## Danh mục công khai

| Method và path | Query → data |
|---|---|
| GET /products | q,categoryId,minPrice,maxPrice,sort=newest/priceAsc/priceDesc,featured,page → danh sách 12/trang. Trang chủ lấy tối đa 8 mỗi nhóm. |
| GET /products/:id | → thẻ sản phẩm, description và related tối đa 4 thẻ |
| GET /categories | → chỉ danh mục đang hiện, mỗi mục id,name,code (`DM000001`; mã ghép ID và đệm tối thiểu 6 chữ số) |
| GET /shipping-zones | → `{success:true,data:[{id,code,fee}]}` của ba vùng theo thứ tự FL, LC, TL. Khi PostgreSQL lỗi trả 503 `DATABASE_UNAVAILABLE`. |

Thẻ gồm id,code,name,price,imageUrl,category,inStock,isFeatured. Không trả stock cho khách. Áp điều kiện hiện của cả danh mục và mẫu cho mọi truy vấn công khai. Tìm tên chuẩn hóa dấu và hoa thường ở cả hai phía trước phân trang. Giá lọc tính cả hai đầu.

## Đơn hàng của khách đăng nhập

| Method và path | Dữ liệu |
|---|---|
| POST /orders/preview | items và zoneId → lines,subtotal,shippingFee,total. Không ghi đơn. |
| POST /orders | Body dưới đây và header Idempotency-Key → chi tiết đơn. Lặp hợp lệ trả 200 cùng đơn. |
| GET /orders | page → các đơn của tôi gồm id,code,status,createdAt,deliveryDate,total |
| GET /orders/:id | → chi tiết đơn của tôi |
| POST /orders/:id/cancel | reason tùy chọn → đơn sau hủy |

Ví dụ tạo đơn, ngày chỉ minh họa. Khi triển khai chọn ngày hợp lệ theo đồng hồ cửa hàng. Điện thoại người đặt lấy từ hồ sơ sau khi lưu. Không gửi userId hoặc role để thay mặt người khác.

```json
{
  "items":[{"productId":1,"quantity":2,"expectedUnitPrice":490000}],
  "zoneId":1,"expectedShippingFee":0,"expectedTotal":980000,
  "recipientName":"Nguyễn An","recipientPhone":"0900000000",
  "address":"Địa chỉ giao mẫu","deliveryDate":"2026-12-20",
  "cardMessage":"Chúc mừng sinh nhật!","shopNote":"","paymentMethod":"COD"
}
```

Preview chỉ cần productId và quantity trên mỗi dòng. Phản hồi lines gồm productId,code,name,quantity,unitPrice,lineTotal. Chi tiết đơn gồm tóm tắt, buyerName,buyerPhone,recipientName,recipientPhone,address,zoneCode,cardMessage,shopNote,paymentMethod,lines,subtotal,shippingFee,history. Lịch sử khách chỉ trả trạng thái và thời điểm. Admin được xem thêm actor,reason,internalNote,restocked và paidAt.

Nếu giá hoặc phí thay đổi trả 409 PRICE_CHANGED kèm error.current chứa preview mới, không tạo đơn. Thiếu hàng hoặc mẫu bị ẩn trả 409 OUT_OF_STOCK hoặc PRODUCT_UNAVAILABLE kèm mã mẫu. Trùng khóa khác nội dung trả 409 IDEMPOTENCY_CONFLICT. Gửi lại khi mất phản hồi dùng cùng khóa và cùng nội dung. Quy tắc giao dịch trong [thiết kế dữ liệu](02-DATA.md).

## Quản trị · Chỉ ADMIN

Mọi danh sách quản trị phân trang nhận page, trả 10 dòng và meta. Ba vùng trả cùng một lần. PATCH chỉ chấp nhận các trường cho phép.

| Method và path | Đầu vào → kết quả |
|---|---|
| GET /admin/dashboard | → revenue,pendingOrders,productCount,outOfStockCount,recentOrders |
| GET /admin/products | ADMIN; q (tên/mã),categoryId,visible,outOfStock,page → tối đa 10 mẫu gồm id,code,imageUrl,categoryId,categoryName,name,description,price,stock,isVisible,isFeatured,version và meta |
| POST /admin/products | ADMIN + CSRF riêng và Origin cùng nguồn; multipart name,categoryId,description,price,stock,image,isVisible,isFeatured → sản phẩm (201). Một ảnh JPG/JPEG/PNG/WebP tối đa 5 MB, xác thực nội dung và giải mã bằng Sharp, xoay theo EXIF, giữ tỷ lệ trong 1200×1200 và lưu WebP dưới khóa UUID. Mã SP ghép ID không cắt số. |
| GET /admin/products/:id | → đầy đủ dữ liệu form và version |
| PATCH /admin/products/:id | ADMIN + CSRF riêng và Origin cùng nguồn; JSON cho metadata hoặc multipart khi thay ảnh, bắt buộc version cùng ít nhất một trường thay đổi → sản phẩm mới. Chỉ cập nhật khi `id` và `version` hiện tại cùng khớp; tăng version khi thành công. Version cũ trả 409 STALE_PRODUCT và không ghi đè tồn. Giữ ảnh cũ nếu không thay; lỗi xử lý hoặc ghi DB không làm mất ảnh cũ và dọn ảnh mới đã ghi. Sau khi thay thành công chỉ xóa ảnh cũ nếu không còn mẫu nào tham chiếu. |
| GET /admin/categories | q (tên hoặc mã),visible=true/false,page → 10 mục/trang gồm id,code,name,isVisible và meta. |
| POST /admin/categories | ADMIN + CSRF riêng và Origin cùng nguồn; name,isVisible? → danh mục (201). Tên được trim, dài 2–100 ký tự; mặc định hiện. |
| PATCH /admin/categories/:id | ADMIN + CSRF riêng và Origin cùng nguồn; name hoặc isVisible → danh mục. Ẩn chỉ đổi trạng thái nhóm, không đổi trạng thái hiển thị riêng của mẫu. |
| GET /admin/orders | q (mã, tên, điện thoại),status,orderedDate,deliveryDate,page → tóm tắt kèm người đặt/nhận |
| GET /admin/orders/:id | → chi tiết quản trị |
| PATCH /admin/orders/:id/status | expectedStatus,status và các trường điều kiện dưới đây → chi tiết mới |
| PATCH /admin/orders/:id/recipient | expectedStatus,recipientName,recipientPhone,address → chi tiết mới. Chỉ cập nhật nguyên tử khi expectedStatus khớp PENDING hoặc PROCESSING hiện tại; cấm đổi vùng. |
| GET /admin/customers | q tìm tên/email/điện thoại và registeredDate theo ngày cửa hàng (Asia/Ho_Chi_Minh) trước phân trang 10 dòng → id,fullName,email,phone,createdAt. Chỉ CUSTOMER. |
| GET /admin/customers/:id | page → hồ sơ CUSTOMER chỉ đọc và các đơn liên quan, phân trang 10 dòng. Chỉ xuất trường hồ sơ được phép, không có thông tin xác thực. |
| GET /admin/shipping-zones | → ba vùng FL, LC, TL theo thứ tự, mỗi vùng gồm id,code,fee |
| PATCH /admin/shipping-zones/:id | ADMIN + CSRF riêng và Origin cùng nguồn; chỉ nhận `{fee}` là số nguyên không âm trong giới hạn PostgreSQL `Int`. Không thể đổi mã hoặc thêm/xóa vùng. Phí mới chỉ áp dụng vào đơn tạo sau khi lưu; đơn đã chốt giữ phí đã lưu. |

Ảnh mẫu đã xử lý được phục vụ tại `GET /images/{imageKey}` với MIME `image/webp`. Máy chủ chỉ trả tệp có khóa đang được tham chiếu từ sản phẩm. Nếu ghi sản phẩm thất bại sau khi ghi ảnh, máy chủ xóa tệp mới.

Trạng thái theo [máy trạng thái](02-DATA.md). expectedStatus phải khớp khi ghi. Sai bước trả 409 INVALID_TRANSITION. internalNote tùy chọn. reason bắt buộc khi admin chuyển CANCELLED, DELIVERY_FAILED hoặc CLOSED_FAILED. CLOSED_FAILED bắt buộc restock kiểu boolean, kể cả false. COMPLETED bắt buộc paidConfirmed=true. Không cho khách đọc ghi chú nội bộ qua bất kỳ API nào.

## Validation · Cả giao diện và Zod ở máy chủ

| Trường | Điều kiện |
|---|---|
| Họ tên, tên danh mục | 2–100 ký tự sau trim |
| Email, mật khẩu mới | Email hợp lệ, chuẩn hóa chữ thường. Mật khẩu ≥10 ký tự, khớp xác nhận, không tự trim mật khẩu |
| Điện thoại | Chuỗi đúng 10 chữ số, bắt đầu 0 |
| Địa chỉ | 5–255 ký tự |
| Tên mẫu, mô tả | Tên 2–150, mô tả bắt buộc tối đa 5.000 ký tự |
| Lời thiệp, ghi chú | Tối đa 500 ký tự mỗi trường. Lý do bắt buộc không được chỉ có khoảng trắng |
| Giá và số lượng | Số nguyên dương. Giỏ đặt ít nhất một dòng, kiểm tra tổng lượng theo mẫu |
| Tồn, phí | Số nguyên không âm |
| Vùng và ngày | Vùng tồn tại, ngày thực từ hôm nay đến hôm nay +30 theo giờ cửa hàng |
| Ảnh | Một JPG/JPEG, PNG hoặc WebP ≤5 MB. Kiểm tra nội dung thực, giải mã bằng Sharp, giữ tỷ lệ trong 1200×1200, xuất WebP. Giữ ảnh cũ khi cập nhật lỗi. |
