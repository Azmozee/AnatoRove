import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getServerStudyConfig } from "@/server/config/env";
import { dbQuery, toNum } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { enqueueDocumentProcessing } from "@/server/pdf/processPdf";
import { validateUploadedPdf } from "@/server/pdf/validatePdf";
import {
  commitUploadReservation,
  getDailyQuotaStatus,
  releaseUploadReservation,
  reserveUploadQuota,
} from "@/server/quota/uploadQuota";
import { checkRateLimit } from "@/server/security/rateLimit";
import {
  deriveTitleFromFilename,
  isValidUuid,
  sanitizeFilename,
} from "@/server/security/sanitize";
import {
  buildDocumentStorageKey,
  deletePrivateObject,
  putPrivateObject,
} from "@/server/storage/privateStorage";
import {
  findDuplicateUserDocument,
  getUserDocumentById,
  listUserDocuments,
  listUserStudySets,
} from "@/server/study/documentsRepo";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const sp = req.nextUrl.searchParams;
    const search = sp.get("search") ?? undefined;
    const subject = sp.get("subject") ?? undefined;
    const studySetId = sp.get("studySetId") ?? undefined;
    const limit = sp.get("limit") ? Number.parseInt(sp.get("limit")!, 10) : undefined;
    const offset = sp.get("offset") ? Number.parseInt(sp.get("offset")!, 10) : undefined;

    const [documents, studySets, quota] = await Promise.all([
      listUserDocuments(auth.user.id, { search, subject, studySetId, limit, offset }),
      listUserStudySets(auth.user.id),
      getDailyQuotaStatus(auth.user.id),
    ]);

    return privateJson({ documents, studySets, quota });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  let reservationId: string | null = null;
  let storedKey: string | null = null;

  try {
    const rate = await checkRateLimit(`study:upload:${auth.user.id}`, 12, 300);
    if (!rate.allowed) {
      return privateJson(
        { error: "Too many upload requests. Please wait a moment.", code: "RATE_LIMITED" },
        429,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return privateJson(
        { error: "Please attach a PDF file to upload.", code: "MISSING_FILE" },
        400
      );
    }

    const rawSubject = String(formData.get("subject") ?? "General Veterinary").trim().slice(0, 80);
    const subject = rawSubject || "General Veterinary";
    const rawStudySetId = String(formData.get("studySetId") ?? "").trim();
    const studySetId = rawStudySetId && isValidUuid(rawStudySetId) ? rawStudySetId : null;
    const idempotencyKey =
      req.headers.get("x-idempotency-key")?.trim() ||
      String(formData.get("idempotencyKey") ?? "").trim() ||
      undefined;

    const cfg = getServerStudyConfig();

    // Verify study set ownership and max 3 PDFs per set before reserving quota
    if (studySetId) {
      const setRes = await dbQuery<{ id: string }>(
        "SELECT id FROM study_sets WHERE id = $1 AND user_id = $2",
        [studySetId, auth.user.id]
      );
      if (setRes.rows.length === 0) {
        return privateJson(
          { error: "Selected study set does not exist.", code: "STUDY_SET_NOT_FOUND" },
          404
        );
      }
      const countRes = await dbQuery<{ cnt: number | string }>(
        "SELECT COUNT(*) AS cnt FROM study_documents WHERE user_id = $1 AND study_set_id = $2",
        [auth.user.id, studySetId]
      );
      if (toNum(countRes.rows[0]?.cnt, 0) >= cfg.maxStudySetPdfs) {
        return privateJson(
          {
            error: `A study set can hold at most ${cfg.maxStudySetPdfs} PDFs.`,
            code: "STUDY_SET_FULL",
          },
          400
        );
      }
    }

    // 1. Reserve daily upload quota atomically BEFORE full PDF acceptance
    const reservation = await reserveUploadQuota({
      userId: auth.user.id,
      fileSizeBytes: file.size,
      idempotencyKey,
    });
    reservationId = reservation.id;

    // 2. Read buffer & run strict server-side PDF validation
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const safeFilename = sanitizeFilename(file.name);

    const validation = await validateUploadedPdf({
      buffer,
      filename: safeFilename,
      mimeType: file.type,
    });

    if (!validation.valid) {
      await releaseUploadReservation(reservationId);
      reservationId = null;
      return privateJson(
        { error: validation.error, code: validation.code },
        validation.code === "FILE_TOO_LARGE" ? 413 : 400
      );
    }

    // 3. Content-hash duplicate check within user's private library
    const duplicate = await findDuplicateUserDocument(
      auth.user.id,
      validation.sha256Hash
    );
    if (duplicate) {
      await releaseUploadReservation(reservationId);
      reservationId = null;
      const quota = await getDailyQuotaStatus(auth.user.id);
      return privateJson(
        {
          document: duplicate,
          duplicate: true,
          message:
            "This PDF is already in your private library. Opened existing document without using a daily upload credit.",
          quota,
        },
        200
      );
    }

    // 4. Store original PDF in private object storage
    const documentId = randomUUID();
    const storageKey = buildDocumentStorageKey(auth.user.id, documentId);
    await putPrivateObject(storageKey, buffer, "application/pdf");
    storedKey = storageKey;

    const customTitle = String(formData.get("title") ?? "").trim().slice(0, 140);
    const title = customTitle || deriveTitleFromFilename(safeFilename);
    const nowIso = new Date().toISOString();

    await dbQuery(
      `INSERT INTO study_documents (
         id, user_id, study_set_id, title, original_filename, subject, mime_type,
         file_size_bytes, derived_bytes, page_count, sha256_hash, storage_key,
         status, processing_stage, processing_progress, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'application/pdf', $7, 0, $8, $9, $10, 'processing', 'Queued for extraction', 5, $11, $11)`,
      [
        documentId,
        auth.user.id,
        studySetId,
        title,
        safeFilename,
        subject,
        buffer.byteLength,
        validation.pageCount,
        validation.sha256Hash,
        storageKey,
        nowIso,
      ]
    );

    // 5. Permanently commit daily quota reservation
    await commitUploadReservation(reservationId, documentId);
    reservationId = null;

    // 6. Trigger background asynchronous extraction worker
    enqueueDocumentProcessing(documentId, auth.user.id);

    const [created, quota] = await Promise.all([
      getUserDocumentById(auth.user.id, documentId),
      getDailyQuotaStatus(auth.user.id),
    ]);

    return privateJson(
      {
        document: created,
        duplicate: false,
        quota,
      },
      201
    );
  } catch (err) {
    if (reservationId) {
      await releaseUploadReservation(reservationId).catch(() => {});
    }
    if (storedKey) {
      await deletePrivateObject(storedKey).catch(() => {});
    }
    return handleApiError(err);
  }
}
