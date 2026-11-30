# 21 — CÀI ĐẶT VÀ LẦN ĐẦU SỬ DỤNG

Chuỗi chữ: `templates/i18n/*.json` (nhóm `settings.*`, `onboarding.*`). Lưu cài đặt trong bảng `settings` (xem `13`), khóa API bằng `safeStorage`.

## 1. Onboarding lần đầu (4 bước, có thể bỏ qua từng bước trừ bước 2 nếu không có trợ lý nào thì vẫn vào được app nhưng không tạo được video)
| Bước | Nội dung | Việc app làm |
|---|---|---|
| 1 Ngôn ngữ & giao diện | chọn vi/en, sáng/tối/theo hệ thống (xem trước tức thì) | đặt `uiLanguage`, `theme` |
| 2 Trợ lý AI | danh sách `agy`, `claude`, `codex`: ✓ tìm thấy (phiên bản) / ✗ chưa cài; nút **Dò lại**, **Thử kết nối**, **Chọn đường dẫn…** | `detectClis`, `cli:test` (gửi JSON `{"ok":true}`), đặt trợ lý mặc định |
| 3 Giọng đọc | chọn nguồn: *Trên máy (miễn phí)* / *Edge (trực tuyến miễn phí)* / *ElevenLabs (cần khóa)*; nghe thử một câu mẫu tiếng Việt có từ viết tắt ("Máy lọc AI giá 3.990.000đ") | kiểm provider sẵn sàng; tải mô hình nếu cần (hỏi đồng ý trước, hiện dung lượng) |
| 4 Nơi lưu | thư mục dự án (mặc định `Documents\PromoStudio\Projects`) | kiểm quyền ghi, dung lượng trống |
Cuối: tóm tắt + nút **Bắt đầu tạo video**. Có thể mở lại từ Cài đặt → Chung → "Chạy lại hướng dẫn ban đầu".

## 2. Kiểm tra môi trường (chạy ở onboarding, mở app, và nút "Kiểm tra" trong Cài đặt → Nâng cao)
| Kiểm | Đạt | Không đạt → hướng dẫn |
|---|---|---|
| Có ≥ 1 trợ lý AI chạy được | ✓ | `error.cliNotFound` + nút Dò lại |
| Bộ xuất video (engine) sẵn sàng (Chrome/FFmpeg đóng kèm hoặc đã tải) | ✓ | nút "Sửa" tải/giải nén lại |
| Giọng đọc đã chọn chạy được | ✓ | gợi ý đổi nguồn |
| Whisper mô hình (nếu bật căn thời gian chữ) | ✓ | hỏi tải |
| Ổ đĩa trống ≥ 5 GB | ✓ | cảnh báo |
| Quyền ghi thư mục dự án | ✓ | chọn thư mục khác |
Kết quả hiện dạng danh sách ✓/⚠/✗ + hành động; lưu thời điểm kiểm lần cuối.

## 3. Các tab Cài đặt
**Chung:** ngôn ngữ giao diện, giao diện sáng/tối/hệ thống, chạy lại hướng dẫn, kiểm tra cập nhật (hook; hiển thị "do hệ thống phân phối quản lý").
**Trợ lý AI:** danh sách CLI (phiên bản, đường dẫn, trạng thái, Thử kết nối); bảng gán trợ lý + model + mức cố gắng cho từng việc (`strategist, scriptwriter, script_review, storyboarder, storyboard_review, visual_qa`); cảnh báo `settings.ai.terms`; cảnh báo không xem được ảnh cho `visual_qa`; thời gian chờ tối đa (mặc định 300s).
**Giọng đọc:** nguồn mặc định, giọng (nam/nữ/vùng miền nếu có), tốc độ mặc định (0,9–1,15), khóa API (ô mật khẩu, nút Kiểm tra, "Xóa khóa"), nghe thử câu bất kỳ, quản lý mô hình tải về (dung lượng, xóa).
**Từ điển phát âm:** bảng (từ / cách đọc / phạm vi / ghi chú), tìm kiếm, thêm/sửa/xóa, nhập–xuất JSON, "Nghe thử" cạnh mỗi dòng; mục có sẵn (nhóm "Có sẵn") chỉ đọc nhưng có thể **ghi đè** bằng mục của người dùng (xem `22`).
**Video:** giao diện video mặc định, độ dài mặc định, khung mặc định, phụ đề mặc định, nhạc mặc định, "Hỏi duyệt các cảnh" (bật mặc định; **duyệt lời thoại không tắt được** — hiện chữ giải thích `settings.video.reviewScriptLocked`), tự chạy soát hình ảnh nếu trợ lý hỗ trợ.
**Lưu trữ:** thư mục dự án (đổi → hỏi có chuyển dữ liệu cũ không), dung lượng đang dùng, dọn cache, tự xóa cache cũ > 30 ngày (tùy chọn).
**Nâng cao:** giảm hiệu ứng chuyển động (mặc định theo hệ điều hành), mức log (`info|debug`), xuất gói chẩn đoán, mở thư mục log, kiểm tra môi trường, chế độ nhà phát triển (ẩn).

## 4. Phím tắt
| Phím | Việc |
|---|---|
| `Ctrl+N` | Dự án mới |
| `Ctrl+,` | Cài đặt |
| `Ctrl+Shift+L` | Đổi sáng/tối |
| `Ctrl+Enter` | Duyệt (khi đang ở màn duyệt và đủ điều kiện) |
| `Space` | Nghe thử/dừng câu đang chọn (màn duyệt lời thoại) |
| `↑ ↓` | Chọn câu/cảnh trước/sau |
| `Esc` | Đóng ngăn kéo/hộp thoại |
| `F1` | Giới thiệu/giúp đỡ |
Phím tắt hiện trong tooltip; không trùng phím hệ thống; tắt khi đang gõ trong ô nhập (trừ `Ctrl+Enter`).

## 5. Khả năng truy cập
Toàn bộ theo `09-UI-DESIGN-SYSTEM.md` mục 9. Riêng: wizard có `aria-current="step"`; báo lỗi form bằng `aria-describedby`; tiến độ dài có `aria-live="polite"` (không đọc từng % — chỉ khi đổi bước); cho phép phóng chữ 150%; không phụ thuộc màu.

## 6. Dữ liệu và riêng tư
- Cài đặt, khóa, từ điển lưu trên máy (`%APPDATA%\PromoStudio`). Không gửi đi đâu.
- Hiện một dòng ở onboarding bước 2–3: dữ liệu chỉ được gửi tới trợ lý AI và nguồn giọng đọc mà bạn chọn.
- "Xóa toàn bộ dữ liệu ứng dụng" ở Nâng cao (xác nhận kép).

## 7. Điều kiện hoàn thành
- [ ] Bỏ qua onboarding vẫn dùng được các phần không cần trợ lý (xem thư viện, cài đặt).
- [ ] Đổi trợ lý ở Cài đặt có hiệu lực cho lần chạy kế tiếp, không cần khởi động lại.
- [ ] Mọi mục trong Cài đặt có chữ vi/en, kiểm bằng `check-i18n`.
- [ ] Xóa khóa API thật sự xóa khỏi `safeStorage`.
