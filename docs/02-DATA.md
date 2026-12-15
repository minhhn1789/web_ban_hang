# PostgreSQL · Thiết kế logic

Chín bảng nghiệp vụ. Mỗi bảng có id số tự tăng, created_at timestamptz. Thêm updated_at cho bản ghi có sửa. Dấu ? biểu thị cho phép null. Tiền dùng số nguyên VND, đề xuất bigint, kiểm tra giới hạn số nguyên an toàn khi truyền JSON. Ngày giao dùng DATE theo ngày cửa hàng. Lưu thời điểm theo UTC. Mã SP, DM, DH ghép ID đệm ít nhất 6 chữ số, không cắt ID dài.

```mermaid
erDiagram
 USERS ||--o{ SESSIONS : owns
 USERS ||--o{ ORDERS : places
 CATEGORIES ||--o{ PRODUCTS : contains
 SHIPPING_ZONES ||--o{ ORDERS : serves
 ORDERS ||--|{ ORDER_ITEMS : includes
 PRODUCTS ||--o{ ORDER_ITEMS : references
 ORDERS ||--|{ ORDER_STATUS_HISTORY : records
 USERS ||--o{ ORDER_STATUS_HISTORY : acts
```

## Từ điển dữ liệu

| Bảng | Cột chính và ràng buộc |
|---|---|
| users | full_name, email chuẩn hóa UNIQUE, password_hash, role CUSTOMER/ADMIN, phone?, default_address?, default_zone_id? FK shipping_zones. Địa chỉ và vùng mặc định đi cùng nhau. |
| sessions | user_id FK users, token_hash UNIQUE, expires_at. Index user_id và expires_at. |
| categories | name, is_visible boolean. Chỉ ẩn/hiện. |
| products | category_id FK categories, name (2–150), description (bắt buộc, tối đa 5.000), image_key (khóa WebP do máy chủ sinh), price > 0, stock int ≥ 0, is_visible, is_featured, version int cho cập nhật tồn. Index category_id và created_at. |
| shipping_zones | code UNIQUE thuộc FL, LC, TL, fee ≥ 0 mặc định 0, created_at, updated_at. Khóa sửa mã. |
| orders | user_id FK users, zone_id FK shipping_zones, zone_code, buyer_name, buyer_phone, recipient_name, recipient_phone, address, delivery_date, card_message?, shop_note?, payment_method COD, subtotal, shipping_fee, total, status, paid_at?, idempotency_key, request_hash. UNIQUE(user_id,idempotency_key). Index (user_id,created_at), (status,delivery_date), created_at. |
| order_items | order_id FK orders, product_id FK products, product_code, product_name, unit_price > 0, quantity int > 0, line_total = unit_price × quantity. UNIQUE(order_id,product_id). |
| order_status_history | order_id FK orders, actor_id FK users, from_status? (null lúc tạo), to_status, reason?, internal_note?, restocked? boolean. Index (order_id,created_at,id). |

Dùng FK hạn chế xóa các bản ghi đã tham chiếu. subtotal = tổng line_total, total = subtotal + shipping_fee. Các giá trị tiền và dữ liệu người nhận lưu trên đơn. Danh sách khách lọc role CUSTOMER. Dashboard cộng subtotal của COMPLETED, đếm tất cả mẫu kể cả đang ẩn, đếm riêng mẫu stock = 0, đếm PENDING và lấy 5 đơn gần nhất.

Migration `20261215000000_shipping_zones` tạo bảng với ràng buộc mã FL/LC/TL và phí không âm. Sau migration, bootstrap chạy `npm run seed:shipping`; lệnh này thêm mã còn thiếu với phí 0 và bỏ qua mã đã tồn tại để giữ mức phí đã chỉnh.

## Máy trạng thái

| Từ | Sang | Ai / điều kiện | Tác động |
|---|---|---|---|
| Khởi tạo | PENDING · Chờ xác nhận | Khách có tài khoản | Trừ tồn |
| PENDING | PROCESSING · Đang xử lý | Admin | Giữ tồn đã trừ |
| PENDING | CANCELLED · Đã hủy | Chủ đơn, lý do tùy chọn | Hoàn tồn |
| PENDING hoặc PROCESSING | CANCELLED | Admin, cần lý do | Hoàn tồn |
| PROCESSING | SHIPPING · Đang giao | Admin | Khóa sửa người nhận |
| SHIPPING | COMPLETED · Hoàn thành | Admin xác nhận đã thu đủ COD | Ghi paid_at, tính doanh thu |
| SHIPPING | DELIVERY_FAILED · Giao thất bại | Admin, cần lý do | Chưa hoàn tồn |
| DELIVERY_FAILED | SHIPPING | Admin giao lại | Không trừ thêm |
| DELIVERY_FAILED | CLOSED_FAILED · Đã đóng sau giao thất bại | Admin, cần lý do và lựa chọn hoàn tồn | Hoàn toàn đơn nếu chọn, doanh thu 0 |

CANCELLED, COMPLETED và CLOSED_FAILED là trạng thái cuối. Từ chối mọi chuyển đổi ngoài bảng. Chỉ PENDING và PROCESSING cho sửa người nhận trong cùng vùng.

## Giao dịch bắt buộc

1. Preview đọc dữ liệu mới, gộp dòng trùng mã, kiểm tra số lượng và khả năng bán. Không giữ hàng. Xác nhận giá theo từng dòng và phí riêng, kể cả khi tổng cuối không đổi.
2. Tạo đơn nhận khóa duy nhất cho lần đặt. Chuẩn hóa nội dung, tra khóa theo khách trước khi kiểm tra tồn cho yêu cầu lặp. Cùng nội dung trả đơn cũ, khác nội dung trả 409. Khóa mới cho lần đặt mới hoặc sau khi sửa nội dung đã bị từ chối.
3. Trong giao dịch kiểm tra lại khả năng bán, vùng, ngày, giá và phí. Khóa các dòng liên quan theo thứ tự nhất quán hoặc dùng mức cô lập Serializable với thử lại có giới hạn. Trừ tồn có điều kiện stock ≥ quantity. Nếu bất kỳ dòng nào lỗi, rollback toàn bộ. Ghi đơn, dòng hàng và lịch sử đầu tiên cùng giao dịch. Khi hai request trùng khóa cạnh tranh, rollback bên thua và tra lại kết quả đã commit theo khóa.
4. Đổi trạng thái khóa đơn, so trạng thái dự kiến với hiện tại, kiểm tra quyền và điều kiện, cập nhật tồn nếu cần, ghi lịch sử và trạng thái trong một giao dịch. Xung đột trả 409. Mọi thay đổi tồn tăng version sản phẩm để form admin cũ không ghi đè đơn vừa đặt.
5. Khi xác nhận bị mất kết nối, giữ giỏ và khóa lần đặt, gửi lại cùng nội dung để lấy kết quả. Chỉ xóa dòng đã mua khi xác nhận thành công. Không dùng lại khóa giữa các tài khoản.
