import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { setAiProviderOverrideForTests } from "../src/server/ai/geminiProvider";
import type { StudyAiProvider } from "../src/server/ai/provider";
import { registerUser } from "../src/server/auth/session";
import { dbQuery } from "../src/server/db/pool";
import { closeLocalSqliteDb } from "../src/server/db/sqliteLocal";
import { processStudyDocumentNow } from "../src/server/pdf/processPdf";
import { validateUploadedPdf } from "../src/server/pdf/validatePdf";
import {
  buildDocumentStorageKey,
  putPrivateObject,
} from "../src/server/storage/privateStorage";
import {
  createPdfMockExamSession,
  saveInProgressExamState,
  submitPdfMockExamSession,
} from "../src/server/study/examEngine";
import { insertValidatedQuestionsIntoBank } from "../src/server/study/questionBank";
import { validateCandidateStudyQuestion } from "../src/server/study/questionValidator";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "anatorove-phase-d-"));

async function createSamplePharmacologyPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([600, 800]);
  p1.drawText("VETERINARY PHARMACOLOGY: ANALGESICS", { x: 40, y: 740, size: 15, font });
  p1.drawText("Carprofen is a COX-2 preferential NSAID commonly used for canine osteoarthritis.", { x: 40, y: 700, size: 11, font });
  p1.drawText("Meloxicam inhibits cyclooxygenase enzymes reducing prostaglandin synthesis.", { x: 40, y: 680, size: 11, font });
  p1.drawText("Opioid analgesics act primarily on mu, kappa, and delta receptors in the CNS.", { x: 40, y: 660, size: 11, font });
  return Buffer.from(await doc.save());
}

before(() => {
  process.env.STUDY_DB_MODE = "sqlite";
  process.env.LOCAL_STUDY_DB_PATH = path.join(tmpDir, "study-phase-d.db");
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STUDY_STORAGE_DIR = path.join(tmpDir, "storage");
  process.env.OCR_ENABLED = "false";
});

after(() => {
  setAiProviderOverrideForTests(null);
  closeLocalSqliteDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Phase D — Persistent Question Banks, Duplicate Prevention, and Mock Exams", () => {
  it("validates MCQ rules and blocks exact and semantically reworded duplicates", () => {
    const valid = validateCandidateStudyQuestion(
      {
        questionType: "multiple_choice",
        prompt: "Which enzyme pathway is preferentially inhibited by carprofen in dogs?",
        options: ["COX-2", "Acetylcholinesterase", "Monoamine oxidase", "Carbonic anhydrase"],
        correctAnswer: "COX-2",
        explanation: "Carprofen is a COX-2 preferential NSAID used for canine osteoarthritis.",
        difficulty: "easy",
        topic: "NSAIDs",
        sourcePages: [1],
        sourceExcerpt: "Carprofen is a COX-2 preferential NSAID.",
      },
      { maxPageCount: 2, existingSignatures: [] }
    );
    assert.equal(valid.valid, true);
    if (!valid.valid) return;

    // Duplicate reworded version of the exact same question must be rejected
    const reworded = validateCandidateStudyQuestion(
      {
        questionType: "multiple_choice",
        prompt: "In dogs, which enzyme pathway is preferentially inhibited by carprofen?",
        options: ["COX-2", "Acetylcholinesterase", "Monoamine oxidase", "Carbonic anhydrase"],
        correctAnswer: "COX-2",
        explanation: "Same fact reworded.",
        difficulty: "easy",
        topic: "NSAIDs",
        sourcePages: [1],
        sourceExcerpt: "Carprofen is a COX-2 preferential NSAID.",
      },
      {
        maxPageCount: 2,
        existingSignatures: [
          {
            fingerprint: valid.question.fingerprint,
            normalizedStem: valid.question.normalizedStem,
            correctAnswer: valid.question.correctAnswer,
            sourcePages: valid.question.sourcePages,
          },
        ],
      }
    );
    assert.equal(reworded.valid, false);

    // Invalid question with duplicate options or invalid page number must be rejected
    const badOpts = validateCandidateStudyQuestion(
      {
        questionType: "multiple_choice",
        prompt: "Which receptor mediates primary opioid analgesia in the CNS?",
        options: ["Mu receptor", "Mu receptor", "Beta-1", "Nicotinic"],
        correctAnswer: "Mu receptor",
        explanation: "Opioid analgesics act on mu receptors.",
        difficulty: "medium",
        topic: "Opioids",
        sourcePages: [1],
        sourceExcerpt: "Opioid analgesics act primarily on mu receptors.",
      },
      { maxPageCount: 2, existingSignatures: [] }
    );
    assert.equal(badOpts.valid, false);
  });

  it("expands persistent bank via AI, grades deterministically, and continues working when AI budget is exhausted", async () => {
    const user = await registerUser({
      email: "phase-d@vet.edu",
      displayName: "Exam Student",
      password: "Password1234",
    });

    const buf = await createSamplePharmacologyPdf();
    const val = await validateUploadedPdf({
      buffer: buf,
      filename: "analgesics.pdf",
      mimeType: "application/pdf",
    });
    assert.equal(val.valid, true);
    if (!val.valid) return;

    const docId = randomUUID();
    const key = buildDocumentStorageKey(user.id, docId);
    await putPrivateObject(key, buf, "application/pdf");
    await dbQuery(
      `INSERT INTO study_documents (id, user_id, title, original_filename, subject, file_size_bytes, page_count, sha256_hash, storage_key, status)
       VALUES ($1, $2, 'Canine Analgesics', 'analgesics.pdf', 'Pharmacology', $3, 1, $4, $5, 'processing')`,
      [docId, user.id, buf.byteLength, val.sha256Hash, key]
    );
    await processStudyDocumentNow(docId, user.id);

    let aiCalls = 0;
    const mockProvider: StudyAiProvider = {
      name: "gemini-test-double",
      isConfigured: () => true,
      async generateStructuredJson<T>() {
        aiCalls += 1;
        return {
          data: {
            questions: [
              {
                questionType: "multiple_choice",
                prompt: "Which class of medication is carprofen according to the lecture notes?",
                options: [
                  "COX-2 preferential NSAID",
                  "Beta-lactam antibiotic",
                  "Loop diuretic",
                  "Calcium channel blocker",
                ],
                correctAnswer: "COX-2 preferential NSAID",
                explanation: "The lecture notes classify carprofen as a COX-2 preferential NSAID.",
                difficulty: "easy",
                topic: "NSAIDs",
                documentId: docId,
                sourcePages: [1],
                sourceExcerpt: "Carprofen is a COX-2 preferential NSAID",
              },
              {
                questionType: "multiple_choice",
                prompt: "What downstream mediators are reduced when meloxicam inhibits cyclooxygenase?",
                options: [
                  "Prostaglandins",
                  "Hemoglobin chains",
                  "Bile salts",
                  "Chylomicrons",
                ],
                correctAnswer: "Prostaglandins",
                explanation: "Meloxicam inhibits cyclooxygenase enzymes reducing prostaglandin synthesis.",
                difficulty: "medium",
                topic: "NSAIDs",
                documentId: docId,
                sourcePages: [1],
                sourceExcerpt: "Meloxicam inhibits cyclooxygenase enzymes reducing prostaglandin synthesis.",
              },
              {
                questionType: "multiple_choice",
                prompt: "Which set of CNS receptors are targeted primarily by opioid analgesics?",
                options: [
                  "Mu, kappa, and delta receptors",
                  "Alpha-1 and beta-2 receptors",
                  "H1 and H2 histamine receptors",
                  "M1 and M3 muscarinic receptors",
                ],
                correctAnswer: "Mu, kappa, and delta receptors",
                explanation: "Opioid analgesics act primarily on mu, kappa, and delta receptors in the CNS.",
                difficulty: "medium",
                topic: "Opioids",
                documentId: docId,
                sourcePages: [1],
                sourceExcerpt: "Opioid analgesics act primarily on mu, kappa, and delta receptors",
              },
            ],
            insufficientSourceMaterial: false,
            limitationReason: null,
          } as T,
          model: "gemini-3.5-flash-lite",
          provider: "gemini",
          inputTokens: 500,
          outputTokens: 350,
          latencyMs: 90,
        };
      },
    };
    setAiProviderOverrideForTests(mockProvider);

    // 1. First exam populates the persistent question bank
    const exam1 = await createPdfMockExamSession({
      userId: user.id,
      documentIds: [docId],
      examMode: "mixed",
      questionCount: 3,
      difficulty: "mixed",
    });
    assert.equal(exam1.questions.length, 3);
    assert.equal(exam1.metadata.newlyGeneratedCount, 3);
    assert.equal(aiCalls, 1);

    // 2. Save unfinished progress cleanly
    const firstQ = exam1.questions[0];
    const savedProgress = await saveInProgressExamState({
      userId: user.id,
      sessionId: exam1.sessionId,
      answers: { [firstQ.id]: firstQ.correctOptionId },
      flaggedIds: [exam1.questions[1].id],
    });
    assert.equal(savedProgress, true);

    // 3. Submit deterministically (1 right, 1 wrong, 1 unanswered -> ZERO AI calls!)
    const secondQ = exam1.questions[1];
    const wrongOpt = secondQ.options.find((o) => o.id !== secondQ.correctOptionId)!;
    const result = await submitPdfMockExamSession({
      userId: user.id,
      sessionId: exam1.sessionId,
      answers: {
        [firstQ.id]: firstQ.correctOptionId,
        [secondQ.id]: wrongOpt.id,
      },
      flaggedIds: [secondQ.id],
      elapsedSeconds: 45,
    });
    assert.equal(aiCalls, 1); // ZERO AI calls during scoring!
    assert.equal(result.correctCount, 1);
    assert.equal(result.incorrectCount, 1);
    assert.equal(result.unansweredCount, 1);
    assert.ok((result.byTopic?.length ?? 0) >= 1);
    assert.ok((result.byDocument?.length ?? 0) === 1);

    // 4. Exhaust AI credentials completely -> saved question bank MUST STILL allow unlimited exams & review_mistakes!
    setAiProviderOverrideForTests(null);
    delete process.env.GEMINI_API_KEY;

    const reviewExam = await createPdfMockExamSession({
      userId: user.id,
      documentIds: [docId],
      examMode: "review_mistakes",
      questionCount: 5,
      difficulty: "mixed",
    });
    assert.ok(reviewExam.questions.length >= 1);
    assert.equal(reviewExam.metadata.newlyGeneratedCount, 0);

    // Also verify manual batch insertion rejects duplicates cleanly
    const dupInsert = await insertValidatedQuestionsIntoBank({
      userId: user.id,
      documentId: docId,
      maxPageCount: 1,
      candidates: [
        {
          questionType: "multiple_choice",
          prompt: "Which class of medication is carprofen according to the lecture notes?",
          options: [
            "COX-2 preferential NSAID",
            "Beta-lactam antibiotic",
            "Loop diuretic",
            "Calcium channel blocker",
          ],
          correctAnswer: "COX-2 preferential NSAID",
          explanation: "Duplicate test.",
          difficulty: "easy",
          topic: "NSAIDs",
          sourcePages: [1],
          sourceExcerpt: "Carprofen is a COX-2 preferential NSAID",
        },
      ],
    });
    assert.equal(dupInsert.insertedIds.length, 0);
    assert.equal(dupInsert.rejectedCount, 1);
  });
});
