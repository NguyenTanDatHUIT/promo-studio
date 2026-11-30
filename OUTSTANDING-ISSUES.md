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
   - Automated E2E (`8/8` passing in both dev Electron and `PROMO_STUDIO_E2E_PACKAGED=1` packaged `.exe`, with 0 `axe-core` serious/critical violations) passed cleanly; `@verifier` noted `ScriptLineRow.tsx` renders `item.reason` enum (`guessed_acronym` / `unknown_word`) raw instead of a localized label, scheduled for Phase 6 UI polish.
