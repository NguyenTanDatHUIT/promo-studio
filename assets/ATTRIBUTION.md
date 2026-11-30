# Asset & Bundled Binary Attribution

## Fonts
- **Be Vietnam Pro** (`assets/fonts/be-vietnam-pro/`)
  - Source: Google Fonts / `bettergui/BeVietnamPro` (`https://github.com/bettergui/BeVietnamPro`)
  - License: SIL Open Font License 1.1 (`assets/fonts/be-vietnam-pro/OFL.txt`)
  - Commercial redistribution: Permitted under OFL 1.1.

## Bundled Binaries (External Processes)
- **FFmpeg & FFprobe (Win64 LGPL Shared Build)** (`resources/bin/ffmpeg/`)
  - Source: `BtbN/FFmpeg-Builds` (`https://github.com/BtbN/FFmpeg-Builds/releases`) — `ffmpeg-n9.1-latest-win64-lgpl-shared-9.1.zip`
  - License: LGPL v2.1+ / v3 (`resources/bin/ffmpeg/LICENSE.txt`; built without `--enable-gpl` and without `--enable-nonfree`; excludes GPL `libx264`/`libx265`; includes BSD-licensed `libopenh264` and Windows MediaFoundation `h264_mf`).
  - Usage: Invoked strictly as an external child process (`ffmpeg.exe` / `ffprobe.exe`) with dynamically linked LGPL DLLs.
- **Chromium Headless Shell** (`resources/bin/playwright-browsers/chromium_headless_shell-1255/`)
  - Source: Playwright Chrome for Testing (`chrome-headless-shell` 159.0.8154.6 / r1255 via `playwright-core`)
  - License: BSD-3-Clause (Chromium open-source project)
  - Usage: Invoked strictly as an external child process via `playwright-core` `chromium.launch({ executablePath })`.
