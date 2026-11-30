import { randomUUID } from "node:crypto";
import type {
  DocumentTocEntry,
  FigureAnnotationItem,
  HideBoxRect,
  SourceFigureItem,
  StudyDocumentItem,
  StudyDocumentStatus,
  StudySetItem,
} from "@/domain/study/types";
import { getServerStudyConfig } from "@/server/config/env";
import {
  dbQuery,
  parseJsonColumn,
  toBool,
  toNum,
} from "@/server/db/pool";
import { deletePrivateObjects } from "@/server/storage/privateStorage";

interface DbDocumentRow {
  id: string;
  study_set_id: string | null;
  title: string;
  original_filename: string;
  subject: string;
  file_size_bytes: number | string;
  derived_bytes: number | string;
  page_count: number | string;
  status: StudyDocumentStatus;
  processing_stage: string;
  processing_progress: number | string;
  error_message: string | null;
  has_text_layer: boolean | number;
  ocr_pages_count: number | string;
  toc_json: unknown;
  topics_json: unknown;
  question_bank_count?: number | string;
  figure_count?: number | string;
  verified_figure_count?: number | string;
  created_at: string | Date;
  updated_at: string | Date;
}

function isoStr(val: string | Date): string {
  return val instanceof Date ? val.toISOString() : String(val);
}

function mapDocRow(row: DbDocumentRow): StudyDocumentItem {
  return {
    id: row.id,
    studySetId: row.study_set_id ?? null,
    title: row.title,
    originalFilename: row.original_filename,
    subject: row.subject,
    fileSizeBytes: toNum(row.file_size_bytes, 0),
    derivedBytes: toNum(row.derived_bytes, 0),
    pageCount: toNum(row.page_count, 0),
    status: row.status,
    processingStage: row.processing_stage,
    processingProgress: toNum(row.processing_progress, 0),
    errorMessage: row.error_message ?? null,
    hasTextLayer: toBool(row.has_text_layer),
    ocrPagesCount: toNum(row.ocr_pages_count, 0),
    toc: parseJsonColumn<DocumentTocEntry[]>(row.toc_json, []),
    topics: parseJsonColumn<string[]>(row.topics_json, []),
    questionBankCount: toNum(row.question_bank_count, 0),
    figureCount: toNum(row.figure_count, 0),
    verifiedFigureCount: toNum(row.verified_figure_count, 0),
    createdAt: isoStr(row.created_at),
    updatedAt: isoStr(row.updated_at),
  };
}

export async function listUserDocuments(
  userId: string,
  filters?: {
    search?: string;
    subject?: string;
    studySetId?: string;
    status?: StudyDocumentStatus;
    limit?: number;
    offset?: number;
  }
): Promise<StudyDocumentItem[]> {
  const conditions: string[] = ["d.user_id = $1"];
  const params: unknown[] = [userId];
  let idx = 2;

  if (filters?.search?.trim()) {
    const pattern = `%${filters.search.trim()}%`;
    conditions.push(`(d.title ILIKE $${idx} OR d.original_filename ILIKE $${idx} OR d.subject ILIKE $${idx})`);
    params.push(pattern);
    idx += 1;
  }

  if (filters?.subject && filters.subject !== "all") {
    conditions.push(`d.subject = $${idx}`);
    params.push(filters.subject);
    idx += 1;
  }

  if (filters?.studySetId && filters.studySetId !== "all") {
    if (filters.studySetId === "unassigned") {
      conditions.push("d.study_set_id IS NULL");
    } else {
      conditions.push(`d.study_set_id = $${idx}`);
      params.push(filters.studySetId);
      idx += 1;
    }
  }

  if (filters?.status) {
    conditions.push(`d.status = $${idx}`);
    params.push(filters.status);
    idx += 1;
  }

  const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 200);
  const offset = Math.max(filters?.offset ?? 0, 0);
  params.push(limit, offset);

  const res = await dbQuery<DbDocumentRow>(
    `SELECT d.id, d.study_set_id, d.title, d.original_filename, d.subject,
            d.file_size_bytes, d.derived_bytes, d.page_count, d.status,
            d.processing_stage, d.processing_progress, d.error_message,
            d.has_text_layer, d.ocr_pages_count, d.toc_json, d.topics_json,
            d.created_at, d.updated_at,
            (SELECT COUNT(*) FROM study_questions q WHERE q.document_id = d.id AND q.validation_status = 'valid') AS question_bank_count,
            (SELECT COUNT(*) FROM source_figures f WHERE f.document_id = d.id) AS figure_count,
            (SELECT COUNT(*) FROM figure_annotations a WHERE a.document_id = d.id AND a.verified = true) AS verified_figure_count
     FROM study_documents d
     WHERE ${conditions.join(" AND ")}
     ORDER BY d.created_at DESC
     LIMIT $${idx} OFFSET $${idx + 1}`,
    params
  );

  return res.rows.map(mapDocRow);
}

export async function getUserDocumentById(
  userId: string,
  documentId: string
): Promise<(StudyDocumentItem & { storageKey: string; sha256Hash: string }) | null> {
  const res = await dbQuery<DbDocumentRow & { storage_key: string; sha256_hash: string }>(
    `SELECT d.id, d.study_set_id, d.title, d.original_filename, d.subject,
            d.file_size_bytes, d.derived_bytes, d.page_count, d.status,
            d.processing_stage, d.processing_progress, d.error_message,
            d.has_text_layer, d.ocr_pages_count, d.toc_json, d.topics_json,
            d.storage_key, d.sha256_hash, d.created_at, d.updated_at,
            (SELECT COUNT(*) FROM study_questions q WHERE q.document_id = d.id AND q.validation_status = 'valid') AS question_bank_count,
            (SELECT COUNT(*) FROM source_figures f WHERE f.document_id = d.id) AS figure_count,
            (SELECT COUNT(*) FROM figure_annotations a WHERE a.document_id = d.id AND a.verified = true) AS verified_figure_count
     FROM study_documents d
     WHERE d.id = $1 AND d.user_id = $2`,
    [documentId, userId]
  );

  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    ...mapDocRow(row),
    storageKey: row.storage_key,
    sha256Hash: row.sha256_hash,
  };
}

export async function findDuplicateUserDocument(
  userId: string,
  sha256Hash: string
): Promise<StudyDocumentItem | null> {
  const res = await dbQuery<DbDocumentRow>(
    `SELECT id, study_set_id, title, original_filename, subject,
            file_size_bytes, derived_bytes, page_count, status,
            processing_stage, processing_progress, error_message,
            has_text_layer, ocr_pages_count, toc_json, topics_json,
            created_at, updated_at
     FROM study_documents
     WHERE user_id = $1 AND sha256_hash = $2 AND status <> 'failed'
     LIMIT 1`,
    [userId, sha256Hash]
  );
  return res.rows[0] ? mapDocRow(res.rows[0]) : null;
}

export async function updateUserDocument(
  userId: string,
  documentId: string,
  patch: {
    title?: string;
    subject?: string;
    studySetId?: string | null;
  }
): Promise<StudyDocumentItem | null> {
  const existing = await getUserDocumentById(userId, documentId);
  if (!existing) return null;

  const cfg = getServerStudyConfig();
  let nextStudySetId = existing.studySetId;

  if (patch.studySetId !== undefined) {
    if (patch.studySetId === null || patch.studySetId === "") {
      nextStudySetId = null;
    } else {
      // Verify ownership of target study set and max 3 PDFs per study set
      const setCheck = await dbQuery<{ id: string }>(
        "SELECT id FROM study_sets WHERE id = $1 AND user_id = $2",
        [patch.studySetId, userId]
      );
      if (setCheck.rows.length === 0) {
        throw new Error("Target study set was not found.");
      }

      const countRes = await dbQuery<{ cnt: number | string }>(
        `SELECT COUNT(*) AS cnt FROM study_documents
         WHERE user_id = $1 AND study_set_id = $2 AND id <> $3`,
        [userId, patch.studySetId, documentId]
      );
      if (toNum(countRes.rows[0]?.cnt, 0) >= cfg.maxStudySetPdfs) {
        throw new Error(
          `A study set can contain at most ${cfg.maxStudySetPdfs} PDF documents.`
        );
      }
      nextStudySetId = patch.studySetId;
    }
  }

  const nextTitle = patch.title?.trim().slice(0, 140) || existing.title;
  const nextSubject = patch.subject?.trim().slice(0, 80) || existing.subject;

  await dbQuery(
    `UPDATE study_documents
     SET title = $3, subject = $4, study_set_id = $5, updated_at = $6
     WHERE id = $1 AND user_id = $2`,
    [
      documentId,
      userId,
      nextTitle,
      nextSubject,
      nextStudySetId,
      new Date().toISOString(),
    ]
  );

  return getUserDocumentById(userId, documentId);
}

/**
 * Deletes a user's document, cleans up all private storage objects (original PDF + figures),
 * cascades pages, chunks, figures, annotations, question bank, and summaries referencing ONLY
 * this document. Does NOT restore daily upload allowance.
 */
export async function deleteUserDocument(
  userId: string,
  documentId: string
): Promise<boolean> {
  const existing = await getUserDocumentById(userId, documentId);
  if (!existing) return false;

  const figRes = await dbQuery<{ storage_key: string }>(
    "SELECT storage_key FROM source_figures WHERE document_id = $1 AND user_id = $2",
    [documentId, userId]
  );
  const storageKeysToDelete = [
    existing.storageKey,
    ...figRes.rows.map((r) => r.storage_key),
  ];

  // Clean up any saved summaries that exclusively referenced this document
  const summaries = await dbQuery<{ id: string; document_ids: unknown }>(
    "SELECT id, document_ids FROM generated_summaries WHERE user_id = $1",
    [userId]
  );
  for (const s of summaries.rows) {
    const docIds = parseJsonColumn<string[]>(s.document_ids, []);
    if (docIds.includes(documentId)) {
      await dbQuery("DELETE FROM generated_summaries WHERE id = $1 AND user_id = $2", [
        s.id,
        userId,
      ]);
    }
  }

  await dbQuery(
    "DELETE FROM study_documents WHERE id = $1 AND user_id = $2",
    [documentId, userId]
  );

  // Remove private blobs after DB delete succeeds to prevent orphaned storage files
  await deletePrivateObjects(storageKeysToDelete);
  return true;
}

export async function listDocumentFigures(
  userId: string,
  documentId: string
): Promise<SourceFigureItem[]> {
  const figRes = await dbQuery<{
    id: string;
    document_id: string;
    page_number: number | string;
    figure_index: number | string;
    label: string;
    caption: string;
    nearby_text: string;
    mime_type: string;
    width_px: number | string;
    height_px: number | string;
    extraction_kind: "embedded_image" | "page_region";
    suitable_for_identification: boolean | number;
    verification_status: "unverified" | "verified" | "excluded";
  }>(
    `SELECT id, document_id, page_number, figure_index, label, caption, nearby_text,
            mime_type, width_px, height_px, extraction_kind,
            suitable_for_identification, verification_status
     FROM source_figures
     WHERE document_id = $1 AND user_id = $2
     ORDER BY page_number ASC, figure_index ASC`,
    [documentId, userId]
  );

  const annRes = await dbQuery<{
    id: string;
    figure_id: string;
    document_id: string;
    label_text: string;
    accepted_synonyms: unknown;
    norm_x: number | string;
    norm_y: number | string;
    norm_width: number | string;
    norm_height: number | string;
    hide_box_json: unknown;
    source_excerpt: string;
    explanation: string;
    verified: boolean | number;
    verified_by: "manual" | "verified_caption";
  }>(
    `SELECT id, figure_id, document_id, label_text, accepted_synonyms,
            norm_x, norm_y, norm_width, norm_height, hide_box_json,
            source_excerpt, explanation, verified, verified_by
     FROM figure_annotations
     WHERE document_id = $1 AND user_id = $2
     ORDER BY created_at ASC`,
    [documentId, userId]
  );

  const annsByFigure = new Map<string, FigureAnnotationItem[]>();
  for (const row of annRes.rows) {
    const list = annsByFigure.get(row.figure_id) ?? [];
    list.push({
      id: row.id,
      figureId: row.figure_id,
      documentId: row.document_id,
      labelText: row.label_text,
      acceptedSynonyms: parseJsonColumn<string[]>(row.accepted_synonyms, []),
      normX: toNum(row.norm_x, 0.5),
      normY: toNum(row.norm_y, 0.5),
      normWidth: toNum(row.norm_width, 0.08),
      normHeight: toNum(row.norm_height, 0.08),
      hideBox: parseJsonColumn<HideBoxRect | null>(row.hide_box_json, null),
      sourceExcerpt: row.source_excerpt,
      explanation: row.explanation,
      verified: toBool(row.verified),
      verifiedBy: row.verified_by,
    });
    annsByFigure.set(row.figure_id, list);
  }

  return figRes.rows.map((row) => ({
    id: row.id,
    documentId: row.document_id,
    pageNumber: toNum(row.page_number, 1),
    figureIndex: toNum(row.figure_index, 0),
    label: row.label,
    caption: row.caption,
    nearbyText: row.nearby_text,
    mimeType: row.mime_type,
    widthPx: toNum(row.width_px, 0),
    heightPx: toNum(row.height_px, 0),
    extractionKind: row.extraction_kind,
    suitableForIdentification: toBool(row.suitable_for_identification),
    verificationStatus: row.verification_status,
    imageUrl: `/api/study/figures/${row.id}/image`,
    annotations: annsByFigure.get(row.id) ?? [],
  }));
}

export async function listUserStudySets(userId: string): Promise<StudySetItem[]> {
  const res = await dbQuery<{
    id: string;
    title: string;
    subject: string;
    description: string;
    document_count: number | string;
    created_at: string | Date;
    updated_at: string | Date;
  }>(
    `SELECT s.id, s.title, s.subject, s.description, s.created_at, s.updated_at,
            (SELECT COUNT(*) FROM study_documents d WHERE d.study_set_id = s.id AND d.user_id = s.user_id) AS document_count
     FROM study_sets s
     WHERE s.user_id = $1
     ORDER BY s.updated_at DESC`,
    [userId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    subject: r.subject,
    description: r.description,
    documentCount: toNum(r.document_count, 0),
    createdAt: isoStr(r.created_at),
    updatedAt: isoStr(r.updated_at),
  }));
}

export async function createUserStudySet(
  userId: string,
  input: { title: string; subject?: string; description?: string }
): Promise<StudySetItem> {
  const id = randomUUID();
  const nowIso = new Date().toISOString();
  const title = input.title.trim().slice(0, 120);
  const subject = input.subject?.trim().slice(0, 80) || "General Veterinary";
  const description = input.description?.trim().slice(0, 400) || "";

  await dbQuery(
    `INSERT INTO study_sets (id, user_id, title, subject, description, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $6)`,
    [id, userId, title, subject, description, nowIso]
  );

  return {
    id,
    title,
    subject,
    description,
    documentCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function deleteUserStudySet(
  userId: string,
  studySetId: string
): Promise<boolean> {
  const res = await dbQuery(
    "DELETE FROM study_sets WHERE id = $1 AND user_id = $2",
    [studySetId, userId]
  );
  return res.rowCount > 0;
}
