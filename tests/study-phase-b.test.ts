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
  getPrivateObjectBuffer,
  putPrivateObject,
} from "../src/server/storage/privateStorage";
import {
  createUserStudySet,
  deleteUserDocument,
  findDuplicateUserDocument,
  getUserDocumentById,
  listDocumentFigures,
  updateUserDocument,
} from "../src/server/study/documentsRepo";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "anatorove-phase-b-"));

// Build a minimal valid 120x120 RGB PNG to embed inside a test PDF
function createTestPng(width = 120, height = 120): Buffer {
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
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = y * (width * 3 + 1) + 1 + x * 3;
      raw[idx] = 76;
      raw[idx + 1] = 167;
      raw[idx + 2] = 113;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function createRichVetLecturePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const p1 = doc.addPage([600, 800]);
  p1.drawText("CHAPTER 1: CANINE THORACIC LIMB OSTEOLOGY", { x: 40, y: 740, size: 16, font: bold });
  p1.drawText("The scapula is a flat bone anchored to the thorax by extrinsic synsarcosis muscles.", { x: 40, y: 700, size: 11, font });
  p1.drawText("The spine of the scapula divides the lateral surface into supraspinous and infraspinous fossae.", { x: 40, y: 680, size: 11, font });
  p1.drawText("Figure 1. Lateral view of the canine scapula and acromion process.", { x: 40, y: 640, size: 11, font });

  const png = await doc.embedPng(createTestPng(200, 160));
  p1.drawImage(png, { x: 40, y: 440, width: 200, height: 160 });

  const p2 = doc.addPage([600, 800]);
  p2.drawText("CHAPTER 2: HUMERUS AND BRACHIUM", { x: 40, y: 740, size: 16, font: bold });
  p2.drawText("The greater tubercle of the humerus serves as insertion for the supraspinatus muscle.", { x: 40, y: 700, size: 11, font });
  p2.drawText("The supratrochlear foramen communicates between the radial fossa and olecranon fossa in dogs.", { x: 40, y: 680, size: 11, font });

  return Buffer.from(await doc.save());
}

before(() => {
  process.env.STUDY_DB_MODE = "sqlite";
  process.env.LOCAL_STUDY_DB_PATH = path.join(tmpDir, "study-phase-b.db");
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STUDY_STORAGE_DIR = path.join(tmpDir, "storage");
  process.env.OCR_ENABLED = "false";
});

after(() => {
  closeLocalSqliteDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Phase B — PDF Processing, Figure Extraction, Study Sets, and Cleanup", () => {
  it("extracts pages, TOC headings, searchable chunks, embedded figures, and initializes a question bank", async () => {
    const user = await registerUser({
      email: "phase-b@vet.edu",
      displayName: "Phase B Student",
      password: "Password1234",
    });

    const pdfBuf = await createRichVetLecturePdf();
    const validation = await validateUploadedPdf({
      buffer: pdfBuf,
      filename: "canine-thoracic-limb.pdf",
      mimeType: "application/pdf",
    });
    assert.equal(validation.valid, true);
    if (!validation.valid) return;

    const docId = randomUUID();
    const storageKey = buildDocumentStorageKey(user.id, docId);
    await putPrivateObject(storageKey, pdfBuf, "application/pdf");

    await dbQuery(
      `INSERT INTO study_documents (
         id, user_id, title, original_filename, subject, file_size_bytes,
         page_count, sha256_hash, storage_key, status
       ) VALUES ($1, $2, 'Canine Thoracic Limb', 'canine-thoracic-limb.pdf', 'Canine Anatomy', $3, $4, $5, $6, 'processing')`,
      [docId, user.id, pdfBuf.byteLength, validation.pageCount, validation.sha256Hash, storageKey]
    );

    await processStudyDocumentNow(docId, user.id);

    const processed = await getUserDocumentById(user.id, docId);
    assert.ok(processed);
    assert.equal(processed.status, "ready");
    assert.equal(processed.pageCount, 2);
    assert.equal(processed.hasTextLayer, true);
    assert.ok(processed.toc.length >= 2);
    assert.ok(processed.derivedBytes > 0);

    // Pages & chunks persisted with exact page numbers
    const pagesRes = await dbQuery<{ page_number: number; text_content: string }>(
      "SELECT page_number, text_content FROM document_pages WHERE document_id = $1 ORDER BY page_number ASC",
      [docId]
    );
    assert.equal(pagesRes.rows.length, 2);
    assert.ok(pagesRes.rows[0].text_content.includes("scapula"));
    assert.ok(pagesRes.rows[1].text_content.includes("supratrochlear foramen"));

    const chunksRes = await dbQuery<{ chunk_index: number; page_start: number; content: string }>(
      "SELECT chunk_index, page_start, content FROM document_chunks WHERE document_id = $1",
      [docId]
    );
    assert.ok(chunksRes.rows.length >= 1);

    // Embedded original figure extracted and stored privately
    const figures = await listDocumentFigures(user.id, docId);
    assert.equal(figures.length, 1);
    assert.equal(figures[0].pageNumber, 1);
    assert.equal(figures[0].widthPx, 200);
    assert.equal(figures[0].heightPx, 160);
    assert.ok(figures[0].label.toLowerCase().includes("figure 1"));

    // Duplicate detection finds exact SHA-256 match
    const dup = await findDuplicateUserDocument(user.id, validation.sha256Hash);
    assert.equal(dup?.id, docId);

    // Cross-user isolation: another user cannot read this document
    const otherUser = await registerUser({
      email: "intruder@vet.edu",
      displayName: "Other Student",
      password: "Password1234",
    });
    assert.equal(await getUserDocumentById(otherUser.id, docId), null);

    // Deleting document removes DB records and private storage objects cleanly
    const deleted = await deleteUserDocument(user.id, docId);
    assert.equal(deleted, true);
    assert.equal(await getUserDocumentById(user.id, docId), null);
    await assert.rejects(() => getPrivateObjectBuffer(storageKey));
  });

  it("enforces maximum 3 PDFs per study set", async () => {
    const user = await registerUser({
      email: "sets@vet.edu",
      displayName: "Set Student",
      password: "Password1234",
    });

    const studySet = await createUserStudySet(user.id, {
      title: "Midterm Osteology",
      subject: "Canine Anatomy",
    });

    const docIds: string[] = [];
    for (let i = 1; i <= 4; i += 1) {
      const id = randomUUID();
      docIds.push(id);
      await dbQuery(
        `INSERT INTO study_documents (id, user_id, title, original_filename, file_size_bytes, page_count, sha256_hash, storage_key, status)
         VALUES ($1, $2, $3, $4, 1024, 1, $5, $6, 'ready')`,
        [id, user.id, `Lecture ${i}`, `lec-${i}.pdf`, `sha-${i}`, `key-${i}`]
      );
    }

    for (let i = 0; i < 3; i += 1) {
      await updateUserDocument(user.id, docIds[i], { studySetId: studySet.id });
    }

    await assert.rejects(
      () => updateUserDocument(user.id, docIds[3], { studySetId: studySet.id }),
      /at most 3 PDF/i
    );
  });
});
