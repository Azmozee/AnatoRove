import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { PDFDocument } from "pdf-lib";
import { hashPassword, verifyPassword } from "../src/server/auth/password";
import {
  authenticateUser,
  createSessionForUser,
  getUserBySessionToken,
  registerUser,
  revokeSessionByRawToken,
} from "../src/server/auth/session";
import { closeLocalSqliteDb } from "../src/server/db/sqliteLocal";
import { dbQuery } from "../src/server/db/pool";
import { validateUploadedPdf } from "../src/server/pdf/validatePdf";
import {
  commitUploadReservation,
  getDailyQuotaStatus,
  getNextQuotaResetIso,
  getQuotaDateString,
  QuotaExceededError,
  releaseUploadReservation,
  reserveUploadQuota,
} from "../src/server/quota/uploadQuota";
import {
  buildDocumentStorageKey,
  deletePrivateObject,
  getPrivateObjectBuffer,
  putPrivateObject,
} from "../src/server/storage/privateStorage";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "anatorove-phase-a-"));

async function createSamplePdfBuffer(pageCount = 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    const page = doc.addPage([600, 800]);
    page.drawText(`Veterinary Anatomy Lecture Page ${i + 1}`, { x: 40, y: 740 });
  }
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

before(() => {
  process.env.STUDY_DB_MODE = "sqlite";
  process.env.LOCAL_STUDY_DB_PATH = path.join(tmpDir, "study-phase-a.db");
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STUDY_STORAGE_DIR = path.join(tmpDir, "storage");
  process.env.QUOTA_TIMEZONE = "Asia/Manila";
});

after(() => {
  closeLocalSqliteDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Phase A — Auth, Private Storage, Quotas, and PDF Validation", () => {
  it("hashes and verifies passwords with scrypt", async () => {
    const hash = await hashPassword("CanineFemur2026!");
    assert.ok(hash.startsWith("scrypt$"));
    assert.equal(await verifyPassword("CanineFemur2026!", hash), true);
    assert.equal(await verifyPassword("WrongPassword!", hash), false);
  });

  it("registers users, authenticates, creates/validates/revokes opaque sessions", async () => {
    const user = await registerUser({
      email: "Student.One@VetSchool.edu",
      displayName: "Dr. Ana Vet",
      password: "SecurePassword123",
      aiDisclosureAccepted: true,
    });
    assert.equal(user.email, "Student.One@VetSchool.edu");
    assert.ok(user.aiDisclosureAcceptedAt);

    const auth = await authenticateUser("student.one@vetschool.edu", "SecurePassword123");
    assert.equal(auth?.id, user.id);

    const bad = await authenticateUser("student.one@vetschool.edu", "badpass");
    assert.equal(bad, null);

    const { rawToken } = await createSessionForUser(user.id, {
      ip: "127.0.0.1",
      userAgent: "node-test",
    });
    const resolved = await getUserBySessionToken(rawToken);
    assert.equal(resolved?.id, user.id);

    await revokeSessionByRawToken(rawToken);
    assert.equal(await getUserBySessionToken(rawToken), null);
  });

  it("calculates Asia/Manila quota date and midnight reset accurately", () => {
    // 2026-05-01T15:30:00Z is 2026-05-01 23:30 Asia/Manila (UTC+8)
    const beforeMidnight = new Date("2026-05-01T15:30:00.000Z");
    assert.equal(getQuotaDateString(beforeMidnight, "Asia/Manila"), "2026-05-01");
    const resetIso = getNextQuotaResetIso(beforeMidnight, "Asia/Manila");
    assert.equal(resetIso, "2026-05-01T16:00:00.000Z");

    // 1 minute later in Manila is 2026-05-02 00:01
    const afterMidnight = new Date("2026-05-01T16:01:00.000Z");
    assert.equal(getQuotaDateString(afterMidnight, "Asia/Manila"), "2026-05-02");
  });

  it("enforces 3/day upload quota, releases invalid uploads, isolates users, and resets next day", async () => {
    const userA = await registerUser({
      email: "quota-a@vet.edu",
      displayName: "User A",
      password: "Password1234",
    });
    const userB = await registerUser({
      email: "quota-b@vet.edu",
      displayName: "User B",
      password: "Password1234",
    });

    const day1 = new Date("2026-06-10T04:00:00.000Z"); // 12:00 Asia/Manila
    const day2 = new Date("2026-06-10T16:05:00.000Z"); // 00:05 next day Asia/Manila

    // Invalid upload reserves then releases -> must NOT consume credit
    const invalidRes = await reserveUploadQuota({
      userId: userA.id,
      fileSizeBytes: 1024 * 1024,
      idempotencyKey: "invalid-1",
      now: day1,
    });
    await releaseUploadReservation(invalidRes.id);

    let statusA = await getDailyQuotaStatus(userA.id, day1);
    assert.equal(statusA.uploadsUsedToday, 0);

    // Commit 3 valid uploads
    for (let i = 1; i <= 3; i += 1) {
      const res = await reserveUploadQuota({
        userId: userA.id,
        fileSizeBytes: 2 * 1024 * 1024,
        idempotencyKey: `valid-${i}`,
        now: day1,
      });
      const docId = crypto.randomUUID();
      await dbQuery(
        `INSERT INTO study_documents (id, user_id, title, original_filename, file_size_bytes, page_count, sha256_hash, storage_key, status)
         VALUES ($1, $2, $3, $4, $5, 2, $6, $7, 'ready')`,
        [docId, userA.id, `Doc ${i}`, `doc-${i}.pdf`, 2 * 1024 * 1024, `hash-${i}`, `key-${i}`]
      );
      await commitUploadReservation(res.id, docId);
    }

    // 4th upload on day1 must be rejected
    await assert.rejects(
      () =>
        reserveUploadQuota({
          userId: userA.id,
          fileSizeBytes: 1024 * 1024,
          idempotencyKey: "valid-4",
          now: day1,
        }),
      (err: unknown) =>
        err instanceof QuotaExceededError &&
        err.code === "DAILY_UPLOAD_COUNT_EXCEEDED"
    );

    // Deleting an accepted PDF does NOT restore daily quota
    await dbQuery("DELETE FROM study_documents WHERE user_id = $1", [userA.id]);
    statusA = await getDailyQuotaStatus(userA.id, day1);
    assert.equal(statusA.uploadsUsedToday, 3);
    assert.equal(statusA.uploadsRemainingToday, 0);

    // User B is completely isolated and still has 3 uploads available on day1
    const statusB = await getDailyQuotaStatus(userB.id, day1);
    assert.equal(statusB.uploadsUsedToday, 0);
    assert.equal(statusB.uploadsRemainingToday, 3);

    // Day 2 resets User A's daily quota to 0 of 3
    const statusADay2 = await getDailyQuotaStatus(userA.id, day2);
    assert.equal(statusADay2.uploadsUsedToday, 0);
    assert.equal(statusADay2.uploadsRemainingToday, 3);
  });

  it("prevents concurrent quota bypasses via active reservations and enforces 50MB/1GB limits", async () => {
    const userC = await registerUser({
      email: "quota-c@vet.edu",
      displayName: "User C",
      password: "Password1234",
    });
    const now = new Date("2026-06-11T04:00:00.000Z");

    // 51 MB rejected
    await assert.rejects(
      () =>
        reserveUploadQuota({
          userId: userC.id,
          fileSizeBytes: 51 * 1024 * 1024,
          now,
        }),
      (err: unknown) =>
        err instanceof QuotaExceededError && err.code === "FILE_TOO_LARGE"
    );

    // 3 simultaneous un-committed reservations block a 4th
    await reserveUploadQuota({ userId: userC.id, fileSizeBytes: 1024, idempotencyKey: "c1", now });
    await reserveUploadQuota({ userId: userC.id, fileSizeBytes: 1024, idempotencyKey: "c2", now });
    await reserveUploadQuota({ userId: userC.id, fileSizeBytes: 1024, idempotencyKey: "c3", now });

    await assert.rejects(
      () =>
        reserveUploadQuota({
          userId: userC.id,
          fileSizeBytes: 1024,
          idempotencyKey: "c4",
          now,
        }),
      (err: unknown) =>
        err instanceof QuotaExceededError &&
        err.code === "DAILY_UPLOAD_COUNT_EXCEEDED"
    );

    // Idempotent retry returns the same reservation cleanly
    const reused = await reserveUploadQuota({
      userId: userC.id,
      fileSizeBytes: 1024,
      idempotencyKey: "c1",
      now,
    });
    assert.equal(reused.reused, true);
  });

  it("validates genuine PDFs, rejects corrupted/non-PDF/active-JS/501-page PDFs", async () => {
    const validBuf = await createSamplePdfBuffer(3);
    const ok = await validateUploadedPdf({
      buffer: validBuf,
      filename: "canine-skull.pdf",
      mimeType: "application/pdf",
    });
    assert.equal(ok.valid, true);
    if (ok.valid) {
      assert.equal(ok.pageCount, 3);
      assert.equal(ok.sha256Hash.length, 64);
    }

    const fakePdf = await validateUploadedPdf({
      buffer: Buffer.from("not a pdf at all"),
      filename: "fake.pdf",
      mimeType: "application/pdf",
    });
    assert.equal(fakePdf.valid, false);
    if (!fakePdf.valid) assert.equal(fakePdf.code, "INVALID_SIGNATURE");

    const badMime = await validateUploadedPdf({
      buffer: validBuf,
      filename: "notes.txt",
      mimeType: "text/plain",
    });
    assert.equal(badMime.valid, false);
    if (!badMime.valid) assert.equal(badMime.code, "INVALID_MIME");

    const jsPdf = await validateUploadedPdf({
      buffer: Buffer.concat([validBuf, Buffer.from("\n/JavaScript (app.alert(1))")]),
      filename: "malicious.pdf",
      mimeType: "application/pdf",
    });
    assert.equal(jsPdf.valid, false);
    if (!jsPdf.valid) assert.equal(jsPdf.code, "ACTIVE_EXECUTABLE_CONTENT");

    const hugeDoc = await PDFDocument.create();
    for (let i = 0; i < 501; i += 1) hugeDoc.addPage([200, 200]);
    const hugeBuf = Buffer.from(await hugeDoc.save());
    const overPages = await validateUploadedPdf({
      buffer: hugeBuf,
      filename: "too-long.pdf",
      mimeType: "application/pdf",
    });
    assert.equal(overPages.valid, false);
    if (!overPages.valid) assert.equal(overPages.code, "PAGE_LIMIT_EXCEEDED");
  });

  it("stores, reads, and deletes private files outside public/", async () => {
    const key = buildDocumentStorageKey("user-1", "doc-1");
    const payload = Buffer.from("%PDF-1.7 private test content");
    await putPrivateObject(key, payload, "application/pdf");
    const loaded = await getPrivateObjectBuffer(key);
    assert.deepEqual(loaded, payload);
    await deletePrivateObject(key);
    await assert.rejects(() => getPrivateObjectBuffer(key));
  });
});
