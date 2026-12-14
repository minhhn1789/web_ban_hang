# Nhà Hoa · Hồ sơ triển khai MVP 1.1

Đọc [AGENTS.md](AGENTS.md) trước khi bắt đầu. Bảng trong đó liên kết từng mốc với spec và ca nghiệm thu tương ứng. Bản 1.1 bổ sung hướng dẫn triển khai cho SRS 1.0.

## Prompt có thể gửi nguyên văn

> Bạn là kỹ sư full-stack phụ trách triển khai website bán hoa trong repository này. Đọc BAT-DAU.md, YEU-CAU.md, GLOSSARY.md và các phụ lục bên dưới. Hãy triển khai ứng dụng chạy thật theo 4 vòng yêu cầu đã duyệt. Kiểm tra hiện trạng, nêu kế hoạch ngắn rồi thực hiện từng mốc đến khi đạt nghiệm thu. Giữ nguyên tài liệu và mẫu tham khảo. Dựng giao diện React và API Express kết nối PostgreSQL, thực thi quyền và quy tắc đơn ở máy chủ. Chạy build, kiểm tra kiểu, kiểm thử và luồng Docker. Sửa các lỗi phát hiện được. Bàn giao README, lệnh chạy, cách truy cập bản demo, kết quả từng nhóm kiểm thử và phần còn vướng nếu có. Tự quyết chi tiết kỹ thuật nhỏ theo mặc định dưới đây. Chỉ hỏi lại khi quyết định làm thay đổi phạm vi kinh doanh hoặc cần dữ liệu thật chưa có.

## Bản đồ tài liệu

| Đọc theo thứ tự | Mục đích |
|---|---|
| [SRS](YEU-CAU.md) và [thuật ngữ](GLOSSARY.md) | Vai trò, phạm vi và quy tắc bán hàng |
| [Kiến trúc](docs/01-ARCH.md) | Phân lớp, phiên, Docker, dữ liệu demo |
| [Dữ liệu](docs/02-DATA.md) và [ADR](docs/adr/0001-du-lieu-don-hang.md) | 8 bảng, giao dịch, vòng đời đơn |
| [UI/UX](docs/03-UI.md) | 11 trang khách, 11 trang admin, trạng thái giao diện |
| [REST API](docs/04-API.md) | Quyền, tham số, dữ liệu vào/ra, lỗi |
| [Kiểm thử](docs/05-QA.md) | Kịch bản và điều kiện bàn giao |
| [Kế hoạch](docs/06-PLAN.md) | Thứ tự triển khai và truy vết Q1–Q62 |

## Quy ước bàn giao

SRS quyết định phạm vi. Phụ lục chi tiết hóa hành vi. [Mẫu HTML](prototype/index.html) dùng tham khảo hình ảnh. Mẫu cũ có đăng nhập giả, đặt không tài khoản, vùng mẫu, giờ giao, chuyển khoản và trạng thái cũ. Thay các hành vi này bằng quy tắc SRS. Ảnh ghép flowers.png có 4 ô minh họa, có thể dùng làm nguồn ảnh demo. Giữ thương hiệu Nhà Hoa và dữ liệu liên hệ dạng mẫu đến khi có thông tin chính thức.

Các mặc định do người soạn đề xuất để triển khai nhất quán gồm múi giờ Asia/Ho_Chi_Minh, gộp giỏ bằng cách cộng số lượng và báo vượt tồn, Mua ngay giữ cả dòng trùng trong giỏ, quyết định hoàn tồn khi đóng áp dụng toàn đơn, một phiên đang dùng trên mỗi trình duyệt, email dùng làm định danh cố định. Tên trường, kiểu dữ liệu, mã lỗi, cơ chế chống xung đột, tên profile và đường dẫn nội bộ là quy ước kỹ thuật có thể điều chỉnh đồng bộ. Mọi thay đổi ảnh hưởng hành vi khách hoặc quản trị cần ghi rõ khi bàn giao.
