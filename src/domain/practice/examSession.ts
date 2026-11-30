import {
  EXAM_CATEGORY_LABELS,
  SYSTEM_LABELS,
  type BreakdownBucket,
  type ExamConfig,
  type ExamEvaluationResult,
  type ExamQuestion,
  type ExamReviewItem,
  type ExamSessionState,
} from "./types";
import { getRegionLabel } from "@/domain/anatomy/regions";

export function createExamSession(
  config: ExamConfig,
  questions: ExamQuestion[],
  startedAtMs: number = Date.now()
): ExamSessionState {
  return {
    sessionId: `exam-${startedAtMs}-${Math.random().toString(36).slice(2, 7)}`,
    config,
    questions,
    currentIndex: 0,
    answers: {},
    flaggedIds: [],
    startedAtMs,
    submittedAtMs: null,
  };
}

export function selectExamAnswer(
  state: ExamSessionState,
  questionId: string,
  optionId: string
): ExamSessionState {
  if (state.submittedAtMs !== null) return state;
  return {
    ...state,
    answers: {
      ...state.answers,
      [questionId]: optionId,
    },
  };
}

export function toggleFlagQuestion(
  state: ExamSessionState,
  questionId: string
): ExamSessionState {
  if (state.submittedAtMs !== null) return state;
  const exists = state.flaggedIds.includes(questionId);
  return {
    ...state,
    flaggedIds: exists
      ? state.flaggedIds.filter((id) => id !== questionId)
      : [...state.flaggedIds, questionId],
  };
}

export function countUnanswered(state: ExamSessionState): number {
  let unanswered = 0;
  for (const q of state.questions) {
    if (!state.answers[q.id]) {
      unanswered += 1;
    }
  }
  return unanswered;
}

function finalizeBuckets(
  map: Map<string, { label: string; correct: number; total: number }>
): BreakdownBucket[] {
  return Array.from(map.entries())
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      correct: bucket.correct,
      total: bucket.total,
      percentage:
        bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

export function evaluateExamSession(
  questions: ExamQuestion[],
  answers: Record<string, string>,
  flaggedIds: string[],
  startedAtMs: number,
  submittedAtMs: number = Date.now()
): ExamEvaluationResult {
  const flaggedSet = new Set(flaggedIds);
  const bySystemMap = new Map<string, { label: string; correct: number; total: number }>();
  const byRegionMap = new Map<string, { label: string; correct: number; total: number }>();
  const byCategoryMap = new Map<string, { label: string; correct: number; total: number }>();

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  const missedSet = new Set<string>();
  const reviewItems: ExamReviewItem[] = [];

  questions.forEach((question, index) => {
    const selectedOptionId = answers[question.id] ?? null;
    const selectedOption = selectedOptionId
      ? question.options.find((o) => o.id === selectedOptionId) ?? null
      : null;
    const correctOption =
      question.options.find((o) => o.id === question.correctOptionId) ?? null;

    const isUnanswered = !selectedOption;
    const isCorrect =
      !isUnanswered && selectedOption.id === question.correctOptionId;

    if (isUnanswered) {
      unansweredCount += 1;
      missedSet.add(question.structureId);
    } else if (isCorrect) {
      correctCount += 1;
    } else {
      incorrectCount += 1;
      missedSet.add(question.structureId);
    }

    const sysBucket = bySystemMap.get(question.system) ?? {
      label: SYSTEM_LABELS[question.system],
      correct: 0,
      total: 0,
    };
    sysBucket.total += 1;
    if (isCorrect) sysBucket.correct += 1;
    bySystemMap.set(question.system, sysBucket);

    const regBucket = byRegionMap.get(question.regionCategory) ?? {
      label: getRegionLabel(question.regionCategory),
      correct: 0,
      total: 0,
    };
    regBucket.total += 1;
    if (isCorrect) regBucket.correct += 1;
    byRegionMap.set(question.regionCategory, regBucket);

    const catBucket = byCategoryMap.get(question.category) ?? {
      label: EXAM_CATEGORY_LABELS[question.category],
      correct: 0,
      total: 0,
    };
    catBucket.total += 1;
    if (isCorrect) catBucket.correct += 1;
    byCategoryMap.set(question.category, catBucket);

    reviewItems.push({
      index,
      question,
      selectedOptionId: selectedOption?.id ?? null,
      selectedText: selectedOption?.text ?? null,
      correctOptionId: question.correctOptionId,
      correctText: correctOption?.text ?? "",
      isCorrect,
      isUnanswered,
      wasFlagged: flaggedSet.has(question.id),
    });
  });

  const totalQuestions = questions.length;
  const percentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const elapsedSeconds = Math.max(
    1,
    Math.round((submittedAtMs - startedAtMs) / 1000)
  );

  return {
    totalQuestions,
    correctCount,
    incorrectCount,
    unansweredCount,
    percentage,
    elapsedSeconds,
    bySystem: finalizeBuckets(bySystemMap),
    byRegion: finalizeBuckets(byRegionMap),
    byCategory: finalizeBuckets(byCategoryMap),
    reviewItems,
    missedStructureIds: Array.from(missedSet),
  };
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}
