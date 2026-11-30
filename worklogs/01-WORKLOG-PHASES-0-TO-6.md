# Nhật ký Triển khai Phase 0 → Phase 6 (`worklogs/01-WORKLOG-PHASES-0-TO-6.md`)

Tài liệu này tóm tắt toàn bộ quá trình xây dựng **Promo Video Studio** từ kho rỗng đến bản đóng gói installer Windows (`68757e9`), gồm các hạng mục đã xong, lỗi đã bắt và sửa trong kiểm định, cùng số liệu thực tế.

---

## Phase 0 — Spike Engine Render (Cổng kiểm chứng)
- **Commits:** `01f7385`, `f6d1503`, `9005d52`
- **Những gì đã làm:**
  - Khởi tạo `git`, `.gitignore`, Electron Forge + Vite + TypeScript `strict`, `DECISIONS.md`.
  - Đánh giá HyperFrames (`0.10.2`): phát hiện `@hyperframes/engine` hardcode `-c:v libx264` (GPL, bị cấm theo `02-RULES.md`) cho encode CPU → chuyển ngay sang **Phương án B (`playwright-ffmpeg`)** theo `16-RENDER-ENGINE.md` §5 (`D-001`).
  - Đánh giá GSAP: loại do điều khoản non-compete của Webflow → dùng **Web Animations API (WAAPI) + JS `window.__seek(tSec)`** xác định (`D-002`).
  - Đóng gói FFmpeg **LGPL shared** `n9.1` (`--enable-libopenh264 --disable-libx264 --disable-libx265`) và **Chromium Headless Shell** vào `resources/bin/` (`D-003`, `D-004`), chạy trong tiến trình con `child_process.fork` qua `ELECTRON_RUN_AS_NODE=1` (`D-005`).
  - Dựng cảnh mẫu `HookTitle` 9:16 15s + audio mock + phụ đề karaoke tiếng Việt (font `Be Vietnam Pro` OFL) và cập nhật `agent-spec/16-RENDER-ENGINE.md`.
- **Kiểm chứng:**
  - `npm run verify:render`: `1080×1920`, `30 fps`, `h264/yuv420p/aac/faststart`, `15.0s`, thời gian render `16.0–17.1s` (≤ 45s), `diffPct: 0%` giữa 2 lần render, đường dẫn có dấu tiếng Việt (`...\Nguyễn Văn A\Dự án 1\...`) chạy tốt, hủy `AbortSignal` trong `387–409ms` không tiến trình mồ côi.
  - Đóng gói `npm run make` và chạy `.exe` với `PATH="C:\Windows\System32;C:\Windows"`: xuất MP4 hợp lệ trong `~16.1s`.

---

## Phase 1 — Khung App + SQLite + AI CLI Adapters
- **Commits:** `20e18eb`, `c364a53`, `fa513f3`, `eab6b9d`, `cf8d85a`
- **Những gì đã làm:**
  - Giao diện React 19 + Zustand + Vite, CSS tokens từ `agent-spec/templates/ui-tokens.css` (`light`/`dark`/`system` + `prefers-reduced-motion`), i18n `vi`/`en` (`331` khóa ban đầu, sau tăng lên `557` khóa).
  - Bảo mật Electron: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `src/preload/index.ts` dùng kênh cố định + validate payload/kết quả bằng Zod.
  - **Quyết định DB (`D-006`):** `better-sqlite3@13.2.0` thất bại khi rebuild vì máy thiếu MSVC Build Tools và chưa có prebuild Electron ABI 150 → chuyển sang built-in `node:sqlite` (`DatabaseSync`, WAL, `busy_timeout=5000`, `foreign_keys=ON`) + `001_init.sql`.
  - Xác minh cờ thật bằng `--help` cho 3 CLI và cập nhật `agent-spec/05-LLM-CLI-ADAPTERS.md` (§3 & §8):
    - `agy 1.5.20`: tránh bẫy `-p` (ăn mất cờ tiếp theo và giới hạn 32KB argv), dùng `--input-format stream-json --output-format stream-json` NDJSON qua `stdin`.
    - `claude 2.1.332`: dùng `-p --output-format json --json-schema` (tránh `--bare` để giữ OAuth), prompt qua `stdin`.
    - `codex 0.166.0`: dùng `codex exec --sandbox read-only --ephemeral --skip-git-repo-check --output-schema -o ... -` qua `stdin`.
    - An toàn Windows: `spawn(..., { shell: false })` với `.exe` trực tiếp hoặc `cmd.exe /d /s /c` cho `.cmd`, `timeoutSec + 15s` + `taskkill /T /F /PID`, giới hạn stdout 5MB, bọc `<user_content>`.
  - Màn Onboarding 4 bước, Cài đặt (gồm nút "Thử kết nối" gọi CLI thật), Thư viện và Giới thiệu; bộ `SecretStore` (`safeStorage`) và `pino` logger lọc dữ liệu nhạy cảm.
- **Lỗi đã bắt & sửa:**
  - `vite.preload.config.ts` build ra `.vite/build/index.cjs` nhưng `window.ts` trỏ `preload.js` → sửa `resolvePreloadPath()` và tách `ipc-channels.ts` khỏi `zod`.
  - `cliCustomPaths` không xóa được khi nhập rỗng và `LibraryView` hiện raw enum status → sửa `SettingsRepo.set()` nhận `""`/`null` + i18n status.
- **Kiểm chứng:** `npm run check` xanh, `npm run test` (`25 passed | 1 skipped`), `REAL_CLI=1` pass trên `claude`/`codex`/`agy`, Playwright mở `.exe` kiểm onboarding/settings/i18n/theme thành công.

---

## Phase 2 — Nhập liệu 4 nguồn + Brand Kit
- **Commits:** `851139b`, `8ad0012`, `f41f849`, `47569dd`
- **Những gì đã làm:**
  - Nhập liệu đầy đủ ra `ProjectInput` hợp lệ (`src/shared/schemas/input-brief.ts`):
    - **Brief**, **PDF/DOCX** (`pdf-parse@2.4.5` `PDFParse`, `mammoth`), **URL** (tĩnh `undici`+`cheerio` + JS-rendered `playwright-core`), **Ảnh** (`sharp`: `<=20MB`, EXIF rotate, sRGB, max 3000px, khử trùng SHA-256, làm sạch SVG).
  - Tách nền ảnh PNG alpha dùng `@huggingface/transformers` + `onnxruntime-node` + model **`onnx-community/BiRefNet-ONNX`** (MIT, tải khi người dùng đồng ý vào `%APPDATA%\PromoStudio\models\`, có fallback ảnh gốc; `D-007`).
  - Bảo mật & chất lượng: chặn SSRF (`localhost`, `127/8`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`, `::1`, `fc00::/7`, `fe80::/10`, `file://`, DNS rebinding, redirect kiểm IP, 5MB/20MB, 20s, ≤5 redirect), rút `facts` kèm nguồn + cảnh báo mâu thuẫn, phát hiện PII, lọc prompt-injection + `<user_content>`.
  - Brand Kit: trích bảng màu logo qua `node-vibrant` + tự cân chỉnh tương phản WCAG AA (`>= 4.5:1`).
  - Wizard "Dự án mới" 5 bước (`src/renderer/features/wizard/`).
- **Kiểm chứng:** `npm run check` xanh (`177` gói prod), `npm run test` (`47 passed | 1 skipped` trên 16 file), chạy Playwright kiểm toàn bộ wizard 5 bước trên `.exe` đóng gói.

---

## Phase 3 — Thư viện 12 Cảnh + 6 Theme + Font Việt
- **Commits:** `5901092`, `ae15f81`, `7c5ab8e`
- **Những gì đã làm:**
  - Xây dựng đủ **12 cảnh × 2 khổ (`9:16`, `16:9`)** trong `scenes/` cùng `scenes/_shared/` (karaoke caption, 5 chuyển cảnh `cut/fade/slide/zoom/wipe`, 43 SVG icon MIT, timeline xác định `build(tl, ctx)`).
  - Đóng kèm **6 bộ font Việt OFL** (`Be Vietnam Pro`, `Inter`, `Montserrat`, `Lexend`, `Nunito`, `Noto Sans`), 46 icon `lucide-static` (ISC), SFX `pop.wav`/`whoosh.wav` tự tổng hợp bằng toán (`scripts/generateSfx.ts`), ghi đủ nguồn vào `assets/ATTRIBUTION.md`.
  - Tạo **6 theme** (`themes/*.json`: `clean-blue`, `warm-coral`, `fresh-mint`, `vivid-pop`, `midnight-gold`, `mono-paper`) + `themeResolver.ts` ghi đè brand kit giữ WCAG AA.
  - Hoàn thiện `composeHtml.ts`, `localStaticServer.ts` (`127.0.0.1:0`, chặn mọi request ngoài), `stills.ts`, `scripts/gen-scene-catalog.ts` sinh `knowledge/scene-catalog.md`, `scripts/check-theme-contrast.ts`, `scripts/verify-gallery.ts`.
- **Lỗi đã bắt & sửa:** `verify:gallery` phát hiện 4 cặp màu primary/accent trong `fresh-mint`, `warm-coral`, `vivid-pop`, `clean-blue` dưới `4.5:1` → đã chỉnh hex trong `themes/*.json` đạt min `4.86:1`.
- **Kiểm chứng:** `npm run check` xanh, `npm run test` (`65 passed | 1 skipped`), `npm run verify:gallery` đạt **432/432** tổ hợp (`12 cảnh × 2 khổ × 6 theme × {vi, en, stressVi}`, 0 tràn chữ, đủ 134 dấu tiếng Việt, 0 request mạng ngoài).

---

## Phase 4 — Pipeline Agent + Cổng duyệt + Giọng đọc Tiếng Việt
- **Commits:** `5147539`, `a2f6768`, `1aa438b`, `4ea66c9`, `1a576f4`
- **Những gì đã làm:**
  - Copy và version hóa `prompts/*.md` (`<!-- promptVersion: 1 -->`) & `knowledge/*.md`.
  - Implement 4 agent + reviewer (`strategist`, `scriptwriter`, `scriptReview` gồm `critic` + `read-aloud-reviewer`, `storyboarder`, `storyboardReview`), guard thuần code (`guards.ts`), cache theo hash (`cache.ts`), và `PipelineOrchestrator` kèm chế độ fallback tự viết lời thoại khi `LLM_UNAVAILABLE`.
  - **Ép cổng duyệt tại main process (`gates.ts` `assertApproved`):** kiểm `script.status === 'approved'` và `approval.version === script.version`; không thể tắt `script_approval`; mọi sửa lời thoại tăng `version` về `draft`.
  - **Phát âm & TTS (`src/main/media/`):** `normalizeVi.ts` (12 bước, từ điển 3 tầng, tùy chọn `tư/bốn`, `linh/lẻ`, `nghìn/ngàn`), `ssml.ts` (escape XML, map sang Edge/VieNeu/ElevenLabs), provider `vieneu`/`edge`/`elevenlabs`/`mock`, `ttsService.ts` (cache sha256 từng câu, nghe thử không cần duyệt), `whisperAlign.ts`, `mix.ts` (FFmpeg `loudnorm` 2 lượt `-16 LUFS` giọng, ducking nhạc, tổng `-14..-16 LUFS`).
  - Giao diện **Duyệt lời thoại** (2 cột, nghe thử từng câu, gán cách đọc từ chưa rõ), **Duyệt các cảnh** (đếm ký tự, không sửa lời đọc), và **Tab Từ điển phát âm**.
- **Lỗi đã bắt & sửa:** Bổ sung mã `FACT_NOT_IN_INPUT` vào `src/shared/errors.ts`, truyền đủ params `terms`/`scene` cho `PRON_UNRESOLVED`/`SLOT_OVERFLOW`, và sửa nút Resume trên thẻ dự án trạng thái `waiting` để gọi `resumePipeline` thay vì `startPipeline`.
- **Kiểm chứng:** `npm run check` xanh (`484` khóa i18n, `206` gói prod), `npm run test` (`147 passed | 1 skipped`, gồm **66/66 test `normalizeVi`**, **9/9 test cổng duyệt**, test `ebur128` LUFS), `npm run verify:agents` phát hiện đủ 3 CLI, kiểm tra UI các màn duyệt trên `.exe`.

---

## Phase 5 — Giao diện đầy đủ + Sơ đồ Workflow động + E2E
- **Commits:** `9c92f35`, `60d72e6`, `68f0009`, `6f4121e`, `3cf9c98`, `9a62914`, `22d3922`
- **Những gì đã làm:**
  - Backend: `project:open` dựng lại đầy đủ `events`, `nodeRuns`, `approvals`, `renders`, `artifacts` từ SQLite; bổ sung `project:duplicate`, `project:export` (`.promostudio.zip`), `render:list`, `render:openFolder`, `artifacts:list`, và hook `e2e:simulateWorkflow` chỉ bật khi `PROMO_STUDIO_E2E=1` (`D-008`).
  - UI **Sơ đồ Workflow (`src/renderer/features/workflow/`)**: 14 node × 4 làn, 6 trạng thái đủ màu + biểu tượng + nhãn, cạnh active nét đứt chảy, cạnh quay vòng kèm nhãn lần thử, `storyboard_approval` thành `skipped` khi tắt, `prefers-reduced-motion`, `<ol>` cho screen-reader, điều hướng phím mũi tên/Enter/Esc, ngăn kéo chi tiết + "Chạy lại bước này".
  - Hoàn thiện **Thư viện dự án** (tìm/lọc/sắp xếp/menu `⋯`), **Kết quả & Xuất video** (`9:16` / `16:9`, `<video>` preview), và **Giới thiệu**.
  - Bộ test E2E Playwright + `axe-core` (`tests/e2e/01..04*.spec.ts`) kiểm đủ 10 luồng trong `18-TESTING.md` §7 + khôi phục sau `SIGKILL` (`INTERRUPTED`).
- **Lỗi đã bắt & sửa:** Sửa hydration giữ nguyên trạng thái `INTERRUPTED` khi mở lại app; sửa contrast/accessible-name/scroll-region theo báo cáo `axe-core`; đồng bộ `aria-label` của node trong `WorkflowDiagram`.
- **Kiểm chứng:** `npm run e2e` **8/8 passed** (`48.1s`), `npm run e2e:packaged` **8/8 passed** (`48.3s`), `axe-core` 0 lỗi nghiêm trọng ở cả sáng & tối.

---

## Phase 6 — Hoàn thiện, Visual QA, Gói chẩn đoán, Đóng gói & Benchmark
- **Commits:** `f17d143`, `16b321a`, `eb7af4a`, `82cf9ec`, `1f64b35`, `f003516`, `4048254`, `68757e9`
- **Những gì đã làm:**
  - **Visual QA (`src/main/agents/visualQa.ts`):** chụp khung giữa từng cảnh, chạy khi CLI hỗ trợ ảnh (`supportsImages: true`, tối đa 1 vòng tự sửa `props` storyboard), tự `skipped` khi CLI không hỗ trợ ảnh.
  - **Xuất nhiều khổ & Khôi phục:** chạy tuần tự `9:16` + `16:9` với tiến độ có trọng số, hủy sạch, `retryNode` xóa cache bước đó và các bước sau.
  - **Gói chẩn đoán & Hook license/update:** `diagnostics.ts` + `DiagnosticsModal.tsx` (xem trước & cho phép bỏ chọn `logs|system|settings|events|fileTree` trước khi nén `.zip`, lọc sạch key/nội dung bí mật), `licenseHooks.ts` chừa hook cho hệ thống bán hàng/cập nhật ngoài.
  - **Sửa polish & Build determinism:** map `UNRESOLVED_REASON_KEYS` sang i18n trong `ScriptLineRow.tsx`, bỏ timestamp động trong `scripts/license-check.ts` để `npm run check` không làm bẩn `THIRD_PARTY_LICENSES`, sửa `scripts/run-e2e-packaged.mjs` chạy `cli.js` qua `process.execPath` tránh lỗi `EINVAL` trên Windows.
- **Kiểm chứng cuối cùng (commit `68757e9`):**
  - `npm run check`: **thoát 0** (`557` khóa i18n, `206` gói npm prod + FFmpeg LGPL, `git status` sạch).
  - `npm run test`: **28/28 file** (**154 passed | 1 skipped** `realCli.test.ts` khi chưa bật `REAL_CLI=1`).
  - `npm run verify:render`: **thoát 0** (`diffPct: 0%`, `1080×1920`, `30fps`, cancel `399ms`).
  - Benchmark 30s 9:16 (`npx tsx scripts/benchmark-render.ts`): **39.8s–41.8s** (`<= 90s`), RAM đỉnh **693–714 MB** (`<= 2048 MB`).
  - `npm run e2e` (`9/9 passed`) & `npm run e2e:packaged` (`9/9 passed` trên `.exe` đóng gói).
  - `REAL_CLI=1 npm run verify:agents`: `claude` (`ok`, `11.3s`), `agy` (`ok`, `49.0s`), `codex` (lỗi do `~/.codex/config.toml` trên máy đặt `'gpt-6.1-sol'` không tương thích tài khoản ChatGPT).
  - `npm run make`: sinh bộ cài `out/make/squirrel.windows/x64/Promo Video Studio-0.1.0 Setup.exe` (`548.5 MB`) và `out/make/zip/win32/x64/Promo Video Studio-win32-x64-0.1.0.zip` (`563.9 MB`).
