# 20 — TÁI DÙNG TỪ APP CŨ

App cũ: `C:\CongViec\video\new_project` (AI & Dev Tools Radar, TypeScript + Remotion). Đây là code của chính chủ dự án nên chép được, **nhưng**:
- **KHÔNG** chép bất cứ thứ gì phụ thuộc Remotion (`src/remotion/*`, `@remotion/*`, `videoRenderer.ts`).
- **KHÔNG** chép `.env`, `data/`, `node_modules/`, `public/jobs/`, token OAuth (có thể chứa khóa/bí mật).
- Chép rồi **đọc lại và viết gọn** cho đúng kiến trúc mới (`03`); không dán nguyên rồi để nguyên.
- Thư mục `C:\CongViec\video\ai-dev-radar` gần như bản sao của `new_project`; chỉ dùng `new_project`. `miubaplumitv` đang trống.

## 1. Bảng ánh xạ
| File cũ | Làm gì | Vị trí mới | Cần đổi / bỏ |
|---|---|---|---|
| `src/agents/llmClient.ts` | `generateText`, `generateViaAgy` (spawn, timeout, `--json-schema` tạm, parse envelope `AgyPrintEnvelopeSchema`, giết sau `timeout+15s`) | `src/main/llm/cliAdapters/agy.ts` + `generateJson.ts` | Tách thành adapter; thêm `claude`, `codex`; **bỏ** nhánh `generateViaGemini`/`@google/genai` (không gọi API trực tiếp); prompt qua stdin thay vì tham số `--print <prompt>` nếu agy hỗ trợ (kiểm `--help`); dùng `AbortSignal`; kill **cây** tiến trình Windows; đọc cấu hình từ DB `settings` thay vì `.env`. |
| `src/agents/scriptPipeline.ts` | `parseJsonResponse` (bỏ ```json), vòng critic + `MAX_CRITIC_RETRIES=2`, `evaluateScriptGuard`, `BANNED_AI_PHRASES`, `buildDeterministicFallbackScript` | `src/main/llm/generateJson.ts` (phần `extractJson`, retry), `src/main/agents/guards/*.ts` (guard) | Giữ **khuôn** (schema → guard → critic → thử lại kèm lỗi). **Bỏ** toàn bộ prompt "developer news", số từ EN/VI cố định, `example_walkthrough`, kịch bản dự phòng cứng (thay bằng chế độ tự viết, `06` mục 8). Viết guard mới theo `06` mục 3. |
| `src/agents/schemas.ts` | zod: `SceneSchema`, `VideoScriptSchema`, `WordTimestampSchema`… | `src/shared/schemas/` | **Không** chép loại cảnh cũ (`hook_card/ui_demo/...`). Chỉ lấy ý tưởng `WordTimestampSchema {word,startSec,endSec}` → đổi thành `WordTiming{text,startMs,endMs,approx?}` trong `templates/schemas`. |
| `src/agents/variantsManifest.ts` | lưu bản kịch bản theo ngôn ngữ | — | Thay bằng bảng `artifacts` có version (`13`). |
| `src/media/ttsTypes.ts` | `TtsProviderName`, `TtsSynthesisInput/Result` | `src/main/media/tts/types.ts` | Đổi sang `TtsProvider` (`15` mục 1): đơn vị là câu, có `tags`, `displayText`, `AbortSignal`. |
| `src/media/ttsService.ts` | `synthesizeAudioForJob`, chọn provider, **dùng lại audio nếu file hợp lệ** (`isExistingSceneAudioValid`), chuyển trạng thái job | `src/main/media/tts/service.ts` | Giữ ý tưởng cache theo file hợp lệ nhưng khóa theo `text_hash`; bỏ phụ thuộc `jobRepo`/`env`; không còn "cảnh tuần tự" mà theo `ScriptLine`; thêm `assertApproved`. |
| `src/media/ttsEdge.ts` | `synthesizeSceneEdge` (msedge-tts, WordBoundary → mốc từ, chia câu khi lỗi, `distributeWordsEvenly`, SAPI dự phòng, `formatEdgeRatePercent`) | `src/main/media/tts/edge.ts` | Giữ lõi gọi `msedge-tts` + mốc từ + chia câu; thêm SSML từ thẻ (`15` mục 4) với escape XML; **cân nhắc bỏ SAPI** (hay đọc sai tiếng Việt); đo thời lượng bằng ffmpeg đã đóng kèm. |
| `src/media/ttsElevenLabs.ts` | `/with-timestamps`, `aggregateCharactersToWords` | `src/main/media/tts/elevenlabs.ts` | Khóa lấy từ `safeStorage`; hiển thị ước tính chi phí trước khi chạy. |
| `src/media/ttsMock.ts` | WAV giả theo từ | `src/main/media/tts/mock.ts` | Giữ cho test/CI. |
| `src/media/viPronunciation.ts` | `prepareVietnameseTtsText`, `alignSpokenBoundariesToDisplay`, từ điển cứng `EXACT_ACRONYM_MAP`, `ENGLISH_LETTER_PHONETICS`, `PRONOUNCEABLE_UPPER_WORDS`, xử lý URL/phiên bản/cờ CLI/tên file | `src/main/media/normalizeVi.ts` + `align.ts` | **Giữ ý tưởng** tách `spokenText`/`displayTokens`/`spokenWordCounts` và hàm gán lại mốc từ. **Bỏ** từ điển thuần lập trình (`CLI`, `LLM`, `JSON`, `K8s`, tên file `.ts`…) — thay bằng `templates/pronunciation/*.json`. **Thêm** chuẩn hóa số/tiền/ngày giờ/đơn vị/điện thoại (`22`), nhận biết ngữ cảnh, `unresolved`, `trace`, ghi đè của người dùng. Chuyển `PRONOUNCEABLE_UPPER_WORDS` thành mục từ điển. Chú ý bảng chữ cái đã đồng bộ (H "ếch", W "vê kép", O "âu"). |
| `src/utils/math.ts` | `calculateSceneFrames = ceil((d+0.2)·fps)` | `src/main/render/timing.ts` | Đổi công thức theo `15` mục 6 (đệm theo theme, FPS 30). |
| `src/config/constants.ts` (FPS, TAIL_PADDING_SEC) | hằng số | `src/shared/constants.ts` | FPS 30 mặc định. |
| `src/media/videoRenderer.ts` | bundle Remotion một lần, `selectComposition`/`renderMedia`, `resolveBrowserExecutable`, bỏ qua nếu MP4 đã đủ lớn | — | **Không chép** (Remotion). Chỉ lấy ý tưởng: bundle/chuẩn bị một lần, kiểm sản phẩm đã có trước khi render lại (→ cache theo hash ở `16`). |
| `src/remotion/DevRadarShort.tsx` | `KaraokeCaptionBox` (cửa sổ 5 chữ, theo mốc từ hoặc chia đều), `BrowserFrame` (khung trình duyệt), `computeSceneTimeline`, xếp SFX/nhạc | `components/karaoke-caption`, cảnh `ScreenshotShowcase`, `src/main/render/timeline.ts` | **Viết lại bằng HTML/CSS/GSAP**; chỉ lấy hành vi (nhóm chữ, đổi màu chữ đang đọc, khung thiết bị). Không chép JSX/hook Remotion. |
| `src/web/server.ts`, `taskRunner.ts` | tiến trình con + dòng `__UI_PROGRESS__` + SSE + `diagnoseErrorVietnamese` | `src/main/pipeline/*`, IPC | Thay SSE bằng IPC `WorkflowEvent`; giữ ý tưởng **một tác vụ chạy tại một thời điểm** và **dịch lỗi sang tiếng Việt dễ hiểu** → chuyển thành bảng mã lỗi (`17`). |
| `src/web/envStore.ts` | whitelist trường sửa được + ghi `.env` | `src/main/ipc/settings.ts` | Thay bằng bảng `settings` + `safeStorage`; giữ ý tưởng **whitelist khóa được phép sửa**. |
| `src/db/client.ts`, `migrations/001_init.sql` | better-sqlite3 + WAL + chạy `.sql` theo thứ tự | `src/main/db/` | Giữ mô hình migration; **không** chép schema cũ (`sources_raw`, `affiliate_links`, `oauth_tokens`, `api_quota_ledger`…). Dùng schema `13`. |
| `scripts/generateSfx.ts`, `public/sfx/*` | sinh pop/whoosh | `scripts/generate-sfx.ts`, `assets/sfx/` | Giữ (tự tạo nên không vướng bản quyền); tinh chỉnh âm lượng. |
| `public/music/*` | nhạc nền ambient | — | **Không đóng kèm** trừ khi xác định rõ nguồn và license cho phép phân phối thương mại (`02` mục 4). |
| `src/ingestion/*`, `viralScorer.ts`, `deduplicator.ts` | tin công nghệ, chấm điểm lan truyền, embedding | — | **Bỏ hoàn toàn.** Chỉ tham khảo cách dùng Playwright chụp màn hình (`14` mục 3). |
| `src/distribution/*`, `src/affiliate/*`, `bio-site/` | đăng YouTube/TikTok, Telegram, bio-link | — | Ngoài phạm vi (`02` mục J). |
| `ui/` (vanilla JS), `Mo-Giao-Dien.bat` | giao diện web cũ | — | Không chép; giao diện mới là React theo `09`–`11`. |
| `Dockerfile`, `docker-compose.yml` | triển khai server | — | Không dùng. |

## 2. Việc làm cụ thể cho agent
1. Mở từng file cũ ở cột 1 (đọc, không chạy) → viết lại theo cột 4 ở vị trí mới, kèm test.
2. Thêm test cho mọi hành vi giữ lại (cache audio, chia câu khi lỗi, gán lại mốc từ…).
3. Với `viPronunciation.ts`: chuyển các mục từ điển cũ còn hữu ích cho marketing (AI, API, SEO, FPS, PDF, MP3/MP4, HTTP(S), IP, ID, B2B/B2C, GB/MB, 3D/2D…) sang JSON — nhiều mục đã có sẵn trong `templates/pronunciation/vi-acronyms.json`; **không** nhân đôi; kiểm khớp với bảng chữ cái đã đồng bộ.
4. Ghi vào `DECISIONS.md` những gì đã chép/viết lại và vì sao khác.

## 3. Những điều đã biết là hạn chế của app cũ (đừng lặp lại)
- Gọi CLI bằng prompt nằm ngay trong tham số dòng lệnh → dễ vượt giới hạn độ dài trên Windows.
- Chỉ hỗ trợ `agy`; chọn nhà cung cấp bằng `.env` (cần khởi động lại tác vụ).
- Từ điển phát âm viết cứng trong code, thiên về lập trình; không xử lý số, tiền, ngày giờ; không cho người dùng sửa.
- Prompt nằm rải trong mã, khó chỉnh; không có cổng người duyệt (chỉ duyệt khi đăng qua Telegram, sau khi đã render).
- Kịch bản dự phòng cứng thay cho việc báo lỗi rõ ràng.
- Tiến trình lệ thuộc vào máy chủ web cục bộ + SSE thay vì app desktop.
