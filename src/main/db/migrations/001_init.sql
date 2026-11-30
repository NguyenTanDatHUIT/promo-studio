CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  language TEXT NOT NULL CHECK(language IN ('vi','en')),
  status TEXT NOT NULL CHECK(status IN ('draft','running','waiting','done','error','cancelled')),
  current_node TEXT,
  folder TEXT NOT NULL,
  theme_id TEXT NOT NULL,
  formats_json TEXT NOT NULL,
  duration_sec INTEGER NOT NULL,
  tone TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  rel_path TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  has_alpha INTEGER,
  source TEXT,
  license TEXT,
  sha256 TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS inputs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('brief','url','document','image')),
  ref TEXT,
  extracted_text TEXT,
  meta_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('project_input','brief','script','storyboard','review')),
  version INTEGER NOT NULL,
  status TEXT,
  json TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  produced_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(project_id, kind, version)
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  gate TEXT NOT NULL CHECK(gate IN ('script_approval','storyboard_approval')),
  version INTEGER NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('approved','changes_requested')),
  comment TEXT,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS voice_clips (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  script_version INTEGER NOT NULL,
  line_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  voice TEXT NOT NULL,
  spoken_text TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  rel_path TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  words_json TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(project_id, script_version, line_id, text_hash, provider, voice)
);

CREATE TABLE IF NOT EXISTS renders (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK(format IN ('9:16','16:9')),
  script_version INTEGER NOT NULL,
  storyboard_version INTEGER NOT NULL,
  rel_path TEXT NOT NULL,
  duration_ms INTEGER,
  size_bytes INTEGER,
  engine TEXT NOT NULL,
  qa_report_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS node_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  node TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  state TEXT NOT NULL,
  started_at INTEGER,
  ended_at INTEGER,
  error_code TEXT,
  error_params_json TEXT,
  input_hash TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  node TEXT,
  payload_json TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_project ON events(project_id, id);

CREATE TABLE IF NOT EXISTS pronunciation_overrides (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK(scope IN ('global','project')),
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  term TEXT NOT NULL,
  spoken TEXT NOT NULL,
  case_sensitive INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  updated_at INTEGER NOT NULL,
  UNIQUE(scope, project_id, term)
);
