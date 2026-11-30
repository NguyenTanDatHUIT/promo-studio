# 00 — ĐỌC TRƯỚC TIÊN

Bạn là agent lập trình được giao xây **Promo Video Studio**. Thư mục này (`agent-spec/`) là toàn bộ đặc tả.
Đừng bắt đầu viết code khi chưa đọc xong các file "BẮT BUỘC".

## 0. Đây là APP DESKTOP, không phải website
- Sản phẩm là **ứng dụng Windows cài đặt trên máy** (Electron, có installer), chạy offline được (trừ phần người dùng chọn dùng mạng như Edge TTS, ElevenLabs, tải URL).
- **KHÔNG** làm server web, **KHÔNG** cần đăng nhập/tài khoản trên mạng, **KHÔNG** triển khai lên host/đám mây, **KHÔNG** mở cổng cho trình duyệt bên ngoài truy cập. Máy chủ cục bộ nào có (ví dụ VieNeu) chỉ nghe `127.0.0.1` và do app tự quản lý.
- Giao diện dùng React **bên trong cửa sổ Electron** (chỉ là công nghệ vẽ giao diện, không phải trang web). Truy cập hệ thống tệp, chạy AI CLI, render video đều qua main process.
- `templates/workflow-visualizer-demo.html` chỉ là **bản xem mẫu** hiệu ứng để agent bám theo; không phải một phần sản phẩm và không đóng gói vào app.
- Mọi thứ cài đặt, dữ liệu, tệp nằm trên máy người dùng (`%APPDATA%\PromoStudio`, thư mục dự án).

## 1. Sản phẩm là gì (3 câu)
Người dùng đưa nội dung (brief, ảnh/logo, URL, PDF/DOCX) → app dùng AI CLI trên máy để lên chiến lược, viết kịch bản, dựng storyboard → **người dùng duyệt** → app tạo giọng đọc, ghép cảnh, render MP4 (9:16 và/hoặc 16:9).
Mặc định không tốn tiền cho mỗi video (engine, giọng đọc, tách nền đều chạy trên máy).
Giao diện có **sơ đồ workflow động** cho thấy đang chạy bước nào.

## 2. Thứ tự đọc

| # | File | Mức |
|---|---|---|
| 1 | `01-MASTER-PROMPT.md` | BẮT BUỘC — nhiệm vụ, các phase, tiêu chí nghiệm thu |
| 2 | `02-RULES.md` | BẮT BUỘC — quy tắc không được vi phạm |
| 3 | `03-ARCHITECTURE.md` | BẮT BUỘC — cấu trúc thư mục, IPC, **ID các bước workflow** |
| 4 | `04-TECH-STACK.md` | BẮT BUỘC — thư viện được/không được dùng |
| 5 | `19-PHASE-CHECKLIST.md` | BẮT BUỘC — đánh dấu tiến độ ở đây |
| 6 | Các file còn lại | Đọc đúng lúc làm phần tương ứng (bảng dưới) |

### Đọc khi nào
| Đang làm | Đọc |
|---|---|
| Gọi AI CLI | `05-LLM-CLI-ADAPTERS.md` |
| Agent trong app | `06-AGENT-PIPELINE.md`, `prompts/*`, `knowledge/*` |
| Cảnh video, theme video | `07-SCENE-LIBRARY.md`, `08-VIDEO-THEMES.md` |
| Giao diện app | `09-UI-DESIGN-SYSTEM.md`, `10-UI-SCREENS.md`, `11-WORKFLOW-VISUALIZER.md`, `templates/ui-tokens.css`, `templates/workflow-visualizer-demo.html` |
| Đa ngôn ngữ | `12-I18N.md`, `templates/i18n/*` |
| Dữ liệu | `13-DATA-MODEL.md` |
| Nhập liệu | `14-INGESTION.md` |
| Giọng đọc, nhạc | `15-TTS-AUDIO.md`, `22-PRONUNCIATION.md`, `templates/pronunciation/*` |
| Render | `16-RENDER-ENGINE.md` |
| Lỗi, log | `17-ERRORS-LOGGING.md` |
| Kiểm thử | `18-TESTING.md` |
| Chép code từ app cũ | `20-REUSE-FROM-OLD-APP.md` |
| Cài đặt, lần đầu dùng | `21-SETTINGS-ONBOARDING.md` |
| Schema TypeScript | `templates/schemas/*.ts` (copy nguyên rồi mở rộng, không bịa lại) |

## 3. Quy ước đọc tài liệu
- Chữ **PHẢI / KHÔNG ĐƯỢC** = bắt buộc. **NÊN** = mặc định tốt, có thể đổi nếu giải thích trong commit/ghi chú.
- Khi hai file mâu thuẫn: `02-RULES.md` thắng; sau đó `03-ARCHITECTURE.md`; sau đó file chuyên đề.
- Nếu thiếu thông tin: chọn phương án đơn giản nhất, ghi quyết định vào `DECISIONS.md` ở gốc project (tạo nếu chưa có), rồi đi tiếp. Chỉ hỏi người dùng khi bị chặn thật sự (cần key, cần quyết định license, cần chọn thương hiệu).
- Mọi chuỗi hiển thị cho người dùng PHẢI đi qua i18n (xem `12-I18N.md`). Không viết cứng tiếng Việt/Anh trong component.

## 4. Cách làm việc
1. Làm **một phase tại một thời điểm** theo `01-MASTER-PROMPT.md`. Hết phase → chạy đủ kiểm thử của phase → tick `19-PHASE-CHECKLIST.md` → báo cáo ngắn → mới sang phase kế.
2. Phase 0 (spike HyperFrames) là cổng: nếu thất bại phải chuyển phương án B trong `16-RENDER-ENGINE.md` trước khi làm tiếp.
3. Commit nhỏ, thông điệp rõ. Không commit file `.env`, key, dữ liệu người dùng, thư mục `node_modules`, `out/`.
4. Không tự ý thêm thư viện ngoài allowlist `04-TECH-STACK.md`. Cần thư viện mới → kiểm license → ghi `DECISIONS.md`.

## 5. Định nghĩa "hoàn thành" của cả dự án
- [ ] Cài bản đóng gói lên máy Windows sạch, chạy được không cần cài thêm Node/Chrome.
- [ ] Nhập brief + logo + URL + PDF → qua đủ các bước → xuất MP4 9:16 và 16:9 xem được.
- [ ] Giọng đọc tiếng Việt đọc đúng từ viết tắt tiếng Anh (bộ test ở `22-PRONUNCIATION.md` đạt hết).
- [ ] Không có video nào đi tiếp sang giọng đọc/render khi kịch bản chưa qua cổng duyệt.
- [ ] Giao diện sáng/tối/theo hệ thống, vi/en, sơ đồ workflow động hoạt động.
- [ ] Chạy được với agy, claude, codex (mỗi CLI ít nhất qua bộ fixture; thật nếu máy có).
- [ ] `license-check` không phát hiện gói bị cấm; có `THIRD_PARTY_LICENSES`.
- [ ] Toàn bộ kiểm thử trong `18-TESTING.md` xanh.
