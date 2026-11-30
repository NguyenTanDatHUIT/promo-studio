# 04 — TECH STACK

Phiên bản ghi ở đây là **mức tối thiểu đã biết tốt**; khi cài, dùng bản ổn định mới nhất cùng major và kiểm lại license bằng `scripts/license-check.ts`. Cái gì chưa chắc (đánh dấu ⚠) phải xác minh ở Phase 0/1.

## Cho phép
| Mảng | Thư viện | License | Ghi chú |
|---|---|---|---|
| Runtime | Node ≥ 22.19 (HyperFrames yêu cầu), Electron (bản ổn định mới nhất) | MIT | |
| Khung | `@electron-forge/*` + plugin Vite | MIT | Theo mẫu `remotion-dev/template-electron` về cấu trúc (chỉ tham khảo, không dùng gói Remotion) |
| UI | React 18+, TypeScript strict, Vite | MIT | Không cần UI framework nặng; dùng token CSS riêng |
| Trạng thái UI | Zustand | MIT | |
| Validate | zod, zod-to-json-schema | MIT | |
| DB | better-sqlite3 | MIT | Cần rebuild cho Electron (`@electron/rebuild`) |
| Engine render | `hyperframes`, `@hyperframes/core`, `@hyperframes/engine`, `@hyperframes/producer` | Apache-2.0 | ⚠ Kiểm cách cấp Chrome/FFmpeg khi đóng gói |
| Animation | GSAP ⚠ (đọc điều khoản) hoặc Web Animations API/CSS | – | Quyết định Phase 0 |
| Ảnh | sharp | Apache-2.0 | |
| Tách nền | `@huggingface/transformers` + model BiRefNet / U²-Net | Apache-2.0 + license model ⚠ | Kiểm license từng model; cấm BRIA RMBG |
| Màu logo | node-vibrant | MIT | |
| Web | playwright-core (hoặc Chromium của Electron ⚠) , cheerio, undici | Apache-2.0 / MIT | |
| Tài liệu | pdf-parse (hoặc pdfjs-dist), mammoth | MIT / Apache-2.0 | |
| TTS | msedge-tts (đang dùng ở app cũ), VieNeu-TTS **v3** chạy cục bộ (Apache-2.0), ElevenLabs REST (người dùng tự nhập key) | – | VieNeu v4 là bản đóng/API → không đóng gói |
| Căn thời gian chữ | whisper.cpp (MIT) gọi trực tiếp, mô hình ggml tải lần đầu với sự đồng ý của người dùng | MIT | Không dùng `@remotion/install-whisper-cpp` |
| Âm thanh | ffmpeg bản **LGPL** (đóng kèm, tiến trình riêng) | LGPL | Không dùng bản GPL/x264 để phân phối ⚠ kiểm HyperFrames kèm gì |
| Log | pino | MIT | |
| i18n | tự viết nhẹ (`t(key, params)`), hoặc `i18next` | MIT | Giữ định dạng ICU cho số nhiều |
| Test | vitest, @playwright/test (E2E Electron), ffprobe qua `ffprobe-static` hoặc ffmpeg đã đóng kèm | MIT/Apache | |
| Kiểm license | `license-checker-rseidelsohn` hoặc tương đương | BSD | |
| Đóng gói | Electron Forge makers (Squirrel/WiX/zip) | MIT | Ký số + cập nhật do hệ thống bán hàng sẵn có xử lý |

## Font (đóng kèm, OFL)
Be Vietnam Pro, Inter, Montserrat, Lexend, Nunito, Noto Sans (subset Vietnamese). Tải từ nguồn gốc, kèm file OFL, ghi `assets/ATTRIBUTION.md`. **Không** tải font từ CDN lúc render.

## Cấm
`remotion`, `@remotion/*`, `imgly/background-removal*`, mọi gói AGPL/GPL/SSPL, model BRIA RMBG, `ffmpeg` bản `--enable-gpl`/`--enable-nonfree`, thư viện nhạc/SFX không rõ license, CDN lúc chạy.

## Tham khảo (chỉ đọc, không chép nguyên văn nếu license không rõ)
| Repo | Dùng để |
|---|---|
| heygen-com/hyperframes (Apache-2.0) | Cách viết composition HTML, skill của HyperFrames |
| coreyhaines31/marketingskills (MIT) | Khung viết nội dung marketing → chuyển thành `knowledge/*` |
| Vincentwei1021/video-shotcraft (Apache-2.0), iart-ai/motion-skills (MIT) | Mẫu storyboard, công thức shot, vòng chụp khung hình kiểm tra |
| Remocn/remocn (MIT), magicui (MIT) | Ý tưởng hiệu ứng; port sang HTML/CSS/GSAP |
| Cuongyd196/remotion-cuongit-template (MIT) | Cấu trúc nội dung tiếng Việt 9:16 |
| pnnbao97/VieNeu-TTS (Apache-2.0) | TTS tiếng Việt cục bộ |
| OpenMontage (AGPL), remotion-dev/skills (license không nêu) | **Chỉ đọc ý tưởng** |

## Yêu cầu máy tối thiểu (ghi vào màn Giới thiệu/Onboarding)
Windows 10/11 64-bit, RAM ≥ 8 GB (khuyến nghị 16 GB), ổ trống ≥ 5 GB (model + cache), CPU 4 nhân trở lên. Không cần GPU. Ít nhất một AI CLI đã đăng nhập.
