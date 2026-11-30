import { randomUUID } from "node:crypto";
import type {
  FigureAnnotationItem,
  HideBoxRect,
  PdfExamMode,
  PdfIdentificationQuestionItem,
} from "@/domain/study/types";
import { dbQuery, parseJsonColumn, toBool, toNum } from "@/server/db/pool";
import {
  getUserAdaptiveRecordsForDocs,
  planAdaptiveSelection,
  recordAdaptiveAttempt,
} from "@/server/study/adaptiveLearning";
import {
  ensureQuestionBank,
  expandQuestionBankBatch,
  listSavedQuestionsForDocuments,
} from "@/server/study/questionBank";
import {
  computeQuestionFingerprint,
  normalizeTextForFingerprint,
  shuffleArray,
} from "@/server/study/questionValidator";

export async function createVerifiedFigureAnnotation(input: {
  userId: string;
  documentId: string;
  figureId: string;
  labelText: string;
  acceptedSynonyms?: string[];
  normX: number;
  normY: number;
  normWidth?: number;
  normHeight?: number;
  hideBox?: HideBoxRect | null;
  sourceExcerpt?: string;
  explanation?: string;
}): Promise<FigureAnnotationItem> {
  // Verify figure ownership
  const figRes = await dbQuery<{
    id: string;
    document_id: string;
    page_number: number | string;
    caption: string;
    nearby_text: string;
  }>(
    `SELECT id, document_id, page_number, caption, nearby_text
     FROM source_figures
     WHERE id = $1 AND document_id = $2 AND user_id = $3`,
    [input.figureId, input.documentId, input.userId]
  );

  if (figRes.rows.length === 0) {
    throw new Error("Source figure not found for this document.");
  }

  const fig = figRes.rows[0];
  const pageNumber = toNum(fig.page_number, 1);
  const labelText = input.labelText.trim().slice(0, 140);
  if (labelText.length < 2) {
    throw new Error("Structure label must be at least 2 characters.");
  }

  const normX = Math.max(0.01, Math.min(0.99, input.normX));
  const normY = Math.max(0.01, Math.min(0.99, input.normY));
  const normWidth = Math.max(0.02, Math.min(0.5, input.normWidth ?? 0.08));
  const normHeight = Math.max(0.02, Math.min(0.5, input.normHeight ?? 0.08));
  const acceptedSynonyms = Array.from(
    new Set(
      (input.acceptedSynonyms ?? [])
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 12);

  const sourceExcerpt =
    input.sourceExcerpt?.trim().slice(0, 360) ||
    fig.caption ||
    fig.nearby_text.slice(0, 260) ||
    `Annotated figure on page ${pageNumber}`;
  const explanation =
    input.explanation?.trim().slice(0, 420) ||
    `Verified structure "${labelText}" annotated on page ${pageNumber} (${fig.caption || "source figure"}).`;

  const annotationId = randomUUID();
  const nowIso = new Date().toISOString();

  await dbQuery(
    `INSERT INTO figure_annotations (
       id, figure_id, document_id, user_id, label_text, accepted_synonyms,
       norm_x, norm_y, norm_width, norm_height, hide_box_json,
       source_excerpt, explanation, verified, verified_by, created_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, true, 'manual', $14, $14)`,
    [
      annotationId,
      input.figureId,
      input.documentId,
      input.userId,
      labelText,
      JSON.stringify(acceptedSynonyms),
      normX,
      normY,
      normWidth,
      normHeight,
      input.hideBox ? JSON.stringify(input.hideBox) : null,
      sourceExcerpt,
      explanation,
      nowIso,
    ]
  );

  // Mark the figure verified and suitable for identification
  await dbQuery(
    `UPDATE source_figures
     SET verification_status = 'verified', suitable_for_identification = true
     WHERE id = $1 AND user_id = $2`,
    [input.figureId, input.userId]
  );

  // Sync a reusable visual diagram_identification question into the persistent question bank
  const bank = await ensureQuestionBank(input.userId, input.documentId);
  const prompt = `Identify the highlighted structure on this figure (page ${pageNumber}).`;
  const { fingerprint, normalizedStem } = computeQuestionFingerprint(
    `${prompt} [${annotationId}]`,
    labelText
  );

  await dbQuery(
    `INSERT INTO study_questions (
       id, bank_id, user_id, document_id, question_type, is_identification, is_visual,
       prompt, options_json, correct_answer, accepted_answers_json, explanation,
       difficulty, topic, section_title, source_pages, source_excerpt,
       figure_id, annotation_id, fingerprint, normalized_stem, validation_status, created_at
     )
     VALUES ($1, $2, $3, $4, 'diagram_identification', true, true, $5, '[]', $6, $7, $8, 'medium', 'Visual Figure Identification', $9, $10, $11, $12, $13, $14, $15, 'valid', $16)
     ON CONFLICT (user_id, document_id, fingerprint) DO NOTHING`,
    [
      randomUUID(),
      bank.id,
      input.userId,
      input.documentId,
      prompt,
      labelText,
      JSON.stringify([labelText, ...acceptedSynonyms]),
      explanation,
      fig.caption.slice(0, 120),
      JSON.stringify([pageNumber]),
      sourceExcerpt,
      input.figureId,
      annotationId,
      fingerprint,
      normalizedStem,
      nowIso,
    ]
  );

  // Refresh bank count
  const cntRes = await dbQuery<{ cnt: number | string }>(
    "SELECT COUNT(*) AS cnt FROM study_questions WHERE bank_id = $1 AND validation_status = 'valid'",
    [bank.id]
  );
  await dbQuery(
    "UPDATE question_banks SET total_questions = $2, active_questions = $2, updated_at = $3 WHERE id = $1",
    [bank.id, toNum(cntRes.rows[0]?.cnt, 0), nowIso]
  );

  return {
    id: annotationId,
    figureId: input.figureId,
    documentId: input.documentId,
    labelText,
    acceptedSynonyms,
    normX,
    normY,
    normWidth,
    normHeight,
    hideBox: input.hideBox ?? null,
    sourceExcerpt,
    explanation,
    verified: true,
    verifiedBy: "manual",
  };
}

export async function deleteFigureAnnotation(
  userId: string,
  figureId: string,
  annotationId: string
): Promise<boolean> {
  await dbQuery(
    "DELETE FROM study_questions WHERE annotation_id = $1 AND user_id = $2",
    [annotationId, userId]
  );
  const res = await dbQuery(
    "DELETE FROM figure_annotations WHERE id = $1 AND figure_id = $2 AND user_id = $3",
    [annotationId, figureId, userId]
  );
  return res.rowCount > 0;
}

export async function buildPdfIdentificationSession(input: {
  userId: string;
  documentIds: string[];
  examMode: PdfExamMode;
  questionCount: number;
  difficulty: "mixed" | "easy" | "medium" | "hard";
  modality?: "mixed" | "visual" | "text";
  topics?: string[];
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
}): Promise<{
  questions: PdfIdentificationQuestionItem[];
  visualCount: number;
  textCount: number;
  aiNotice: string | null;
}> {
  const uniqueDocIds = Array.from(new Set(input.documentIds)).slice(0, 3);
  if (uniqueDocIds.length === 0) {
    throw new Error("Select at least one processed PDF document.");
  }

  const loadPool = async () => {
    const all = await listSavedQuestionsForDocuments({
      userId: input.userId,
      documentIds: uniqueDocIds,
      isIdentification: true,
      difficulty: input.difficulty,
      topics: input.topics,
      pageRangeStart: input.pageRangeStart,
      pageRangeEnd: input.pageRangeEnd,
    });
    if (input.modality === "visual") return all.filter((q) => q.isVisual);
    if (input.modality === "text") return all.filter((q) => !q.isVisual);
    return all;
  };

  let pool = await loadPool();
  const recordsMap = await getUserAdaptiveRecordsForDocs(
    input.userId,
    uniqueDocIds
  );

  let plan = planAdaptiveSelection({
    pool,
    recordsByQuestionId: recordsMap,
    examMode: input.examMode,
    requestedCount: input.questionCount,
  });

  let aiNotice: string | null = null;

  // If text-based identification is allowed and pool is insufficient, expand text terminology bank
  if (
    plan.recommendedFreshGeneration > 0 &&
    input.modality !== "visual" &&
    input.examMode !== "review_mistakes"
  ) {
    const expansion = await expandQuestionBankBatch({
      userId: input.userId,
      documentIds: uniqueDocIds,
      targetBatchSize: Math.max(plan.recommendedFreshGeneration, 6),
      isIdentification: true,
      difficulty: input.difficulty,
      focusTopics: input.topics,
      pageRangeStart: input.pageRangeStart,
      pageRangeEnd: input.pageRangeEnd,
      allowedFormats: ["terminology_identification", "definition_identification"],
    });
    aiNotice = expansion.aiNotice;

    if (expansion.newlyAddedCount > 0) {
      pool = await loadPool();
      plan = planAdaptiveSelection({
        pool,
        recordsByQuestionId: recordsMap,
        examMode: input.examMode,
        requestedCount: input.questionCount,
      });
    }
  }

  if (plan.selected.length === 0) {
    if (input.modality === "visual") {
      throw new Error(
        "No verified figure annotations exist yet for the selected PDF(s). Open a document's Figures workspace to verify hotspots first, or switch to Mixed / Text-based terminology identification."
      );
    }
    throw new Error(
      aiNotice ??
        "No identification questions are available yet for the selected PDFs."
    );
  }

  // Load verified figures & annotations for any visual questions
  const visualFigureIds = Array.from(
    new Set(
      plan.selected
        .map((q) => q.figureId)
        .filter((id): id is string => Boolean(id))
    )
  );

  const figuresById = new Map<
    string,
    {
      id: string;
      pageNumber: number;
      widthPx: number;
      heightPx: number;
      caption: string;
      verificationStatus: string;
    }
  >();
  const annotationsByFigure = new Map<
    string,
    Array<{
      id: string;
      labelText: string;
      normX: number;
      normY: number;
      normWidth: number;
      normHeight: number;
      hideBox: HideBoxRect | null;
      verified: boolean;
    }>
  >();

  if (visualFigureIds.length > 0) {
    const fPlaceholders = visualFigureIds.map((_, i) => `$${i + 2}`).join(", ");
    const [figRes, annRes] = await Promise.all([
      dbQuery<{
        id: string;
        page_number: number | string;
        width_px: number | string;
        height_px: number | string;
        caption: string;
        verification_status: string;
      }>(
        `SELECT id, page_number, width_px, height_px, caption, verification_status
         FROM source_figures
         WHERE user_id = $1 AND id IN (${fPlaceholders})`,
        [input.userId, ...visualFigureIds]
      ),
      dbQuery<{
        id: string;
        figure_id: string;
        label_text: string;
        norm_x: number | string;
        norm_y: number | string;
        norm_width: number | string;
        norm_height: number | string;
        hide_box_json: unknown;
        verified: boolean | number;
      }>(
        `SELECT id, figure_id, label_text, norm_x, norm_y, norm_width, norm_height, hide_box_json, verified
         FROM figure_annotations
         WHERE user_id = $1 AND figure_id IN (${fPlaceholders}) AND verified = true`,
        [input.userId, ...visualFigureIds]
      ),
    ]);

    for (const f of figRes.rows) {
      figuresById.set(f.id, {
        id: f.id,
        pageNumber: toNum(f.page_number, 1),
        widthPx: toNum(f.width_px, 0),
        heightPx: toNum(f.height_px, 0),
        caption: f.caption,
        verificationStatus: f.verification_status,
      });
    }
    for (const a of annRes.rows) {
      const list = annotationsByFigure.get(a.figure_id) ?? [];
      list.push({
        id: a.id,
        labelText: a.label_text,
        normX: toNum(a.norm_x, 0.5),
        normY: toNum(a.norm_y, 0.5),
        normWidth: toNum(a.norm_width, 0.08),
        normHeight: toNum(a.norm_height, 0.08),
        hideBox: parseJsonColumn<HideBoxRect | null>(a.hide_box_json, null),
        verified: toBool(a.verified),
      });
      annotationsByFigure.set(a.figure_id, list);
    }
  }

  // Collect all verified labels across figures to provide plausible visual MCQ distractors when >= 4 exist
  const allVerifiedLabels = Array.from(
    new Set(
      Array.from(annotationsByFigure.values())
        .flat()
        .map((a) => a.labelText)
    )
  );

  const items: PdfIdentificationQuestionItem[] = [];
  let visualCount = 0;
  let textCount = 0;

  for (const q of plan.selected) {
    if (q.isVisual && q.figureId) {
      const fig = figuresById.get(q.figureId);
      const figAnns = annotationsByFigure.get(q.figureId) ?? [];
      const targetAnn = figAnns.find((a) => a.id === q.annotationId);
      // Strictly exclude any figure/annotation that is not verified
      if (!fig || fig.verificationStatus !== "verified" || !targetAnn) {
        continue;
      }

      const distractors = shuffleArray(
        allVerifiedLabels.filter(
          (lbl) =>
            normalizeTextForFingerprint(lbl) !==
            normalizeTextForFingerprint(q.correctAnswer)
        )
      ).slice(0, 3);

      const optionTexts =
        distractors.length >= 3
          ? shuffleArray([q.correctAnswer, ...distractors])
          : [];

      visualCount += 1;
      items.push({
        id: q.id,
        documentId: q.documentId,
        documentTitle: q.documentTitle,
        questionType: q.questionType,
        isVisual: true,
        prompt: q.prompt,
        options: optionTexts.map((text, idx) => ({ id: `opt-${idx}`, text })),
        difficulty: q.difficulty,
        topic: q.topic,
        sourcePages: q.sourcePages,
        sourceExcerpt: q.sourceExcerpt,
        figure: {
          id: fig.id,
          imageUrl: `/api/study/figures/${fig.id}/image`,
          widthPx: fig.widthPx,
          heightPx: fig.heightPx,
          caption: fig.caption,
          pageNumber: fig.pageNumber,
          annotation: {
            id: targetAnn.id,
            normX: targetAnn.normX,
            normY: targetAnn.normY,
            normWidth: targetAnn.normWidth,
            normHeight: targetAnn.normHeight,
            hideBox: targetAnn.hideBox,
          },
          allHotspots: figAnns.map((a) => ({
            id: a.id,
            normX: a.normX,
            normY: a.normY,
            normWidth: a.normWidth,
            normHeight: a.normHeight,
            hideBox: a.hideBox,
          })),
        },
      });
    } else {
      textCount += 1;
      const optionTexts =
        q.options.length > 0 ? shuffleArray(q.options) : [];
      items.push({
        id: q.id,
        documentId: q.documentId,
        documentTitle: q.documentTitle,
        questionType: q.questionType,
        isVisual: false,
        prompt: q.prompt,
        options: optionTexts.map((text, idx) => ({ id: `opt-${idx}`, text })),
        difficulty: q.difficulty,
        topic: q.topic,
        sourcePages: q.sourcePages,
        sourceExcerpt: q.sourceExcerpt,
      });
    }
  }

  return { questions: items, visualCount, textCount, aiNotice };
}

/**
 * Deterministic immediate grading for PDF identification answers (choice, typed text, or hotspot click).
 * Never calls Gemini. Updates adaptive_learning_records immediately.
 */
export async function gradePdfIdentificationAnswer(input: {
  userId: string;
  questionId: string;
  submittedText?: string | null;
  selectedHotspotAnnotationId?: string | null;
  responseTimeMs?: number | null;
}): Promise<{
  isCorrect: boolean;
  correctAnswer: string;
  acceptedAnswers: string[];
  explanation: string;
  sourcePages: number[];
  sourceExcerpt: string;
  documentId: string;
  documentTitle: string;
}> {
  const res = await dbQuery<{
    id: string;
    document_id: string;
    doc_title: string;
    correct_answer: string;
    accepted_answers_json: unknown;
    explanation: string;
    difficulty: string;
    topic: string;
    source_pages: unknown;
    source_excerpt: string;
    annotation_id: string | null;
  }>(
    `SELECT q.id, q.document_id, d.title AS doc_title, q.correct_answer,
            q.accepted_answers_json, q.explanation, q.difficulty, q.topic,
            q.source_pages, q.source_excerpt, q.annotation_id
     FROM study_questions q
     JOIN study_documents d ON d.id = q.document_id
     WHERE q.id = $1 AND q.user_id = $2`,
    [input.questionId, input.userId]
  );

  if (res.rows.length === 0) {
    throw new Error("Identification question not found.");
  }

  const row = res.rows[0];
  const acceptedAnswers = Array.from(
    new Set([
      row.correct_answer,
      ...parseJsonColumn<string[]>(row.accepted_answers_json, []),
    ])
  );

  let isCorrect = false;
  if (input.selectedHotspotAnnotationId && row.annotation_id) {
    isCorrect = input.selectedHotspotAnnotationId === row.annotation_id;
  } else if (input.submittedText) {
    const submittedNorm = normalizeTextForFingerprint(input.submittedText);
    isCorrect =
      submittedNorm.length > 0 &&
      acceptedAnswers.some(
        (ans) => normalizeTextForFingerprint(ans) === submittedNorm
      );
  }

  await recordAdaptiveAttempt({
    userId: input.userId,
    questionId: row.id,
    documentId: row.document_id,
    topic: row.topic,
    difficulty: row.difficulty,
    isCorrect,
    responseTimeMs: input.responseTimeMs ?? null,
  });

  return {
    isCorrect,
    correctAnswer: row.correct_answer,
    acceptedAnswers,
    explanation: row.explanation,
    sourcePages: parseJsonColumn<number[]>(row.source_pages, [1]),
    sourceExcerpt: row.source_excerpt,
    documentId: row.document_id,
    documentTitle: row.doc_title,
  };
}
