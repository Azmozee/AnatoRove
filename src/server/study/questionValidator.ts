import { createHash } from "node:crypto";
import type { StudyQuestionType } from "@/domain/study/types";

export interface CandidateStudyQuestion {
  questionType: StudyQuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  acceptedAnswers?: string[];
  explanation: string;
  difficulty: "easy" | "medium" | "hard";
  topic: string;
  sectionTitle?: string;
  sourcePages: number[];
  sourceExcerpt: string;
  isIdentification?: boolean;
  isVisual?: boolean;
  figureId?: string | null;
  annotationId?: string | null;
}

export interface ValidatedStudyQuestion extends CandidateStudyQuestion {
  fingerprint: string;
  normalizedStem: string;
  options: string[];
  acceptedAnswers: string[];
  sourcePages: number[];
}

const STOPWORDS = new Set([
  "the", "a", "an", "of", "in", "on", "to", "for", "with", "is", "are", "was",
  "were", "be", "been", "by", "from", "that", "this", "which", "what", "following",
  "best", "describes", "correctly", "statement", "true", "false", "about", "regarding",
]);

export function normalizeTextForFingerprint(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractSignificantTokens(raw: string): Set<string> {
  const tokens = normalizeTextForFingerprint(raw).split(" ");
  const out = new Set<string>();
  for (const t of tokens) {
    if (t.length >= 3 && !STOPWORDS.has(t)) {
      out.add(t);
    }
  }
  return out;
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function computeQuestionFingerprint(
  prompt: string,
  correctAnswer: string
): { fingerprint: string; normalizedStem: string } {
  const normalizedStem = normalizeTextForFingerprint(prompt);
  const normalizedAnswer = normalizeTextForFingerprint(correctAnswer);
  const fingerprint = createHash("sha256")
    .update(`${normalizedStem}::${normalizedAnswer}`)
    .digest("hex");
  return { fingerprint, normalizedStem };
}

export interface ExistingQuestionSignature {
  fingerprint: string;
  normalizedStem: string;
  correctAnswer: string;
  sourcePages: number[];
}

export function isNearDuplicateQuestion(
  candidate: {
    fingerprint: string;
    normalizedStem: string;
    correctAnswer: string;
    sourcePages: number[];
  },
  existingList: ExistingQuestionSignature[]
): boolean {
  const candAnswerNorm = normalizeTextForFingerprint(candidate.correctAnswer);
  const candTokens = extractSignificantTokens(candidate.normalizedStem);

  for (const ex of existingList) {
    if (ex.fingerprint === candidate.fingerprint) return true;
    if (ex.normalizedStem === candidate.normalizedStem) return true;

    const exTokens = extractSignificantTokens(ex.normalizedStem);
    const stemSim = jaccardSimilarity(candTokens, exTokens);
    const exAnswerNorm = normalizeTextForFingerprint(ex.correctAnswer);

    // High lexical overlap in question stem alone => reworded duplicate
    if (stemSim >= 0.72) return true;

    // Same correct answer + moderate stem overlap + overlapping page => same fact reworded
    if (
      candAnswerNorm.length >= 3 &&
      candAnswerNorm === exAnswerNorm &&
      stemSim >= 0.45
    ) {
      const sharedPage = candidate.sourcePages.some((p) =>
        ex.sourcePages.includes(p)
      );
      if (sharedPage || stemSim >= 0.55) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Validates a candidate AI-generated or authored PDF study question against strict
 * grounding, uniqueness, answer accuracy, distractor quality, and citation rules.
 */
export function validateCandidateStudyQuestion(
  candidate: CandidateStudyQuestion,
  context: {
    maxPageCount: number;
    existingSignatures: ExistingQuestionSignature[];
    allowedFormats?: StudyQuestionType[];
  }
): { valid: true; question: ValidatedStudyQuestion } | { valid: false; reason: string } {
  const prompt = candidate.prompt.trim();
  const correctAnswer = candidate.correctAnswer.trim();
  const explanation = candidate.explanation.trim();
  const topic = candidate.topic.trim() || "General";
  const sourceExcerpt = candidate.sourceExcerpt.trim();

  if (prompt.length < 12 || prompt.length > 600) {
    return { valid: false, reason: "Prompt length out of valid range." };
  }
  if (!correctAnswer || correctAnswer.length > 260) {
    return { valid: false, reason: "Missing or overly long correct answer." };
  }
  if (explanation.length < 12) {
    return { valid: false, reason: "Explanation is missing or too short." };
  }
  if (!["easy", "medium", "hard"].includes(candidate.difficulty)) {
    return { valid: false, reason: "Invalid difficulty classification." };
  }
  if (
    context.allowedFormats &&
    context.allowedFormats.length > 0 &&
    !context.allowedFormats.includes(candidate.questionType)
  ) {
    return { valid: false, reason: "Question format not enabled for this request." };
  }

  // Validate source page citations against actual document page count
  const validPages = Array.from(
    new Set(
      candidate.sourcePages
        .map((p) => Math.round(p))
        .filter((p) => Number.isFinite(p) && p >= 1 && p <= context.maxPageCount)
    )
  ).sort((a, b) => a - b);

  if (validPages.length === 0) {
    return { valid: false, reason: "Missing valid source page reference." };
  }
  if (sourceExcerpt.length < 8) {
    return { valid: false, reason: "Missing traceable supporting source excerpt." };
  }

  // Validate options according to question format
  let cleanOptions: string[] = [];
  if (candidate.questionType === "true_false") {
    const normAns = correctAnswer.toLowerCase();
    if (normAns !== "true" && normAns !== "false") {
      return { valid: false, reason: "True/False answer must be True or False." };
    }
    cleanOptions = ["True", "False"];
  } else if (
    candidate.questionType === "short_answer" ||
    candidate.questionType === "fill_in_blank"
  ) {
    cleanOptions = [];
  } else {
    // Single-answer multiple choice / terminology / definition / conceptual / application / diagram
    const seenOpt = new Set<string>();
    for (const opt of candidate.options) {
      const trimmed = opt.trim();
      if (!trimmed || trimmed.length > 260) continue;
      const key = normalizeTextForFingerprint(trimmed);
      if (!key || seenOpt.has(key)) continue;
      seenOpt.add(key);
      cleanOptions.push(trimmed);
    }

    if (cleanOptions.length !== 4) {
      return { valid: false, reason: "Multiple-choice question must have exactly 4 unique non-empty options." };
    }

    const ansKey = normalizeTextForFingerprint(correctAnswer);
    const matches = cleanOptions.filter(
      (opt) => normalizeTextForFingerprint(opt) === ansKey
    );
    if (matches.length !== 1) {
      return {
        valid: false,
        reason: "Multiple-choice options must contain exactly one match for correctAnswer.",
      };
    }

    // Prevent obvious verbatim answer leakage in simple definition/identification prompts
    if (
      ansKey.length >= 6 &&
      (candidate.questionType === "definition_identification" ||
        candidate.questionType === "terminology_identification") &&
      normalizeTextForFingerprint(prompt).includes(ansKey)
    ) {
      return { valid: false, reason: "Answer leaked verbatim inside identification prompt." };
    }
  }

  const { fingerprint, normalizedStem } = computeQuestionFingerprint(
    prompt,
    correctAnswer
  );

  if (
    isNearDuplicateQuestion(
      {
        fingerprint,
        normalizedStem,
        correctAnswer,
        sourcePages: validPages,
      },
      context.existingSignatures
    )
  ) {
    return { valid: false, reason: "Duplicate or semantically redundant question." };
  }

  const acceptedAnswers = Array.from(
    new Set(
      [correctAnswer, ...(candidate.acceptedAnswers ?? [])]
        .map((a) => a.trim())
        .filter(Boolean)
    )
  );

  return {
    valid: true,
    question: {
      ...candidate,
      prompt,
      options: cleanOptions,
      correctAnswer:
        candidate.questionType === "true_false"
          ? correctAnswer.toLowerCase() === "true"
            ? "True"
            : "False"
          : cleanOptions.find(
              (o) =>
                normalizeTextForFingerprint(o) ===
                normalizeTextForFingerprint(correctAnswer)
            ) ?? correctAnswer,
      acceptedAnswers,
      explanation,
      topic: topic.slice(0, 100),
      sectionTitle: (candidate.sectionTitle ?? "").trim().slice(0, 140),
      sourcePages: validPages,
      sourceExcerpt: sourceExcerpt.slice(0, 420),
      fingerprint,
      normalizedStem,
    },
  };
}

export function shuffleArray<T>(items: T[], seed?: number): T[] {
  const arr = [...items];
  let s = seed ?? Date.now() ^ Math.floor(Math.random() * 1_000_000);
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
