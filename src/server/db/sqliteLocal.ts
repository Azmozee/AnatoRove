import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const SQLITE_SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  storage_quota_bytes INTEGER NOT NULL DEFAULT 1073741824 CHECK (storage_quota_bytes > 0),
  ai_disclosure_accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_users_email_normalized ON users (email_normalized);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  ip_hash TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions (expires_at);

CREATE TABLE IF NOT EXISTS study_sets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'General Veterinary',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_study_sets_user ON study_sets (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS study_documents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  study_set_id TEXT REFERENCES study_sets(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'General Veterinary',
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  derived_bytes INTEGER NOT NULL DEFAULT 0 CHECK (derived_bytes >= 0),
  page_count INTEGER NOT NULL DEFAULT 0 CHECK (page_count >= 0),
  sha256_hash TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'processing', 'ready', 'failed')),
  processing_stage TEXT NOT NULL DEFAULT 'Uploaded',
  processing_progress INTEGER NOT NULL DEFAULT 0 CHECK (processing_progress >= 0 AND processing_progress <= 100),
  error_message TEXT,
  has_text_layer INTEGER NOT NULL DEFAULT 0,
  ocr_pages_count INTEGER NOT NULL DEFAULT 0,
  toc_json TEXT NOT NULL DEFAULT '[]',
  topics_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_study_documents_user ON study_documents (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_study_documents_set ON study_documents (study_set_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_study_documents_user_hash
  ON study_documents (user_id, sha256_hash)
  WHERE status <> 'failed';

CREATE TABLE IF NOT EXISTS daily_upload_quotas (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date TEXT NOT NULL,
  uploads_count INTEGER NOT NULL DEFAULT 0 CHECK (uploads_count >= 0),
  uploaded_bytes INTEGER NOT NULL DEFAULT 0 CHECK (uploaded_bytes >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, quota_date)
);

CREATE TABLE IF NOT EXISTS upload_reservations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'committed', 'released')),
  document_id TEXT REFERENCES study_documents(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_upload_reservations_active
  ON upload_reservations (user_id, quota_date, status);

CREATE TABLE IF NOT EXISTS document_pages (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number >= 1),
  text_content TEXT NOT NULL DEFAULT '',
  extraction_method TEXT NOT NULL DEFAULT 'text' CHECK (extraction_method IN ('text', 'ocr', 'mixed', 'empty')),
  char_count INTEGER NOT NULL DEFAULT 0,
  heading_hint TEXT,
  tables_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (document_id, page_number)
);
CREATE INDEX IF NOT EXISTS idx_document_pages_doc ON document_pages (document_id, page_number);

CREATE TABLE IF NOT EXISTS document_chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  page_start INTEGER NOT NULL CHECK (page_start >= 1),
  page_end INTEGER NOT NULL CHECK (page_end >= page_start),
  section_title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  token_estimate INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (document_id, chunk_index)
);
CREATE INDEX IF NOT EXISTS idx_document_chunks_doc ON document_chunks (document_id, chunk_index);

CREATE TABLE IF NOT EXISTS source_figures (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number >= 1),
  figure_index INTEGER NOT NULL CHECK (figure_index >= 0),
  label TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  nearby_text TEXT NOT NULL DEFAULT '',
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/png',
  width_px INTEGER NOT NULL DEFAULT 0,
  height_px INTEGER NOT NULL DEFAULT 0,
  byte_size INTEGER NOT NULL DEFAULT 0,
  extraction_kind TEXT NOT NULL DEFAULT 'embedded_image' CHECK (extraction_kind IN ('embedded_image', 'page_region')),
  suitable_for_identification INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'excluded')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_source_figures_doc ON source_figures (document_id, page_number, figure_index);

CREATE TABLE IF NOT EXISTS figure_annotations (
  id TEXT PRIMARY KEY,
  figure_id TEXT NOT NULL REFERENCES source_figures(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label_text TEXT NOT NULL,
  accepted_synonyms TEXT NOT NULL DEFAULT '[]',
  norm_x REAL NOT NULL CHECK (norm_x >= 0 AND norm_x <= 1),
  norm_y REAL NOT NULL CHECK (norm_y >= 0 AND norm_y <= 1),
  norm_width REAL NOT NULL DEFAULT 0.08 CHECK (norm_width > 0 AND norm_width <= 1),
  norm_height REAL NOT NULL DEFAULT 0.08 CHECK (norm_height > 0 AND norm_height <= 1),
  hide_box_json TEXT,
  source_excerpt TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0,
  verified_by TEXT NOT NULL DEFAULT 'manual' CHECK (verified_by IN ('manual', 'verified_caption')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_figure_annotations_figure ON figure_annotations (figure_id);
CREATE INDEX IF NOT EXISTS idx_figure_annotations_doc ON figure_annotations (document_id);

CREATE TABLE IF NOT EXISTS generated_summaries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope_key TEXT NOT NULL,
  document_ids TEXT NOT NULL,
  study_set_id TEXT REFERENCES study_sets(id) ON DELETE SET NULL,
  mode TEXT NOT NULL CHECK (mode IN ('quick', 'detailed', 'exam_reviewer', 'key_terms')),
  coverage_scope TEXT NOT NULL DEFAULT 'full_document' CHECK (coverage_scope IN ('full_document', 'selected_chapters', 'page_range', 'multi_document')),
  chapter_filter TEXT,
  page_range_start INTEGER,
  page_range_end INTEGER,
  title TEXT NOT NULL,
  subject_detected TEXT NOT NULL DEFAULT 'General Veterinary',
  content_json TEXT NOT NULL,
  citations_json TEXT NOT NULL DEFAULT '[]',
  limitations_note TEXT,
  model_used TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_generated_summaries_lookup ON generated_summaries (user_id, scope_key, mode, updated_at DESC);

CREATE TABLE IF NOT EXISTS question_banks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  total_questions INTEGER NOT NULL DEFAULT 0,
  active_questions INTEGER NOT NULL DEFAULT 0,
  exhausted INTEGER NOT NULL DEFAULT 0,
  exhausted_reason TEXT,
  last_expanded_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (user_id, document_id)
);

CREATE TABLE IF NOT EXISTS study_questions (
  id TEXT PRIMARY KEY,
  bank_id TEXT NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (question_type IN (
    'multiple_choice',
    'true_false',
    'short_answer',
    'fill_in_blank',
    'definition_identification',
    'terminology_identification',
    'diagram_identification',
    'conceptual',
    'application'
  )),
  is_identification INTEGER NOT NULL DEFAULT 0,
  is_visual INTEGER NOT NULL DEFAULT 0,
  prompt TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  correct_answer TEXT NOT NULL,
  accepted_answers_json TEXT NOT NULL DEFAULT '[]',
  explanation TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  topic TEXT NOT NULL DEFAULT 'General',
  section_title TEXT NOT NULL DEFAULT '',
  source_pages TEXT NOT NULL DEFAULT '[]',
  source_excerpt TEXT NOT NULL DEFAULT '',
  figure_id TEXT REFERENCES source_figures(id) ON DELETE SET NULL,
  annotation_id TEXT REFERENCES figure_annotations(id) ON DELETE SET NULL,
  fingerprint TEXT NOT NULL,
  normalized_stem TEXT NOT NULL,
  validation_status TEXT NOT NULL DEFAULT 'valid' CHECK (validation_status IN ('valid', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_study_questions_fingerprint
  ON study_questions (user_id, document_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_study_questions_bank
  ON study_questions (bank_id, validation_status, is_identification, difficulty);
CREATE INDEX IF NOT EXISTS idx_study_questions_doc_topic
  ON study_questions (user_id, document_id, topic);

CREATE TABLE IF NOT EXISTS exam_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL DEFAULT 'pdf' CHECK (source_type IN ('atlas', 'pdf')),
  session_mode TEXT NOT NULL DEFAULT 'exam' CHECK (session_mode IN ('exam', 'identification')),
  exam_mode TEXT NOT NULL DEFAULT 'mixed' CHECK (exam_mode IN ('mixed', 'new_questions', 'weak_areas', 'review_mistakes', 'custom')),
  document_ids TEXT NOT NULL DEFAULT '[]',
  config_json TEXT NOT NULL DEFAULT '{}',
  question_ids TEXT NOT NULL DEFAULT '[]',
  questions_snapshot_json TEXT NOT NULL DEFAULT '[]',
  answers_json TEXT NOT NULL DEFAULT '{}',
  flagged_ids TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'abandoned')),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  submitted_at TEXT,
  elapsed_seconds INTEGER,
  score_correct INTEGER,
  score_total INTEGER,
  percentage INTEGER,
  results_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_exam_sessions_user ON exam_sessions (user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS student_answers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES study_questions(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  selected_answer TEXT,
  is_correct INTEGER NOT NULL,
  response_time_ms INTEGER,
  answered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_student_answers_user_doc ON student_answers (user_id, document_id, answered_at DESC);

CREATE TABLE IF NOT EXISTS adaptive_learning_records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES study_questions(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  topic TEXT NOT NULL DEFAULT 'General',
  difficulty TEXT NOT NULL DEFAULT 'medium',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  consecutive_correct INTEGER NOT NULL DEFAULT 0,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  interval_days REAL NOT NULL DEFAULT 0,
  last_result INTEGER NOT NULL DEFAULT 0,
  last_reviewed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  next_review_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  avg_response_time_ms INTEGER,
  PRIMARY KEY (user_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_adaptive_user_doc ON adaptive_learning_records (user_id, document_id, next_review_at);
CREATE INDEX IF NOT EXISTS idx_adaptive_user_topic ON adaptive_learning_records (user_id, topic);

CREATE TABLE IF NOT EXISTS ai_generation_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('pdf_process', 'summary', 'question_bank', 'identification', 'vision_analysis')),
  idempotency_key TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  document_ids TEXT NOT NULL DEFAULT '[]',
  payload_json TEXT NOT NULL DEFAULT '{}',
  result_id TEXT,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_jobs_one_active_per_user
  ON ai_generation_jobs (user_id)
  WHERE status IN ('queued', 'running') AND job_type <> 'pdf_process';
CREATE INDEX IF NOT EXISTS idx_ai_jobs_user_created ON ai_generation_jobs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_usage_records (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id TEXT REFERENCES ai_generation_jobs(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'gemini',
  model TEXT NOT NULL,
  operation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'completed', 'failed', 'released')),
  reserved_tokens INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  usage_date TEXT NOT NULL,
  usage_month TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_date ON ai_usage_records (user_id, usage_date, status);
CREATE INDEX IF NOT EXISTS idx_ai_usage_global_date ON ai_usage_records (usage_date, status);
CREATE INDEX IF NOT EXISTS idx_ai_usage_global_month ON ai_usage_records (usage_month, status);

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_rate_limit_window ON rate_limit_buckets (window_start);
`;

declare global {
  var __anatoroveSqliteDb: DatabaseSync | undefined;
  var __anatoroveSqlitePath: string | undefined;
}

export function getLocalSqlitePath(): string {
  const custom = process.env.LOCAL_STUDY_DB_PATH?.trim();
  if (custom) return custom;
  return path.join(process.cwd(), ".anatorove-local", "study.db");
}

export function getLocalSqliteDb(): DatabaseSync {
  const targetPath = getLocalSqlitePath();
  if (
    globalThis.__anatoroveSqliteDb &&
    globalThis.__anatoroveSqlitePath === targetPath
  ) {
    return globalThis.__anatoroveSqliteDb;
  }

  if (globalThis.__anatoroveSqliteDb) {
    try {
      globalThis.__anatoroveSqliteDb.close();
    } catch {
      // ignore close errors during test path swaps
    }
  }

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec(SQLITE_SCHEMA);
  globalThis.__anatoroveSqliteDb = db;
  globalThis.__anatoroveSqlitePath = targetPath;
  return db;
}

export function closeLocalSqliteDb(): void {
  if (globalThis.__anatoroveSqliteDb) {
    try {
      globalThis.__anatoroveSqliteDb.close();
    } catch {
      // ignore
    }
    globalThis.__anatoroveSqliteDb = undefined;
    globalThis.__anatoroveSqlitePath = undefined;
  }
}

function normalizeParamForSqlite(val: unknown): SQLInputValue {
  if (val === undefined || val === null) return null;
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "number" || typeof val === "string" || typeof val === "bigint") {
    return val;
  }
  if (val instanceof Date) return val.toISOString();
  if (val instanceof Uint8Array) return val;
  return JSON.stringify(val);
}

/**
 * Translates PostgreSQL-style queries ($1, $2, NOW(), ::jsonb, ILIKE, etc.)
 * into equivalent SQLite statements for zero-config local development and tests.
 */
export function translatePgSqlToSqlite(
  sql: string,
  params: unknown[] = []
): { sql: string; params: SQLInputValue[] } {
  let translated = sql
    .replace(/\bNOW\(\)/gi, "strftime('%Y-%m-%dT%H:%M:%fZ','now')")
    .replace(/\bgen_random_uuid\(\)/gi, () => `'${randomUUID()}'`)
    .replace(/::\s*(jsonb|json|uuid|date|text|int|integer|bigint|boolean|double precision|timestamptz)/gi, "")
    .replace(/\bILIKE\b/gi, "LIKE")
    .replace(/\bFOR\s+UPDATE\b/gi, "");

  const expandedParams: SQLInputValue[] = [];
  translated = translated.replace(/\$(\d+)/g, (_match, rawIdx: string) => {
    const idx = Number.parseInt(rawIdx, 10) - 1;
    expandedParams.push(normalizeParamForSqlite(params[idx]));
    return "?";
  });

  return { sql: translated, params: expandedParams };
}

export function runSqliteQuery<T extends Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): { rows: T[]; rowCount: number } {
  const db = getLocalSqliteDb();
  const { sql: sqliteSql, params: sqliteParams } = translatePgSqlToSqlite(
    sql,
    params
  );
  const trimmed = sqliteSql.trim();
  const upper = trimmed.toUpperCase();
  const returnsRows =
    upper.startsWith("SELECT") ||
    upper.startsWith("WITH") ||
    /\bRETURNING\b/i.test(trimmed);

  const stmt = db.prepare(trimmed);
  if (returnsRows) {
    const rows = stmt.all(...sqliteParams) as unknown as T[];
    return { rows, rowCount: rows.length };
  }

  const info = stmt.run(...sqliteParams);
  return {
    rows: [],
    rowCount: typeof info.changes === "number" ? info.changes : Number(info.changes ?? 0),
  };
}
