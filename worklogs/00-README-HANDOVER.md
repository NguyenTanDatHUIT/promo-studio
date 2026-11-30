# Bàn giao Dự án: Promo Video Studio (`worklogs/00-README-HANDOVER.md`)

**Cập nhật lần cuối:** 2026-12-01 (commit `68757e9`, nhánh `master`)  
**Thư mục dự án:** `C:\CongViec\video\promo-studio`  
**Trạng thái hiện tại:** Đã hoàn thành phát triển và kiểm thử tự động toàn bộ **Phase 0 → Phase 6** (28/28 suite unit/integration `154 passed | 1 skipped`, `9/9` E2E dev & packaged, `432/432` gallery stills, `npm run check` xanh, installer Windows đã build tại `out/make/`). Còn một số mục kiểm thử thủ công/máy ảo sạch và tinh chỉnh được liệt kê ở [03-OUTSTANDING-ISSUES-AND-NEXT-STEPS.md](./03-OUTSTANDING-ISSUES-AND-NEXT-STEPS.md).

---

## 1. Mục đích của bộ tài liệu `worklogs/`

Nếu bạn là agent hoặc lập trình viên mở phiên chat mới, hãy đọc thư mục `worklogs/` theo thứ tự sau để nắm toàn bộ app trong vài phút:

1. **`worklogs/00-README-HANDOVER.md`** (file này): Tổng quan nhanh, cách chạy/test/build, quy tắc môi trường và danh sách tài liệu gốc.
2. **[01-WORKLOG-PHASES-0-TO-6.md](./01-WORKLOG-PHASES-0-TO-6.md)**: Nhật ký chi tiết những gì đã xây qua 7 giai đoạn (Phase 0–6), các lỗi thực tế đã phát hiện/sửa trong quá trình audit, và số liệu kiểm chứng.
3. **[02-ARCHITECTURE-CODEBASE-MAP.md](./02-ARCHITECTURE-CODEBASE-MAP.md)**: Bản đồ mã nguồn thực tế (`src/`, `scenes/`, `themes/`, `scripts/`, `resources/`, `tests/`), kiến trúc Electron + SQLite + Pipeline + TTS + Render, và tóm tắt các quyết định kiến trúc (`D-001`..`D-008`).
4. **[03-OUTSTANDING-ISSUES-AND-NEXT-STEPS.md](./03-OUTSTANDING-ISSUES-AND-NEXT-STEPS.md)**: Toàn bộ vấn đề tồn đọng, rủi ro, nợ kỹ thuật và việc cần làm tiếp theo mức ưu tiên `P0 / P1 / P2`.

---

## 2. Tài liệu đặc tả & quản trị liên quan

| Tài liệu | Vai trò | Đường dẫn |
|---|---|---|
| **Quy tắc bắt buộc** | Nguồn chân lý cao nhất (license, bảo mật, cổng duyệt, i18n) | `agent-spec/02-RULES.md` |
| **Đặc tả khởi đầu & DoD** | Định nghĩa hoàn thành cả dự án (§5) & bảng tra cứu spec | `agent-spec/00-START-HERE.md` |
| **Kiến trúc gốc & Tech stack** | Quy ước cấu trúc thư mục, 14 node workflow, allowlist thư viện | `agent-spec/03-ARCHITECTURE.md`, `agent-spec/04-TECH-STACK.md` |
| **Checklist tiến độ** | Trạng thái tick từng phase (Phase 0–5 đủ; Phase 6 còn 2 mục thủ công/VM) | `agent-spec/19-PHASE-CHECKLIST.md` |
| **Quyết định kiến trúc** | Lý do chọn Phương án B render, WAAPI, `node:sqlite`, BiRefNet, E2E | `DECISIONS.md` |
| **Báo cáo tồn đọng gốc** | Bản gốc ghi nhận tồn đọng ở thư mục gốc repo | `OUTSTANDING-ISSUES.md` |
| **Kiểm thử & CLI adapters** | Ma trận kiểm thử và cờ CLI đã xác minh với `--help` | `agent-spec/18-TESTING.md`, `agent-spec/05-LLM-CLI-ADAPTERS.md` |
| **Nguồn tài nguyên & License** | Font OFL, Lucide SVG, SFX, FFmpeg LGPL, Chromium Headless Shell | `assets/ATTRIBUTION.md`, `THIRD_PARTY_LICENSES` |

---

## 3. Thông số môi trường & lưu ý vận hành (BẮT BUỘC ĐỌC)

- **Toolchain đã xác minh trên máy dev:**
  - Node.js `v24.20.0`, npm `11.19.0` (`C:\Program Files\nodejs\`)
  - Electron `45.5.0` (nhúng sẵn Node `24.22.3`, dùng `ELECTRON_RUN_AS_NODE=1` cho render worker)
  - Git `2.55.0`, Python `3.12`
  - AI CLI trên máy: `agy` (`1.5.20`), `claude` (`2.1.332`), `codex` (`codex-cli 0.166.0`)
  - `ffmpeg` **không** có trong global PATH — app đóng kèm sẵn bản **LGPL shared** (`n9.1`, `libopenh264`) tại `resources/bin/ffmpeg/` và **Chromium Headless Shell** tại `resources/bin/playwright-browsers/`.
- **Lưu ý Windows Sandbox của Agent:** Thư mục `C:\Program Files\nodejs\` bị chặn truy cập bên trong Windows sandbox (`PermissionDenied`). Khi chạy `node`, `npm`, `npx`, Electron hoặc AI CLI, luôn thử sandbox trước theo quy tắc hệ thống rồi dùng `BypassSandbox: true` nếu bị chặn quyền truy cập toolchain/mạng.
- **Biến môi trường quan trọng cho kiểm thử:**
  - `PROMO_STUDIO_DATA_DIR=<dir>`: Ghi đè thư mục dữ liệu app thay cho `%APPDATA%\PromoStudio` (dùng để cô lập DB/log khi test).
  - `PROMO_STUDIO_E2E=1`: Bật kênh IPC `e2e:simulateWorkflow` phục vụ test Playwright (bị từ chối ở build production bình thường).
  - `PROMO_STUDIO_E2E_PACKAGED=1`: Cho Playwright chạy trên `out/Promo Video Studio-win32-x64/Promo Video Studio.exe`.
  - `REAL_CLI=1`: Bật test gọi AI CLI thật (`tests/unit/llm/realCli.test.ts` và `npm run verify:agents`).

---

## 4. Các lệnh hay dùng

```powershell
cd C:\CongViec\video\promo-studio

# Chạy app chế độ phát triển
npm start

# Kiểm tra tĩnh toàn diện (typecheck + lint + i18n + contrast + scene catalog + license)
npm run check

# Chạy unit & integration test (Vitest)
npm test

# Kiểm tra render video 9:16 15s + determinism + đường dẫn tiếng Việt + hủy AbortSignal
npm run verify:render

# Benchmark hiệu năng render 30s 9:16 (mục tiêu <= 90s, RAM <= 2 GB)
npx tsx scripts/benchmark-render.ts

# Chụp & kiểm tra toàn bộ 432 tổ hợp gallery (12 cảnh x 2 khổ x 6 theme x vi/en/stressVi)
npm run verify:gallery

# Kiểm tra CLI thật (mặc định detect-only; thêm $env:REAL_CLI="1" để gọi thật)
npm run verify:agents

# Chạy E2E Playwright trên Electron dev
npm run e2e

# Đóng gói bản exe + bộ cài Windows (Squirrel Setup.exe + ZIP trong out/make/)
npm run package
npm run make

# Chạy E2E Playwright trực tiếp trên bản .exe đã đóng gói
npm run e2e:packaged
```

---

## 5. Ranh giới bất khả xâm phạm (`02-RULES.md`)

1. **App Desktop Windows (Electron)**, không phải web app / web server. Không mở port public (chỉ loopback `127.0.0.1` cục bộ khi render/VieNeu).
2. **Cấm Remotion & GPL/AGPL/SSPL/non-commercial:** Không dùng `remotion`, `@remotion/*`, `gsap`, `imgly/*`, BRIA RMBG, hoặc FFmpeg GPL (`libx264`/`libx265`).
3. **Cổng duyệt kịch bản bắt buộc ở Main Process (`assertApproved`):** Không thể chạy `voice`/`align`/`compose`/`render` khi `script.status !== 'approved'` hoặc `approval.version !== script.version`; không cho phép tắt `script_approval`.
4. **Chuẩn hóa tiếng Việt trước TTS (`normalizeVi`):** Bắt buộc chạy trước khi gọi TTS tiếng Việt; toàn bộ 66 test `normalizeVi.test.ts` phải xanh.
5. **Mặc định 0đ/video & bảo mật:** Key trả phí (ElevenLabs) lưu qua `safeStorage`, nội dung nhập từ URL/PDF bọc `<user_content>` chống prompt-injection, URL chặn SSRF nội bộ.
6. **Không chứa bí mật/rác trong Git:** Không commit `.env`, key, `node_modules/`, `out/`. (Lưu ý: file `run.txt` ở gốc repo hiện là file untracked có sẵn ngoài git, không thuộc commit dự án.)
