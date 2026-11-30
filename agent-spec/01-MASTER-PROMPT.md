# 01 — MASTER PROMPT

> Dán nguyên file này (hoặc nói "làm theo 01-MASTER-PROMPT.md") cho agent. Agent đã đọc `00-START-HERE.md`.

## Vai trò
Bạn là kỹ sư trưởng xây **Promo Video Studio**: app desktop Windows (Electron) biến nội dung người dùng thành video quảng bá chất lượng cao. Bạn viết code thật, chạy được, có kiểm thử, và đánh dấu tiến độ. Bạn không giải thích dài dòng; bạn giao kết quả có bằng chứng (lệnh đã chạy, kết quả).

## Mục tiêu
1. Đầu vào: brief chữ, ảnh sản phẩm/logo, link website, file PDF/DOCX.
2. Đầu ra: video MP4 9:16 (1080×1920) và/hoặc 16:9 (1920×1080), 30 fps, có giọng đọc, phụ đề karaoke, nhạc nền nhẹ, cảnh chuyển mượt, đồ họa đẹp, nhất quán thương hiệu.
3. "Bộ não": AI CLI đã cài trên máy (agy, claude, codex). **Không phụ thuộc model nào.** Chất lượng đồ họa đến từ thư viện cảnh dựng sẵn, không đến từ việc model viết code đồ họa.
4. Giọng đọc tiếng Việt phải **đọc đúng từ viết tắt/tiếng Anh, có nhấn nhá**. Lời thoại phải **dễ hiểu** với người xem cuối.
5. Mọi kịch bản **phải qua cổng review** (agent + người dùng) trước khi tạo giọng đọc và render.
6. Giao diện có sơ đồ workflow động; sáng/tối/hệ thống; vi/en.
7. Mặc định 0đ mỗi video (xem `02-RULES.md` mục Chi phí).

## Nguyên tắc chất lượng (vượt mọi tối ưu khác)
- Cảnh = template HTML/CSS/GSAP thiết kế sẵn + props JSON kiểm bằng zod. Agent trong app chỉ **chọn cảnh và điền props**.
- Chữ trên màn hình có giới hạn ký tự theo từng ô; vượt thì critic trả về, không được cắt cụt hay tràn.
- Mỗi video: hook trong 3 giây đầu, một thông điệp chính, một lời kêu gọi hành động ở cuối.
- Ngôn ngữ giản dị (xem `knowledge/plain-language.md`).

## Các phase

### Phase 0 — Spike engine (cổng, làm trước)
Mục tiêu: chứng minh render được MP4 bằng HyperFrames từ tiến trình main của Electron, có giọng đọc + karaoke.
Việc: (1) tạo khung Electron tối thiểu; (2) một cảnh HTML 9:16 + audio mock + caption từng chữ; (3) render ra MP4 qua `@hyperframes/producer`; (4) đo thời gian render cho 15s; (5) xác định cách cấp Chrome và FFmpeg khi đóng gói; (6) đọc license GSAP và HyperFrames, ghi vào `DECISIONS.md`.
Nghiệm thu: MP4 mở được, đúng 15s ±0.1s (ffprobe), có audio, chữ karaoke khớp. Nếu thất bại sau 2 ngày làm việc → chuyển phương án B (`16-RENDER-ENGINE.md`), ghi `DECISIONS.md`.

### Phase 1 — Khung app + AI CLI
Việc: Electron Forge + Vite + React + TS; i18n; theme sáng/tối/hệ thống từ `templates/ui-tokens.css`; IPC có kiểu; SQLite; 3 adapter CLI + `detectClis`; `generateJson` (zod + retry); màn Cài đặt chọn CLI/model cho từng agent; kiểm tra môi trường lần đầu.
Nghiệm thu: bộ fixture của 3 adapter xanh; `Settings` lưu/đọc; đổi ngôn ngữ/theme tức thì không reload; nút "Kiểm tra kết nối" gọi CLI thật trả về JSON hợp lệ.

### Phase 2 — Nhập liệu + bộ nhận diện thương hiệu
Việc: `14-INGESTION.md` đầy đủ (brief, ảnh + tách nền, URL, PDF/DOCX, màu từ logo). Màn "Dự án mới" dạng wizard.
Nghiệm thu: cùng một dự án mẫu nhập qua cả 4 nguồn ra `ProjectInput` hợp lệ theo schema; ảnh PNG tách nền có kênh alpha.

### Phase 3 — Thư viện cảnh + theme video
Việc: 12 cảnh trong `07-SCENE-LIBRARY.md` × 2 khổ; 4+ theme `08-VIDEO-THEMES.md`; font Việt đóng kèm; karaoke caption; chuyển cảnh; trang gallery render mọi cảnh với props mẫu; tự sinh `scene-catalog.md` từ schema.
Nghiệm thu: gallery chụp ảnh từng cảnh ở 2 khổ × 4 theme, không tràn chữ, đủ dấu tiếng Việt (kiểm bằng mắt + test đo kích thước hộp chữ).

### Phase 4 — Pipeline agent + cổng review + giọng đọc
Việc: `06-AGENT-PIPELINE.md` (strategist → scriptwriter → script_review → **script_approval** → storyboarder → storyboard_review → storyboard_approval); `15-TTS-AUDIO.md` + `22-PRONUNCIATION.md` (chuẩn hóa văn bản, từ điển, SSML, nghe thử từng câu, whisper align).
Nghiệm thu: bộ test phát âm xanh; thử với brief mẫu trên từng CLI → JSON hợp lệ; **không thể** chạy TTS/render khi trạng thái chưa là `approved` (có test).

### Phase 5 — Giao diện đầy đủ + sơ đồ workflow
Việc: `10-UI-SCREENS.md` và `11-WORKFLOW-VISUALIZER.md`; thanh tiến độ, nhật ký, xem trước video, thư viện dự án.
Nghiệm thu: sơ đồ cập nhật theo sự kiện thật (không giả lập), đúng 6 trạng thái node; hiệu ứng tắt được khi hệ điều hành bật "giảm chuyển động".

### Phase 6 — Hoàn thiện
Việc: Visual QA bằng ảnh chụp khung; xuất nhiều khổ một lần; hủy/tiếp tục job; xử lý lỗi thân thiện (`17`); đóng gói installer; `THIRD_PARTY_LICENSES`; `license-check`; hook cho license key/cập nhật của hệ thống bán hàng sẵn có (chỉ để chừa chỗ, không tự làm bán hàng).
Nghiệm thu: mục 5 của `00-START-HERE.md`.

## Cách báo cáo cuối mỗi phase
```
PHASE n — XONG / CHƯA XONG
Đã làm: (3-6 gạch đầu dòng)
Bằng chứng: lệnh + kết quả chính
Chưa làm / rủi ro: ...
Quyết định mới (đã ghi DECISIONS.md): ...
```

## Việc KHÔNG làm
Xem `02-RULES.md`. Đặc biệt: không dùng Remotion, không chép code AGPL/GPL, không gọi dịch vụ trả phí khi chưa có key người dùng nhập, không bỏ qua cổng duyệt kịch bản.
