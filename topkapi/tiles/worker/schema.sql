CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  author TEXT NOT NULL,
  title TEXT NOT NULL,
  year INTEGER,
  document_type TEXT NOT NULL,
  institution TEXT,
  access_level TEXT NOT NULL DEFAULT 'private',
  rights_status TEXT NOT NULL DEFAULT 'review-required',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  zone TEXT NOT NULL DEFAULT 'Harem',
  name_tr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  location_status TEXT NOT NULL DEFAULT 'source-named',
  plan_reference TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS tile_records (
  id TEXT PRIMARY KEY,
  title_tr TEXT NOT NULL,
  title_en TEXT NOT NULL,
  object_type TEXT NOT NULL DEFAULT 'tile-panel',
  room_id TEXT REFERENCES rooms(id),
  location_detail_tr TEXT,
  location_detail_en TEXT,
  period_label TEXT,
  period_status TEXT NOT NULL DEFAULT 'unverified',
  manufacture_date TEXT,
  inspection_date TEXT,
  installation_date TEXT,
  restoration_date TEXT,
  technique_tr TEXT,
  technique_en TEXT,
  production_place_status TEXT NOT NULL DEFAULT 'unverified',
  production_place_tr TEXT,
  production_place_en TEXT,
  production_candidates_json TEXT,
  dimensions_width_cm REAL,
  dimensions_height_cm REAL,
  subjects_json TEXT,
  motifs_json TEXT,
  palette_json TEXT,
  condition_tr TEXT,
  condition_en TEXT,
  recognition_status TEXT NOT NULL DEFAULT 'not-indexed',
  publication_status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tile_citations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id TEXT NOT NULL REFERENCES tile_records(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES sources(id),
  pdf_pages_json TEXT NOT NULL,
  printed_pages_json TEXT,
  photo_number TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS tile_assets (
  id TEXT PRIMARY KEY,
  record_id TEXT REFERENCES tile_records(id) ON DELETE CASCADE,
  source_id TEXT REFERENCES sources(id),
  r2_key TEXT NOT NULL UNIQUE,
  asset_role TEXT NOT NULL,
  source_pdf_page INTEGER,
  source_printed_page INTEGER,
  rights_status TEXT NOT NULL DEFAULT 'review-required',
  visibility TEXT NOT NULL DEFAULT 'private',
  perceptual_hash TEXT,
  embedding_key TEXT,
  indexed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scan_sessions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'received',
  result_json TEXT,
  retention_policy TEXT NOT NULL DEFAULT 'do-not-store-photo'
);

CREATE INDEX IF NOT EXISTS idx_tile_records_room ON tile_records(room_id);
CREATE INDEX IF NOT EXISTS idx_tile_records_publication ON tile_records(publication_status);
CREATE INDEX IF NOT EXISTS idx_tile_assets_record ON tile_assets(record_id);
CREATE INDEX IF NOT EXISTS idx_tile_citations_record ON tile_citations(record_id);

CREATE TABLE IF NOT EXISTS source_documents (
  source_id TEXT PRIMARY KEY REFERENCES sources(id),
  r2_key TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT,
  rights_status TEXT NOT NULL DEFAULT 'review-required',
  visibility TEXT NOT NULL DEFAULT 'private',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_source_documents_visibility ON source_documents(visibility, rights_status);


CREATE TABLE IF NOT EXISTS source_text_documents (
  source_id TEXT PRIMARY KEY REFERENCES source_documents(source_id),
  text_r2_key TEXT NOT NULL UNIQUE,
  text_sha256 TEXT NOT NULL,
  text_bytes INTEGER NOT NULL,
  expected_pages INTEGER NOT NULL,
  text_available_pages INTEGER NOT NULL,
  low_text_pages INTEGER NOT NULL,
  total_text_chars INTEGER NOT NULL,
  pdf_sha256 TEXT NOT NULL,
  indexed_pages INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE VIRTUAL TABLE IF NOT EXISTS source_text_fts USING fts5(
  source_id UNINDEXED,
  pdf_page UNINDEXED,
  text_status UNINDEXED,
  page_text,
  tokenize='unicode61 remove_diacritics 2'
);
