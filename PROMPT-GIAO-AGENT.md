# PROMPT GIAO CHO AGENT (copy toàn bộ khối bên dưới)

```
Bạn là kỹ sư trưởng. Hãy XÂY DỰNG THẬT ứng dụng desktop Windows "Promo Video Studio" (Electron) trong thư mục:
C:\CongViec\video\promo-studio

Toàn bộ kế hoạch, quy tắc, thiết kế và template đã được viết sẵn trong:
C:\CongViec\video\promo-studio\agent-spec\

BƯỚC 1 — ĐỌC (chưa viết code)
Đọc theo thứ tự: 00-START-HERE.md → 01-MASTER-PROMPT.md → 02-RULES.md → 03-ARCHITECTURE.md → 04-TECH-STACK.md → 19-PHASE-CHECKLIST.md.
Các file còn lại đọc đúng lúc làm phần tương ứng (bảng "Đọc khi nào" trong 00-START-HERE.md). Dùng nguyên các template trong agent-spec/templates/ (schema zod, ui-tokens.css, i18n vi/en, từ điển phát âm, bản mẫu sơ đồ workflow) thay vì tự bịa lại.

BƯỚC 2 — LÀM LUÔN, TUẦN TỰ, KHÔNG DỪNG HỎI
Làm lần lượt Phase 0 → 1 → 2 → 3 → 4 → 5 → 6 theo 01-MASTER-PROMPT.md. Hết mỗi phase: chạy đủ kiểm thử của phase đó (18-TESTING.md), tick vào 19-PHASE-CHECKLIST.md, viết báo cáo ngắn theo mẫu rồi LÀM TIẾP phase sau ngay. Không chờ tôi xác nhận giữa các phase.
Chỉ dừng và hỏi tôi khi bị chặn thật sự (thiếu khóa/tài khoản, cần quyết định license, lỗi không tự giải quyết được sau khi đã thử phương án dự phòng).

NHỮNG ĐIỀU KHÔNG ĐƯỢC SAI
- Đây là APP DESKTOP (Electron cài trên máy), KHÔNG phải website/server.
- KHÔNG dùng Remotion hay @remotion/*. Engine render là HyperFrames; Phase 0 là cổng kiểm: nếu trượt sau 2 ngày làm việc thì chuyển phương án B (Playwright + FFmpeg) trong 16-RENDER-ENGINE.md và ghi vào DECISIONS.md.
- KHÔNG chép code AGPL/GPL hoặc dùng thư viện ngoài allowlist; thêm thư viện mới phải kiểm license và ghi DECISIONS.md.
- Cổng duyệt kịch bản là bắt buộc và phải được ép ở main process (assertApproved); không thêm chế độ bỏ qua.
- Giọng đọc tiếng Việt phải chuẩn hóa văn bản trước khi đọc (22-PRONUNCIATION.md); bộ 64 test phát âm phải xanh.
- Lời thoại và chuỗi giao diện dùng từ dễ hiểu cho người dùng cuối.
- Giao diện: sáng/tối/theo hệ thống, vi/en (mọi chữ qua i18n), sơ đồ workflow dạng đơn giản như bản mẫu templates/workflow-visualizer-demo.html, vẽ từ sự kiện thật.
- Chỉ dùng AI CLI đã cài trên máy (agy, claude, codex) qua adapter; xác minh cờ lệnh thật bằng `<cli> --help` rồi cập nhật 05-LLM-CLI-ADAPTERS.md.
- Không chép .env, token, dữ liệu từ app cũ C:\CongViec\video\new_project; chỉ tham khảo/viết lại theo 20-REUSE-FROM-OLD-APP.md.
- Mặc định 0đ cho mỗi video; dịch vụ trả phí chỉ bật khi người dùng tự nhập khóa. Không làm phần bán hàng/tài khoản/license key (đã có hệ thống riêng; chỉ chừa hook).

CÁCH LÀM VIỆC
- Chạy lệnh thật và đính kèm kết quả làm bằng chứng; không tuyên bố "xong" khi chưa chạy kiểm thử.
- `git init` ở thư mục dự án, commit nhỏ sau mỗi phần việc có thông điệp rõ. Không commit .env, khóa, dữ liệu người dùng, node_modules, out/.
- Mọi quyết định khác với spec hoặc chưa chắc → ghi vào DECISIONS.md (gốc dự án), chọn phương án đơn giản nhất rồi đi tiếp.
- Nếu spec mâu thuẫn: 02-RULES.md thắng, rồi 03-ARCHITECTURE.md, rồi file chuyên đề.

KẾT THÚC
Khi xong Phase 6, kiểm lại mục "Định nghĩa hoàn thành" trong 00-START-HERE.md và báo cáo: những gì đã đạt (kèm bằng chứng), những gì chưa đạt hoặc còn rủi ro, và cách chạy app (dev + build installer).
```

## Ghi chú cho bạn
- Muốn agent làm **từng phần** thay vì một mạch: đổi câu "LÀM LUÔN, TUẦN TỰ, KHÔNG DỪNG HỎI" thành "Làm Phase 0 rồi dừng báo cáo".
- Nên cho agent chạy trong thư mục `C:\CongViec\video\promo-studio` và có quyền chạy lệnh (npm, node, git).
- Agent cần Node ≥ 22.19 trên máy (HyperFrames yêu cầu); nếu máy chưa có, agent sẽ ghi vào `DECISIONS.md` và báo bạn.
