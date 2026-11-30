import { randomUUID } from "node:crypto";
import type { DailyQuotaStatus } from "@/domain/study/types";
import { getServerStudyConfig } from "@/server/config/env";
import { dbQuery, toNum, withTransaction } from "@/server/db/pool";

export class QuotaExceededError extends Error {
  public readonly code:
    | "DAILY_UPLOAD_COUNT_EXCEEDED"
    | "DAILY_UPLOAD_BYTES_EXCEEDED"
    | "FILE_TOO_LARGE"
    | "STORAGE_QUOTA_EXCEEDED"
    | "ACTIVE_AI_JOB_EXISTS";
  public readonly statusCode: number;

  constructor(
    code:
      | "DAILY_UPLOAD_COUNT_EXCEEDED"
      | "DAILY_UPLOAD_BYTES_EXCEEDED"
      | "FILE_TOO_LARGE"
      | "STORAGE_QUOTA_EXCEEDED"
      | "ACTIVE_AI_JOB_EXISTS",
    message: string,
    statusCode = 429
  ) {
    super(message);
    this.name = "QuotaExceededError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Formats a Date into YYYY-MM-DD in the configured IANA timezone (default: Asia/Manila).
 */
export function getQuotaDateString(
  date: Date = new Date(),
  timeZone: string = getServerStudyConfig().quotaTimezone
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getQuotaMonthString(
  date: Date = new Date(),
  timeZone: string = getServerStudyConfig().quotaTimezone
): string {
  return getQuotaDateString(date, timeZone).slice(0, 7);
}

/**
 * Computes the exact UTC ISO timestamp for the next local midnight in the configured timezone.
 * Works accurately for Asia/Manila (UTC+8, no DST) and general IANA zones via binary search.
 */
export function getNextQuotaResetIso(
  now: Date = new Date(),
  timeZone: string = getServerStudyConfig().quotaTimezone
): string {
  const currentDateStr = getQuotaDateString(now, timeZone);
  let low = now.getTime();
  let high = low + 36 * 60 * 60 * 1000;

  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    const midDateStr = getQuotaDateString(new Date(mid), timeZone);
    if (midDateStr === currentDateStr) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return new Date(high).toISOString();
}

export async function getDailyQuotaStatus(
  userId: string,
  now: Date = new Date()
): Promise<DailyQuotaStatus> {
  const cfg = getServerStudyConfig();
  const quotaDate = getQuotaDateString(now, cfg.quotaTimezone);
  const nowIso = now.toISOString();

  // Release any expired stale reservations before reporting
  await dbQuery(
    `UPDATE upload_reservations
     SET status = 'released'
     WHERE user_id = $1 AND status = 'reserved' AND expires_at <= $2`,
    [userId, nowIso]
  );

  const [userRes, dailyRes, reservedRes, storageRes, jobsRes] =
    await Promise.all([
      dbQuery<{ storage_quota_bytes: number | string }>(
        "SELECT storage_quota_bytes FROM users WHERE id = $1",
        [userId]
      ),
      dbQuery<{ uploads_count: number | string; uploaded_bytes: number | string }>(
        `SELECT uploads_count, uploaded_bytes
         FROM daily_upload_quotas
         WHERE user_id = $1 AND quota_date = $2`,
        [userId, quotaDate]
      ),
      dbQuery<{ active_count: number | string; active_bytes: number | string }>(
        `SELECT COUNT(*) AS active_count, COALESCE(SUM(file_size_bytes), 0) AS active_bytes
         FROM upload_reservations
         WHERE user_id = $1 AND quota_date = $2 AND status = 'reserved' AND expires_at > $3`,
        [userId, quotaDate, nowIso]
      ),
      dbQuery<{ total_bytes: number | string }>(
        `SELECT COALESCE(SUM(file_size_bytes + derived_bytes), 0) AS total_bytes
         FROM study_documents
         WHERE user_id = $1`,
        [userId]
      ),
      dbQuery<{ active_jobs: number | string }>(
        `SELECT COUNT(*) AS active_jobs
         FROM ai_generation_jobs
         WHERE user_id = $1 AND status IN ('queued', 'running') AND job_type <> 'pdf_process'`,
        [userId]
      ),
    ]);

  const storageQuotaBytes = toNum(
    userRes.rows[0]?.storage_quota_bytes,
    cfg.userStorageQuotaBytes
  );
  const committedUploads = toNum(dailyRes.rows[0]?.uploads_count, 0);
  const committedBytes = toNum(dailyRes.rows[0]?.uploaded_bytes, 0);
  const activeReservedCount = toNum(reservedRes.rows[0]?.active_count, 0);
  const activeReservedBytes = toNum(reservedRes.rows[0]?.active_bytes, 0);
  const storageUsedBytes = toNum(storageRes.rows[0]?.total_bytes, 0);
  const activeAiJobs = toNum(jobsRes.rows[0]?.active_jobs, 0);

  const uploadsUsedToday = committedUploads + activeReservedCount;
  const uploadedBytesToday = committedBytes + activeReservedBytes;

  return {
    timezone: cfg.quotaTimezone,
    quotaDate,
    nextResetIso: getNextQuotaResetIso(now, cfg.quotaTimezone),
    uploadsUsedToday,
    maxDailyUploads: cfg.maxDailyPdfUploads,
    uploadsRemainingToday: Math.max(0, cfg.maxDailyPdfUploads - uploadsUsedToday),
    uploadedBytesToday,
    maxDailyUploadBytes: cfg.maxDailyUploadBytes,
    maxPdfSizeBytes: cfg.maxPdfSizeBytes,
    maxPdfPages: cfg.maxPdfPages,
    maxStudySetPdfs: cfg.maxStudySetPdfs,
    storageUsedBytes,
    storageQuotaBytes,
    activeAiJobs,
    maxActiveAiJobs: cfg.maxActiveAiJobsPerUser,
  };
}

export interface UploadReservationRecord {
  id: string;
  quotaDate: string;
  fileSizeBytes: number;
  reused: boolean;
}

/**
 * Atomically reserves 1 daily upload slot and byte allowance inside a database transaction.
 * Prevents concurrent multi-tab/multi-device quota bypasses and enforces idempotency.
 */
export async function reserveUploadQuota(input: {
  userId: string;
  fileSizeBytes: number;
  idempotencyKey?: string;
  now?: Date;
}): Promise<UploadReservationRecord> {
  const cfg = getServerStudyConfig();
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const expiresAtIso = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
  const quotaDate = getQuotaDateString(now, cfg.quotaTimezone);
  const idempotencyKey =
    input.idempotencyKey?.trim().slice(0, 128) || randomUUID();

  if (input.fileSizeBytes <= 0) {
    throw new QuotaExceededError(
      "FILE_TOO_LARGE",
      "The uploaded PDF file is empty.",
      400
    );
  }

  if (input.fileSizeBytes > cfg.maxPdfSizeBytes) {
    const maxMb = Math.round(cfg.maxPdfSizeBytes / (1024 * 1024));
    throw new QuotaExceededError(
      "FILE_TOO_LARGE",
      `This PDF exceeds the ${maxMb} MB maximum file size limit.`,
      413
    );
  }

  return withTransaction(async (tx) => {
    // Lock user row on PostgreSQL (or serialize via BEGIN IMMEDIATE on SQLite)
    const userRes = await tx.query<{ storage_quota_bytes: number | string }>(
      "SELECT storage_quota_bytes FROM users WHERE id = $1 FOR UPDATE",
      [input.userId]
    );
    if (userRes.rows.length === 0) {
      throw new Error("Authenticated user account not found.");
    }
    const storageQuotaBytes = toNum(
      userRes.rows[0].storage_quota_bytes,
      cfg.userStorageQuotaBytes
    );

    // Expire stale reservations
    await tx.query(
      `UPDATE upload_reservations
       SET status = 'released'
       WHERE user_id = $1 AND status = 'reserved' AND expires_at <= $2`,
      [input.userId, nowIso]
    );

    // Check idempotency key
    const existingRes = await tx.query<{
      id: string;
      quota_date: string;
      file_size_bytes: number | string;
      status: string;
    }>(
      `SELECT id, quota_date, file_size_bytes, status
       FROM upload_reservations
       WHERE user_id = $1 AND idempotency_key = $2`,
      [input.userId, idempotencyKey]
    );
    if (existingRes.rows.length > 0 && existingRes.rows[0].status === "reserved") {
      return {
        id: existingRes.rows[0].id,
        quotaDate: existingRes.rows[0].quota_date,
        fileSizeBytes: toNum(existingRes.rows[0].file_size_bytes, input.fileSizeBytes),
        reused: true,
      };
    }

    const dailyRes = await tx.query<{
      uploads_count: number | string;
      uploaded_bytes: number | string;
    }>(
      `SELECT uploads_count, uploaded_bytes
       FROM daily_upload_quotas
       WHERE user_id = $1 AND quota_date = $2`,
      [input.userId, quotaDate]
    );
    const activeRes = await tx.query<{
      active_count: number | string;
      active_bytes: number | string;
    }>(
      `SELECT COUNT(*) AS active_count, COALESCE(SUM(file_size_bytes), 0) AS active_bytes
       FROM upload_reservations
       WHERE user_id = $1 AND quota_date = $2 AND status = 'reserved' AND expires_at > $3`,
      [input.userId, quotaDate, nowIso]
    );
    const storageRes = await tx.query<{ total_bytes: number | string }>(
      `SELECT COALESCE(SUM(file_size_bytes + derived_bytes), 0) AS total_bytes
       FROM study_documents
       WHERE user_id = $1`,
      [input.userId]
    );

    const committedCount = toNum(dailyRes.rows[0]?.uploads_count, 0);
    const committedBytes = toNum(dailyRes.rows[0]?.uploaded_bytes, 0);
    const reservedCount = toNum(activeRes.rows[0]?.active_count, 0);
    const reservedBytes = toNum(activeRes.rows[0]?.active_bytes, 0);
    const usedStorageBytes = toNum(storageRes.rows[0]?.total_bytes, 0);

    if (committedCount + reservedCount + 1 > cfg.maxDailyPdfUploads) {
      throw new QuotaExceededError(
        "DAILY_UPLOAD_COUNT_EXCEEDED",
        `Daily upload limit reached (${cfg.maxDailyPdfUploads} of ${cfg.maxDailyPdfUploads} PDFs used today). Your quota resets at midnight (${cfg.quotaTimezone}). Previously uploaded documents remain available to study.`,
        429
      );
    }

    if (
      committedBytes + reservedBytes + input.fileSizeBytes >
      cfg.maxDailyUploadBytes
    ) {
      const maxDailyMb = Math.round(cfg.maxDailyUploadBytes / (1024 * 1024));
      throw new QuotaExceededError(
        "DAILY_UPLOAD_BYTES_EXCEEDED",
        `Uploading this file would exceed your ${maxDailyMb} MB daily upload allowance. Your daily quota resets at midnight (${cfg.quotaTimezone}).`,
        429
      );
    }

    if (
      usedStorageBytes + reservedBytes + input.fileSizeBytes >
      storageQuotaBytes
    ) {
      const quotaMb = Math.round(storageQuotaBytes / (1024 * 1024));
      throw new QuotaExceededError(
        "STORAGE_QUOTA_EXCEEDED",
        `Uploading this file would exceed your ${quotaMb} MB storage quota. Delete an older PDF from your library to free space.`,
        413
      );
    }

    const reservationId = randomUUID();
    await tx.query(
      `INSERT INTO upload_reservations (id, user_id, quota_date, idempotency_key, file_size_bytes, status, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, 'reserved', $6, $7)`,
      [
        reservationId,
        input.userId,
        quotaDate,
        idempotencyKey,
        input.fileSizeBytes,
        nowIso,
        expiresAtIso,
      ]
    );

    return {
      id: reservationId,
      quotaDate,
      fileSizeBytes: input.fileSizeBytes,
      reused: false,
    };
  });
}

/**
 * Permanently commits a reserved upload once the PDF has passed validation and been stored.
 * Deleting the document later does NOT decrement daily_upload_quotas.
 */
export async function commitUploadReservation(
  reservationId: string,
  documentId: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  await withTransaction(async (tx) => {
    const res = await tx.query<{
      id: string;
      user_id: string;
      quota_date: string;
      file_size_bytes: number | string;
      status: string;
    }>(
      `SELECT id, user_id, quota_date, file_size_bytes, status
       FROM upload_reservations
       WHERE id = $1 FOR UPDATE`,
      [reservationId]
    );
    if (res.rows.length === 0) return;
    const row = res.rows[0];
    if (row.status === "committed") return;
    if (row.status !== "reserved") return;

    await tx.query(
      `UPDATE upload_reservations
       SET status = 'committed', document_id = $2
       WHERE id = $1`,
      [reservationId, documentId]
    );

    await tx.query(
      `INSERT INTO daily_upload_quotas (user_id, quota_date, uploads_count, uploaded_bytes, updated_at)
       VALUES ($1, $2, 1, $3, $4)
       ON CONFLICT (user_id, quota_date)
       DO UPDATE SET
         uploads_count = daily_upload_quotas.uploads_count + 1,
         uploaded_bytes = daily_upload_quotas.uploaded_bytes + $3,
         updated_at = $4`,
      [row.user_id, row.quota_date, toNum(row.file_size_bytes, 0), nowIso]
    );
  });
}

/**
 * Releases a reserved upload slot when validation fails, a duplicate is detected,
 * or the upload is aborted before acceptance so invalid files never consume a credit.
 */
export async function releaseUploadReservation(
  reservationId: string
): Promise<void> {
  await dbQuery(
    `UPDATE upload_reservations
     SET status = 'released'
     WHERE id = $1 AND status = 'reserved'`,
    [reservationId]
  );
}
