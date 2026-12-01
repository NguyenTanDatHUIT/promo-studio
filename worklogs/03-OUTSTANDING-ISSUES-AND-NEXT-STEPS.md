# Vấn đề Tồn đọng & Việc cần làm tiếp (`worklogs/03-OUTSTANDING-ISSUES-AND-NEXT-STEPS.md`)

Tổng hợp từ `OUTSTANDING-ISSUES.md`, `agent-spec/19-PHASE-CHECKLIST.md`, và kết quả audit của Phase 0–6 tại commit `68757e9`.

---

## 0. Danh sách chờ sửa từ test thực tế (đã hoàn tất)

1. ~~**Icon bên trong vòng loading của node đang chạy (`running`) bị xoay theo vòng tròn**~~ — **ĐÃ SỬA**
   - **Giải pháp:** Tách vòng tròn xoay (`border-top-color: transparent` + `animation: ps-spin`) sang pseudo-element `.wf-node--running .wf-node__icon::before` trong `src/renderer/styles/workflow.css` và giữ `.wf-node__icon` đứng yên (`animation: none`), tắt xoay khi `.wf-stage-shell--paused` hoặc `prefers-reduced-motion` / `data-reduced-motion="true"`. Đã khóa hồi quy trong `tests/e2e/02-workflow-visualizer.spec.ts`.
2. ~~**Auto-English code-switched TTS & Edge Multilingual presets**~~ — **ĐÃ HOÀN TẤT**
   - Hỗ trợ `voiceEnglishMode` (`auto_english` mặc định / `vietnamese_phonetic`), đọc tự nhiên từ tiếng Anh trong lời thoại tiếng Việt (hiển thị badge `EN · <từ>` có tùy chọn ghi đè phát âm nhưng không chặn duyệt), cùng preset giọng Edge Multilingual (`en-US-AvaMultilingualNeural`, `en-US-AndrewMultilingualNeural`).
3. ~~**Nâng cấp giao diện CapCut Desktop Studio UI (Level 1)**~~ — **ĐÃ HOÀN TẤT**
   - Bảng màu studio Light/Dark mới trong `tokens.css`, Top Studio Bar 52px kèm pill dự án và nút **Xuất video**, màn Thư viện kiểu Studio (hero card + lưới card 16:9), và Studio 4-panel (`StudioResourcePanel`, `StudioPreview`, `StudioInspector`, `StudioTimeline`) với 3 track (Cảnh, Giọng đọc, Phụ đề).

---

## 1. Mức P0 — Bắt buộc làm trước khi phát hành cho người dùng cuối

1. **Cài đặt và chạy thử trên một máy ảo (VM) Windows 10/11 sạch tách biệt**
   - **Hiện trạng:** Đã build thành công bộ cài `out/make/squirrel.windows/x64/Promo Video Studio-0.1.0 Setup.exe` (`548.5 MB`) và bản portable `out/make/zip/win32/x64/Promo Video Studio-win32-x64-0.1.0.zip` (`563.9 MB`). Bản `.exe` đã pass `npm run e2e:packaged` (`9/9`) và test render với `PATH="C:\Windows\System32;C:\Windows"` trên máy dev.
   - **Còn thiếu:** Chưa chạy quy trình cài bằng `Setup.exe` → tạo & xuất video thật → gỡ cài đặt trên một **VM Windows sạch hoàn toàn** (không có Node, Chrome, Git, hay file dev trên ổ đĩa).
   - **Tham chiếu:** `agent-spec/00-START-HERE.md` §5, `agent-spec/19-PHASE-CHECKLIST.md` dòng 94.

2. **Hoàn tất danh sách kiểm thủ công theo cảm quan (`agent-spec/18-TESTING.md` §9)**
   - **Hiện trạng:** Tự động hóa đã phủ 66 test `normalizeVi`, `mix.ts` đo `ebur128` (`-14..-17 LUFS`), `verify:gallery` (`432/432`), `axe-core`, và `REAL_CLI=1` smoke.
   - **Còn thiếu (cần con người nghe/xem trực tiếp):**
     - Nghe thử 10 câu mẫu có từ viết tắt/giá/ngày giờ để đánh giá độ tự nhiên của giọng đọc.
     - Xem 3 video mẫu đầy đủ (điện tử, mỹ phẩm, dịch vụ) ở cả `9:16` và `16:9` (kiểm tra vùng an toàn TikTok/Reels, độ khớp phụ đề < 150ms, chuyển cảnh).
     - Kiểm thử thủ công bộ kịch bản đầu vào xấu (URL nội bộ, trang chứa chỉ dẫn lừa AI, PDF scan, ảnh lỗi) từ góc độ người dùng thật.

---

## 2. Mức P1 — Cải tiến hành vi & tích hợp thực tế nên làm ở phiên sau

1. **Hành vi vòng lặp `visual_qa` khi có chỉnh sửa (`src/main/pipeline/orchestrator.ts`)**
   - **Hiện trạng (`#85`):** Khi `visual_qa` phát hiện lỗi hình ảnh và tự sửa tạo `storyboard` v2 + `storyboard_review`, orchestrator hiện lưu v2 rồi kết thúc pipeline ở `done` (để người dùng tự mở lại duyệt v2 và bấm chạy lại từ `compose`/`render` thủ công) chứ chưa tự động tạm dừng ở `storyboard_approval` rồi tự render lại bản video v2.
   - **Đề xuất:** Nếu muốn trải nghiệm liền mạch hơn, cho orchestrator chuyển `storyboard_approval` về `waiting` (khi bật duyệt cảnh) hoặc tự quay về `compose` → `render` 1 lần sau khi `visual_qa` cập nhật `storyboard` v2.

2. **Kiểm tra `codex` & chạy full 5-agent bằng CLI thật (`REAL_CLI`)**
   - **Hiện trạng:** Chạy `REAL_CLI=1 npm run verify:agents` ngày 2026-12-01 cho thấy `claude` (`ok`, `11.3s`) và `agy` (`ok`, `49.0s`) chạy qua được `testCliConnection` + `runStrategist`, còn `codex` lỗi (`exit code 1`) vì file cấu hình trên máy `~/.codex/config.toml` đang đặt mặc định model `'gpt-6.1-sol'` bị tài khoản ChatGPT từ chối.
   - **Đề xuất:** Truyền override `--model` hợp lệ cho `codex` (hoặc cập nhật `~/.codex/config.toml`) và chạy thử luồng full pipeline từ `ingest` → `storyboard` bằng CLI thật cho cả 3 CLI.

3. **Gắn hệ thống license key / phân phối / cập nhật ngoài vào hook sẵn có**
   - **Hiện trạng:** `src/main/util/licenseHooks.ts` mới là hook chừa chỗ (`getLicenseHooksInfo`, hiển thị ở màn Giới thiệu) theo đúng `02-RULES.md` §J.
   - **Đề xuất:** Khi nối vào hệ thống bán hàng/cập nhật riêng, triển khai provider thật sau interface `licenseHooks.ts` và thiết lập ký số (code signing) cho `Promo Video Studio-0.1.0 Setup.exe` để tránh cảnh báo SmartScreen / Antivirus.

4. **Trải nghiệm tải model cục bộ lần đầu (`BiRefNet-ONNX`, `VieNeu-TTS v3`, `whisper.cpp`)**
   - **Hiện trạng:** Để giữ bộ cài gọn và tuân thủ license, các model nặng (`onnx-community/BiRefNet-ONNX` ~170–220 MB, VieNeu-TTS v3, `whisper.cpp` ggml) chỉ tải khi người dùng xác nhận sử dụng lần đầu; khi chưa có model, app có fallback an toàn (giữ ảnh gốc, `edge`/`mock` TTS, chia đều thời gian chữ `approx: true`).
   - **Đề xuất:** Khi có mạng/môi trường người dùng thật, kiểm tra end-to-end luồng tải xong và chạy thật cả `BiRefNet-ONNX`, server cục bộ `VieNeu-TTS v3` (`127.0.0.1`), và binary `whisper.cpp`.

---

## 3. Mức P2 — Nợ kỹ thuật (Code Hygiene) & Tuân thủ

1. **Tách các file dài vượt ngưỡng mềm 400 dòng (`02-RULES.md` §H.34):**
   - Các file sau hoạt động tốt và pass toàn bộ test/lint, nhưng dài > 400 dòng nên có thể tách nhỏ trong đợt dọn code tới:
     - `src/main/ingest/url.ts` (~667 dòng)
     - `src/main/ingest/facts.ts` (~432 dòng)
     - `src/main/media/normalizeVi.ts`
     - `src/main/pipeline/orchestrator.ts`
     - `src/main/ipc/phase4Handlers.ts`
2. **Lưu ý điều khoản AI CLI (`agent-spec/05-LLM-CLI-ADAPTERS.md` §8):**
   - Gói OAuth người dùng cuối của `agy`, `claude`, `codex` có các hạn chế trong ToS về việc app bên thứ ba gọi tự động. App đã hiển thị thông báo `settings.ai.terms` trong Cài đặt và khuyến cáo dùng API key cho quy trình thương mại/tự động hóa.
3. **File untracked ngoài git:**
   - Ở gốc repo hiện có `run.txt` là file untracked có sẵn của người dùng; không đưa vào commit tự động.
