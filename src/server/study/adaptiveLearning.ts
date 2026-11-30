import type { PdfExamMode } from "@/domain/study/types";
import { dbQuery, toBool, toNum } from "@/server/db/pool";
import { shuffleArray } from "@/server/study/questionValidator";

export interface AdaptiveRecordRow {
  questionId: string;
  documentId: string;
  topic: string;
  difficulty: string;
  attemptCount: number;
  correctCount: number;
  incorrectCount: number;
  consecutiveCorrect: number;
  easeFactor: number;
  intervalDays: number;
  lastResult: boolean;
  lastReviewedAt: string;
  nextReviewAt: string;
  avgResponseTimeMs: number | null;
}

export interface AdaptiveQuestionCandidate {
  id: string;
  documentId: string;
  topic: string;
  difficulty: "easy" | "medium" | "hard";
}

/**
 * Pure SM-2 inspired spaced-repetition transition function.
 * Incorrect answers schedule early review (4 hours) and lower ease factor.
 * Consecutive correct answers progressively lengthen intervals (1d -> 3d -> 7d -> interval * ease).
 */
export function computeNextSpacedRepetition(
  prev: {
    attemptCount: number;
    correctCount: number;
    incorrectCount: number;
    consecutiveCorrect: number;
    easeFactor: number;
    intervalDays: number;
    avgResponseTimeMs: number | null;
  } | null,
  isCorrect: boolean,
  responseTimeMs: number | null,
  now: Date = new Date()
): {
  attemptCount: number;
  correctCount: number;
  incorrectCount: number;
  consecutiveCorrect: number;
  easeFactor: number;
  intervalDays: number;
  lastResult: boolean;
  lastReviewedAt: string;
  nextReviewAt: string;
  avgResponseTimeMs: number | null;
} {
  const baseAttempts = prev?.attemptCount ?? 0;
  const baseCorrect = prev?.correctCount ?? 0;
  const baseIncorrect = prev?.incorrectCount ?? 0;
  const baseStreak = prev?.consecutiveCorrect ?? 0;
  const baseEase = prev?.easeFactor ?? 2.5;
  const baseInterval = prev?.intervalDays ?? 0;

  const attemptCount = baseAttempts + 1;
  const correctCount = baseCorrect + (isCorrect ? 1 : 0);
  const incorrectCount = baseIncorrect + (isCorrect ? 0 : 1);

  let consecutiveCorrect = 0;
  let easeFactor = baseEase;
  let intervalDays = 0;

  if (!isCorrect) {
    consecutiveCorrect = 0;
    easeFactor = Math.max(1.3, Number((baseEase - 0.2).toFixed(2)));
    // Schedule missed questions early (4 hours = ~0.167 days)
    intervalDays = 4 / 24;
  } else {
    consecutiveCorrect = baseStreak + 1;
    easeFactor = Math.min(3.0, Number((baseEase + 0.08).toFixed(2)));
    if (consecutiveCorrect === 1) {
      intervalDays = 1;
    } else if (consecutiveCorrect === 2) {
      intervalDays = 3;
    } else if (consecutiveCorrect === 3) {
      intervalDays = 7;
    } else {
      intervalDays = Math.min(60, Math.round(Math.max(7, baseInterval) * easeFactor));
    }
  }

  let avgResponseTimeMs = prev?.avgResponseTimeMs ?? null;
  if (responseTimeMs !== null && Number.isFinite(responseTimeMs) && responseTimeMs > 0) {
    avgResponseTimeMs =
      avgResponseTimeMs === null
        ? Math.round(responseTimeMs)
        : Math.round((avgResponseTimeMs * baseAttempts + responseTimeMs) / attemptCount);
  }

  const nextReviewMs = now.getTime() + intervalDays * 24 * 60 * 60 * 1000;
  return {
    attemptCount,
    correctCount,
    incorrectCount,
    consecutiveCorrect,
    easeFactor,
    intervalDays,
    lastResult: isCorrect,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: new Date(nextReviewMs).toISOString(),
    avgResponseTimeMs,
  };
}

export async function recordAdaptiveAttempt(input: {
  userId: string;
  questionId: string;
  documentId: string;
  topic: string;
  difficulty: string;
  isCorrect: boolean;
  responseTimeMs?: number | null;
  now?: Date;
}): Promise<void> {
  const existing = await dbQuery<{
    attempt_count: number | string;
    correct_count: number | string;
    incorrect_count: number | string;
    consecutive_correct: number | string;
    ease_factor: number | string;
    interval_days: number | string;
    avg_response_time_ms: number | string | null;
  }>(
    `SELECT attempt_count, correct_count, incorrect_count, consecutive_correct,
            ease_factor, interval_days, avg_response_time_ms
     FROM adaptive_learning_records
     WHERE user_id = $1 AND question_id = $2`,
    [input.userId, input.questionId]
  );

  const prev = existing.rows[0]
    ? {
        attemptCount: toNum(existing.rows[0].attempt_count, 0),
        correctCount: toNum(existing.rows[0].correct_count, 0),
        incorrectCount: toNum(existing.rows[0].incorrect_count, 0),
        consecutiveCorrect: toNum(existing.rows[0].consecutive_correct, 0),
        easeFactor: toNum(existing.rows[0].ease_factor, 2.5),
        intervalDays: toNum(existing.rows[0].interval_days, 0),
        avgResponseTimeMs:
          existing.rows[0].avg_response_time_ms !== null
            ? toNum(existing.rows[0].avg_response_time_ms, 0)
            : null,
      }
    : null;

  const next = computeNextSpacedRepetition(
    prev,
    input.isCorrect,
    input.responseTimeMs ?? null,
    input.now ?? new Date()
  );

  await dbQuery(
    `INSERT INTO adaptive_learning_records (
       user_id, question_id, document_id, topic, difficulty,
       attempt_count, correct_count, incorrect_count, consecutive_correct,
       ease_factor, interval_days, last_result, last_reviewed_at, next_review_at,
       avg_response_time_ms
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     ON CONFLICT (user_id, question_id)
     DO UPDATE SET
       topic = $4,
       difficulty = $5,
       attempt_count = $6,
       correct_count = $7,
       incorrect_count = $8,
       consecutive_correct = $9,
       ease_factor = $10,
       interval_days = $11,
       last_result = $12,
       last_reviewed_at = $13,
       next_review_at = $14,
       avg_response_time_ms = $15`,
    [
      input.userId,
      input.questionId,
      input.documentId,
      input.topic,
      input.difficulty,
      next.attemptCount,
      next.correctCount,
      next.incorrectCount,
      next.consecutiveCorrect,
      next.easeFactor,
      next.intervalDays,
      next.lastResult,
      next.lastReviewedAt,
      next.nextReviewAt,
      next.avgResponseTimeMs,
    ]
  );
}

export async function getUserAdaptiveRecordsForDocs(
  userId: string,
  documentIds: string[]
): Promise<Map<string, AdaptiveRecordRow>> {
  if (documentIds.length === 0) return new Map();
  const placeholders = documentIds.map((_, i) => `$${i + 2}`).join(", ");
  const res = await dbQuery<{
    question_id: string;
    document_id: string;
    topic: string;
    difficulty: string;
    attempt_count: number | string;
    correct_count: number | string;
    incorrect_count: number | string;
    consecutive_correct: number | string;
    ease_factor: number | string;
    interval_days: number | string;
    last_result: boolean | number;
    last_reviewed_at: string | Date;
    next_review_at: string | Date;
    avg_response_time_ms: number | string | null;
  }>(
    `SELECT question_id, document_id, topic, difficulty, attempt_count, correct_count,
            incorrect_count, consecutive_correct, ease_factor, interval_days,
            last_result, last_reviewed_at, next_review_at, avg_response_time_ms
     FROM adaptive_learning_records
     WHERE user_id = $1 AND document_id IN (${placeholders})`,
    [userId, ...documentIds]
  );

  const map = new Map<string, AdaptiveRecordRow>();
  for (const r of res.rows) {
    map.set(r.question_id, {
      questionId: r.question_id,
      documentId: r.document_id,
      topic: r.topic,
      difficulty: r.difficulty,
      attemptCount: toNum(r.attempt_count, 0),
      correctCount: toNum(r.correct_count, 0),
      incorrectCount: toNum(r.incorrect_count, 0),
      consecutiveCorrect: toNum(r.consecutive_correct, 0),
      easeFactor: toNum(r.ease_factor, 2.5),
      intervalDays: toNum(r.interval_days, 0),
      lastResult: toBool(r.last_result),
      lastReviewedAt:
        r.last_reviewed_at instanceof Date
          ? r.last_reviewed_at.toISOString()
          : String(r.last_reviewed_at),
      nextReviewAt:
        r.next_review_at instanceof Date
          ? r.next_review_at.toISOString()
          : String(r.next_review_at),
      avgResponseTimeMs:
        r.avg_response_time_ms !== null ? toNum(r.avg_response_time_ms, 0) : null,
    });
  }
  return map;
}

export function computeWeakTopics(
  records: Iterable<AdaptiveRecordRow>
): Array<{ topic: string; accuracy: number; attempts: number }> {
  const byTopic = new Map<string, { correct: number; total: number }>();
  for (const rec of records) {
    const cur = byTopic.get(rec.topic) ?? { correct: 0, total: 0 };
    cur.correct += rec.correctCount;
    cur.total += rec.attemptCount;
    byTopic.set(rec.topic, cur);
  }
  return Array.from(byTopic.entries())
    .map(([topic, stats]) => ({
      topic,
      accuracy: stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0,
      attempts: stats.total,
    }))
    .filter((t) => t.attempts > 0 && t.accuracy < 75)
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts);
}

/**
 * Selects questions adaptively according to the requested exam mode and student's history.
 * Mixed mode defaults to flexible ~40% unseen / ~30% incorrect & weak topics / ~20% due revision / ~10% fresh AI target.
 */
export function planAdaptiveSelection<T extends AdaptiveQuestionCandidate>(input: {
  pool: T[];
  recordsByQuestionId: Map<string, AdaptiveRecordRow>;
  examMode: PdfExamMode;
  requestedCount: number;
  now?: Date;
}): {
  selected: T[];
  recommendedFreshGeneration: number;
  weakTopics: string[];
} {
  const nowMs = (input.now ?? new Date()).getTime();
  const weakTopicStats = computeWeakTopics(input.recordsByQuestionId.values());
  const weakTopicSet = new Set(weakTopicStats.map((w) => w.topic.toLowerCase()));

  const unseen: T[] = [];
  const incorrect: T[] = [];
  const weakTopicPool: T[] = [];
  const dueRevision: T[] = [];
  const mastered: T[] = [];

  for (const q of input.pool) {
    const rec = input.recordsByQuestionId.get(q.id);
    if (!rec || rec.attemptCount === 0) {
      unseen.push(q);
      continue;
    }
    if (!rec.lastResult || rec.incorrectCount > rec.correctCount) {
      incorrect.push(q);
      continue;
    }
    if (weakTopicSet.has(q.topic.toLowerCase())) {
      weakTopicPool.push(q);
      continue;
    }
    const nextMs = new Date(rec.nextReviewAt).getTime();
    if (!Number.isFinite(nextMs) || nextMs <= nowMs || rec.consecutiveCorrect < 3) {
      dueRevision.push(q);
    } else {
      mastered.push(q);
    }
  }

  const pickFrom = (source: T[], count: number, used: Set<string>): T[] => {
    const picked: T[] = [];
    for (const item of shuffleArray(source)) {
      if (picked.length >= count) break;
      if (used.has(item.id)) continue;
      used.add(item.id);
      picked.push(item);
    }
    return picked;
  };

  const used = new Set<string>();
  const selected: T[] = [];
  const target = Math.max(1, input.requestedCount);
  let recommendedFreshGeneration = 0;

  if (input.examMode === "review_mistakes") {
    // Strictly reuse previously incorrect questions with ZERO AI generation
    selected.push(...pickFrom(incorrect, target, used));
    return {
      selected: shuffleArray(selected),
      recommendedFreshGeneration: 0,
      weakTopics: weakTopicStats.map((w) => w.topic),
    };
  }

  if (input.examMode === "weak_areas") {
    selected.push(...pickFrom(incorrect, Math.ceil(target * 0.6), used));
    selected.push(...pickFrom(weakTopicPool, target - selected.length, used));
    if (selected.length < target) {
      // Also pull unseen questions from weak topics before falling back
      const unseenWeak = unseen.filter((q) =>
        weakTopicSet.has(q.topic.toLowerCase())
      );
      selected.push(...pickFrom(unseenWeak, target - selected.length, used));
    }
    if (selected.length < target) {
      selected.push(...pickFrom(unseen, target - selected.length, used));
      selected.push(...pickFrom(dueRevision, target - selected.length, used));
    }
    if (selected.length < target) {
      recommendedFreshGeneration = Math.min(10, target - selected.length);
    }
    return {
      selected: shuffleArray(selected),
      recommendedFreshGeneration,
      weakTopics: weakTopicStats.map((w) => w.topic),
    };
  }

  if (input.examMode === "new_questions") {
    selected.push(...pickFrom(unseen, target, used));
    if (selected.length < target) {
      // Only request fresh generation when unseen pool is insufficient
      recommendedFreshGeneration = Math.min(10, target - selected.length);
    }
    return {
      selected: shuffleArray(selected),
      recommendedFreshGeneration,
      weakTopics: weakTopicStats.map((w) => w.topic),
    };
  }

  if (input.examMode === "custom") {
    selected.push(...pickFrom(unseen, Math.ceil(target * 0.5), used));
    selected.push(...pickFrom(incorrect, Math.ceil(target * 0.25), used));
    selected.push(...pickFrom(dueRevision, target - selected.length, used));
    selected.push(...pickFrom(weakTopicPool, target - selected.length, used));
    selected.push(...pickFrom(unseen, target - selected.length, used));
    selected.push(...pickFrom(mastered, target - selected.length, used));
    if (selected.length < target) {
      recommendedFreshGeneration = Math.min(10, target - selected.length);
    }
    return {
      selected: shuffleArray(selected),
      recommendedFreshGeneration,
      weakTopics: weakTopicStats.map((w) => w.topic),
    };
  }

  // Default: "mixed" mode (~40% unseen, ~30% incorrect/weak, ~20% revision, ~10% optional fresh growth)
  const freshReserve =
    input.pool.length < target ? Math.min(10, target - input.pool.length) : Math.max(0, Math.round(target * 0.1));
  const savedTarget = Math.max(0, target - freshReserve);

  const unseenQuota = Math.round(savedTarget * 0.45);
  const weakQuota = Math.round(savedTarget * 0.33);
  const revisionQuota = Math.max(0, savedTarget - unseenQuota - weakQuota);

  selected.push(...pickFrom(unseen, unseenQuota, used));
  selected.push(...pickFrom(incorrect, Math.ceil(weakQuota * 0.7), used));
  selected.push(...pickFrom(weakTopicPool, weakQuota - Math.min(weakQuota, selected.length), used));
  selected.push(...pickFrom(dueRevision, revisionQuota, used));

  // Top up from remaining saved buckets before requesting extra AI calls
  if (selected.length < savedTarget) {
    selected.push(...pickFrom(unseen, savedTarget - selected.length, used));
    selected.push(...pickFrom(incorrect, savedTarget - selected.length, used));
    selected.push(...pickFrom(dueRevision, savedTarget - selected.length, used));
    selected.push(...pickFrom(mastered, savedTarget - selected.length, used));
  }

  // Only request gradual fresh AI expansion if we have room and unseen saved pool isn't already abundant
  if (selected.length < target && unseen.length < target * 1.5) {
    recommendedFreshGeneration = Math.min(10, target - selected.length);
  } else if (selected.length < target) {
    // Prefer abundant unseen saved questions over unnecessary AI calls!
    selected.push(...pickFrom(unseen, target - selected.length, used));
    selected.push(...pickFrom(mastered, target - selected.length, used));
  }

  return {
    selected: shuffleArray(selected),
    recommendedFreshGeneration,
    weakTopics: weakTopicStats.map((w) => w.topic),
  };
}
