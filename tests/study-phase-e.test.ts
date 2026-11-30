import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { after, before, describe, it } from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { registerUser } from "../src/server/auth/session";
import { dbQuery } from "../src/server/db/pool";
import { closeLocalSqliteDb } from "../src/server/db/sqliteLocal";
import { processStudyDocumentNow } from "../src/server/pdf/processPdf";
import { validateUploadedPdf } from "../src/server/pdf/validatePdf";
import {
  buildDocumentStorageKey,
  putPrivateObject,
} from "../src/server/storage/privateStorage";
import { listDocumentFigures } from "../src/server/study/documentsRepo";
import {
  buildPdfIdentificationSession,
  createVerifiedFigureAnnotation,
  gradePdfIdentificationAnswer,
} from "../src/server/study/identificationEngine";
import { insertValidatedQuestionsIntoBank } from "../src/server/study/questionBank";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "anatorove-phase-e-"));

function createTestPng(width = 220, height = 180): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.from(type, "ascii");
    const l = Buffer.alloc(4);
    l.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([l, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function createFigurePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([600, 800]);
  p1.drawText("HISTOLOGY OF THE CANINE LIVER", { x: 40, y: 740, size: 15, font });
  p1.drawText("Figure 1. Hepatic lobule showing central vein and portal triad.", { x: 40, y: 700, size: 11, font });
  const png = await doc.embedPng(createTestPng());
  p1.drawImage(png, { x: 40, y: 460, width: 220, height: 180 });
  return Buffer.from(await doc.save());
}

before(() => {
  process.env.STUDY_DB_MODE = "sqlite";
  process.env.LOCAL_STUDY_DB_PATH = path.join(tmpDir, "study-phase-e.db");
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STUDY_STORAGE_DIR = path.join(tmpDir, "storage");
  process.env.OCR_ENABLED = "false";
});

after(() => {
  closeLocalSqliteDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Phase E — PDF Visual & Text Identification Practice", () => {
  it("excludes unverified figures, builds visual & text identification after verification, and grades synonyms deterministically", async () => {
    const user = await registerUser({
      email: "phase-e@vet.edu",
      displayName: "Histology Student",
      password: "Password1234",
    });

    const buf = await createFigurePdf();
    const val = await validateUploadedPdf({
      buffer: buf,
      filename: "liver-histology.pdf",
      mimeType: "application/pdf",
    });
    assert.equal(val.valid, true);
    if (!val.valid) return;

    const docId = randomUUID();
    const key = buildDocumentStorageKey(user.id, docId);
    await putPrivateObject(key, buf, "application/pdf");
    await dbQuery(
      `INSERT INTO study_documents (id, user_id, title, original_filename, subject, file_size_bytes, page_count, sha256_hash, storage_key, status)
       VALUES ($1, $2, 'Canine Liver Histology', 'liver-histology.pdf', 'Histology', $3, 1, $4, $5, 'processing')`,
      [docId, user.id, buf.byteLength, val.sha256Hash, key]
    );
    await processStudyDocumentNow(docId, user.id);

    const figures = await listDocumentFigures(user.id, docId);
    assert.equal(figures.length, 1);
    assert.equal(figures[0].verificationStatus, "unverified");

    // Unverified figures MUST NOT produce visual identification quizzes
    await assert.rejects(
      () =>
        buildPdfIdentificationSession({
          userId: user.id,
          documentIds: [docId],
          examMode: "mixed",
          questionCount: 5,
          difficulty: "mixed",
          modality: "visual",
        }),
      /no verified figure annotations/i
    );

    // Add a verified manual annotation with a non-destructive hide-label box and synonym
    const ann = await createVerifiedFigureAnnotation({
      userId: user.id,
      documentId: docId,
      figureId: figures[0].id,
      labelText: "Central vein",
      acceptedSynonyms: ["Vena centralis", "Central hepatic vein"],
      normX: 0.5,
      normY: 0.5,
      hideBox: { x: 0.42, y: 0.46, width: 0.16, height: 0.08 },
      explanation: "The central vein lies at the center of each classic hepatic lobule.",
    });
    assert.equal(ann.verified, true);

    // Also insert a text-based terminology identification item
    await insertValidatedQuestionsIntoBank({
      userId: user.id,
      documentId: docId,
      maxPageCount: 1,
      candidates: [
        {
          questionType: "terminology_identification",
          isIdentification: true,
          isVisual: false,
          prompt: "Which triad structure at the periphery of a hepatic lobule includes a bile duct, hepatic arteriole, and portal venule?",
          options: ["Portal triad", "Renal corpuscle", "Islet of Langerhans", "Hassall corpuscle"],
          correctAnswer: "Portal triad",
          explanation: "The portal triad sits at the corners of the classic hepatic lobule.",
          difficulty: "easy",
          topic: "Hepatic Lobule",
          sourcePages: [1],
          sourceExcerpt: "Hepatic lobule showing central vein and portal triad.",
        },
      ],
    });

    const session = await buildPdfIdentificationSession({
      userId: user.id,
      documentIds: [docId],
      examMode: "mixed",
      questionCount: 5,
      difficulty: "mixed",
      modality: "mixed",
    });
    assert.equal(session.visualCount, 1);
    assert.equal(session.textCount, 1);

    const visualQ = session.questions.find((q) => q.isVisual)!;
    assert.ok(visualQ.figure?.annotation?.hideBox);

    // Grade using an accepted synonym -> must succeed deterministically
    const synonymGrade = await gradePdfIdentificationAnswer({
      userId: user.id,
      questionId: visualQ.id,
      submittedText: "vena centralis",
      responseTimeMs: 1800,
    });
    assert.equal(synonymGrade.isCorrect, true);
    assert.equal(synonymGrade.correctAnswer, "Central vein");

    // Grade wrong answer on text item -> marks incorrect & updates adaptive record
    const textQ = session.questions.find((q) => !q.isVisual)!;
    const wrongGrade = await gradePdfIdentificationAnswer({
      userId: user.id,
      questionId: textQ.id,
      submittedText: "Renal corpuscle",
      responseTimeMs: 2500,
    });
    assert.equal(wrongGrade.isCorrect, false);
    assert.equal(wrongGrade.correctAnswer, "Portal triad");
  });
});
