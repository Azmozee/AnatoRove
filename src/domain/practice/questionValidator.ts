import type { ExamQuestion, QuestionValidationResult } from "./types";

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * Validates a single generated or curated mock-exam question against strict
 * academic quality rules:
 * - Exactly 4 non-empty, unique answer options
 * - Exactly 1 option matches correctOptionId
 * - Non-empty prompt and verified explanation
 * - Valid metadata fields
 */
export function validateExamQuestion(question: ExamQuestion): QuestionValidationResult {
  const errors: string[] = [];

  if (!question.id || !question.id.trim()) {
    errors.push("Missing question id.");
  }
  if (!question.structureId || !question.structureId.trim()) {
    errors.push("Missing structureId reference.");
  }
  if (!question.prompt || question.prompt.trim().length < 10) {
    errors.push("Question prompt is missing or too short.");
  }
  if (!question.explanation || question.explanation.trim().length < 10) {
    errors.push("Question explanation is missing or too short.");
  }

  if (!Array.isArray(question.options) || question.options.length !== 4) {
    errors.push(
      `Expected exactly 4 options, received ${Array.isArray(question.options) ? question.options.length : 0}.`
    );
  } else {
    const seenTexts = new Set<string>();
    const seenIds = new Set<string>();
    let correctMatches = 0;

    for (const opt of question.options) {
      if (!opt.id || !opt.id.trim()) {
        errors.push("Option is missing an id.");
      } else if (seenIds.has(opt.id)) {
        errors.push(`Duplicate option id '${opt.id}'.`);
      } else {
        seenIds.add(opt.id);
      }

      const norm = normalizeText(opt.text ?? "");
      if (!norm) {
        errors.push(`Option '${opt.id}' has empty text.`);
      } else if (seenTexts.has(norm)) {
        errors.push(`Duplicate option text '${opt.text}'.`);
      } else {
        seenTexts.add(norm);
      }

      if (opt.id === question.correctOptionId) {
        correctMatches += 1;
      }
    }

    if (correctMatches !== 1) {
      errors.push(
        `Expected exactly 1 correct option match, found ${correctMatches}.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates a full exam question set for uniqueness and individual validity.
 */
export function validateExamQuestionSet(
  questions: ExamQuestion[]
): QuestionValidationResult {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const seenPrompts = new Set<string>();

  for (const q of questions) {
    const single = validateExamQuestion(q);
    if (!single.valid) {
      errors.push(...single.errors.map((e) => `[${q.id}] ${e}`));
    }
    if (seenIds.has(q.id)) {
      errors.push(`Duplicate question id '${q.id}' in session.`);
    } else {
      seenIds.add(q.id);
    }

    const normPrompt = normalizeText(q.prompt);
    const promptKey =
      q.category === "diagram_identification" && q.diagramRef
        ? `${normPrompt}::2d::${q.diagramRef.diagramId}::${q.structureId}`
        : q.category === "model_3d_identification" && q.model3dRef
          ? `${normPrompt}::3d::${q.model3dRef.regionId}::${q.structureId}`
          : normPrompt;
    if (seenPrompts.has(promptKey)) {
      errors.push(`Duplicate question prompt '${q.prompt}' in session.`);
    } else {
      seenPrompts.add(promptKey);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
