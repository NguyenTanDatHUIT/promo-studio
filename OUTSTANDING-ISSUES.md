# Outstanding Issues & Deferred Verifications

## Phase 0
1. **Clean Windows VM End-to-End Installer Test (Deferred to Phase 6)**
   - **Current Status:** Packaged `.exe` (`out/Promo Video Studio-win32-x64/Promo Video Studio.exe`) and Squirrel installer (`Promo Video Studio-0.1.0 Setup.exe`) were built and verified locally with a stripped `PATH="C:\Windows\System32;C:\Windows"` (excluding global Node, Chrome, and FFmpeg), producing valid 1080x1920 15.0s MP4 output in ~16.1s.
   - **Remaining Check:** Fresh install + render + uninstall on a completely separate clean Windows 10/11 VM (without any dev artifacts on disk) remains deferred to Phase 6 release QA (`00-START-HERE.md` §5 & `19-PHASE-CHECKLIST.md` Phase 6).
2. **Engine & Animation Decisions / Caveats (Resolved in `DECISIONS.md`)**
   - HyperFrames `0.10.2` was rejected because `@hyperframes/engine` hardcodes GPL `libx264` for CPU encoding; switched to Plan B (`playwright-ffmpeg`) using `libopenh264` + LGPL shared FFmpeg (`DECISIONS.md` D-001, D-003).
   - GSAP was rejected due to Webflow's proprietary license non-compete clause; standardized on deterministic Web Animations API (WAAPI) + `window.__seek(tSec)` (`DECISIONS.md` D-002).

## Phase 1
1. **SQLite Implementation (`node:sqlite` vs `better-sqlite3`, D-006)**
   - **Reason:** Host build machine lacks MSVC / Visual Studio C++ Build Tools, and `better-sqlite3@13.2.0` has no prebuilt binary for Electron 45 (ABI 150).
   - **Resolution:** Approved by `@coordinator` (#14) to use built-in `node:sqlite` (`DatabaseSync`, MIT / SQLite Public Domain), verified in both Vitest (Node 24.20.0) and packaged Electron 45.5.0 (Node 24.22.3).
2. **Third-Party AI CLI Terms-of-Use Notice (`05-LLM-CLI-ADAPTERS.md` §8)**
   - Consumer OAuth plans for `agy`, `claude`, and `codex` carry ToS restrictions regarding third-party automated harnesses. Settings AI tab displays `settings.ai.terms` notice and users run their own local CLI/account at their own discretion; API-key auth is recommended for commercial/automated workflows.

## Phase 2
1. **Background Removal Model First-Use Download (`onnx-community/BiRefNet-ONNX`, MIT)**
   - First-time background removal requires downloading ~170–220 MB ONNX weights from Hugging Face into `%APPDATA%\PromoStudio\models\`. The UI gates this behind an explicit user confirmation prompt (`needsDownloadConfirm: true`) and falls back gracefully to the original image if offline.
2. **File Length Soft Target (`02-RULES.md` §H.34)**
   - `src/main/ingest/url.ts` (667 lines) and `src/main/ingest/facts.ts` (432 lines) exceed the 400-line soft target and can be split into helper modules in a future cleanup pass.

## Phase 3
1. **Gallery Subjective Visual Review & Theme Primary Contrast Adjustment**
   - `npm run verify:gallery` rendered and verified all `432` combinations (`12 scenes × 2 formats × 6 themes × {vi, en, stressVi}`) with automated DOM layout/font/safe-area/contrast checks (`0` failures), and `@verifier` visually inspected 6 representative PNGs across all 6 themes and `stressVi`. Full human visual inspection across all 432 stills (`18-TESTING.md` §9) remains part of release QA.
   - Primary/accent hex values in `themes/{clean-blue,fresh-mint,warm-coral,vivid-pop}.json` were darkened/lightened from the nominal palette notes in `08-VIDEO-THEMES.md` §2 (`#047857`, `#C83226`, `#A78BFA`, `#B45309`) so text rendered in `--c-primary`/`--c-accent` on `--c-bg` and `--c-surface` achieves `>= 4.5:1` WCAG AA contrast everywhere (`>= 4.86:1` measured across all 6 themes).

## Phase 4
1. **Live CLI Verification Scope (`REAL_CLI=1 npm run verify:agents`)**
   - `npm run verify:agents` (`detect-only`) verified all 3 installed CLIs (`claude 2.1.332`, `codex 0.166.0`, `agy 1.5.20`). Under `REAL_CLI=1` (`testCliConnection` + live `runStrategist` `CreativeBrief` JSON schema check), `claude` and `agy` passed (`ok: true`), while `codex` failed on the host because `~/.codex/config.toml` specifies `'gpt-6.1-sol'` which ChatGPT accounts reject; live full 5-agent end-to-end runs (`REAL_CLI=full`) remain subject to user CLI account/model configuration and Phase 6 manual QA.
2. **File Length Soft Target (`02-RULES.md` §H.34)**
   - `src/main/media/normalizeVi.ts`, `src/main/pipeline/orchestrator.ts`, and `src/main/ipc/phase4Handlers.ts` exceed the 400-line soft target and can be decomposed into focused sub-modules in a cleanup pass.

## Phase 5
1. **Localized Pronunciation Unresolved-Reason Labels (`ScriptLineRow.tsx:170`)**
   - Automated E2E (`8/8` passing in both dev Electron and `PROMO_STUDIO_E2E_PACKAGED=1` packaged `.exe`, with 0 `axe-core` serious/critical violations) passed cleanly; `@verifier` noted `ScriptLineRow.tsx` renders `item.reason` enum (`guessed_acronym` / `unknown_word`) raw instead of a localized label, scheduled for Phase 6 UI polish (**resolved in Phase 6 commit `eb7af4a`**).

## Phase 6 & Release QA
1. **Separate Clean Windows 10/11 VM Install & Uninstall QA (`00-START-HERE.md` §5 & `18-TESTING.md` §9)**
   - **Verified locally:** `npm run make` generated Squirrel installer (`out/make/squirrel.windows/x64/Promo Video Studio-0.1.0 Setup.exe`, 548.5 MB) and portable ZIP (`Promo Video Studio-win32-x64-0.1.0.zip`, 563.9 MB), and the packaged `.exe` passed isolated `PATH` render tests (`~16.1s` 15s MP4) and packaged Playwright E2E (`npm run e2e:packaged`).
   - **Remaining manual step:** Full GUI install -> create/render -> uninstall cycle on a completely separate fresh Windows 10/11 VM with zero dev tools remains a manual release-engineering step.
2. **Guided Manual Quality Checks (`18-TESTING.md` §9)**
   - Automated suites cover `normalizeVi` (66 cases), `mix.ts` EBU R128 (`-14..-17 LUFS`), `verify:gallery` (432 layout/contrast/safe-zone stills), `axe-core` (0 serious/critical across all screens), and `REAL_CLI=1` probe (`claude` & `agy` passed `testCliConnection` + `runStrategist`; `codex` failed on host due to `~/.codex/config.toml` specifying `'gpt-6.1-sol'` which ChatGPT accounts reject). Subjective human listening/viewing across sample videos (`18-TESTING.md` §9) requires human sign-off prior to distribution.
3. **Optional On-Demand Model Downloads (BiRefNet-ONNX, VieNeu v3, whisper.cpp)**
   - To keep the base installer compact and comply strictly with commercial licensing, optional local models (`onnx-community/BiRefNet-ONNX` MIT ~170–220 MB, VieNeu-TTS v3 Apache-2.0, `whisper.cpp` MIT ggml weights) are downloaded only upon user confirmation when first invoked, with built-in offline fallbacks (original image without bg-removal, `edge` / `mock` TTS, even word-timing alignment).
4. **Third-Party AI CLI Consumer OAuth ToS (`05-LLM-CLI-ADAPTERS.md` §8)**
   - Consumer OAuth plans for `agy`, `claude`, and `codex` carry ToS restrictions regarding automated third-party harnesses; Settings AI tab displays `settings.ai.terms` and recommends API-key auth for commercial/automated use.
5. **30s 9:16 Render Benchmark (`scripts/benchmark-render.ts`, `82cf9ec`)**
   - Measured real 6-scene 30s `9:16` (1080×1920 @ 30fps) render via `PlaywrightFfmpegEngine`: **39,807–41,805 ms** (`39.8–41.8s <= 90s` target) and **693–714 MB** peak working-set RAM (`<= 2048 MB` target).
6. **`visual_qa` Auto-Fix Re-Render Workflow Behavior (`orchestrator.ts`)**
   - When `visual_qa` runs (`supportsImages: true`) and finds `major`/`blocker` issues, the single auto-fix loop saves a refined storyboard `v2` + `storyboard_review` artifact and finishes at `done`, leaving user re-approval of storyboard `v2` and triggering `retryNode('compose')` as an explicit user action rather than automatically re-pausing at `storyboard_approval` mid-`done`.

## P2 — Observed Voice & Caption Issues (Deferred / Do Not Fix Yet)
1. **Karaoke Captions Display Phonetic Respelling Instead of Original Spelling (`captions.json` / `22-PRONUNCIATION.md`)**
   - **Observation:** In real project renders (e.g. `gioi-thieu-may-pha-ca-phe-cam-tay-aerobr-wndt6n`), karaoke subtitles display phonetic respelling tokens (e.g. `"e-rô-bờ-ru pờ-rô"`, `"cờ-re-ma"`) instead of preserving the original brand/product spelling (`"AeroBrew Pro"`, `"crema"`). Per `agent-spec/22-PRONUNCIATION.md`, captions must render `displayTokens` (original spelling) while TTS consumes `spokenText`.
   - **Status:** Recorded for deferred P2 fix; do not alter caption/pronunciation code until explicitly requested.
2. **Vietnamese Phone Number Grouping Rhythm (`0909 888 999`)**
   - **Observation:** Phone numbers such as `0909 888 999` are currently spoken in digit groups `"không chín không chín, tám tám tám, chín chín chín"`; digit grouping cadence and pause/intonation rules need review and tuning against `22-PRONUNCIATION.md`.
   - **Status:** Recorded for deferred P2 fix; do not alter phone normalization code until explicitly requested.
