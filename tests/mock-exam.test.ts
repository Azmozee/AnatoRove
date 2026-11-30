import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadAtlasDataset } from "../src/domain/anatomy/loader";
import {
  countUnanswered,
  createExamSession,
  evaluateExamSession,
  formatDuration,
  selectExamAnswer,
  toggleFlagQuestion,
} from "../src/domain/practice/examSession";
import {
  countIdentificationPool,
  generateIdentificationSession,
} from "../src/domain/practice/identificationGenerator";
import {
  buildAllVerifiedExamQuestions,
  filterExamQuestions,
  generateMockExamQuestions,
  getDynamicRegionOptions,
  getDynamicSystemOptions,
} from "../src/domain/practice/questionGenerator";
import {
  validateExamQuestion,
  validateExamQuestionSet,
} from "../src/domain/practice/questionValidator";

const dataset = loadAtlasDataset(process.cwd());

describe("Mock Examination & Practice Question Engine", () => {
  it("derives dynamic anatomical systems and regions directly from verified dataset records", () => {
    const systems = getDynamicSystemOptions(dataset);
    assert.ok(systems.some((s) => s.id === "mixed" && s.count > 200));
    assert.ok(systems.some((s) => s.id === "bone" && s.count > 50));
    assert.ok(systems.some((s) => s.id === "muscle" && s.count > 150));
    assert.ok(systems.some((s) => s.id === "joint" && s.count >= 10));

    const allRegions = getDynamicRegionOptions(dataset, "mixed");
    assert.equal(allRegions[0]?.id, "all");
    assert.ok(allRegions.some((r) => r.id === "head" && r.count > 0));
    assert.ok(allRegions.some((r) => r.id === "forelimb" && r.count > 0));
    assert.ok(allRegions.some((r) => r.id === "hindlimb" && r.count > 0));
  });

  it("generates a large validated question pool strictly excluding disputed structures", () => {
    const disputedIds = new Set(
      dataset.structures.filter((s) => s.hasDisputedClaims).map((s) => s.id)
    );
    assert.ok(disputedIds.size > 0);

    const allQuestions = buildAllVerifiedExamQuestions(dataset, 4242);
    assert.ok(
      allQuestions.length >= 400,
      `Expected a rich verified question pool, got ${allQuestions.length}`
    );

    const categoriesSeen = new Set<string>();
    const difficultiesSeen = new Set<string>();
    const correctIndexCounts = [0, 0, 0, 0];

    for (const q of allQuestions) {
      const check = validateExamQuestion(q);
      assert.equal(
        check.valid,
        true,
        `Question ${q.id} failed validation: ${check.errors.join("; ")}`
      );
      assert.equal(
        disputedIds.has(q.structureId),
        false,
        `Disputed structure ${q.structureId} must never appear in exam questions`
      );
      categoriesSeen.add(q.category);
      difficultiesSeen.add(q.difficulty);

      const correctIdx = q.options.findIndex((o) => o.id === q.correctOptionId);
      assert.ok(correctIdx >= 0 && correctIdx <= 3);
      correctIndexCounts[correctIdx] += 1;

      if (q.diagramRef) {
        const diag = dataset.diagrams.find(
          (d) => d.diagramId === q.diagramRef!.diagramId
        );
        assert.ok(diag);
        assert.ok(
          Boolean(diag.quizCleanImageUrl) || diag.naturallyTextFree,
          `Diagram question ${q.id} must only use label-safe plates`
        );
      }
    }

    assert.ok(categoriesSeen.has("structure_identification"));
    assert.ok(categoriesSeen.has("terminology"));
    assert.ok(categoriesSeen.has("location"));
    assert.ok(categoriesSeen.has("function"));
    assert.ok(categoriesSeen.has("classification"));
    assert.ok(categoriesSeen.has("related_structures"));
    assert.ok(categoriesSeen.has("diagram_identification"));
    assert.ok(categoriesSeen.has("muscle_mechanics"));

    assert.ok(difficultiesSeen.has("easy"));
    assert.ok(difficultiesSeen.has("medium"));
    assert.ok(difficultiesSeen.has("hard"));

    // Verify correct options are distributed across A/B/C/D (never clustered in slot 0)
    for (const count of correctIndexCounts) {
      assert.ok(
        count > allQuestions.length * 0.15,
        `Correct option distribution looks skewed: ${JSON.stringify(correctIndexCounts)}`
      );
    }
  });

  it("supports system, region, and difficulty filters and produces unique 100-question exams", () => {
    const mixed100 = generateMockExamQuestions(
      dataset,
      {
        system: "mixed",
        region: "all",
        questionCount: 100,
        difficulty: "mixed",
        timerMinutes: 60,
      },
      999
    );
    assert.equal(mixed100.questions.length, 100);
    const setCheck = validateExamQuestionSet(mixed100.questions);
    assert.equal(
      setCheck.valid,
      true,
      `100-question exam failed validation: ${setCheck.errors.join("; ")}`
    );

    const forelimbBones = generateMockExamQuestions(
      dataset,
      {
        system: "bone",
        region: "forelimb",
        questionCount: 10,
        difficulty: "mixed",
        timerMinutes: null,
      },
      123
    );
    assert.equal(forelimbBones.questions.length, 10);
    for (const q of forelimbBones.questions) {
      assert.equal(q.system, "bone");
      assert.equal(q.regionCategory, "forelimb");
    }

    const hardMuscles = filterExamQuestions(
      buildAllVerifiedExamQuestions(dataset, 55),
      { system: "muscle", region: "all", difficulty: "hard" }
    );
    assert.ok(hardMuscles.length >= 50);
    for (const q of hardMuscles) {
      assert.equal(q.system, "muscle");
      assert.equal(q.difficulty, "hard");
    }
  });

  it("tracks answers, flags, unanswered counts, and evaluates examination scores accurately", () => {
    const { questions } = generateMockExamQuestions(
      dataset,
      {
        system: "mixed",
        region: "all",
        questionCount: 10,
        difficulty: "mixed",
        timerMinutes: 15,
      },
      777
    );
    assert.equal(questions.length, 10);

    const start = 1_700_000_000_000;
    let session = createExamSession(
      {
        system: "mixed",
        region: "all",
        questionCount: 10,
        difficulty: "mixed",
        timerMinutes: 15,
      },
      questions,
      start
    );
    assert.equal(countUnanswered(session), 10);

    // Answer 6 correctly, 2 incorrectly, leave 2 unanswered, flag 2
    for (let i = 0; i < 6; i++) {
      session = selectExamAnswer(session, questions[i].id, questions[i].correctOptionId);
    }
    for (let i = 6; i < 8; i++) {
      const wrongOpt = questions[i].options.find(
        (o) => o.id !== questions[i].correctOptionId
      )!;
      session = selectExamAnswer(session, questions[i].id, wrongOpt.id);
    }
    session = toggleFlagQuestion(session, questions[2].id);
    session = toggleFlagQuestion(session, questions[9].id);

    assert.equal(countUnanswered(session), 2);
    assert.equal(session.flaggedIds.length, 2);

    const result = evaluateExamSession(
      session.questions,
      session.answers,
      session.flaggedIds,
      start,
      start + 125_000
    );

    assert.equal(result.totalQuestions, 10);
    assert.equal(result.correctCount, 6);
    assert.equal(result.incorrectCount, 2);
    assert.equal(result.unansweredCount, 2);
    assert.equal(result.percentage, 60);
    assert.equal(result.elapsedSeconds, 125);
    assert.equal(formatDuration(result.elapsedSeconds), "02:05");
    assert.equal(result.reviewItems.length, 10);
    assert.equal(result.reviewItems[2].wasFlagged, true);
    assert.equal(result.reviewItems[9].isUnanswered, true);
    assert.ok(result.bySystem.length >= 1);
    assert.ok(result.byRegion.length >= 1);
  });

  it("generates multi-format Identification Practice sessions while excluding disputed structures", () => {
    const disputedIds = new Set(
      dataset.structures.filter((s) => s.hasDisputedClaims).map((s) => s.id)
    );

    const poolCount = countIdentificationPool(dataset, {
      system: "mixed",
      region: "all",
      difficulty: "mixed",
      diagramId: null,
    });
    assert.ok(poolCount >= 100, `Expected >= 100 mapped eligible structures, got ${poolCount}`);

    const session = generateIdentificationSession(
      dataset,
      {
        system: "mixed",
        region: "all",
        questionCount: 15,
        difficulty: "mixed",
        format: "mixed",
        diagramId: null,
      },
      321
    );
    assert.equal(session.questions.length, 15);

    const kinds = new Set(session.questions.map((q) => q.kind));
    assert.ok(kinds.has("locate_on_diagram"));
    assert.ok(kinds.has("identify_highlighted"));
    assert.ok(kinds.has("name_multiple_choice"));

    for (const q of session.questions) {
      assert.equal(disputedIds.has(q.structure.id), false);
      if (q.kind !== "locate_on_diagram") {
        assert.equal(q.options?.length, 4);
        assert.ok(q.options?.some((o) => o.id === q.correctOptionId));
      }
    }
  });
});
