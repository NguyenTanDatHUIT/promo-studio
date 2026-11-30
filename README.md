# Promo Video Studio

Ứng dụng desktop (Windows) tạo video giới thiệu sản phẩm / marketing từ nội dung do người dùng cung cấp
(brief, ảnh/logo, link website, PDF/DOCX). Khổ 9:16 và 16:9, tiếng Việt và tiếng Anh.
Phần "bộ não" là các AI CLI đã cài trên máy (agy, claude, codex): model nào cũng chạy được.

**Trạng thái:** mới có bộ tài liệu spec cho agent. Chưa có code app.

## Cách bắt đầu
1. Mở `agent-spec/00-START-HERE.md`.
2. Giao cho agent: "Đọc `agent-spec/00-START-HERE.md` rồi làm theo `agent-spec/01-MASTER-PROMPT.md`."

## Cấu trúc
- `agent-spec/` — toàn bộ prompt, quy tắc, thiết kế, template. Đây là nguồn sự thật duy nhất.
- (sau này) `src/`, `scenes/`, `themes/`... do agent tạo theo `agent-spec/03-ARCHITECTURE.md`.

App cũ để tham khảo/chép code: `C:\CongViec\video\new_project` (xem `agent-spec/20-REUSE-FROM-OLD-APP.md`).
