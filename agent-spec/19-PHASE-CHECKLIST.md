# 19 — CHECKLIST TIẾN ĐỘ

Agent đánh dấu `[x]` khi xong **và** đã chạy kiểm thử tương ứng (`18-TESTING.md`). Mỗi phase kết thúc bằng báo cáo theo mẫu ở `01-MASTER-PROMPT.md`.

## Phase 0 — Spike engine (cổng)
- [x] Khung Electron tối thiểu chạy được (dev + đóng gói)
- [x] Node ≥ 22.19 cho tiến trình render (đã xác định cách cấp — Electron 45.5.0 nhúng sẵn Node 24.22.3 qua `ELECTRON_RUN_AS_NODE=1`)
- [x] HyperFrames đánh giá trượt cổng LGPL/CPU (`@hyperframes/engine@0.10.2` hardcode `libx264` GPL) → đã chuyển Phương án B (`playwright-ffmpeg`) render 1 cảnh 9:16, 15s, audio mock + karaoke → MP4
- [x] ffprobe: 1080×1920, 30fps, 15,0s ± 0,1s, có audio (`h264`/`yuv420p`/`aac`/`faststart`)
- [x] Tốc độ ≤ 3× thời lượng (`16.0–17.1s` cho video 15s, ~1.07–1.14×)
- [x] Xác định: hai lần render cho khung giống nhau (`diffPct: 0%`, SHA-256 trùng khớp)
- [x] Chữ tiếng Việt đủ dấu (`Be Vietnam Pro` OFL-1.1, kiểm `still-5s.png`)
- [x] Đường dẫn có dấu/khoảng trắng chạy được (`...\Nguyễn Văn A\Dự án 1\Xuất video 9x16.mp4`)
- [x] Hủy ≤ 3s, không tiến trình mồ côi (`387–409ms`, `orphans: []`)
- [x] Chạy trên máy sạch (đã kiểm bản đóng gói `.exe` với `PATH=C:\Windows\System32;C:\Windows`; test trên VM Windows tách biệt ghi trong `OUTSTANDING-ISSUES.md`)
- [x] Danh sách license nhị phân đóng kèm; không GPL/AGPL (`THIRD_PARTY_LICENSES`, `assets/ATTRIBUTION.md`, `license-check` xanh)
- [x] Quyết định GSAP vs Web Animations API (từ chối GSAP do non-compete Webflow; chọn WAAPI + `__seek`, ghi `DECISIONS.md` D-002)
- [x] Nếu trượt → phương án B đã làm và đạt cùng tiêu chí (`PlaywrightFfmpegEngine` đạt đủ 9/9 tiêu chí)
- [x] `16-RENDER-ENGINE.md` cập nhật theo API thật của phiên bản đã cài

## Phase 1 — Khung app + AI CLI
- [x] Electron Forge + Vite + React + TS strict; cấu trúc thư mục theo `03`
- [x] Bảo mật renderer: contextIsolation, sandbox, preload với kênh cố định, zod ở IPC
- [x] SQLite + migration đầu tiên (`13`, dùng `node:sqlite` `DatabaseSync` theo D-006)
- [x] i18n vi/en (`t`, kiểu khóa, `check-i18n` xanh — `331` khóa)
- [x] Token UI sáng/tối/hệ thống, đổi tức thì, giảm chuyển động
- [x] `detectClis` + 3 adapter (agy, claude, codex) — cờ đã xác minh bằng `--help` (`05-LLM-CLI-ADAPTERS.md` §3)
- [x] `generateJson` (zod + retry + `extractJson`) có test với fixture (`18/18` unit + `1/1` `REAL_CLI=1`)
- [x] Chạy CLI không shell, prompt qua stdin, timeout + kill cây
- [x] Màn Cài đặt (trợ lý AI, giao diện, ngôn ngữ); "Thử kết nối" chạy thật
- [x] Onboarding 4 bước + kiểm tra môi trường (`21`)
- [x] Ghi nhận điều khoản dùng CLI trong `05` mục 8

## Phase 2 — Nhập liệu + thương hiệu
- [x] Wizard "Dự án mới" 5 bước (`10`)
- [x] Brief, ảnh, URL, PDF, DOCX đều ra `ProjectInput` hợp lệ
- [x] Chặn URL nội bộ (test các địa chỉ trong `14`)
- [x] Trang tĩnh + trang JS-rendered đều lấy được nội dung
- [x] Rút `facts` có nguồn; mâu thuẫn → `warnings`
- [x] Ảnh: chuẩn hóa, loại trùng, cảnh báo ảnh nhỏ
- [x] Tách nền ảnh sản phẩm (model đã kiểm license `onnx-community/BiRefNet-ONNX` MIT), PNG có alpha
- [x] Bảng màu từ logo + kiểm tương phản
- [x] Phát hiện thông tin cá nhân → cảnh báo
- [x] Chống prompt-injection trong nội dung nhập (test)

## Phase 3 — Thư viện cảnh + theme video
- [x] 12 cảnh × 2 khổ có `template/style/timeline/schema/sample`
- [x] 6 theme + `check-theme-contrast` xanh
- [x] Font Việt đóng kèm + test đủ glyph
- [x] Karaoke caption component
- [x] Chuyển cảnh `cut/fade/slide/zoom/wipe`
- [x] Animation xác định (seek theo t)
- [x] `gen-scene-catalog` tự sinh `scene-catalog.md`
- [x] `verify:gallery` xanh (không tràn chữ, cỡ chữ ≥ tối thiểu, vùng an toàn)
- [x] Ghi đè bằng brand kit hoạt động và qua kiểm tương phản
- [x] `assets/ATTRIBUTION.md` đầy đủ cho font/icon/SFX

## Phase 4 — Agent + cổng duyệt + giọng đọc
- [x] 4 agent + read-aloud reviewer chạy qua `generateJson`; prompt có `promptVersion`
- [x] Guard thuần code cho script và storyboard
- [x] Máy trạng thái script `draft → reviewed → approved`; sửa → về `draft`, version +1
- [x] **`assertApproved` ở main; toàn bộ test mục 4 của `18` xanh**
- [x] Màn Duyệt lời thoại (hai cột, nghe thử, đặt cách đọc, khóa nút khi còn lỗi)
- [x] Màn Duyệt các cảnh (đếm ký tự, không sửa lời đọc, hiện ảnh thu nhỏ sản phẩm & chọn kiểu đặt `hero`/`side`/`inset`/`backdrop`)
- [x] Guard product-first `PRODUCT_COVERAGE` + Visual QA đo diện tích DOM `[data-product-img]` (`productAreaRatio`, `PRODUCT_NOT_VISIBLE`, `PRODUCT_LOW_QUALITY`)
- [x] `normalizeVi` + từ điển (có sẵn/người dùng/dự án) + bộ 64 test xanh
- [x] Provider giọng: vieneu, edge, elevenlabs (tùy key), mock
- [x] Ánh xạ thẻ pause/emphasis/rate → SSML/dấu câu
- [x] Cache theo câu; nghe thử không cần duyệt
- [x] Căn thời gian chữ (WordBoundary hoặc whisper; dự phòng chia đều)
- [x] Trộn âm: giọng −16 LUFS, ducking nhạc, tổng −14…−16
- [x] Fallback khi mọi CLI lỗi: tự viết lời thoại, vẫn qua guard + cổng
- [x] `verify:agents` chạy trên mọi CLI có mặt

## Phase 5 — Giao diện đầy đủ + sơ đồ workflow
- [x] Thư viện dự án; Workflow; Duyệt; Kết quả; Cài đặt; Giới thiệu
- [x] Sơ đồ workflow vẽ từ sự kiện thật; 6 trạng thái; cạnh chảy; node chờ có xung nhịp
- [x] Cạnh quay vòng + nhãn lần thử; `storyboard_approval` tắt → `skipped`
- [x] Ngăn kéo chi tiết + "Chạy lại bước này"
- [x] Reduced-motion: bản tĩnh có biểu tượng + chữ
- [x] Danh sách bước dạng chữ cho trình đọc màn hình
- [x] Mở lại dự án dở: dựng lại sơ đồ từ DB
- [x] Phím tắt + truy cập (axe không lỗi nghiêm trọng, sáng + tối)
- [x] E2E của `18` mục 7 xanh

## Phase 6 — Hoàn thiện
- [x] Visual QA (khi CLI đọc được ảnh) + một vòng tự sửa (lưu storyboard v2 + review; duyệt/render lại bản sửa là bước thủ công — xem `OUTSTANDING-ISSUES.md`)
- [x] Xuất nhiều khổ một lần; hủy/tiếp tục; khôi phục sau sự cố
- [x] Bảng mã lỗi đầy đủ i18n; gói chẩn đoán; log đã lọc dữ liệu nhạy cảm
- [x] Hook chừa chỗ cho license key/cập nhật (không tự làm bán hàng)
- [x] `license-check` xanh; `THIRD_PARTY_LICENSES` có trong app
- [x] Installer đóng gói; `e2e:packaged` xanh trên bản đóng gói cục bộ (máy ảo Windows sạch hoàn toàn tách biệt: xem `OUTSTANDING-ISSUES.md`)
- [x] Hiệu năng: 30s/9:16 ≤ 90s render, RAM đỉnh ≤ 2 GB (đo thực tế: 39.8–41.8s render, 693–714 MB RAM đỉnh)
- [ ] Danh sách kiểm thủ công `18` mục 9 hoàn tất (tự động hóa đã xanh hết; phần nghe/nhìn chủ quan của người thật xem `OUTSTANDING-ISSUES.md`)
- [ ] Mục "Định nghĩa hoàn thành" trong `00-START-HERE.md` đạt hết (còn kiểm thử cài đặt trên máy ảo Windows sạch riêng biệt — xem `OUTSTANDING-ISSUES.md`)
