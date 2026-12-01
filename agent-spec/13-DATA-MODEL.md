# 13 — MÔ HÌNH DỮ LIỆU

SQLite (`better-sqlite3`, WAL, `foreign_keys=ON`). File: `%APPDATA%\PromoStudio\app.db`. Migration tuần tự `src/main/db/migrations/NNN_*.sql`, bảng `schema_migrations(version, applied_at)`. Thời gian là epoch ms (INTEGER). ID là chuỗi ULID.

## 1. Bảng
```sql
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);
-- Khóa API KHÔNG nằm ở đây (safeStorage). Chỉ lưu tham chiếu "secret:elevenlabs".

CREATE TABLE projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL,
  language TEXT NOT NULL CHECK(language IN ('vi','en')),
  status TEXT NOT NULL CHECK(status IN ('draft','running','waiting','done','error','cancelled')),
  current_node TEXT,                       -- NodeId
  folder TEXT NOT NULL,                    -- đường dẫn tuyệt đối thư mục dự án
  theme_id TEXT NOT NULL, formats_json TEXT NOT NULL, duration_sec INTEGER NOT NULL,
  tone TEXT NOT NULL, settings_json TEXT NOT NULL,   -- voice, captions, music...
  deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);

CREATE TABLE assets (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, rel_path TEXT NOT NULL, width INTEGER, height INTEGER, has_alpha INTEGER,
  source TEXT, license TEXT, sha256 TEXT NOT NULL, created_at INTEGER NOT NULL
);

CREATE TABLE inputs (            -- nguồn nội dung gốc
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('brief','url','document','image')),
  ref TEXT,                       -- url hoặc tên file
  extracted_text TEXT,            -- đã làm sạch, có giới hạn
  meta_json TEXT, created_at INTEGER NOT NULL
);

CREATE TABLE artifacts (          -- đầu ra có phiên bản của từng bước
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('project_input','brief','script','storyboard','review')),
  version INTEGER NOT NULL, status TEXT,        -- script: draft|reviewed|approved
  json TEXT NOT NULL, input_hash TEXT NOT NULL, produced_by TEXT,  -- "claude:sonnet@promptV3"
  created_at INTEGER NOT NULL,
  UNIQUE(project_id, kind, version)
);

CREATE TABLE approvals (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  gate TEXT NOT NULL CHECK(gate IN ('script_approval','storyboard_approval')),
  version INTEGER NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('approved','changes_requested')),
  comment TEXT, at INTEGER NOT NULL
);

CREATE TABLE voice_clips (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  script_version INTEGER NOT NULL, line_id TEXT NOT NULL, provider TEXT NOT NULL, voice TEXT NOT NULL,
  spoken_text TEXT NOT NULL, text_hash TEXT NOT NULL,
  rel_path TEXT NOT NULL, duration_ms INTEGER NOT NULL, words_json TEXT, created_at INTEGER NOT NULL,
  UNIQUE(project_id, script_version, line_id, text_hash, provider, voice)
);

CREATE TABLE renders (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK(format IN ('9:16','16:9')), script_version INTEGER NOT NULL, storyboard_version INTEGER NOT NULL,
  rel_path TEXT NOT NULL, duration_ms INTEGER, size_bytes INTEGER, engine TEXT NOT NULL,
  qa_report_json TEXT, created_at INTEGER NOT NULL
);

CREATE TABLE node_runs (          -- lịch sử chạy từng bước (cho sơ đồ, thử lại, debug)
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  node TEXT NOT NULL, attempt INTEGER NOT NULL, state TEXT NOT NULL,
  started_at INTEGER, ended_at INTEGER, error_code TEXT, error_params_json TEXT, input_hash TEXT
);

CREATE TABLE events (             -- WorkflowEvent đã phát (đủ để dựng lại sơ đồ)
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL, node TEXT, payload_json TEXT NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX idx_events_project ON events(project_id, id);

CREATE TABLE pronunciation_overrides (
  id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('global','project')),
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  term TEXT NOT NULL, spoken TEXT NOT NULL, case_sensitive INTEGER NOT NULL DEFAULT 0, notes TEXT,
  updated_at INTEGER NOT NULL,
  UNIQUE(scope, project_id, term)
);
```

## 2. Quy tắc nhất quán
- `artifacts.version` tăng đơn điệu cho mỗi `kind`; bản mới **không ghi đè** bản cũ.
- Bản `script` "hiện hành" = version lớn nhất; "đã duyệt" = bản có `approvals` khớp `version` và `status='approved'`. Mọi truy vấn cho `voice/render` phải gọi hàm `getApprovedScript(projectId)` (xem gate trong `06`), không tự lấy bản mới nhất.
- Xóa mềm dự án (`deleted_at`) 7 ngày rồi dọn thư mục; xóa thật cần xác nhận.
- Khi mở app: mọi `node_runs.state='running'` → `error` mã `INTERRUPTED`; `projects.status='running'` → `error`.
- Giao dịch: ghi `artifact` + chuyển trạng thái + `events` trong một transaction.
- **Đường dẫn tài sản (`assets.rel_path` / `AssetRef.path`):** Luôn lưu tương đối so với `projects.folder` (ví dụ `assets/<id>.jpg`). Chỉ phân giải thành đường dẫn tuyệt đối tại `resolveProjectPath(projectFolder, rel)` (`src/main/util/paths.ts`), chặn mọi `..` hoặc đường dẫn vượt ra ngoài thư mục dự án.

## 3. Thư mục dự án trên đĩa
```
<Projects>/<slug>-<id>/
  project.json                 # bản sao nhẹ (id, tên, schemaVersion) để mở/di chuyển
  input/                       # tệp gốc người dùng thêm (ảnh, pdf, docx)
  assets/                      # ảnh đã xử lý (resize, tách nền), logo, screenshot
  cache/<node>/<hash>.*        # kết quả cache theo hash
  audio/<scriptVersion>/<lineId>-<hash>.mp3|wav
  stills/<renderId or compose>/<sceneId>-<format>.png
  renders/<name>-9x16-v<n>.mp4, <name>-16x9-v<n>.mp4
  export/                      # gói xuất dự án (.promostudio.zip)
  logs/project.log
```
Tên tệp ASCII-hóa (bỏ dấu, thay khoảng trắng bằng `-`); tên hiển thị giữ nguyên trong DB.

## 4. Xuất / nhập dự án
`project:export` tạo `.promostudio.zip` chứa `project.json`, JSON artifacts (mọi version), `input/`, `assets/`, từ điển phát âm của dự án, **không** gồm khóa, cache, video (tùy chọn kèm video). `project:import` kiểm `schemaVersion`, cấp ID mới nếu trùng, sửa đường dẫn tương đối.

## 5. Phiên bản schema JSON
Mọi `json` có `schemaVersion`. Hàm `migrateArtifact(kind, json)` nâng cấp từng bước (v1→v2…). Đọc bản mới hơn app hỗ trợ → hiện thông báo "Hãy cập nhật ứng dụng".

## 6. Dọn dẹp
Cache > 30 ngày (tùy chọn bật) bị xóa; `events` giữ 90 ngày sau khi dự án `done`; log xoay vòng (xem `17`).

## 7. Kiểm thử
Migration chạy từ DB rỗng lên mới nhất; chạy lại idempotent; test ràng buộc UNIQUE/CHECK; test khôi phục sau sự cố (`running` → `error`); test xuất/nhập vòng tròn.
