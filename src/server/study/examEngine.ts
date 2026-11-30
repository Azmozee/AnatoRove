import { randomUUID } from "node:crypto";
import type {
  BreakdownBucket,
  ExamConfig,
  ExamEvaluationResult,
  ExamQuestion,
  ExamReviewItem,
} from "@/domain/practice/types";
import type {
  PdfExamMetadata,
  PdfExamMode,
  StudyQuestionType,
} from "@/domain/study/types";
import { dbQuery, parseJsonColumn } from "@/server/db/pool";
import {
  getUserAdaptiveRecordsForDocs,
  planAdaptiveSelection,
  recordAdaptiveAttempt,
} from "@/server/study/adaptiveLearning";
import {
  expandQuestionBankBatch,
  listSavedQuestionsForDocuments,
  type StoredStudyQuestionRow,
} from "@/server/study/questionBank";
import { shuffleArray } from "@/server/study/questionValidator";

const QUESTION_TYPE_LABELS: Record<StudyQuestionType, string> = {
  multiple_choice: "Multiple choice",
  true_false: "True or false",
  short_answer: "Short answer",
  fill_in_blank: "Fill in the blank",
  definition_identification: "Definition identification",
  terminology_identification: "Terminology identification",
  diagram_identification: "Diagram identification",
  conceptual: "Conceptual understanding",
  application: "Clinical / applied",
};

/**
 * Converts a stored validated PDF study question into the shared ExamQuestion shape
 * used by MockExamSessionView and MockExamResultsView, with randomized option positions.
 */
export function mapStudyQuestionToExamQuestion(
  q: StoredStudyQuestionRow,
  figureMeta?: { imageUrl: string; caption: string } | null
): ExamQuestion {
  const orderedOptions =
    q.questionType === "true_false"
      ? ["True", "False"]
      : shuffleArray(q.options);

  const optionItems = orderedOptions.map((text, idx) => ({
    id: `opt-${idx}`,
    text,
  }));

  const correctOpt =
    optionItems.find(
      (o) => o.text.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase()
    ) ?? optionItems[0];

  const pageLabel =
    q.sourcePages.length === 1
      ? `p. ${q.sourcePages[0]}`
      : `pp. ${q.sourcePages.join(", ")}`;

  return {
    id: q.id,
    category: "structure_identification",
    categoryLabel: QUESTION_TYPE_LABELS[q.questionType] ?? "Multiple choice",
    difficulty: q.difficulty,
    system: "bone",
    regionCategory: "head",
    structureId: q.documentId,
    structureName: q.topic,
    prompt: q.prompt,
    options: optionItems,
    correctOptionId: correctOpt?.id ?? "opt-0",
    explanation: q.explanation,
    sourceLabel: `${q.documentTitle} (${pageLabel})`,
    pdfSource: {
      documentId: q.documentId,
      documentTitle: q.documentTitle,
      pageNumbers: q.sourcePages,
      excerpt: q.sourceExcerpt,
      topic: q.topic,
      questionType: q.questionType,
      figureId: q.figureId,
      figureImageUrl: figureMeta?.imageUrl ?? null,
      figureCaption: figureMeta?.caption ?? null,
    },
  };
}

export async function createPdfMockExamSession(input: {
  userId: string;
  documentIds: string[];
  examMode: PdfExamMode;
  questionCount: number;
  difficulty: "mixed" | "easy" | "medium" | "hard";
  topics?: string[];
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
  allowedFormats?: StudyQuestionType[];
  timerMinutes?: number | null;
}): Promise<{
  sessionId: string;
  questions: ExamQuestion[];
  config: ExamConfig;
  metadata: PdfExamMetadata;
}> {
  const uniqueDocIds = Array.from(new Set(input.documentIds)).slice(0, 3);
  if (uniqueDocIds.length === 0) {
    throw new Error("Select at least one processed PDF document.");
  }

  // Verify ownership and ready status of selected documents
  const placeholders = uniqueDocIds.map((_, i) => `$${i + 2}`).join(", ");
  const docsRes = await dbQuery<{ id: string; title: string }>(
    `SELECT id, title FROM study_documents
     WHERE user_id = $1 AND status = 'ready' AND id IN (${placeholders})`,
    [input.userId, ...uniqueDocIds]
  );
  if (docsRes.rows.length === 0) {
    throw new Error("No ready PDF documents were found for your account.");
  }

  const ownedDocIds = docsRes.rows.map((d) => d.id);
  const documentTitles: Record<string, string> = {};
  for (const d of docsRes.rows) documentTitles[d.id] = d.title;

  // Baseline reliable objective formats for mock exam
  const formats: StudyQuestionType[] =
    input.allowedFormats && input.allowedFormats.length > 0
      ? input.allowedFormats
      : ["multiple_choice", "true_false", "conceptual", "application"];

  const loadPool = () =>
    listSavedQuestionsForDocuments({
      userId: input.userId,
      documentIds: ownedDocIds,
      isIdentification: false,
      difficulty: input.difficulty,
      topics: input.topics,
      pageRangeStart: input.pageRangeStart,
      pageRangeEnd: input.pageRangeEnd,
      allowedTypes: formats,
    });

  let pool = await loadPool();
  const recordsMap = await getUserAdaptiveRecordsForDocs(input.userId, ownedDocIds);

  let plan = planAdaptiveSelection({
    pool,
    recordsByQuestionId: recordsMap,
    examMode: input.examMode,
    requestedCount: input.questionCount,
  });

  let newlyGeneratedCount = 0;
  let aiNotice: string | null = null;
  let bankExhausted = false;

  // Expand question bank gradually ONLY when recommended by adaptive planner and mode permits it
  if (
    plan.recommendedFreshGeneration > 0 &&
    input.examMode !== "review_mistakes"
  ) {
    const focusTopics =
      input.topics && input.topics.length > 0
        ? input.topics
        : input.examMode === "weak_areas"
          ? plan.weakTopics.slice(0, 4)
          : undefined;

    const expansion = await expandQuestionBankBatch({
      userId: input.userId,
      documentIds: ownedDocIds,
      targetBatchSize: Math.max(plan.recommendedFreshGeneration, 6),
      isIdentification: false,
      difficulty: input.difficulty,
      focusTopics,
      pageRangeStart: input.pageRangeStart,
      pageRangeEnd: input.pageRangeEnd,
      allowedFormats: formats.filter(
        (f) => f === "multiple_choice" || f === "true_false" || f === "conceptual" || f === "application"
      ),
    });

    newlyGeneratedCount = expansion.newlyAddedCount;
    aiNotice = expansion.aiNotice;
    bankExhausted = expansion.bankExhausted;

    if (newlyGeneratedCount > 0) {
      pool = await loadPool();
      plan = planAdaptiveSelection({
        pool,
        recordsByQuestionId: recordsMap,
        examMode: input.examMode,
        requestedCount: input.questionCount,
      });
    }
  }

  // If review_mistakes had 0 mistakes, give a clear actionable message
  if (plan.selected.length === 0) {
    if (input.examMode === "review_mistakes") {
      throw new Error(
        "You have no previously incorrect questions for these PDFs yet. Try Mixed examination or New questions first."
      );
    }
    throw new Error(
      aiNotice ??
        "No validated questions are available yet for the selected PDFs and filters."
    );
  }

  // Load any referenced figure metadata
  const figureIds = Array.from(
    new Set(plan.selected.map((q) => q.figureId).filter((id): id is string => Boolean(id)))
  );
  const figMap = new Map<string, { imageUrl: string; caption: string }>();
  if (figureIds.length > 0) {
    const fPlaceholders = figureIds.map((_, i) => `$${i + 2}`).join(", ");
    const figRes = await dbQuery<{ id: string; caption: string }>(
      `SELECT id, caption FROM source_figures WHERE user_id = $1 AND id IN (${fPlaceholders})`,
      [input.userId, ...figureIds]
    );
    for (const f of figRes.rows) {
      figMap.set(f.id, {
        imageUrl: `/api/study/figures/${f.id}/image`,
        caption: f.caption,
      });
    }
  }

  const examQuestions = plan.selected.map((q) =>
    mapStudyQuestionToExamQuestion(q, q.figureId ? figMap.get(q.figureId) : null)
  );

  const sessionId = randomUUID();
  const examConfig: ExamConfig = {
    system: "mixed",
    region: "all",
    questionCount: examQuestions.length,
    difficulty: input.difficulty,
    visualMode: "2d",
    timerMinutes: input.timerMinutes ?? null,
  };

  const nowIso = new Date().toISOString();
  await dbQuery(
    `INSERT INTO exam_sessions (
       id, user_id, source_type, session_mode, exam_mode, document_ids,
       config_json, question_ids, questions_snapshot_json, answers_json,
       flagged_ids, status, started_at
     )
     VALUES ($1, $2, 'pdf', 'exam', $3, $4, $5, $6, $7, '{}', '[]', 'in_progress', $8)`,
    [
      sessionId,
      input.userId,
      input.examMode,
      JSON.stringify(ownedDocIds),
      JSON.stringify(examConfig),
      JSON.stringify(examQuestions.map((q) => q.id)),
      JSON.stringify(examQuestions),
      nowIso,
    ]
  );

  const savedQuestionsUsed = Math.max(0, examQuestions.length - newlyGeneratedCount);
  const metadata: PdfExamMetadata = {
    sessionId,
    examMode: input.examMode,
    documentIds: ownedDocIds,
    documentTitles,
    savedQuestionsUsed,
    newlyGeneratedCount,
    aiNotice,
    bankExhausted,
  };

  return {
    sessionId,
    questions: examQuestions,
    config: examConfig,
    metadata,
  };
}

function finalizeBuckets(
  map: Map<string, { label: string; correct: number; total: number }>
): BreakdownBucket[] {
  return Array.from(map.entries())
    .map(([key, b]) => ({
      key,
      label: b.label,
      correct: b.correct,
      total: b.total,
      percentage: b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0,
    }))
    .sort((a, b) => a.percentage - b.percentage || b.total - a.total);
}

/**
 * Deterministically grades a PDF mock examination session (zero Gemini calls),
 * records student_answers, updates adaptive_learning_records, and persists results.
 */
export async function submitPdfMockExamSession(input: {
  userId: string;
  sessionId: string;
  answers: Record<string, string>;
  flaggedIds: string[];
  elapsedSeconds?: number;
}): Promise<ExamEvaluationResult> {
  const sessionRes = await dbQuery<{
    id: string;
    status: string;
    started_at: string | Date;
    questions_snapshot_json: unknown;
    results_json: unknown;
  }>(
    `SELECT id, status, started_at, questions_snapshot_json, results_json
     FROM exam_sessions
     WHERE id = $1 AND user_id = $2`,
    [input.sessionId, input.userId]
  );

  if (sessionRes.rows.length === 0) {
    throw new Error("Examination session not found.");
  }

  const row = sessionRes.rows[0];
  if (row.status === "submitted" && row.results_json) {
    return parseJsonColumn<ExamEvaluationResult>(row.results_json, {
      totalQuestions: 0,
      correctCount: 0,
      incorrectCount: 0,
      unansweredCount: 0,
      percentage: 0,
      elapsedSeconds: 1,
      bySystem: [],
      byRegion: [],
      byCategory: [],
      reviewItems: [],
      missedStructureIds: [],
    });
  }

  const questions = parseJsonColumn<ExamQuestion[]>(row.questions_snapshot_json, []);
  const flaggedSet = new Set(input.flaggedIds);
  const now = new Date();
  const startedMs = new Date(row.started_at).getTime();
  const elapsedSeconds = Math.max(
    1,
    input.elapsedSeconds ?? Math.round((now.getTime() - startedMs) / 1000)
  );

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  const byTopicMap = new Map<string, { label: string; correct: number; total: number }>();
  const byDocMap = new Map<string, { label: string; correct: number; total: number }>();
  const byCatMap = new Map<string, { label: string; correct: number; total: number }>();
  const reviewItems: ExamReviewItem[] = [];
  const missedDocIds = new Set<string>();

  for (let index = 0; index < questions.length; index += 1) {
    const q = questions[index];
    const selectedOptionId = input.answers[q.id] ?? null;
    const selectedOption = selectedOptionId
      ? q.options.find((o) => o.id === selectedOptionId) ?? null
      : null;
    const correctOption =
      q.options.find((o) => o.id === q.correctOptionId) ?? null;

    const isUnanswered = !selectedOption;
    const isCorrect = !isUnanswered && selectedOption.id === q.correctOptionId;

    if (isUnanswered) {
      unansweredCount += 1;
      if (q.pdfSource?.documentId) missedDocIds.add(q.pdfSource.documentId);
    } else if (isCorrect) {
      correctCount += 1;
    } else {
      incorrectCount += 1;
      if (q.pdfSource?.documentId) missedDocIds.add(q.pdfSource.documentId);
    }

    const topicLabel = q.pdfSource?.topic || q.structureName || "General";
    const tBucket = byTopicMap.get(topicLabel) ?? { label: topicLabel, correct: 0, total: 0 };
    tBucket.total += 1;
    if (isCorrect) tBucket.correct += 1;
    byTopicMap.set(topicLabel, tBucket);

    const docId = q.pdfSource?.documentId || q.structureId;
    const docLabel = q.pdfSource?.documentTitle || q.sourceLabel;
    const dBucket = byDocMap.get(docId) ?? { label: docLabel, correct: 0, total: 0 };
    dBucket.total += 1;
    if (isCorrect) dBucket.correct += 1;
    byDocMap.set(docId, dBucket);

    const catBucket = byCatMap.get(q.categoryLabel) ?? {
      label: q.categoryLabel,
      correct: 0,
      total: 0,
    };
    catBucket.total += 1;
    if (isCorrect) catBucket.correct += 1;
    byCatMap.set(q.categoryLabel, catBucket);

    reviewItems.push({
      index,
      question: q,
      selectedOptionId: selectedOption?.id ?? null,
      selectedText: selectedOption?.text ?? null,
      correctOptionId: q.correctOptionId,
      correctText: correctOption?.text ?? "",
      isCorrect,
      isUnanswered,
      wasFlagged: flaggedSet.has(q.id),
    });

    // Persist audit answer & update spaced-repetition adaptive record
    if (q.pdfSource?.documentId) {
      await dbQuery(
        `INSERT INTO student_answers (
           id, session_id, user_id, question_id, document_id, selected_answer, is_correct, answered_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          randomUUID(),
          input.sessionId,
          input.userId,
          q.id,
          q.pdfSource.documentId,
          selectedOption?.text ?? null,
          isCorrect,
          now.toISOString(),
        ]
      );

      await recordAdaptiveAttempt({
        userId: input.userId,
        questionId: q.id,
        documentId: q.pdfSource.documentId,
        topic: topicLabel,
        difficulty: q.difficulty,
        isCorrect,
        now,
      });
    }
  }

  const totalQuestions = questions.length;
  const percentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const byTopic = finalizeBuckets(byTopicMap);
  const byDocument = finalizeBuckets(byDocMap);
  const weakTopics = byTopic
    .filter((b) => b.percentage < 70)
    .map((b) => b.label);

  const result: ExamEvaluationResult = {
    totalQuestions,
    correctCount,
    incorrectCount,
    unansweredCount,
    percentage,
    elapsedSeconds,
    bySystem: [],
    byRegion: [],
    byCategory: finalizeBuckets(byCatMap),
    byTopic,
    byDocument,
    weakTopics,
    reviewItems,
    missedStructureIds: Array.from(missedDocIds),
  };

  await dbQuery(
    `UPDATE exam_sessions
     SET answers_json = $2,
         flagged_ids = $3,
         status = 'submitted',
         submitted_at = $4,
         elapsed_seconds = $5,
         score_correct = $6,
         score_total = $7,
         percentage = $8,
         results_json = $9
     WHERE id = $1 AND user_id = $10`,
    [
      input.sessionId,
      JSON.stringify(input.answers),
      JSON.stringify(input.flaggedIds),
      now.toISOString(),
      elapsedSeconds,
      correctCount,
      totalQuestions,
      percentage,
      JSON.stringify(result),
      input.userId,
    ]
  );

  return result;
}

export async function saveInProgressExamState(input: {
  userId: string;
  sessionId: string;
  answers: Record<string, string>;
  flaggedIds: string[];
}): Promise<boolean> {
  const res = await dbQuery(
    `UPDATE exam_sessions
     SET answers_json = $3, flagged_ids = $4
     WHERE id = $1 AND user_id = $2 AND status = 'in_progress'`,
    [
      input.sessionId,
      input.userId,
      JSON.stringify(input.answers),
      JSON.stringify(input.flaggedIds),
    ]
  );
  return res.rowCount > 0;
}
