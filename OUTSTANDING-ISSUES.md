# Outstanding Issues & Deferred Verifications

## Phase 0
1. **Clean Windows VM End-to-End Installer Test (Deferred to Phase 6)**
   - **Current Status:** Packaged `.exe` (`out/Promo Video Studio-win32-x64/Promo Video Studio.exe`) and Squirrel installer (`Promo Video Studio-0.1.0 Setup.exe`) were built and verified locally with a stripped `PATH="C:\Windows\System32;C:\Windows"` (excluding global Node, Chrome, and FFmpeg), producing valid 1080x1920 15.0s MP4 output in ~16.1s.
   - **Remaining Check:** Fresh install + render + uninstall on a completely separate clean Windows 10/11 VM (without any dev artifacts on disk) remains deferred to Phase 6 release QA (`00-START-HERE.md` §5 & `19-PHASE-CHECKLIST.md` Phase 6).
2. **Engine & Animation Decisions / Caveats (Resolved in `DECISIONS.md`)**
   - HyperFrames `0.10.2` was rejected because `@hyperframes/engine` hardcodes GPL `libx264` for CPU encoding; switched to Plan B (`playwright-ffmpeg`) using `libopenh264` + LGPL shared FFmpeg (`DECISIONS.md` D-001, D-003).
   - GSAP was rejected due to Webflow's proprietary license non-compete clause; standardized on deterministic Web Animations API (WAAPI) + `window.__seek(tSec)` (`DECISIONS.md` D-002).
