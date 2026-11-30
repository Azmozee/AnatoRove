import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { registerUser } from "../src/server/auth/session";
import { dbQuery } from "../src/server/db/pool";
import { closeLocalSqliteDb } from "../src/server/db/sqliteLocal";
import { checkRateLimit } from "../src/server/security/rateLimit";
import {
  redactForSafeLog,
  sanitizeFilename,
} from "../src/server/security/sanitize";
import {
  deleteUserDocument,
  getUserDocumentById,
  listDocumentFigures,
} from "../src/server/study/documentsRepo";
import { submitPdfMockExamSession } from "../src/server/study/examEngine";
import { gradePdfIdentificationAnswer } from "../src/server/study/identificationEngine";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "anatorove-security-"));

function listFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

before(() => {
  process.env.STUDY_DB_MODE = "sqlite";
  process.env.LOCAL_STUDY_DB_PATH = path.join(tmpDir, "security.db");
  process.env.STORAGE_PROVIDER = "local";
  process.env.LOCAL_STUDY_STORAGE_DIR = path.join(tmpDir, "storage");
});

after(() => {
  closeLocalSqliteDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Phase G — Security, Privacy, Isolation, and API Key Protection", () => {
  it("never references GEMINI_API_KEY, DATABASE_URL, or src/server modules from client feature code", () => {
    const clientDir = path.join(process.cwd(), "src", "features");
    const files = listFilesRecursive(clientDir);
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      assert.equal(
        /process\.env\.GEMINI_API_KEY|process\.env\.DATABASE_URL|process\.env\.SUPABASE_SERVICE_ROLE_KEY|from\s+["']@\/server\//.test(
          content
        ),
        false,
        `Client file ${file} must never access server secrets or @/server modules`
      );
    }
  });

  it("ensures service worker never caches private /api/study/, /api/auth/, or /study/ routes", () => {
    const sw = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
    assert.ok(sw.includes('url.pathname.startsWith("/api/study/")'));
    assert.ok(sw.includes('url.pathname.startsWith("/api/auth/")'));
    assert.ok(sw.includes('url.pathname.startsWith("/study/")'));
  });

  it("sanitizes malicious filenames and redacts secrets from error logs", () => {
    assert.equal(sanitizeFilename("../../etc/passwd"), "passwd.pdf");
    assert.equal(sanitizeFilename("lecture\u0000name<script>.pdf"), "lecturename_script_.pdf");

    const rawErr =
      "Failed calling Gemini with key AIzaSyD1234567890abcdefghijk123456 on postgres://user:secret@host/db Bearer eyJhbGciOiJIUzI1NiJ9";
    const redacted = redactForSafeLog(rawErr);
    assert.equal(redacted.includes("AIzaSy"), false);
    assert.equal(redacted.includes("postgres://"), false);
    assert.equal(redacted.includes("eyJhbGci"), false);
    assert.ok(redacted.includes("[REDACTED_GEMINI_KEY]"));
    assert.ok(redacted.includes("[REDACTED_DATABASE_URL]"));
  });

  it("enforces strict per-user authorization across documents, figures, exams, and identification grading", async () => {
    const owner = await registerUser({
      email: "owner-sec@vet.edu",
      displayName: "Owner",
      password: "Password1234",
    });
    const attacker = await registerUser({
      email: "attacker-sec@vet.edu",
      displayName: "Attacker",
      password: "Password1234",
    });

    const docId = randomUUID();
    const sessionId = randomUUID();
    const bankId = randomUUID();
    const qId = randomUUID();

    await dbQuery(
      `INSERT INTO study_documents (id, user_id, title, original_filename, file_size_bytes, page_count, sha256_hash, storage_key, status)
       VALUES ($1, $2, 'Private Lecture', 'private.pdf', 1024, 1, 'hash-sec', 'key-sec', 'ready')`,
      [docId, owner.id]
    );
    await dbQuery(
      `INSERT INTO question_banks (id, user_id, document_id) VALUES ($1, $2, $3)`,
      [bankId, owner.id, docId]
    );
    await dbQuery(
      `INSERT INTO study_questions (id, bank_id, user_id, document_id, question_type, is_identification, prompt, correct_answer, explanation, difficulty, topic, source_pages, source_excerpt, fingerprint, normalized_stem)
       VALUES ($1, $2, $3, $4, 'terminology_identification', true, 'Private question prompt?', 'Scapula', 'Private explanation.', 'easy', 'Anatomy', '[1]', 'Scapula', 'fp-sec', 'private question prompt')`,
      [qId, bankId, owner.id, docId]
    );
    await dbQuery(
      `INSERT INTO exam_sessions (id, user_id, source_type, session_mode, exam_mode, document_ids, questions_snapshot_json)
       VALUES ($1, $2, 'pdf', 'exam', 'mixed', '[]', '[]')`,
      [sessionId, owner.id]
    );

    assert.equal(await getUserDocumentById(attacker.id, docId), null);
    assert.equal(await deleteUserDocument(attacker.id, docId), false);
    assert.deepEqual(await listDocumentFigures(attacker.id, docId), []);

    await assert.rejects(() =>
      submitPdfMockExamSession({
        userId: attacker.id,
        sessionId,
        answers: {},
        flaggedIds: [],
      })
    );

    await assert.rejects(() =>
      gradePdfIdentificationAnswer({
        userId: attacker.id,
        questionId: qId,
        submittedText: "Scapula",
      })
    );
  });

  it("enforces database-backed rate limits cleanly", async () => {
    const key = `test:rl:${randomUUID()}`;
    const r1 = await checkRateLimit(key, 2, 60);
    const r2 = await checkRateLimit(key, 2, 60);
    const r3 = await checkRateLimit(key, 2, 60);
    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSeconds >= 1);
  });
});
