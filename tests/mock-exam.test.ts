import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadCanine3DCatalog } from "../src/domain/anatomy/canine3dLoader";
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
const catalog3d = loadCanine3DCatalog(process.cwd());

describe("Mock Examination & Practice Question Engine (2D + 3D)", () => {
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

  it("generates a large validated 2D + 3D question pool strictly excluding disputed structures", () => {
    const disputedIds = new Set(
      dataset.structures.filter((s) => s.hasDisputedClaims).map((s) => s.id)
    );
    assert.ok(disputedIds.size > 0);

    const allQuestions = buildAllVerifiedExamQuestions(dataset, 4242, catalog3d);
    assert.ok(
      allQuestions.length >= 1700,
      `Expected >= 1700 verified 2D+3D questions, got ${allQuestions.length}`
    );

    const categoriesSeen = new Set<string>();
    const difficultiesSeen = new Set<string>();
    const correctIndexCounts = [0, 0, 0, 0];
    let count3D = 0;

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

      if (q.model3dRef) {
        count3D += 1;
        assert.ok(
          catalog3d.models.some((m) => m.id === q.model3dRef!.regionId),
          `3D question ${q.id} must reference a real verified GLB region`
        );
      }
    }

    assert.ok(count3D >= 250, `Expected >= 250 verified 3D questions, got ${count3D}`);
    assert.ok(categoriesSeen.has("structure_identification"));
    assert.ok(categoriesSeen.has("terminology"));
    assert.ok(categoriesSeen.has("location"));
    assert.ok(categoriesSeen.has("function"));
    assert.ok(categoriesSeen.has("classification"));
    assert.ok(categoriesSeen.has("related_structures"));
    assert.ok(categoriesSeen.has("diagram_identification"));
    assert.ok(categoriesSeen.has("model_3d_identification"));
    assert.ok(categoriesSeen.has("muscle_mechanics"));

    assert.ok(difficultiesSeen.has("easy"));
    assert.ok(difficultiesSeen.has("medium"));
    assert.ok(difficultiesSeen.has("hard"));

    for (const count of correctIndexCounts) {
      assert.ok(
        count > allQuestions.length * 0.15,
        `Correct option distribution looks skewed: ${JSON.stringify(correctIndexCounts)}`
      );
    }
  });

  it("supports system, region, difficulty, and 2D/3D visualMode filters for unique 100-question exams", () => {
    const mixed100 = generateMockExamQuestions(
      dataset,
      {
        system: "mixed",
        region: "all",
        questionCount: 100,
        difficulty: "mixed",
        visualMode: "both",
        timerMinutes: 60,
      },
      999,
      catalog3d
    );
    assert.equal(mixed100.questions.length, 100);
    assert.ok(
      mixed100.questions.some((q) => q.category === "model_3d_identification"),
      "Mixed exam must include 3D model questions"
    );
    assert.ok(
      mixed100.questions.some((q) => q.category === "diagram_identification"),
      "Mixed exam must include 2D diagram questions"
    );
    const setCheck = validateExamQuestionSet(mixed100.questions);
    assert.equal(
      setCheck.valid,
      true,
      `100-question exam failed validation: ${setCheck.errors.join("; ")}`
    );

    const only2D = generateMockExamQuestions(
      dataset,
      {
        system: "mixed",
        region: "all",
        questionCount: 20,
        difficulty: "mixed",
        visualMode: "2d",
        timerMinutes: null,
      },
      101,
      catalog3d
    );
    assert.equal(
      only2D.questions.some((q) => q.category === "model_3d_identification"),
      false,
      "2D-only exam must exclude 3D questions"
    );

    const only3D = generateMockExamQuestions(
      dataset,
      {
        system: "mixed",
        region: "all",
        questionCount: 20,
        difficulty: "mixed",
        visualMode: "3d",
        timerMinutes: null,
      },
      202,
      catalog3d
    );
    assert.equal(
      only3D.questions.some((q) => q.category === "diagram_identification"),
      false,
      "3D-only exam must exclude 2D diagram questions"
    );
    assert.ok(
      only3D.questions.some((q) => q.category === "model_3d_identification"),
      "3D-only exam must include 3D visual questions"
    );

    const forelimbBones = generateMockExamQuestions(
      dataset,
      {
        system: "bone",
        region: "forelimb",
        questionCount: 10,
        difficulty: "mixed",
        visualMode: "both",
        timerMinutes: null,
      },
      123,
      catalog3d
    );
    assert.equal(forelimbBones.questions.length, 10);
    for (const q of forelimbBones.questions) {
      assert.equal(q.system, "bone");
      assert.equal(q.regionCategory, "forelimb");
    }

    const hardMuscles = filterExamQuestions(
      buildAllVerifiedExamQuestions(dataset, 55, catalog3d),
      { system: "muscle", region: "all", difficulty: "hard", visualMode: "both" }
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
        visualMode: "both",
        timerMinutes: 15,
      },
      777,
      catalog3d
    );
    assert.equal(questions.length, 10);

    const start = 1_700_000_000_000;
    let session = createExamSession(
      {
        system: "mixed",
        region: "all",
        questionCount: 10,
        difficulty: "mixed",
        visualMode: "both",
        timerMinutes: 15,
      },
      questions,
      start
    );
    assert.equal(countUnanswered(session), 10);

    for (let i = 0; i < 6; i++) {
      session = selectExamAnswer(
        session,
        questions[i].id,
        questions[i].correctOptionId
      );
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

  it("generates 2D, 3D, and mixed multi-format Identification Practice sessions excluding disputed structures", () => {
    const disputedIds = new Set(
      dataset.structures.filter((s) => s.hasDisputedClaims).map((s) => s.id)
    );

    const poolBoth = countIdentificationPool(
      dataset,
      {
        system: "mixed",
        region: "all",
        difficulty: "mixed",
        visualMode: "both",
        diagramId: null,
      },
      catalog3d
    );
    assert.ok(poolBoth >= 250, `Expected >= 250 2D+3D structures, got ${poolBoth}`);

    const mixedSession = generateIdentificationSession(
      dataset,
      {
        system: "mixed",
        region: "all",
        questionCount: 15,
        difficulty: "mixed",
        visualMode: "both",
        format: "mixed",
        diagramId: null,
      },
      321,
      catalog3d
    );
    assert.equal(mixedSession.questions.length, 15);
    assert.ok(mixedSession.questions.some((q) => q.modality === "2d"));
    assert.ok(mixedSession.questions.some((q) => q.modality === "3d"));

    const only3DSession = generateIdentificationSession(
      dataset,
      {
        system: "bone",
        region: "all",
        questionCount: 10,
        difficulty: "mixed",
        visualMode: "3d",
        format: "mixed",
        diagramId: null,
      },
      654,
      catalog3d
    );
    assert.equal(only3DSession.questions.length, 10);
    for (const q of only3DSession.questions) {
      assert.equal(q.modality, "3d");
      assert.ok(q.model3dRef);
      assert.equal(disputedIds.has(q.structure.id), false);
      if (q.kind !== "locate_on_diagram") {
        assert.equal(q.options?.length, 4);
        assert.ok(q.options?.some((o) => o.id === q.correctOptionId));
      }
    }
  });
});
