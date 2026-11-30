/**
 * Server-side configuration for anatoRove PDF Study System.
 * Never import this module from client components — it reads private secrets.
 */

function intEnv(name: string, fallback: number, min = 1): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return parsed;
}

function floatEnv(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return parsed;
}

function boolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  return fallback;
}

export interface ServerStudyConfig {
  databaseUrl: string | null;
  databaseSsl: boolean;
  storageProvider: "supabase" | "s3";
  supabaseUrl: string | null;
  supabaseServiceRoleKey: string | null;
  supabaseStorageBucket: string;
  s3Bucket: string | null;
  s3Region: string;
  s3Endpoint: string | null;
  s3AccessKeyId: string | null;
  s3SecretAccessKey: string | null;
  s3ForcePathStyle: boolean;
  sessionSecret: string;
  sessionTtlDays: number;
  signedUrlTtlSeconds: number;
  geminiApiKey: string | null;
  geminiDefaultModel: string;
  geminiVisionModel: string;
  geminiRequestTimeoutMs: number;
  geminiMaxRetries: number;
  geminiMaxOutputTokens: number;
  quotaTimezone: string;
  maxDailyPdfUploads: number;
  maxPdfSizeBytes: number;
  maxPdfPages: number;
  maxDailyUploadBytes: number;
  maxStudySetPdfs: number;
  userStorageQuotaBytes: number;
  maxActiveAiJobsPerUser: number;
  pdfProcessTimeoutMs: number;
  ocrEnabled: boolean;
  ocrMaxPagesPerDoc: number;
  ocrTimeoutMs: number;
  maxFiguresPerDoc: number;
  chunkTargetChars: number;
  chunkOverlapChars: number;
  userDailyTokenBudget: number;
  globalDailySpendCapUsd: number;
  globalMonthlySpendCapUsd: number;
  questionGenerationBatchSize: number;
  maxQuestionsPerDocBank: number;
}

export function getServerStudyConfig(): ServerStudyConfig {
  const rawProvider = (process.env.STORAGE_PROVIDER ?? "supabase")
    .trim()
    .toLowerCase();
  const storageProvider: "supabase" | "s3" =
    rawProvider === "s3" ? "s3" : "supabase";

  const maxPdfSizeMb = intEnv("MAX_PDF_SIZE_MB", 50, 1);
  const maxDailyUploadMb = intEnv("MAX_DAILY_UPLOAD_MB", 150, 1);
  const userStorageQuotaMb = intEnv("USER_STORAGE_QUOTA_MB", 1024, 50);

  return {
    databaseUrl: process.env.DATABASE_URL?.trim() || null,
    databaseSsl: boolEnv("DATABASE_SSL", true),
    storageProvider,
    supabaseUrl: process.env.SUPABASE_URL?.trim().replace(/\/+$/, "") || null,
    supabaseServiceRoleKey:
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null,
    supabaseStorageBucket:
      process.env.SUPABASE_STORAGE_BUCKET?.trim() || "anatorove-study-private",
    s3Bucket: process.env.S3_BUCKET?.trim() || null,
    s3Region: process.env.S3_REGION?.trim() || "ap-southeast-1",
    s3Endpoint: process.env.S3_ENDPOINT?.trim() || null,
    s3AccessKeyId: process.env.S3_ACCESS_KEY_ID?.trim() || null,
    s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY?.trim() || null,
    s3ForcePathStyle: boolEnv("S3_FORCE_PATH_STYLE", false),
    sessionSecret:
      process.env.SESSION_SECRET?.trim() ||
      "dev-insecure-fallback-change-SESSION_SECRET-in-production",
    sessionTtlDays: intEnv("SESSION_TTL_DAYS", 14, 1),
    signedUrlTtlSeconds: intEnv("SIGNED_URL_TTL_SECONDS", 120, 30),
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
    geminiDefaultModel:
      process.env.GEMINI_DEFAULT_MODEL?.trim() || "gemini-3.5-flash-lite",
    geminiVisionModel:
      process.env.GEMINI_VISION_MODEL?.trim() || "gemini-3.8-flash",
    geminiRequestTimeoutMs: intEnv("GEMINI_REQUEST_TIMEOUT_MS", 60_000, 5_000),
    geminiMaxRetries: intEnv("GEMINI_MAX_RETRIES", 2, 0),
    geminiMaxOutputTokens: intEnv("GEMINI_MAX_OUTPUT_TOKENS", 4096, 512),
    quotaTimezone: process.env.QUOTA_TIMEZONE?.trim() || "Asia/Manila",
    maxDailyPdfUploads: intEnv("MAX_DAILY_PDF_UPLOADS", 3, 1),
    maxPdfSizeBytes: maxPdfSizeMb * 1024 * 1024,
    maxPdfPages: intEnv("MAX_PDF_PAGES", 500, 1),
    maxDailyUploadBytes: maxDailyUploadMb * 1024 * 1024,
    maxStudySetPdfs: intEnv("MAX_STUDY_SET_PDFS", 3, 1),
    userStorageQuotaBytes: userStorageQuotaMb * 1024 * 1024,
    maxActiveAiJobsPerUser: intEnv("MAX_ACTIVE_AI_JOBS_PER_USER", 1, 1),
    pdfProcessTimeoutMs: intEnv("PDF_PROCESS_TIMEOUT_MS", 180_000, 10_000),
    ocrEnabled: boolEnv("OCR_ENABLED", true),
    ocrMaxPagesPerDoc: intEnv("OCR_MAX_PAGES_PER_DOC", 40, 0),
    ocrTimeoutMs: intEnv("OCR_TIMEOUT_MS", 45_000, 5_000),
    maxFiguresPerDoc: intEnv("MAX_FIGURES_PER_DOC", 40, 0),
    chunkTargetChars: intEnv("CHUNK_TARGET_CHARS", 2400, 400),
    chunkOverlapChars: intEnv("CHUNK_OVERLAP_CHARS", 280, 0),
    userDailyTokenBudget: intEnv("USER_DAILY_TOKEN_BUDGET", 250_000, 1_000),
    globalDailySpendCapUsd: floatEnv("GLOBAL_DAILY_SPEND_CAP_USD", 10, 0),
    globalMonthlySpendCapUsd: floatEnv("GLOBAL_MONTHLY_SPEND_CAP_USD", 150, 0),
    questionGenerationBatchSize: intEnv("QUESTION_GENERATION_BATCH_SIZE", 10, 1),
    maxQuestionsPerDocBank: intEnv("MAX_QUESTIONS_PER_DOC_BANK", 120, 10),
  };
}

export function getBackendReadiness(): {
  databaseConfigured: boolean;
  storageConfigured: boolean;
  storageProvider: "supabase" | "s3";
  geminiConfigured: boolean;
  geminiDefaultModel: string;
  geminiVisionModel: string;
} {
  const cfg = getServerStudyConfig();
  const storageConfigured =
    cfg.storageProvider === "supabase"
      ? Boolean(cfg.supabaseUrl && cfg.supabaseServiceRoleKey && cfg.supabaseStorageBucket)
      : Boolean(cfg.s3Bucket && cfg.s3AccessKeyId && cfg.s3SecretAccessKey);

  return {
    databaseConfigured: Boolean(cfg.databaseUrl),
    storageConfigured,
    storageProvider: cfg.storageProvider,
    geminiConfigured: Boolean(cfg.geminiApiKey),
    geminiDefaultModel: cfg.geminiDefaultModel,
    geminiVisionModel: cfg.geminiVisionModel,
  };
}
