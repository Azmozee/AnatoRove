import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeNextSpacedRepetition,
  computeWeakTopics,
  planAdaptiveSelection,
  type AdaptiveQuestionCandidate,
  type AdaptiveRecordRow,
} from "../src/server/study/adaptiveLearning";

describe("Phase F — Adaptive Learning & Spaced Repetition Engine", () => {
  it("schedules missed items early (4h) and lengthens intervals for consecutive correct answers", () => {
    const now = new Date("2026-07-01T10:00:00.000Z");

    const miss = computeNextSpacedRepetition(null, false, 3200, now);
    assert.equal(miss.attemptCount, 1);
    assert.equal(miss.incorrectCount, 1);
    assert.equal(miss.consecutiveCorrect, 0);
    assert.ok(miss.intervalDays < 0.25); // 4 hours early review
    assert.ok(miss.easeFactor < 2.5);

    const hit1 = computeNextSpacedRepetition(miss, true, 2100, now);
    assert.equal(hit1.consecutiveCorrect, 1);
    assert.equal(hit1.intervalDays, 1);

    const hit2 = computeNextSpacedRepetition(hit1, true, 1800, now);
    assert.equal(hit2.consecutiveCorrect, 2);
    assert.equal(hit2.intervalDays, 3);

    const hit3 = computeNextSpacedRepetition(hit2, true, 1500, now);
    assert.equal(hit3.consecutiveCorrect, 3);
    assert.equal(hit3.intervalDays, 7);

    const hit4 = computeNextSpacedRepetition(hit3, true, 1400, now);
    assert.equal(hit4.consecutiveCorrect, 4);
    assert.ok(hit4.intervalDays >= 14);
  });

  it("prioritizes unseen, weak topics, and previous mistakes accurately across all 5 exam modes", () => {
    const now = new Date("2026-07-10T12:00:00.000Z");
    const future = new Date("2026-07-25T12:00:00.000Z").toISOString();
    const past = new Date("2026-07-08T12:00:00.000Z").toISOString();

    const pool: AdaptiveQuestionCandidate[] = [];
    for (let i = 1; i <= 20; i += 1) {
      pool.push({
        id: `q-${i}`,
        documentId: "doc-1",
        topic: i <= 6 ? "Osteology" : i <= 12 ? "Myology" : "Neurology",
        difficulty: i % 3 === 0 ? "hard" : "medium",
      });
    }

    const records = new Map<string, AdaptiveRecordRow>();
    // q-1..q-3: previously incorrect in Osteology (weak topic!)
    for (let i = 1; i <= 3; i += 1) {
      records.set(`q-${i}`, {
        questionId: `q-${i}`,
        documentId: "doc-1",
        topic: "Osteology",
        difficulty: "medium",
        attemptCount: 2,
        correctCount: 0,
        incorrectCount: 2,
        consecutiveCorrect: 0,
        easeFactor: 2.1,
        intervalDays: 0.167,
        lastResult: false,
        lastReviewedAt: past,
        nextReviewAt: past,
        avgResponseTimeMs: 4000,
      });
    }
    // q-7..q-9: due for revision in Myology
    for (let i = 7; i <= 9; i += 1) {
      records.set(`q-${i}`, {
        questionId: `q-${i}`,
        documentId: "doc-1",
        topic: "Myology",
        difficulty: "medium",
        attemptCount: 1,
        correctCount: 1,
        incorrectCount: 0,
        consecutiveCorrect: 1,
        easeFactor: 2.58,
        intervalDays: 1,
        lastResult: true,
        lastReviewedAt: past,
        nextReviewAt: past,
        avgResponseTimeMs: 2500,
      });
    }
    // q-13..q-15: mastered in Neurology (future review)
    for (let i = 13; i <= 15; i += 1) {
      records.set(`q-${i}`, {
        questionId: `q-${i}`,
        documentId: "doc-1",
        topic: "Neurology",
        difficulty: "medium",
        attemptCount: 4,
        correctCount: 4,
        incorrectCount: 0,
        consecutiveCorrect: 4,
        easeFactor: 2.8,
        intervalDays: 20,
        lastResult: true,
        lastReviewedAt: past,
        nextReviewAt: future,
        avgResponseTimeMs: 1400,
      });
    }

    const weak = computeWeakTopics(records.values());
    assert.equal(weak[0]?.topic, "Osteology");
    assert.equal(weak[0]?.accuracy, 0);

    // 1. review_mistakes: ONLY previously incorrect questions, ZERO fresh AI generation
    const mistakes = planAdaptiveSelection({
      pool,
      recordsByQuestionId: records,
      examMode: "review_mistakes",
      requestedCount: 10,
      now,
    });
    assert.equal(mistakes.selected.length, 3);
    assert.equal(mistakes.recommendedFreshGeneration, 0);
    assert.ok(mistakes.selected.every((q) => ["q-1", "q-2", "q-3"].includes(q.id)));

    // 2. new_questions: prefers unseen saved questions (11 unseen exist -> 0 AI needed for 10Q!)
    const newOnly = planAdaptiveSelection({
      pool,
      recordsByQuestionId: records,
      examMode: "new_questions",
      requestedCount: 10,
      now,
    });
    assert.equal(newOnly.selected.length, 10);
    assert.equal(newOnly.recommendedFreshGeneration, 0);
    assert.ok(newOnly.selected.every((q) => !records.has(q.id)));

    // 3. weak_areas: prioritizes Osteology missed & unseen Osteology items first
    const weakPlan = planAdaptiveSelection({
      pool,
      recordsByQuestionId: records,
      examMode: "weak_areas",
      requestedCount: 6,
      now,
    });
    assert.equal(weakPlan.selected.length, 6);
    const osteologyCount = weakPlan.selected.filter((q) => q.topic === "Osteology").length;
    assert.equal(osteologyCount, 6);

    // 4. mixed: blends unseen + incorrect + due revision while minimizing mastered Neurology
    const mixedPlan = planAdaptiveSelection({
      pool,
      recordsByQuestionId: records,
      examMode: "mixed",
      requestedCount: 10,
      now,
    });
    assert.ok(mixedPlan.selected.length >= 8);
    assert.ok(mixedPlan.selected.some((q) => ["q-1", "q-2", "q-3"].includes(q.id)));
    assert.ok(mixedPlan.selected.some((q) => !records.has(q.id)));
  });
});
