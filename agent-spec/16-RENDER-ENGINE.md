# 16 — ENGINE RENDER VIDEO

Engine hiện tại (đã chốt ở Phase 0, xem `DECISIONS.md` D-001): **Phương án B — `playwright-ffmpeg`** (`id: 'playwright-ffmpeg'`, `src/main/render/playwrightFfmpegEngine.ts`), triển khai sau giao diện chung `RenderEngine`.
Mọi thứ phía trên (agent, cảnh, theme) **không biết** engine cụ thể — chỉ nói chuyện qua `RenderEngine`.

> ✅ **Kết quả xác minh Phase 0 (2026-11-30):** Đã đánh giá trực tiếp `hyperframes@0.10.2` (`@hyperframes/core`, `@hyperframes/engine`, `@hyperframes/producer`). Trong `@hyperframes/engine@0.10.2` (`dist/services/chunkEncoder.js`, `streamingEncoder.js`, `gpuEncoder.js`), nhánh mã hóa phần mềm H.264 (`useGpu: false` hoặc máy không có NVENC/QSV/AMF) **hardcode `-c:v libx264` và `-x264-params`**, không hỗ trợ `libopenh264` hay `h264_mf`. Vì `libx264` là GPL (bị cấm ở `02-RULES.md` §A.2) và máy người dùng không bắt buộc có GPU (`04-TECH-STACK.md`), dự án chuyển sang **Phương án B (`playwright-ffmpeg`)** theo đúng cổng Phase 0.
>
> **Animation (D-002):** Không dùng GSAP (license độc quyền của Webflow có điều khoản non-compete); dùng **Web Animations API (WAAPI)** (`animation.pause()` + `animation.currentTime = tMs`) và timeline JS/CSS xác định qua `window.__seek(tSec)`.

## 1. Giao diện
```ts
interface RenderEngine {
  id: 'hyperframes' | 'playwright-ffmpeg';
  prepare(): Promise<EngineStatus>;                       // kiểm Chrome/FFmpeg; tải nếu thiếu (hỏi người dùng)
  compose(req: ComposeRequest): Promise<ComposedProject>; // dựng thư mục HTML của dự án (đồng bộ, nhanh)
  still(c: ComposedProject, at: {sceneId:string; tSec:number; format:AspectRatio}, out:string): Promise<void>;
  render(c: ComposedProject, opts: {format:AspectRatio; fps:30|60; out:string; onProgress(p:number):void}, signal:AbortSignal): Promise<RenderResult>;
}
interface ComposeRequest {
  storyboard: Storyboard; script: Script; theme: Theme; brand: BrandKit;
  voice: { perLine: Record<lineId,{audioPath:string; startMs:number; endMs:number; words:WordTiming[]}>; mixedAudioPath: string };
  assets: AssetRef[]; captions: { enabled:boolean; style:string }; lang: 'vi'|'en'; fps: 30|60;
}
```
`render` trả `{ path, durationMs, sizeBytes }`. Hủy bằng `AbortSignal` (kill cây tiến trình, xóa file dở).

## 2. `compose`: từ storyboard ra thư mục HTML
Thư mục tạm `<project>/cache/compose/<hash>/<format>/`:
```
index.html                # khung chính: <div id="stage"> + <audio> + các <section data-scene>
scenes/<sceneId>.html     # HTML từ scenes/<Type>/template.html đã điền props (textContent)
styles/theme.css          # biến theme + brand đã kiểm tương phản
styles/fonts.css          # @font-face trỏ file cục bộ (assets/fonts)
scripts/timeline.js       # dựng timeline tổng: mỗi cảnh = một nhánh, mốc theo thời lượng
assets/*                  # ảnh đã xử lý (copy/hard-link)
audio/mix.m4a             # track đã trộn (giọng + nhạc + sfx)
captions.json             # mốc từng chữ theo thời gian tuyệt đối
```
Quy tắc:
- Tất cả tài nguyên **cục bộ** (không CDN). Chặn mạng ngoài khi render (route abort mọi request không phải `file:`/`localhost`).
- Chèn dữ liệu bằng `textContent` / thuộc tính đã escape; không `innerHTML` với dữ liệu người dùng.
- Mỗi cảnh có `data-start`, `data-duration` (giây, đã làm tròn theo khung hình); chuyển cảnh chồng lên nhau theo `transitionIn`.
- Timeline tổng **xác định**: `seek(t)` cho cùng `t` luôn ra cùng khung hình. Cấm `Math.random()` không hạt giống, `Date.now()`, hoạt họa dựa theo `requestAnimationFrame` thật, video/GIF tự chạy, CSS animation không điều khiển được (dùng `animation-play-state: paused` + `animation-delay` âm theo `t`, hoặc điều khiển bằng timeline).
- Khung phụ đề: vẽ từ `captions.json` theo `t`; không nằm trong template cảnh để dùng chung.
- Hash thư mục = hash(storyboard + theme + brand + audio + phiên bản scene library); trùng → tái dùng, không dựng lại.

## 3. Đánh giá HyperFrames (đã loại ở Phase 0) & Kiến trúc thực tế (`playwright-ffmpeg`)
1. **Lý do loại HyperFrames (`0.10.2`):** `createRenderJob` / `executeRenderJob` trong `@hyperframes/producer@0.10.2` dùng `@hyperframes/engine` — gói này hardcode `-c:v libx264` cho nhánh CPU và đòi hỏi `chrome-headless-shell` riêng + ~77 gói phụ thuộc (`puppeteer`, `hono`, `@hono/node-server`, `linkedom`, ...). Dùng bản FFmpeg LGPL (`--disable-libx264`) sẽ lỗi trên mọi máy không có GPU phần cứng.
2. **Tiến trình con (`render-worker.js`):** Electron `45.5.0` nhúng sẵn Node v24.x (`>= 22.19`). Main process gọi `child_process.fork(workerPath)` với `ELECTRON_RUN_AS_NODE=1` nên **không cần đóng gói Node riêng**.
3. **Trình duyệt headless:** Đóng kèm `chromium-headless-shell` (BSD-3-Clause, tải qua `playwright-core` `PLAYWRIGHT_BROWSERS_PATH`) tại `resources/bin/playwright-browsers/`, đưa vào `extraResource` của `forge.config.ts` để máy sạch không cần Chrome/Edge toàn cục.
4. **FFmpeg LGPL:** Đóng kèm bản `BtbN/FFmpeg-Builds` `win64-lgpl-shared` (`--enable-version3 --enable-shared --enable-libopenh264 --disable-libx264 --disable-libx265`, không `--enable-gpl`/`--enable-nonfree`) tại `resources/bin/ffmpeg/` (`extraResource`). Chạy như tiến trình con độc lập với DLL động; mã hóa H.264 bằng `libopenh264` (`-b:v 8M`) + filter `scale=in_range=pc:out_range=tv:flags=bicubic,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv`, audio `aac -b:a 192k -ar 48000`, `-movflags +faststart`.
5. **Đóng gói:** `forge.config.ts` đóng `playwright-core` và `zod` trong `app.asar` (chỉ whitelist đúng 2 gói production này), còn `ffmpeg/`, `playwright-browsers/`, `fonts/` nằm ngoài asar qua `extraResource` và tra bằng `process.resourcesPath` (`src/main/util/paths.ts`).
6. **Ghi nguyên tử & hủy:** Worker ghi vào `<out>.part.mp4` rồi mới `renameSync` khi xong; khi `AbortSignal` kích hoạt sẽ gửi `cancel` tới worker và gọi `taskkill /T /F /PID` dọn sạch cây tiến trình (`renderWorker`, `ffmpeg.exe`, `chrome-headless-shell.exe`) trong `<= 3s` và xóa file `.part.mp4`.

## 4. Phase 0 — spike: tiêu chí đạt/trượt
Làm trên máy Windows thật, **bản đóng gói** (không chỉ chạy dev).
| # | Việc | Đạt khi |
|---|---|---|
| 1 | Render cảnh `HookTitle` 9:16, 15s, có audio mock + karaoke | MP4 mở được; `ffprobe`: 1080×1920, 30 fps, độ dài 15,0s ± 0,1s, có stream audio |
| 2 | Tốc độ | ≤ **3× thời lượng video** (45s cho video 15s) trên máy 4 nhân/16GB; ghi số đo thực |
| 3 | Xác định | Render hai lần, so băm khung giữa (cảnh 5s): giống hệt hoặc chênh ≤ 1% pixel |
| 4 | Chữ Việt | ảnh `still` có đủ dấu (kiểm bằng mắt + test đo glyph) |
| 5 | Đường dẫn khó | chạy được với `C:\Users\Nguyễn Văn A\Documents\Dự án 1\` |
| 6 | Hủy | `AbortSignal` dừng ≤ 3s, không để tiến trình mồ côi (kiểm Task Manager), xóa file dở |
| 7 | Máy sạch | cài bản đóng gói trên máy chưa có Node/Chrome/FFmpeg → vẫn render được |
| 8 | License | liệt kê license của mọi nhị phân đóng kèm; không có GPL/AGPL |
| 9 | Animation | cân nhắc GSAP vs Web Animations API: ghi điều khoản GSAP và quyết định |
Đạt cả 9 → tiếp tục. Trượt mục 1–3, 6–7 sau 2 ngày làm việc → **Phương án B**.

## 5. Phương án B: `playwright-ffmpeg` (Đã triển khai & nghiệm thu Phase 0)
Dùng thư mục `compose` chuẩn (`index.html`, `styles/fonts.css`, `styles/theme.css`, `scripts/timeline.js`, `captions.json`, `audio/*.wav`):
1. Mở `index.html` (`file://`) bằng `playwright-core` (`chromium.launch({ executablePath })`), viewport đúng kích thước (`1080×1920` hoặc `1920×1080`), `deviceScaleFactor: 1`, chặn mọi request mạng ngoài qua `page.route`.
2. Đợi `window.__waitReady()` (`document.fonts.ready`, `document.fonts.load(...)`, `img.decode()`). Với mỗi khung `n` (`0 .. ceil(duration×fps)−1`), gọi `window.__seek(n/fps)` (cập nhật WAAPI `.currentTime` + vị trí/karaoke thuần theo `t`) rồi chụp nhanh qua CDP `Page.captureScreenshot({ format: 'jpeg', quality: 92, optimizeForSpeed: true })` (hoặc `page.screenshot({ type: 'png' })` cho `still`).
3. Ghi buffer JPEG vào pipe `ffmpeg -f image2pipe -vcodec mjpeg -framerate <fps> -i - -i <audio> -c:v libopenh264 -b:v 8M -vf scale=in_range=pc:out_range=tv:flags=bicubic,format=yuv420p,... -c:a aac -movflags +faststart`.
4. Kết quả đo thực tế Phase 0 (15s 9:16 @ 30fps = 450 khung, single-page CDP capture): **~16.2–16.8s** (~1.1× thời lượng, đạt xa ngưỡng ≤ 45s) và băm khung giữa 2 lần render **giống hệt nhau (0% pixel diff)**.
Interface `RenderEngine` giữ nguyên nên toàn bộ phần trên hoàn toàn độc lập với engine.

## 6. Ảnh chụp tĩnh (`still`)
Dùng cho: gallery, Visual QA, ảnh xem trước ở màn duyệt cảnh. Chụp khung tại giữa cảnh (hoặc thời điểm yêu cầu) mà **không** cần dựng video: nạp `index.html`, `__seek(t)`, `screenshot`. Mục tiêu < 1,5s/ảnh. Lưu `stills/<hash>/<sceneId>-<format>.png`.

## 7. Nhiều khổ và nhiều lần
- Mỗi `format` có `compose` riêng (layout khác); cùng audio. Chạy tuần tự (tránh quá tải); tiến độ gộp theo trọng số thời lượng.
- Tên tệp: `<slug>-9x16-v<renderIndex>.mp4`. Không ghi đè bản cũ; "dọn bản cũ" là hành động riêng của người dùng.
- Lưu `renders(script_version, storyboard_version, engine)` để biết bản video ứng với kịch bản nào.

## 8. Hiệu năng và tài nguyên
- Mục tiêu: 30s/9:16 ≤ 90s render trên máy 4 nhân/16GB; RAM đỉnh ≤ 2 GB.
- Giải mã ảnh trước (decode) và thu nhỏ về đúng kích thước dùng (không nhúng ảnh 3000px vào khung 1080); sprite hóa icon.
- Tránh `filter: blur()` lớn, `backdrop-filter`, bóng đổ nặng trong cảnh (chậm khi chụp mỗi khung); ưu tiên `transform`/`opacity`.
- Nhắc người dùng đóng ứng dụng nặng khi render (gợi ý, không bắt buộc).

## 9. Lỗi thường gặp
| Triệu chứng | Nguyên nhân khả dĩ | Xử lý |
|---|---|---|
| Khung đen/thiếu chữ | font chưa nạp khi chụp | chờ `document.fonts.ready` + `decode()` ảnh trước khi seek |
| Chữ nhảy/giật giữa các lần render | animation phụ thuộc thời gian thật | sửa timeline theo quy tắc mục 2 |
| Video lệch tiếng | tổng thời lượng làm tròn theo khung lệch audio | tính khung từ `ceil(ms×fps/1000)`, cắt/pad audio theo khung |
| Thiếu bộ nhớ | quá nhiều worker/ảnh lớn | giảm song song, thu nhỏ ảnh |
| Không kill hết tiến trình | cây tiến trình mồ côi | `taskkill /T /F` và kiểm sau khi hủy |
| Antivirus chặn ffmpeg/chrome | file nhị phân mới trong thư mục lạ | ký số + hướng dẫn thêm ngoại lệ (do hệ thống phân phối xử lý) |

## 10. Kiểm thử
`verify:render`: render 15s ở 2 khổ bằng TTS mock; `ffprobe` kiểm kích thước, fps, thời lượng, audio, codec; kiểm không có request mạng ngoài; kiểm xác định (mục 4.3); kiểm hủy; chạy trên bản đóng gói. Gallery: chụp mọi cảnh × khổ × theme.
