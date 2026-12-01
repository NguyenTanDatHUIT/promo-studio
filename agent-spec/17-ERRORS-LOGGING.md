# 17 — LỖI VÀ NHẬT KÝ

## 1. Nguyên tắc
- Main process ném `AppError(code, params?, cause?)`; **không** ném chuỗi. IPC trả `{ok:false, code, params}`. Renderer tra chuỗi theo `error.<code>` (xem `12`), hiển thị **chuyện gì + vì sao + làm gì** (≤ 2 câu) + mã nhỏ.
- Không hiện stack trace/đường dẫn nội bộ cho người dùng; chi tiết có trong log và gói chẩn đoán.
- Mỗi lỗi có: `retryable`, `userAction` (`retry|fix_input|change_setting|install_cli|contact_support`), `node` liên quan.
- Lỗi một nguồn nhập/một bước **không** làm sập app; node chuyển `error`, dự án `error` nhưng còn tiếp tục được.

## 2. Bảng mã lỗi
Chuỗi vi/en nằm ở i18n (`error.<code>`); bảng này là nguồn mã và hành vi. Thông điệp ví dụ bằng tiếng Việt dễ hiểu.

| Mã | Khi nào | Thông điệp (vi) | Thử lại | Hành động |
|---|---|---|---|---|
| `CLI_NOT_FOUND` | không thấy CLI đã chọn | Không tìm thấy trợ lý AI. Hãy cài và đăng nhập rồi thử lại. | ✔ | install_cli |
| `CLI_NOT_LOGGED_IN` | CLI báo chưa đăng nhập | Trợ lý AI chưa đăng nhập. Hãy đăng nhập trong cửa sổ dòng lệnh rồi thử lại. | ✔ | install_cli |
| `CLI_QUOTA` | hết hạn mức | Trợ lý AI đã hết lượt dùng hôm nay. Hãy đợi hoặc chọn trợ lý khác. | ✖ | change_setting |
| `CLI_TIMEOUT` | quá thời gian | Trợ lý AI trả lời quá lâu. Hãy thử lại. | ✔ | retry |
| `LLM_BAD_JSON` | không ra JSON đúng sau retry | Trợ lý AI trả về kết quả chưa đúng dạng. Hãy thử lại hoặc chọn trợ lý khác. | ✔ | retry |
| `LLM_UNAVAILABLE` | mọi CLI lỗi | Không nhờ được trợ lý AI lúc này. Bạn có thể đổi trợ lý hoặc tự viết lời thoại. | ✔ | change_setting |
| `GATE_SCRIPT_NOT_APPROVED` | chạy voice/render khi chưa duyệt | Cần duyệt lời thoại trước khi tạo giọng đọc và xuất video. | ✖ | (mở màn duyệt) |
| `GATE_STORYBOARD_NOT_APPROVED` | tương tự cho các cảnh | Cần duyệt các cảnh trước khi xuất video. | ✖ | (mở màn duyệt) |
| `GATE_VERSION_MISMATCH` | sửa sau khi duyệt | Lời thoại đã thay đổi sau khi duyệt. Hãy duyệt lại. | ✖ | (mở màn duyệt) |
| `INPUT_TOO_LARGE` | vượt giới hạn | File quá lớn. Hãy chọn file nhỏ hơn {max}. | ✖ | fix_input |
| `INPUT_UNSUPPORTED` | định dạng không hỗ trợ/đặt mật khẩu | Không đọc được loại file này. | ✖ | fix_input |
| `INPUT_EMPTY` | không trích được nội dung | Không tìm thấy nội dung để làm video. Hãy thêm mô tả hoặc nguồn khác. | ✖ | fix_input |
| `URL_BLOCKED` | địa chỉ nội bộ/không hợp lệ | Không mở được link này. Hãy kiểm tra lại đường dẫn. | ✖ | fix_input |
| `URL_FETCH_FAILED` | mạng/HTTP lỗi | Không tải được trang web. Hãy kiểm tra mạng hoặc thử link khác. | ✔ | retry |
| `IMAGE_BG_REMOVE_FAILED` | tách nền lỗi | Không tách được nền ảnh. Ảnh gốc sẽ được dùng. | — | (cảnh báo) |
| `MODEL_DOWNLOAD_FAILED` | tải mô hình giọng/whisper/tách nền | Không tải được dữ liệu cần thiết. Hãy kiểm tra mạng và thử lại. | ✔ | retry |
| `PRON_UNRESOLVED` | còn từ chưa rõ cách đọc | Còn từ chưa có cách đọc: {terms}. Hãy đặt cách đọc rồi duyệt. | ✖ | (mở màn duyệt) |
| `TTS_PROVIDER_FAILED` | giọng đọc lỗi | Không tạo được giọng đọc. Hãy thử lại hoặc đổi nguồn giọng. | ✔ | change_setting |
| `TTS_KEY_INVALID` | khóa API sai/hết hạn | Khóa giọng đọc không hợp lệ. Hãy nhập lại trong Cài đặt. | ✖ | change_setting |
| `ALIGN_FAILED` | căn thời gian chữ lỗi | Không khớp được chữ với giọng. Phụ đề sẽ chạy theo cách đơn giản hơn. | — | (cảnh báo, tiếp tục) |
| `SLOT_OVERFLOW` | chữ vượt giới hạn ô | Chữ ở cảnh {scene} dài quá. Hãy rút gọn. | ✖ | (mở màn duyệt cảnh) |
| `PRODUCT_COVERAGE` | thiếu ảnh sản phẩm ở cảnh đầu, bỏ sót ảnh hoặc tỷ lệ thời lượng < 60% | Ảnh sản phẩm chưa xuất hiện đủ trong video: {reason} | ✖ | (mở màn duyệt cảnh) |
| `ASSET_MISSING` | thiếu tệp ảnh tham chiếu khi compose | Không tìm thấy tệp ảnh “{id}” trên máy ({path}). Hãy thêm lại ảnh này rồi chạy lại. | ✖ | fix_input |
| `ASSET_NOT_LOADED` | `<img data-asset>` rỗng `src` hoặc `naturalWidth === 0` sau nạp trang | Ảnh “{assetId}” ở cảnh {scene} không hiển thị được khi xuất video. Hãy kiểm tra lại tệp ảnh rồi thử lại. | ✔ | fix_input |
| `THEME_UNKNOWN` | `storyboard.themeId` không có trong `themes/*.json` | Giao diện video “{themeId}” chưa hợp lệ. Hãy chọn một giao diện có sẵn rồi duyệt lại các cảnh. | ✖ | (mở màn duyệt cảnh) |
| `ENGINE_NOT_READY` | thiếu Chrome/FFmpeg | Bộ xuất video chưa sẵn sàng. Bấm "Sửa" để cài lại. | ✔ | retry |
| `RENDER_FAILED` | render lỗi | Không xuất được video. Hãy thử lại hoặc xuất gói chẩn đoán. | ✔ | retry |
| `RENDER_CANCELLED` | người dùng hủy | Đã hủy xuất video. | — | — |
| `DISK_FULL` | hết dung lượng | Ổ đĩa gần đầy. Hãy giải phóng dung lượng rồi thử lại. | ✔ | retry |
| `PATH_NOT_WRITABLE` | không ghi được thư mục | Không ghi được vào thư mục đã chọn. Hãy chọn thư mục khác. | ✖ | change_setting |
| `INTERRUPTED` | app tắt giữa chừng | Lần chạy trước bị gián đoạn. Bấm "Tiếp tục" để làm tiếp. | ✔ | retry |
| `DB_ERROR` | lỗi cơ sở dữ liệu | Có lỗi lưu dữ liệu. Hãy thử lại; nếu vẫn lỗi, xuất gói chẩn đoán. | ✔ | contact_support |
| `SCHEMA_TOO_NEW` | dữ liệu từ bản mới hơn | Dự án này tạo bằng bản mới hơn. Hãy cập nhật ứng dụng. | ✖ | contact_support |
| `INTERNAL` | lỗi không lường trước | Đã có lỗi xảy ra. Hãy thử lại. | ✔ | contact_support |
**Ánh xạ mã → khóa i18n:** `error.` + camelCase của mã (`CLI_NOT_FOUND` → `error.cliNotFound`, `GATE_SCRIPT_NOT_APPROVED` → `error.gateScriptNotApproved`). `templates/i18n/*.json` chỉ có **một phần mẫu** các khóa lỗi (generic, cliNotFound, llmUnavailable, gateNotApproved, urlBlocked, fileTooLarge, renderFailed, interrupted, continue); agent PHẢI bổ sung đủ mọi mã trong bảng (lấy thông điệp vi ở cột trên, tự viết bản en tương ứng) và `check-i18n` phải xanh. Khóa mẫu `error.gateNotApproved` được dùng chung cho cả `GATE_*`; có thể tách riêng nếu cần.

Thêm mã mới: thêm dòng ở đây + khóa vi/en + test `check-i18n`.

## 3. Nhật ký (pino)
- Thư mục: `%APPDATA%\PromoStudio\logs\app-YYYY-MM-DD.log` (JSON lines) và `<project>/logs/project.log`. Xoay vòng theo ngày + giới hạn 20 MB/tệp, giữ 14 ngày.
- Mức: `error`, `warn`, `info` (mặc định), `debug` (bật trong Cài đặt → Nâng cao). Mỗi dòng: `time, level, scope (main|ipc|llm|ingest|tts|render|ui), projectId?, node?, msg, code?, durationMs?`.
- **Tuyệt đối không ghi**: khóa API, nội dung prompt/kết quả CLI đầy đủ, nội dung tài liệu/trang người dùng, đường dẫn tuyệt đối nhạy cảm (rút gọn `%USERPROFILE%` thành `~`). Cho phép `debug` ghi **độ dài** và **băm** thay vì nội dung. Có bộ lọc `redact` cho các khóa `apiKey, token, authorization, cookie`.
- Nhật ký hiển thị trong UI (tab "Nhật ký") là phiên bản **thân thiện** lấy từ sự kiện `log`, không phải file log kỹ thuật.

## 4. Hủy, tiếp tục, khôi phục
- **Hủy:** nút Hủy → `AbortController` chuyền xuống mọi bước; kill cây tiến trình con; node đang chạy → `skipped`/`error(RENDER_CANCELLED)`; dự án `cancelled`; dữ liệu đã xong giữ nguyên (cache). Không để file dở dang (ghi vào tên tạm rồi đổi tên khi xong).
- **Tiếp tục (`pipeline:resume`):** chạy từ node đầu tiên chưa `done`, bỏ qua bước có cache hợp lệ.
- **Sau khi app bị tắt đột ngột:** khi mở lại, `node_runs.running → error(INTERRUPTED)`; dự án hiện nút **Tiếp tục**.
- **Chạy lại một bước (`retryNode`):** vô hiệu cache của bước đó và các bước phía sau; không đụng bước trước. Nếu bước ≥ `voice`, vẫn phải qua `assertApproved`.
- **Tự thử lại:** chỉ cho lỗi tạm thời (mạng, timeout) tối đa 2 lần với backoff; mọi lần thử đều hiện trong sơ đồ ("Lần 2/3").

## 5. Gói chẩn đoán
Nút "Xuất gói chẩn đoán" tạo `.zip` gồm: log 3 ngày gần nhất (đã lọc), thông tin hệ thống (Windows, CPU, RAM, phiên bản app/Node/Electron/engine/CLI), cấu hình **đã loại khóa**, danh sách `events` của dự án đang chọn, ảnh chụp cấu trúc thư mục (tên tệp, kích thước — không nội dung). **Không** gồm video, ảnh, tài liệu người dùng, khóa API. Hiện danh sách trước khi tạo và cho người dùng bỏ mục nào đó.

## 6. Cảnh báo (không phải lỗi)
`warnings` là cấp độ nhẹ hơn: hiện huy hiệu vàng, không dừng pipeline (ví dụ ảnh nhỏ, không thấy giá, phụ đề dùng mốc ước lượng). Mỗi cảnh báo có mã, chuỗi i18n, và (nếu có) nút hành động.

## 7. Kiểm thử
- Mỗi mã lỗi có chuỗi vi/en (kiểm bằng `check-i18n`).
- Giả lập: CLI lỗi, mạng rớt, ổ đầy, ghi bị từ chối, app bị kill giữa render → mở lại có nút Tiếp tục và chạy tiếp đúng chỗ.
- Test log không chứa khóa/prompt (đặt khóa giả `sk-TEST-123` và nội dung `SECRET-CONTENT`, quét file log → không thấy).
- Test hủy: không còn tiến trình `ffmpeg/chrome/whisper/node` mồ côi sau 3 giây.
