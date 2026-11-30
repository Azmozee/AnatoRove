-- ============================================================================
-- anatoRove — Migration 001: Complete AI-Powered PDF Study System
-- Target: PostgreSQL 15+ (Supabase, Neon, RDS, or self-hosted PostgreSQL)
-- All private student data is scoped by user_id with cascading cleanup.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users & Accounts
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  storage_quota_bytes BIGINT NOT NULL DEFAULT 1073741824 CHECK (storage_quota_bytes > 0),
  ai_disclosure_accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email_normalized ON users (email_normalized);

-- 2. Authenticated Sessions (Opaque token hashes only — raw tokens never stored)
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  ip_hash TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions (expires_at);

-- 3. Study Sets (Organize up to 3 PDFs per combined study set)
CREATE TABLE IF NOT EXISTS study_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'General Veterinary',
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_sets_user ON study_sets (user_id, updated_at DESC);

-- 4. Study Documents (Private uploaded lecture PDFs)
CREATE TABLE IF NOT EXISTS study_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  study_set_id UUID REFERENCES study_sets(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'General Veterinary',
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  derived_bytes BIGINT NOT NULL DEFAULT 0 CHECK (derived_bytes >= 0),
  page_count INT NOT NULL DEFAULT 0 CHECK (page_count >= 0),
  sha256_hash TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading', 'processing', 'ready', 'failed')),
  processing_stage TEXT NOT NULL DEFAULT 'Uploaded',
  processing_progress INT NOT NULL DEFAULT 0 CHECK (processing_progress >= 0 AND processing_progress <= 100),
  error_message TEXT,
  has_text_layer BOOLEAN NOT NULL DEFAULT FALSE,
  ocr_pages_count INT NOT NULL DEFAULT 0,
  toc_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  topics_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_documents_user ON study_documents (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_study_documents_set ON study_documents (study_set_id) WHERE study_set_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_study_documents_user_hash
  ON study_documents (user_id, sha256_hash)
  WHERE status <> 'failed';

-- 5. Daily Upload Quotas (Per user, Asia/Manila date; never decremented on delete)
CREATE TABLE IF NOT EXISTS daily_upload_quotas (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date DATE NOT NULL,
  uploads_count INT NOT NULL DEFAULT 0 CHECK (uploads_count >= 0),
  uploaded_bytes BIGINT NOT NULL DEFAULT 0 CHECK (uploaded_bytes >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, quota_date)
);

-- 6. Atomic Upload Quota Reservations (Prevents concurrent quota bypasses & releases invalid uploads)
CREATE TABLE IF NOT EXISTS upload_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quota_date DATE NOT NULL,
  idempotency_key TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'committed', 'released')),
  document_id UUID REFERENCES study_documents(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 minutes'),
  UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_upload_reservations_active
  ON upload_reservations (user_id, quota_date, status)
  WHERE status = 'reserved';

-- 7. Document Pages (Preserves exact 1-based original PDF page numbers)
CREATE TABLE IF NOT EXISTS document_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_number INT NOT NULL CHECK (page_number >= 1),
  text_content TEXT NOT NULL DEFAULT '',
  extraction_method TEXT NOT NULL DEFAULT 'text' CHECK (extraction_method IN ('text', 'ocr', 'mixed', 'empty')),
  char_count INT NOT NULL DEFAULT 0,
  heading_hint TEXT,
  tables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, page_number)
);

CREATE INDEX IF NOT EXISTS idx_document_pages_doc ON document_pages (document_id, page_number);

-- 8. Extracted Text Chunks (Indexed with PostgreSQL Full-Text Search for grounded RAG)
CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chunk_index INT NOT NULL CHECK (chunk_index >= 0),
  page_start INT NOT NULL CHECK (page_start >= 1),
  page_end INT NOT NULL CHECK (page_end >= page_start),
  section_title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  token_estimate INT NOT NULL DEFAULT 0,
  search_tsv TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(section_title, '') || ' ' || coalesce(content, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (document_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_document_chunks_doc ON document_chunks (document_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_document_chunks_fts ON document_chunks USING GIN (search_tsv);

-- 9. Extracted Source Figures (Original PDF diagrams, photographs, histology images)
CREATE TABLE IF NOT EXISTS source_figures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_number INT NOT NULL CHECK (page_number >= 1),
  figure_index INT NOT NULL CHECK (figure_index >= 0),
  label TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  nearby_text TEXT NOT NULL DEFAULT '',
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/png',
  width_px INT NOT NULL DEFAULT 0,
  height_px INT NOT NULL DEFAULT 0,
  byte_size INT NOT NULL DEFAULT 0,
  extraction_kind TEXT NOT NULL DEFAULT 'embedded_image' CHECK (extraction_kind IN ('embedded_image', 'page_region')),
  suitable_for_identification BOOLEAN NOT NULL DEFAULT FALSE,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'excluded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_source_figures_doc ON source_figures (document_id, page_number, figure_index);

-- 10. Figure Annotations (Verified hotspots and non-destructive label hide boxes)
CREATE TABLE IF NOT EXISTS figure_annotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  figure_id UUID NOT NULL REFERENCES source_figures(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label_text TEXT NOT NULL,
  accepted_synonyms JSONB NOT NULL DEFAULT '[]'::jsonb,
  norm_x DOUBLE PRECISION NOT NULL CHECK (norm_x >= 0 AND norm_x <= 1),
  norm_y DOUBLE PRECISION NOT NULL CHECK (norm_y >= 0 AND norm_y <= 1),
  norm_width DOUBLE PRECISION NOT NULL DEFAULT 0.08 CHECK (norm_width > 0 AND norm_width <= 1),
  norm_height DOUBLE PRECISION NOT NULL DEFAULT 0.08 CHECK (norm_height > 0 AND norm_height <= 1),
  hide_box_json JSONB,
  source_excerpt TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by TEXT NOT NULL DEFAULT 'manual' CHECK (verified_by IN ('manual', 'verified_caption')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_figure_annotations_figure ON figure_annotations (figure_id);
CREATE INDEX IF NOT EXISTS idx_figure_annotations_doc ON figure_annotations (document_id);

-- 11. Generated Summaries (Cached per user/scope/mode — zero Gemini cost on re-open)
CREATE TABLE IF NOT EXISTS generated_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope_key TEXT NOT NULL,
  document_ids JSONB NOT NULL,
  study_set_id UUID REFERENCES study_sets(id) ON DELETE SET NULL,
  mode TEXT NOT NULL CHECK (mode IN ('quick', 'detailed', 'exam_reviewer', 'key_terms')),
  coverage_scope TEXT NOT NULL DEFAULT 'full_document' CHECK (coverage_scope IN ('full_document', 'selected_chapters', 'page_range', 'multi_document')),
  chapter_filter TEXT,
  page_range_start INT,
  page_range_end INT,
  title TEXT NOT NULL,
  subject_detected TEXT NOT NULL DEFAULT 'General Veterinary',
  content_json JSONB NOT NULL,
  citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  limitations_note TEXT,
  model_used TEXT NOT NULL,
  input_tokens INT NOT NULL DEFAULT 0,
  output_tokens INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_generated_summaries_lookup ON generated_summaries (user_id, scope_key, mode, updated_at DESC);

-- 12. Persistent Private Question Banks (1 bank per uploaded PDF)
CREATE TABLE IF NOT EXISTS question_banks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  total_questions INT NOT NULL DEFAULT 0,
  active_questions INT NOT NULL DEFAULT 0,
  exhausted BOOLEAN NOT NULL DEFAULT FALSE,
  exhausted_reason TEXT,
  last_expanded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, document_id)
);

-- 13. Validated Study Questions (Reusable across unlimited mock exams & identification practice)
CREATE TABLE IF NOT EXISTS study_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id UUID NOT NULL REFERENCES question_banks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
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
  is_identification BOOLEAN NOT NULL DEFAULT FALSE,
  is_visual BOOLEAN NOT NULL DEFAULT FALSE,
  prompt TEXT NOT NULL,
  options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  correct_answer TEXT NOT NULL,
  accepted_answers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  explanation TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  topic TEXT NOT NULL DEFAULT 'General',
  section_title TEXT NOT NULL DEFAULT '',
  source_pages JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_excerpt TEXT NOT NULL DEFAULT '',
  figure_id UUID REFERENCES source_figures(id) ON DELETE SET NULL,
  annotation_id UUID REFERENCES figure_annotations(id) ON DELETE SET NULL,
  fingerprint TEXT NOT NULL,
  normalized_stem TEXT NOT NULL,
  validation_status TEXT NOT NULL DEFAULT 'valid' CHECK (validation_status IN ('valid', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_study_questions_fingerprint
  ON study_questions (user_id, document_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_study_questions_bank
  ON study_questions (bank_id, validation_status, is_identification, difficulty);
CREATE INDEX IF NOT EXISTS idx_study_questions_doc_topic
  ON study_questions (user_id, document_id, topic);

-- 14. Examination Sessions (Persists active & completed PDF exam sessions)
CREATE TABLE IF NOT EXISTS exam_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL DEFAULT 'pdf' CHECK (source_type IN ('atlas', 'pdf')),
  session_mode TEXT NOT NULL DEFAULT 'exam' CHECK (session_mode IN ('exam', 'identification')),
  exam_mode TEXT NOT NULL DEFAULT 'mixed' CHECK (exam_mode IN ('mixed', 'new_questions', 'weak_areas', 'review_mistakes', 'custom')),
  document_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  question_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  questions_snapshot_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  flagged_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'abandoned')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  elapsed_seconds INT,
  score_correct INT,
  score_total INT,
  percentage INT,
  results_json JSONB
);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_user ON exam_sessions (user_id, started_at DESC);

-- 15. Student Answers (Per-question response audit log)
CREATE TABLE IF NOT EXISTS student_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES study_questions(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  selected_answer TEXT,
  is_correct BOOLEAN NOT NULL,
  response_time_ms INT,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_answers_user_doc ON student_answers (user_id, document_id, answered_at DESC);

-- 16. Adaptive Learning Records (Spaced repetition & weak-topic tracking per user/question)
CREATE TABLE IF NOT EXISTS adaptive_learning_records (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES study_questions(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES study_documents(id) ON DELETE CASCADE,
  topic TEXT NOT NULL DEFAULT 'General',
  difficulty TEXT NOT NULL DEFAULT 'medium',
  attempt_count INT NOT NULL DEFAULT 0,
  correct_count INT NOT NULL DEFAULT 0,
  incorrect_count INT NOT NULL DEFAULT 0,
  consecutive_correct INT NOT NULL DEFAULT 0,
  ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5,
  interval_days DOUBLE PRECISION NOT NULL DEFAULT 0,
  last_result BOOLEAN NOT NULL DEFAULT FALSE,
  last_reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_review_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  avg_response_time_ms INT,
  PRIMARY KEY (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_adaptive_user_doc ON adaptive_learning_records (user_id, document_id, next_review_at);
CREATE INDEX IF NOT EXISTS idx_adaptive_user_topic ON adaptive_learning_records (user_id, topic);

-- 17. AI Generation & Processing Jobs (Enforces max 1 active AI job per user)
CREATE TABLE IF NOT EXISTS ai_generation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('pdf_process', 'summary', 'question_bank', 'identification', 'vision_analysis')),
  idempotency_key TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  document_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_id UUID,
  error_message TEXT,
  attempts INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_jobs_one_active_per_user
  ON ai_generation_jobs (user_id)
  WHERE status IN ('queued', 'running') AND job_type <> 'pdf_process';

CREATE INDEX IF NOT EXISTS idx_ai_jobs_user_created ON ai_generation_jobs (user_id, created_at DESC);

-- 18. AI Usage & Cost Accounting (Per-user token budgets & global daily/monthly USD caps)
CREATE TABLE IF NOT EXISTS ai_usage_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id UUID REFERENCES ai_generation_jobs(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'gemini',
  model TEXT NOT NULL,
  operation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'completed', 'failed', 'released')),
  reserved_tokens INT NOT NULL DEFAULT 0,
  input_tokens INT NOT NULL DEFAULT 0,
  output_tokens INT NOT NULL DEFAULT 0,
  estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  latency_ms INT,
  usage_date DATE NOT NULL,
  usage_month TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_date ON ai_usage_records (user_id, usage_date, status);
CREATE INDEX IF NOT EXISTS idx_ai_usage_global_date ON ai_usage_records (usage_date, status);
CREATE INDEX IF NOT EXISTS idx_ai_usage_global_month ON ai_usage_records (usage_month, status);

-- 19. Rate Limit Buckets (Lightweight PostgreSQL rate limiter)
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  request_count INT NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_window ON rate_limit_buckets (window_start);
