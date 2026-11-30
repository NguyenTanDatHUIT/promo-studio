# Asset & Bundled Binary Attribution

## Fonts (SIL Open Font License 1.1)
- **Be Vietnam Pro** (`assets/fonts/be-vietnam-pro/`)
  - Source: Google Fonts / `bettergui/BeVietnamPro` (`https://github.com/bettergui/BeVietnamPro`)
  - License: SIL Open Font License 1.1 (`assets/fonts/be-vietnam-pro/OFL.txt`)
- **Inter** (`assets/fonts/inter/`)
  - Source: Google Fonts / `rsms/inter` (`https://github.com/rsms/inter`)
  - License: SIL Open Font License 1.1 (`assets/fonts/inter/OFL.txt`)
- **Montserrat** (`assets/fonts/montserrat/`)
  - Source: Google Fonts / `JulietaUla/Montserrat` (`https://github.com/JulietaUla/Montserrat`)
  - License: SIL Open Font License 1.1 (`assets/fonts/montserrat/OFL.txt`)
- **Lexend** (`assets/fonts/lexend/`)
  - Source: Google Fonts / `googlefonts/lexend` (`https://github.com/googlefonts/lexend`)
  - License: SIL Open Font License 1.1 (`assets/fonts/lexend/OFL.txt`)
- **Nunito** (`assets/fonts/nunito/`)
  - Source: Google Fonts / `googlefonts/nunito` (`https://github.com/googlefonts/nunito`)
  - License: SIL Open Font License 1.1 (`assets/fonts/nunito/OFL.txt`)
- **Noto Sans** (`assets/fonts/noto-sans/`)
  - Source: Google Fonts / `notofonts/latin-greek-cyrillic` (`https://github.com/notofonts/latin-greek-cyrillic`)
  - License: SIL Open Font License 1.1 (`assets/fonts/noto-sans/OFL.txt`)

## Icons
- **Lucide Icons** (`assets/icons/*.svg`, 46 curated vector icons)
  - Source: `lucide-static@1.84.0` (`https://github.com/lucide-icons/lucide`)
  - License: ISC License (`assets/icons/LICENSE`)
  - Commercial redistribution: Permitted under ISC.

## Sound Effects (SFX)
- **Transition & UI Accent SFX** (`assets/sfx/pop.wav`, `assets/sfx/whoosh.wav`)
  - Source: Synthesized via deterministic pure-math PCM generator (`scripts/generateSfx.ts`).
  - License: Original project asset (CC0 / Project-owned, zero third-party copyright).

## Bundled Binaries (External Processes)
- **FFmpeg & FFprobe (Win64 LGPL Shared Build)** (`resources/bin/ffmpeg/`)
  - Source: `BtbN/FFmpeg-Builds` (`https://github.com/BtbN/FFmpeg-Builds/releases`) — `ffmpeg-n9.1-latest-win64-lgpl-shared-9.1.zip`
  - License: LGPL v2.1+ / v3 (`resources/bin/ffmpeg/LICENSE.txt`; built without `--enable-gpl` and without `--enable-nonfree`; excludes GPL `libx264`/`libx265`; includes BSD-licensed `libopenh264` and Windows MediaFoundation `h264_mf`).
  - Usage: Invoked strictly as an external child process (`ffmpeg.exe` / `ffprobe.exe`) with dynamically linked LGPL DLLs.
- **Chromium Headless Shell** (`resources/bin/playwright-browsers/chromium_headless_shell-1255/`)
  - Source: Playwright Chrome for Testing (`chrome-headless-shell` 159.0.8154.6 / r1255 via `playwright-core`)
  - License: BSD-3-Clause (Chromium open-source project)
  - Usage: Invoked strictly as an external child process via `playwright-core` `chromium.launch({ executablePath })`.
