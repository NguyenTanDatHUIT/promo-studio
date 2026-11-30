# Kiến trúc & Bản đồ Mã nguồn (`worklogs/02-ARCHITECTURE-CODEBASE-MAP.md`)

Tài liệu này giúp nắm nhanh kiến trúc thực tế của **Promo Video Studio** tại commit `68757e9`.

---

## 1. Mô hình tiến trình Electron

```text
┌───────────────────────── Electron Main (Node 24.22.3) ─────────────────────────┐
│ src/main/index.ts + window.ts (BrowserWindow: sandbox=true, contextIsolation)  │
│  ├─ ipc/phase{1,2,4,5,6}Handlers.ts  (Zod-validated IPC + AppError envelope)   │
│  ├─ db/client.ts (node:sqlite DatabaseSync, WAL, foreign_keys=ON) + repos/*    │
│  ├─ ingest/* (brief, images+BiRefNet, url+SSRF, docs, brandKit, pii, facts)    │
│  ├─ llm/* (agy, claude, codex adapters, spawn shell:false, generateJson)       │
│  ├─ agents/* + pipeline/* (orchestrator, gates.assertApproved, cache, guards)  │
│  ├─ media/* (normalizeVi, ssml, tts/{vieneu,edge,elevenlabs,mock}, align, mix) │
│  ├─ render/* (composeHtml, localStaticServer, themeResolver, stills)           │
│  └─ child_process.fork(ELECTRON_RUN_AS_NODE=1) ─► renderWorker.ts              │
│       (Playwright Headless Chromium + window.__seek + LGPL FFmpeg libopenh264) │
└───────────────────────────────▲────────────────────────────────────────────────┘
                                │ Preload (.vite/build/index.cjs -> window.promoStudio)
┌───────────────────────────────▼────────────────────────────────────────────────┐
│ Renderer (React 19 + Zustand + Vite, src/renderer/)                            │
│  i18n (vi/en 557 keys) · tokens.css (light/dark/system, reduced-motion)        │
│  Onboarding · Library · Wizard · Workflow Visualizer · Script/Storyboard       │
│  Review · Render Result · Settings · About + DiagnosticsModal                  │
└────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Bản đồ thư mục & file chính

### `src/shared/` — Hợp đồng dùng chung Main & Renderer
- `workflow.ts`: Định nghĩa cố định 14 node workflow (`ingest` → `strategy` → `script` → `script_review` → `script_approval` → `storyboard` → `storyboard_review` → `storyboard_approval` → `voice` → `align` → `compose` → `render` → `visual_qa` → `done`), 6 trạng thái (`idle | running | waiting | done | error | skipped`), và `WorkflowEventSchema`.
- `errors.ts`: Toàn bộ 31 mã lỗi (`ERROR_CATALOG`, gồm 30 mã từ `17-ERRORS-LOGGING.md` + `FACT_NOT_IN_INPUT`), `AppError`, `toIpcFailure`.
- `ipc-channels.ts`, `ipc-contract.ts`, `vite-env.d.ts`: Tên kênh IPC tách khỏi Zod (để preload bundle nhẹ), toàn bộ schema request/response Zod, interface `PromoStudioBridge` cho `window.promoStudio`.
- `schemas/` (`common.ts`, `input-brief.ts`, `review.ts`, `script-storyboard.ts`, `index.ts`): Copy & mở rộng từ `agent-spec/templates/schemas/`.

### `src/preload/`
- `index.ts`: Expose `window.promoStudio` qua `contextBridge`, build ra `.vite/build/index.cjs` (lưu ý: `window.ts` dùng `resolvePreloadPath()` trỏ đúng `index.cjs`).

### `src/main/` — Backend Desktop (Node + Electron)
- **Khởi động & Cửa sổ:** `index.ts` (hỗ trợ `PROMO_STUDIO_DATA_DIR`, `--phase0-render-test`, `--phase1-smoke-test`, khôi phục `INTERRUPTED` khi mở app), `window.ts` (đọc OS theme & `prefersReducedMotion`).
- **IPC (`src/main/ipc/`):** `phase1Handlers.ts` (settings, cli, env, project cơ bản, license), `phase2Handlers.ts` (ingest, removeBg, brandKit, buildProjectInput, pickFiles), `phase4Handlers.ts` (pipeline, script/storyboard gates, voice:preview, pron, secrets), `phase5Handlers.ts` (openProject hydrate, duplicate, export, renders, artifacts, `e2e:simulateWorkflow`), `phase6Handlers.ts` (diagnostics preview/export, licenseHooks).
- **Database (`src/main/db/`):**
  - `client.ts` & `migrations/001_init.sql`: Dùng `node:sqlite` (`DatabaseSync`), `recoverInterruptedRuns()`.
  - `repos/`: `projectsRepo.ts`, `settingsRepo.ts`, `ingestRepo.ts`, `artifactsRepo.ts`, `approvalsRepo.ts`, `voiceClipsRepo.ts`, `pronunciationRepo.ts`, `rendersRepo.ts`, `eventsRepo.ts`.
- **AI CLI Adapters (`src/main/llm/`):**
  - `detectClis.ts`, `spawnCli.ts`, `extractJson.ts`, `generateJson.ts`, `types.ts`, `index.ts`.
  - `cliAdapters/{agy,claude,codex,shared}.ts`: Dùng cờ đã kiểm với `--help`, chạy thư mục tạm trống, prompt qua `stdin`, giới hạn stdout 5MB, `taskkill /T /F /PID`.
- **Nhập liệu (`src/main/ingest/`):**
  - `brief.ts`, `images.ts` (`sharp` + `onnx-community/BiRefNet-ONNX`), `url.ts` (SSRF guard + static/Playwright), `docs.ts` (`pdf-parse` v2 + `mammoth`), `brandKit.ts` (`node-vibrant` + WCAG AA), `facts.ts`, `pii.ts`, `buildInput.ts`.
- **Agents & Pipeline (`src/main/agents/`, `src/main/pipeline/`):**
  - `promptLoader.ts`, `cliRunner.ts`, `sceneSchemas.ts`, `guards.ts` (Layer-1 thuần code cho script & storyboard).
  - `strategist.ts`, `scriptwriter.ts`, `scriptReview.ts`, `storyboarder.ts`, `storyboardReview.ts`, `visualQa.ts`.
  - `gates.ts` (`assertApproved` bắt buộc ở main process), `cache.ts` (hash theo input + promptVersion + CLI/model + schemaVersion, `invalidateDownstreamCache`), `orchestrator.ts` (tuần tự 14 node, max 2 retry, multi-format `9:16`+`16:9`, manual fallback khi `LLM_UNAVAILABLE`, phát `WorkflowEvent`).
- **Giọng đọc & Âm thanh (`src/main/media/`):**
  - `normalizeVi.ts` (12 bước + từ điển 3 tầng `resources/pronunciation/*.json`), `ssml.ts`, `whisperAlign.ts`, `mix.ts` (FFmpeg LGPL `loudnorm` `-16 LUFS` + sidechain ducking).
  - `tts/{types,mock,edge,vieneu,elevenlabs,ttsService}.ts`.
- **Render (`src/main/render/`):**
  - `RenderEngine.ts`, `playwrightFfmpegEngine.ts`, `renderWorker.ts` (chạy trong process con), `composeHtml.ts`, `localStaticServer.ts` (`127.0.0.1:0`), `themeResolver.ts`, `stills.ts`, `mockAudio.ts`, `spikeFixture.ts`.
- **Tiện ích (`src/main/util/`):**
  - `paths.ts`, `log.ts` (`pino` xoay vòng 14 ngày + redact `apiKey`/`token`/`sk-*`/`%USERPROFILE%`), `safeStorage.ts`, `envCheck.ts`, `diagnostics.ts`, `zip.ts`, `licenseHooks.ts`.

### `src/renderer/` — Giao diện React
- **Cốt lõi:** `main.tsx`, `App.tsx`, `store/appStore.ts`, `lib/{ipc,theme}.ts`.
- **Đa ngôn ngữ & Style:** `i18n/{vi.json,en.json,keys.ts,index.ts}` (`557` khóa), `styles/{tokens,base,components,overlays,workflow}.css`.
- **Components dùng chung:** `Button`, `Card`, `Drawer`, `Toast`, `Stepper`, `StatusBadge`, `ErrorBanner`, `Icon`, `DiagnosticsModal`.
- **Tính năng (`src/renderer/features/`):**
  - `onboarding/`: `OnboardingWizard.tsx`, `EnvCheckPanel.tsx`.
  - `library/`: `LibraryView.tsx`.
  - `wizard/`: `ProjectWizard.tsx`, `WizardStep{Details,Content,Images,Style,Review}.tsx`, `types.ts`.
  - `workflow/`: `WorkflowView.tsx`, `WorkflowDiagram.tsx`, `WorkflowDrawer.tsx`, `workflowHydration.ts`, `diagramGeometry.ts`.
  - `script-review/`: `ScriptReviewView.tsx`, `ScriptLineRow.tsx`, `ScriptIssuesPanel.tsx`, `ManualScriptEditor.tsx`, `useAudioPreview.ts`.
  - `storyboard-review/`: `StoryboardReviewView.tsx`, `ScenePropsEditor.tsx`, `slotLimits.ts`.
  - `render/`: `RenderResultView.tsx`.
  - `settings/`: `SettingsView.tsx`, `AiSettingsTab.tsx`, `VoiceSettingsTab.tsx`, `PronunciationTab.tsx`.
  - `about/`: `AboutView.tsx`.

### Tài nguyên đóng kèm, Script & Tests
- `scenes/`: 12 thư mục cảnh (`HookTitle`, `ProblemPain`, `ProductHero`, `FeatureTriplet`, `BeforeAfter`, `ScreenshotShowcase`, `StatCounter`, `Testimonial`, `PricingOffer`, `StepsHowItWorks`, `LogoReveal`, `CtaEndcard`) + `_shared/` (`base.css`, `timeline.js`, `icons.js`, `karaoke-caption.*`, `schemaHelpers.ts`, `samples/*.png`).
- `themes/`: `clean-blue.json`, `fresh-mint.json`, `midnight-gold.json`, `mono-paper.json`, `vivid-pop.json`, `warm-coral.json`.
- `prompts/` & `knowledge/`: Bản chạy thật copy từ `agent-spec/`, cộng thêm `knowledge/scene-catalog.md` do script sinh tự động.
- `assets/`: `fonts/` (6 họ font Việt OFL + `OFL.txt`), `icons/` (46 SVG Lucide ISC), `sfx/` (`pop.wav`, `whoosh.wav`), `ATTRIBUTION.md`.
- `resources/`: `bin/ffmpeg/` (LGPL shared + `libopenh264`), `bin/playwright-browsers/` (`chromium_headless_shell`), `pronunciation/{vi-acronyms,vi-letters,vi-units}.json`.
- `scripts/`: `check-i18n.ts`, `check-theme-contrast.ts`, `gen-scene-catalog.ts`, `generateSfx.ts`, `license-check.ts`, `verify-render.ts`, `verify-gallery.ts`, `verify-agents.ts`, `benchmark-render.ts`, `run-e2e-packaged.mjs`.
- `tests/`: `unit/` (29 file, gồm `realCli.test.ts`), `fixtures/{cli,ingest}/`, `e2e/` (`01`..`05*.spec.ts` + helpers), `gallery/` (432 ảnh kiểm tra gần nhất, đã gitignore hoặc tạo bởi `verify:gallery`).

---

## 3. Tóm tắt Quyết định Kiến trúc (`DECISIONS.md`)

| Mã | Quyết định | Lý do chính |
|---|---|---|
| `D-001` | Phương án B `playwright-ffmpeg` thay HyperFrames | `@hyperframes/engine@0.10.2` hardcode GPL `libx264` cho CPU encode |
| `D-002` | WAAPI + `window.__seek(tSec)` thay GSAP | GSAP dùng license độc quyền có điều khoản non-compete của Webflow |
| `D-003` | Đóng kèm FFmpeg `BtbN` `win64-lgpl-shared` (`n9.1`) | Dùng `libopenh264`/`h264_mf` + `aac`, không có GPL `x264`/`x265` |
| `D-004` | Đóng kèm `chromium-headless-shell` (BSD-3-Clause) | Đảm bảo chạy offline trên máy Windows sạch không có Chrome/Node |
| `D-005` | Chạy `renderWorker.js` qua `ELECTRON_RUN_AS_NODE=1` | Electron 45.5.0 nhúng sẵn Node 24.22.3 (>= 22.19), hủy `taskkill /T /F` |
| `D-006` | Dùng built-in `node:sqlite` (`DatabaseSync`) thay `better-sqlite3` | Máy dev thiếu MSVC Build Tools và không có prebuild Electron ABI 150 |
| `D-007` | Tách nền `onnx-community/BiRefNet-ONNX` (MIT) + `sharp` unpacked DLL | Tránh `imgly`/`BRIA RMBG`; `libvips` LGPL unpacked ngoài `app.asar` |
| `D-008` | `@playwright/test` & `axe-core` (MPL-2.0) chỉ ở `devDependencies` | Không đóng gói vào `app.asar`; hook `e2e:simulateWorkflow` khóa bằng `PROMO_STUDIO_E2E=1` |
