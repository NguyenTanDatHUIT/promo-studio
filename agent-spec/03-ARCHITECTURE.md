# 03 — KIẾN TRÚC

## 1. Process model
```
┌─────────────── Electron ───────────────┐
│ main (Node)                             │   renderer (React, sandbox)
│  ├ ipc router (zod)  ◄──preload──────►  │    UI, i18n, theme, workflow view
│  ├ pipeline orchestrator (state machine)│
│  ├ llm/ (CLI adapters)                  │
│  ├ ingest/ media/ render/ db/           │
│  └ worker processes (child_process):    │
│       render worker, tts worker, whisper│
└─────────────────────────────────────────┘
```
- Việc nặng (render, TTS, whisper, tách nền) chạy trong tiến trình con (`child_process.fork`), báo tiến độ qua message. Main không bao giờ bị chặn.
- Một dự án chỉ chạy một pipeline tại một thời điểm; nhiều dự án có thể xếp hàng.

## 2. Cấu trúc thư mục (agent tạo theo đúng tên)
```
promo-studio/
  agent-spec/                  # tài liệu này (giữ nguyên)
  DECISIONS.md                 # nhật ký quyết định (agent tạo)
  package.json  forge.config.ts  tsconfig.json  vite.main.config.ts  vite.preload.config.ts  vite.renderer.config.ts
  assets/                      # font, nhạc, sfx, ảnh mẫu + ATTRIBUTION.md
  src/
    shared/                    # dùng chung main + renderer
      schemas/                 # zod (copy từ agent-spec/templates/schemas)
      ipc-contract.ts          # tên kênh + kiểu payload
      workflow.ts              # định nghĩa 14 node, thứ tự, trạng thái
      errors.ts                # mã lỗi (17)
    main/
      index.ts  window.ts  ipc/*.ts
      pipeline/                # orchestrator.ts, steps/*.ts, gates.ts, cache.ts
      llm/                     # cliAdapters/{agy,claude,codex}.ts, detectClis.ts, generateJson.ts
      agents/                  # strategist.ts scriptwriter.ts scriptReview.ts storyboarder.ts storyboardReview.ts visualQa.ts
      ingest/                  # brief.ts images.ts url.ts docs.ts brandKit.ts
      media/                   # tts/{vieneu,edge,elevenlabs,mock}.ts normalizeVi.ts ssml.ts whisperAlign.ts mix.ts
      render/                  # RenderEngine.ts hyperframesEngine.ts composeHtml.ts stills.ts
      db/                      # client.ts migrations/*.sql repos/*.ts
      util/                    # log.ts paths.ts spawn.ts hash.ts safeStorage.ts
    preload/index.ts
    renderer/
      main.tsx  App.tsx
      i18n/                    # vi.json en.json index.ts
      styles/                  # tokens.css (từ templates/ui-tokens.css) base.css
      components/              # Button, Card, Drawer, Toast, Stepper...
      features/
        library/ wizard/ workflow/ script-review/ storyboard-review/ render/ settings/ onboarding/
  scenes/                      # <SceneName>/{template.html,style.css,timeline.js,schema.ts,sample.json}
  themes/                      # <theme>.json
  knowledge/ prompts/          # bản chạy thật (copy từ agent-spec/knowledge, agent-spec/prompts)
  scripts/                     # license-check.ts gen-scene-catalog.ts verify-*.ts check-i18n.ts
  tests/                       # unit/ fixtures/ e2e/
```

## 3. Máy trạng thái workflow (nguồn sự thật cho UI)
Thứ tự và ID node — **cố định**, UI và main dùng chung từ `src/shared/workflow.ts`:

| # | id | Mô tả (vi) | Loại | Cổng? |
|---|---|---|---|---|
| 1 | `ingest` | Đọc nội dung bạn đưa | tự động | |
| 2 | `strategy` | Lên ý tưởng | agent | |
| 3 | `script` | Viết lời thoại | agent | |
| 4 | `script_review` | Kiểm tra lời thoại | agent | |
| 5 | `script_approval` | Bạn duyệt lời thoại | **người** | ✔ |
| 6 | `storyboard` | Dựng các cảnh | agent | |
| 7 | `storyboard_review` | Kiểm tra các cảnh | agent | |
| 8 | `storyboard_approval` | Bạn duyệt các cảnh | **người** | ✔ (tắt được trong Cài đặt; `script_approval` thì KHÔNG tắt được) |
| 9 | `voice` | Tạo giọng đọc | tự động | |
| 10 | `align` | Khớp chữ với giọng | tự động | |
| 11 | `compose` | Ghép cảnh | tự động | |
| 12 | `render` | Xuất video | tự động | |
| 13 | `visual_qa` | Soát hình ảnh | agent (tùy chọn) | |
| 14 | `done` | Hoàn tất | | |

Trạng thái node: `idle | running | waiting | done | error | skipped`.
Chuyển ngược: `script_review` fail → quay `script` (tối đa 2 lần, rồi hiện lỗi cho người dùng). `script_approval` yêu cầu sửa → quay `script`. `storyboard_review` fail → quay `storyboard`. Sửa lời thoại ở `storyboard_approval` → quay `script_review`.

## 4. Sự kiện (main → renderer)
```ts
type WorkflowEvent =
 | { type:'node'; projectId:string; node:NodeId; state:NodeState; at:number; message?:string; progress?:number /*0-1*/ }
 | { type:'edge'; projectId:string; from:NodeId; to:NodeId; active:boolean }
 | { type:'log'; projectId:string; node:NodeId; level:'info'|'warn'|'error'; text:string; at:number }
 | { type:'artifact'; projectId:string; node:NodeId; kind:'brief'|'script'|'storyboard'|'audio'|'still'|'video'; ref:string }
 | { type:'gate'; projectId:string; node:'script_approval'|'storyboard_approval'; version:number }
```
Sơ đồ ở UI **chỉ** vẽ từ các sự kiện này (không giả lập). Lưu sự kiện vào bảng `events` để mở lại dự án vẫn thấy lịch sử.

## 5. IPC contract (rút gọn; đầy đủ trong `src/shared/ipc-contract.ts`)
Gọi (invoke): `project:create|list|open|delete|export`, `input:addBrief|addImage|addUrl|addDoc`, `pipeline:start|cancel|resume|retryNode`, `script:get|update|approve|requestChanges`, `storyboard:get|update|approve|requestChanges`, `voice:preview({text,lang,voice})`, `pron:list|upsert|remove`, `render:openFolder`, `settings:get|set`, `cli:detect|test`, `license:list`.
Mọi kênh: payload & kết quả có schema zod; lỗi trả `{ok:false, code, params}` (không ném chuỗi).

## 6. Lưu trữ
- Cơ sở dữ liệu: SQLite (`better-sqlite3`), chi tiết `13-DATA-MODEL.md`.
- Thư mục dữ liệu: `%APPDATA%\PromoStudio\` (cài đặt, db, log), thư mục dự án mặc định `Documents\PromoStudio\Projects\<slug>-<id>\` (người dùng đổi được).
- **Quy ước đường dẫn tài sản (`AssetRef.path`):** Luôn lưu tương đối với thư mục dự án (ví dụ `assets/<id>.jpg`). Mọi nơi đọc ảnh dự án (`orchestrator.ts` trước khi tạo `ComposeRequest`, `stills.ts`, `images.ts`, `phase2Handlers.ts`, `phase5Handlers.ts`) PHẢI chuyển sang tuyệt đối qua một hàm duy nhất `resolveProjectPath(projectFolder, rel)` trong `src/main/util/paths.ts` (chặn `..` và đường dẫn thoát khỏi `projectFolder`). `composeHtml.ts` chỉ nạp ảnh mẫu `_shared/samples` khi `includeSampleAssets: true` (gallery/test), không nạp trong pipeline thật.
- Cache theo hash: `<project>/cache/<node>/<hash>.json|mp3|png`.

## 7. Cơ chế cache và tiếp tục
Hash mỗi bước = hash(đầu vào đã chuẩn hóa + phiên bản prompt + CLI/model + phiên bản schema). Trùng hash → dùng lại. Khi mở app sau sự cố, job đang `running` được đánh dấu `error(INTERRUPTED)` và có nút "Tiếp tục".

## 8. Phiên bản và tương thích
Mọi file JSON lưu có `schemaVersion`. Có hàm migrate cho từng bước nâng phiên bản.
