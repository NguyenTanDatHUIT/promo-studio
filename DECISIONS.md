# Architectural & Licensing Decisions (`DECISIONS.md`)

## D-001: Render Engine — Switch from HyperFrames to Plan B (`playwright-ffmpeg`)
- **Date:** 2026-11-30 (Phase 0)
- **Evaluated Packages:** `hyperframes@0.10.2`, `@hyperframes/core@0.10.2`, `@hyperframes/engine@0.10.2`, `@hyperframes/producer@0.10.2` (Apache-2.0).
- **Findings:**
  1. Inspected `@hyperframes/engine@0.10.2` (`dist/services/chunkEncoder.js`, `dist/services/streamingEncoder.js`, `dist/utils/gpuEncoder.js`) and executed `buildEncoderArgs({ useGpu: false, codec: 'h264' })`.
  2. For all CPU/software H.264 encodes (`useGpu: false`, or any Windows host lacking NVENC/QSV/AMF GPU encoders), HyperFrames **hardcodes `-c:v libx264` and `-x264-params`**.
  3. `libx264` is GPL-licensed and strictly forbidden by `02-RULES.md` §A.2, `04-TECH-STACK.md`, and `16-RENDER-ENGINE.md` §3.4. Target machines are explicitly not required to have a dedicated GPU (`04-TECH-STACK.md`: "Không cần GPU").
  4. HyperFrames has no built-in support for LGPL/BSD H.264 (`libopenh264`) or Windows MediaFoundation (`h264_mf`), and requires a ~77-package dependency tree (`puppeteer`, `hono`, `@hono/node-server`, `linkedom`, etc.).
- **Decision:** Immediately switch to **Plan B (`playwright-ffmpeg`)** per `16-RENDER-ENGINE.md` §5, implemented behind the engine-agnostic `RenderEngine` interface (`id: 'playwright-ffmpeg'`). Uninstall `@hyperframes/*` from production dependencies and use `playwright-core` (Apache-2.0) + deterministic `window.__seek(tSec)` + LGPL FFmpeg (`image2pipe` + audio mix).

## D-002: Animation Engine — Web Animations API (WAAPI) + Deterministic JS/CSS vs GSAP
- **Date:** 2026-11-30 (Phase 0)
- **Evaluated License:** GSAP (`gsap`) is distributed under Webflow's proprietary **Standard "No Charge" GSAP License** (not OSI-approved MIT/Apache/BSD/ISC). It includes a non-compete clause prohibiting use in tools that allow users to build visual animations without code in ways that compete with Webflow's visual animation builder.
- **Decision:** **Reject GSAP** due to non-allowlist proprietary license (`02-RULES.md` §A.3) and commercial non-compete ambiguity for a desktop video studio sold to customers (`02-RULES.md` §A.5). Use **Web Animations API (WAAPI) + pure deterministic JS/CSS timeline** driven synchronously by `window.__seek(tSec)`. Zero third-party license burden, zero extra bundle size, and 100% deterministic frame seeking.

## D-003: LGPL FFmpeg Windows Bundling
- **Date:** 2026-11-30 (Phase 0)
- **Source:** `BtbN/FFmpeg-Builds` (`ffmpeg-n9.1-latest-win64-lgpl-shared-9.1.zip`), placed in `resources/bin/ffmpeg/` and packaged via Electron Forge `extraResource`.
- **Verification:** `ffmpeg.exe -version` confirms `--enable-version3`, `--enable-shared`, `--enable-libopenh264`, `--disable-libx264`, `--disable-libx265`, and **no** `--enable-gpl` or `--enable-nonfree`.
- **Usage & Compliance:**
  - Invoked strictly as an external child process (`ffmpeg.exe` / `ffprobe.exe`) with dynamically linked LGPL shared DLLs (`02-RULES.md` §A.2).
  - H.264 video encoding uses `libopenh264` (BSD-licensed OpenH264) or `h264_mf` (Windows MediaFoundation) with `-pix_fmt yuv420p -movflags +faststart`, and audio uses native FFmpeg LGPL `aac`.

## D-004: Headless Chromium Bundling for Offline Packaged Builds
- **Date:** 2026-11-30 (Phase 0)
- **Decision:** Bundle `chromium-headless-shell` (via `playwright-core` `PLAYWRIGHT_BROWSERS_PATH`) inside `resources/bin/playwright-browsers/` using Electron Forge `extraResource`.
- **Rationale:** Ensures packaged installs work on clean Windows machines with no global Chrome/Edge/Node installed and no runtime download required. Open-source Chromium Headless Shell carries a BSD-3-Clause license (allowlisted).

## D-005: Render Worker Process & Electron Runtime
- **Date:** 2026-11-30 (Phase 0)
- **Decision:** Electron (`45.5.0`) embeds Node.js `v24.x` (`>= 22.19.0`). Heavy render work runs in a dedicated `child_process.fork()` worker (`render-worker.js`) spawned from Electron's main process using Electron's embedded `ELECTRON_RUN_AS_NODE=1` runtime—no separate `node.exe` binary is needed.
- **Cancellation:** `AbortSignal` sends a cancel IPC message to the worker and kills the full process tree (`taskkill /T /F /PID` on Windows) within <= 3s, deleting temporary `.part.mp4` files before atomic rename.

## D-006: SQLite Engine — Node.js Built-in `node:sqlite` (`DatabaseSync`) vs `better-sqlite3`
- **Date:** 2026-12-01 (Phase 1, approved by `@coordinator` #14)
- **Context:** `better-sqlite3@13.2.0` native compilation (`npx electron-rebuild -f -w better-sqlite3`) failed because MSVC / Visual Studio C++ Build Tools are not installed on the build host, and `npx prebuild-install -r electron -t 45.5.0` returned HTTP 404 (no prebuilt binary for Electron ABI 150 / `win32-x64`).
- **Decision:** Replace `better-sqlite3` with Node.js's built-in synchronous **`node:sqlite` (`DatabaseSync`)**, which is compiled natively into both host Node `24.20.0` (ABI 137) and Electron `45.5.0` embedded Node `24.22.3` (ABI 150) under the MIT / SQLite Public Domain licenses.
- **Verification:** `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`, `PRAGMA foreign_keys = ON`, `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK` transactions, and `001_init.sql` migrations run identically in both Vitest and Electron 45.5.0 with zero native build toolchain required.

## D-007: Phase 2 Background-Removal Model (`onnx-community/BiRefNet-ONNX`) & `sharp` Dynamic LGPL
- **Date:** 2026-12-01 (Phase 2)
- **Background Removal Model:** Selected `onnx-community/BiRefNet-ONNX` (MIT license, derived from `ZhengPeng7/BiRefNet`, MIT) executed via `@huggingface/transformers` (`Apache-2.0`) and `onnxruntime-node` (`MIT`). Avoids prohibited `imgly/background-removal*` and non-commercial BRIA RMBG models (`02-RULES.md` §A.2). Model weights are downloaded on demand with explicit user confirmation (displaying download size) and cached locally under `%APPDATA%\PromoStudio\models\`.
- **`sharp` Dynamic LGPL (`licenses.allow-lgpl.json`):** `@img/sharp-win32-x64` (`Apache-2.0 AND LGPL-3.0-or-later`) ships `libvips-42.dll` and `libvips-cpp-8.18.8.dll` as dynamically linked DLLs unpacked outside `app.asar` (`asar.unpack: '**/*.{node,dll}'`), satisfying `02-RULES.md` §A.2 dynamic-linking rule.
- **PDF Parser (`pdf-parse@2.4.5`):** Uses `pdf-parse` v2 (`PDFParse` class) for text + embedded image extraction (`14-INGESTION.md` §4).

## D-008: Phase 5 E2E & Accessibility Tooling (`@playwright/test`, `axe-core`)
- **Date:** 2026-12-01 (Phase 5)
- **Decision:** Install `@playwright/test` (`Apache-2.0`) and `axe-core` / `@axe-core/playwright` (`MPL-2.0`) strictly in `devDependencies` for Electron E2E and WCAG automated accessibility verification (`18-TESTING.md` §7). Neither package is bundled or shipped in production `app.asar`.
- **Workflow E2E Test Hook:** A dedicated `e2e:simulateWorkflow` IPC handler emits/persists deterministic `WorkflowEvent` sequences and `node_runs` state, strictly guarded by `process.env.PROMO_STUDIO_E2E === '1'` so production builds reject any simulation call.

## D-009: Default Auto-English Code-Switching inside Vietnamese TTS
- **Date:** 2026-12-01 (Post-Phase 6 Upgrade)
- **Context:** Vietnamese marketing scripts frequently contain English brand/product/feature names (`Aqua`, `Pure`, `CapCut`, `Studio`, `Pro`, `Workflow`). Forcing Vietnamese voices to read unmapped English tokens phonetically degrades voiceover quality, while blocking `script:approve` on every brand word creates unnecessary friction.
- **Decision:** Make `voiceEnglishMode: 'auto_english'` the default in `AppSettingsSchema` and `SettingsRepo` (with opt-in `'vietnamese_phonetic'` fallback):
  1. `segmentViWithEnglish` (`src/main/media/englishSegments.ts`) runs `normalizeVi` first so numbers, currency, dates, units, built-in dictionary terms (`resources/pronunciation/vi-acronyms.json`), and user/project `pronunciation_overrides` retain full priority. Remaining `unknown_word` English tokens populate `autoEnglishTerms` and split into `en` segments, while unknown ALL-CAPS 2–5 letter acronyms (`guessed_acronym`) still block `PRON_UNRESOLVED`.
  2. Multilingual voices (`elevenlabs`, `edge` `*MultilingualNeural`) receive mixed text intact. Single-language Vietnamese voices (`vi-VN-HoaiMyNeural`, `vi-VN-NamMinhNeural`, `vieneu`) synthesize `vi` segments in the Vietnamese voice and `en` segments in a matched-gender English neural voice (`en-US-JennyNeural` / `en-US-GuyNeural`, gracefully falling back to the Vietnamese voice when offline), trim silence, stitch with LGPL FFmpeg `acrossfade` (~25ms), and remap `WordTiming` offsets back to original display tokens.
  3. `englishMode` is part of `computeLineTtsHash` so toggling modes invalidates only affected TTS cache keys.

## D-010: P0 Project-Relative Asset Resolution, Strict Asset Verification & Theme Validation
- **Date:** 2026-12-01 (P0 Fix)
- **Context:** Real project renders dropped user product/logo images silently because `AssetRef.path` is stored relative to `projectFolder` (`assets/<id>.jpg`) while `composeHtml.ts` checked `existsSync(asset.path)` against `process.cwd()` and silently returned, leaving `scene-data.assets` populated only with `_shared/samples` and producing empty `<img data-asset>` slots. Additionally, invalid `themeId` values (e.g. `midnight-indigo`) fell back silently to `clean-blue` inside `loadThemeById`.
- **Decision:**
  1. Standardize all project asset reads on `resolveProjectPath(projectFolder, rel)` (`src/main/util/paths.ts`), rejecting empty paths, root references, or `..` / absolute traversals outside `projectFolder`. Resolve assets in `orchestrator.ts` before `ComposeRequest`, and apply `resolveProjectPath` in `composeHtml.ts`, `stills.ts`, `images.ts`, `phase2Handlers.ts`, and `phase5Handlers.ts`.
  2. Remove silent `return` in `copyProjectAssets` (`composeHtml.ts`): throw `AppError('ASSET_MISSING', { id, path })` when any asset is missing on disk or referenced without a source, and inject `_shared/samples` only when `includeSampleAssets: true` (gallery/benchmark/sample tests), never in real pipeline runs.
  3. Add post-load `<img data-asset>` verification (`src/main/render/assetVerification.ts`) across `renderWorker.ts` / `playwrightFfmpegEngine.ts`, `stills.ts` (`inspectComposedDom`), and `scripts/verify-gallery.ts`, failing with `AppError('ASSET_NOT_LOADED', { scene, assetId })` whenever an expected image has empty `src` or `naturalWidth === 0`.
  4. Enforce valid `themes/*.json` IDs via `THEME_UNKNOWN` blocker in `evaluateStoryboardGuard` (`guards.ts`), pass `valid_themes` to `storyboarder` (`prompts/storyboarder.md` v3), surface `THEME_UNKNOWN` in `phase4Handlers.ts`, and log explicit warnings in `loadThemeById` (`themeResolver.ts`).

## D-011: Product-First Storyboarding (`PRODUCT_COVERAGE`), Visual QA DOM Area Measurement & Review UI
- **Date:** 2026-12-01 (P1.5–P1.8)
- **Context:** Even after fixing P0 relative asset resolution, videos with user-supplied product photos still showed the product in only a single `ProductHero` scene while `HookTitle` and content scenes stayed text-only, and Visual QA had no quantitative DOM check for product visibility or size.
- **Decision:**
  1. **Product-First Storyboarder (`prompts/storyboarder.md` v4):** Require scene 1 (`HookTitle`) to show a product image when `product_image` assets exist, require product placement across suitable scenes (`productPlacement`: `hero` | `side` | `inset` | `backdrop`; `productFit`: `auto` | `cutout` | `photo`), and require full coverage of all product assets.
  2. **`PRODUCT_COVERAGE` Blocker Guard (`src/main/agents/guards.ts`, `src/shared/errors.ts`, `phase4Handlers.ts`):** When `ProjectInput.assets` contains `kind === 'product_image'`, block `storyboard_review` and `storyboard:approve` with `PRODUCT_COVERAGE` if (i) any product image asset ID is unused across `props.assetId`, `props.productAssetId`, `props.productAssetIds`, or `scene.assetIds`, (ii) duration share of non-`CtaEndcard`/non-`LogoReveal` scenes showing a product image is `< 60%`, or (iii) scene 1 has no product image and no explicit `noProductReason`/`productOptOutReason`.
  3. **Visual QA Product DOM Telemetry (`src/main/render/productMetrics.ts`, `stills.ts`, `renderWorker.ts`, `visualQa.ts`, `prompts/visual-qa.md` v2):** Measure clipped viewport bounding-box area of visible `[data-product-img]` elements relative to frame area (`productAreaRatio` and `productImages` list with natural vs rendered dimensions), include it in captured still metadata and Visual QA `<dom_inspection>` prompt input, and add `PRODUCT_NOT_VISIBLE` and `PRODUCT_LOW_QUALITY` issue codes.
  4. **Storyboard Review UI (`StoryboardReviewView.tsx`, `phase4Handlers.ts` `storyboardGet`):** Return optional `StoryboardAssetPreview[]` (`dataUrl`, `width`, `height`, `hasAlpha`) from `storyboard:get`, render product thumbnails in the scene strip and scene editor, and provide a localized `productPlacement` selector (`hero`, `side`, `inset`, `backdrop`) without touching spoken narration lines.
  5. **Deferred P2 Observations (`OUTSTANDING-ISSUES.md`):** Documented karaoke subtitle phonetic respelling vs `displayTokens` and phone number grouping cadence (`0909 888 999`) without altering TTS/caption code.

## D-0xx: Vietnamese narration is VieNeu-TTS only (supersedes D-009 item 2)
- **Date:** 2026-12-01
- **Decision:** Edge Neural no longer exposes any Vietnamese voice (`vi-VN-HoaiMyNeural`, `vi-VN-NamMinhNeural`, `*Multilingual` as `vi` removed); Edge is English-only. Vietnamese is always synthesized by VieNeu-TTS v3 Turbo (bilingual, local CPU/ONNX), which reads English terms natively, so the per-language segment stitching (`tts/codeSwitch.ts`) was deleted.
  1. `src/main/media/tts/defaults.ts#resolveTtsRoute` maps stale settings (`edge` engine, `vi-VN-*`/`vieneu-*` voice IDs) to `vieneu` + `Hải Đăng` for `vi`; English with `vieneu` routes to Edge `en-US-AndrewNeural`.
  2. Vietnamese never falls back to Edge on failure (the VieNeu error, e.g. `MODEL_DOWNLOAD_FAILED`, is surfaced); English may still fall back to Edge.
  3. Local server: `resources/vieneu/server.py` (loopback `127.0.0.1:8123`, `GET /health`, `POST /tts`), auto-started by `tts/vieneuRuntime.ts`. One-time setup: `resources/vieneu/setup.bat` (creates `.venv`, gitignored). Only `server.py`, `setup.bat`, and `start.bat` are packaged via `forge.config.ts` `extraResource` (never `.venv`), and `vieneuRuntime.ts` resolves Python from user-writable `%APPDATA%\PromoStudio\vieneu\.venv` as well as dev `resources/vieneu/.venv`.
  4. `auto_english` normalization still runs before synthesis (numbers, currency, dictionary terms); VieNeu receives the normalized `spokenText` in a single request.

## D-012: OpenAI-Compatible HTTP Provider (DeepSeek / OpenRouter / Gemini / Ollama)
- **Date:** 2026-12-03
- **Context:** Users without local agent CLIs (`claude`, `codex`, `agy`) or seeking lower latency/cost need direct HTTP LLM access across cloud APIs (DeepSeek, OpenRouter, Gemini OpenAI-compatible endpoint) and local Ollama servers without adding heavyweight SDKs or leaking API keys.
- **Decision:** Add a first-class OpenAI-compatible HTTP provider (`src/main/llm/`) selectable alongside CLI backends:
  1. **Encrypted Credential Storage:** API keys are encrypted at rest via Electron `safeStorage` (never stored in plaintext in SQLite or logs, and redacted from all error/diagnostic payloads).
  2. **SSRF & URL Validation:** Custom base URLs enforce strict scheme/host validation (`https://` for remote endpoints, with explicit loopback allowlist for local Ollama `http://127.0.0.1` / `http://localhost`), blocking link-local/metadata/private-network SSRF targets.
  3. **Unified Role Routing:** Role assignments and `defaultModels` route seamlessly through the same JSON-schema validation and retry pipeline as CLI providers.

## D-013: Render & Pipeline Acceleration
- **Date:** 2026-12-03
- **Context:** End-to-end video generation spent excessive wall-clock time on sequential LLM reviews, missed script/storyboard step caches, sequential network TTS calls, synchronous FFmpeg probing, redundant post-encode loudness decoding, and single-page CPU-only video frame capture.
- **Decision:** Accelerate both the agent/audio pipeline and render engine without relaxing quality or LGPL licensing constraints:
  1. **Multi-Page Deterministic Chromium Frame Capture & Hardware H.264 Probing:** Capture frames across parallel headless Chromium pages driven by `window.__seek(tSec)`, probe available hardware H.264 encoders (`h264_nvenc`, `h264_qsv`, `h264_amf`, `h264_mf`) with automatic fallback to BSD-licensed `libopenh264` (never GPL `libx264`), and capture Visual QA stills inline/in batch.
  2. **Parallel `scriptReview` & Guard Short-Circuit:** Execute `critic` and `read-aloud-reviewer` concurrently via `Promise.all`, and short-circuit immediately (`<5ms`) when deterministic code guards detect a `blocker` on retryable attempts.
  3. **Complete Step Caching & Smart Early Exit:** Include effective `model` (role override or `defaultModels[cli]`) and `effort` in `computeStepInputHash` across `strategy`, `script`, and `storyboard`; check `readStepCache` before calling `runScriptwriter` / `runStoryboarder`; and early-accept minor-only drafts when `autoApproveAll` is enabled with acceptable quality scores.
  4. **Concurrent Network TTS & Async Audio Probing:** Run a bounded worker pool (`concurrency = 3` for network/mock providers after locking fallback on clip 0, `concurrency = 1` for local CPU VieNeu), convert `probeAudioDurationMs` from blocking `spawnSync` to async `spawn`, and make post-encode `measureLoudnessEbur128` verification opt-in (`verifyLoudness?: boolean`, default `false`).
  5. **Visual QA Auto-Re-Render Loop:** When Visual QA produces a refined storyboard v2 without guard blockers under `autoApproveAll` (or when `reviewStoryboard` is off), automatically re-compose and re-render once; otherwise pause at `storyboard_approval` for manual review.
