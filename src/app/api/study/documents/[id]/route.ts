import { NextRequest } from "next/server";
import { z } from "zod";
import { dbQuery } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { getDailyQuotaStatus } from "@/server/quota/uploadQuota";
import { isValidUuid } from "@/server/security/sanitize";
import {
  deleteUserDocument,
  getUserDocumentById,
  listDocumentFigures,
  updateUserDocument,
} from "@/server/study/documentsRepo";

const PatchDocumentSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  subject: z.string().trim().min(1).max(80).optional(),
  studySetId: z.string().uuid().nullable().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return privateJson({ error: "Invalid document ID.", code: "INVALID_ID" }, 400);
    }

    const doc = await getUserDocumentById(auth.user.id, id);
    if (!doc) {
      return privateJson({ error: "Document not found.", code: "NOT_FOUND" }, 404);
    }

    const [figures, bankRes] = await Promise.all([
      listDocumentFigures(auth.user.id, id),
      dbQuery<{
        id: string;
        total_questions: number;
        active_questions: number;
        exhausted: boolean | number;
        exhausted_reason: string | null;
      }>(
        "SELECT id, total_questions, active_questions, exhausted, exhausted_reason FROM question_banks WHERE user_id = $1 AND document_id = $2",
        [auth.user.id, id]
      ),
    ]);

    const { storageKey: _ignoredKey, sha256Hash: _ignoredHash, ...publicDoc } = doc;
    void _ignoredKey;
    void _ignoredHash;

    return privateJson({
      document: publicDoc,
      figures,
      questionBank: bankRes.rows[0] ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return privateJson({ error: "Invalid document ID.", code: "INVALID_ID" }, 400);
    }

    const body = await req.json().catch(() => null);
    const parsed = PatchDocumentSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload.", code: "INVALID_INPUT" },
        400
      );
    }

    const updated = await updateUserDocument(auth.user.id, id, parsed.data);
    if (!updated) {
      return privateJson({ error: "Document not found.", code: "NOT_FOUND" }, 404);
    }

    return privateJson({ document: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Update failed.";
    if (/at most \d+ PDF/i.test(msg) || /not found/i.test(msg)) {
      return privateJson({ error: msg, code: "INVALID_OPERATION" }, 400);
    }
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return privateJson({ error: "Invalid document ID.", code: "INVALID_ID" }, 400);
    }

    const deleted = await deleteUserDocument(auth.user.id, id);
    if (!deleted) {
      return privateJson({ error: "Document not found.", code: "NOT_FOUND" }, 404);
    }

    const quota = await getDailyQuotaStatus(auth.user.id);
    return privateJson({ deleted: true, quota });
  } catch (err) {
    return handleApiError(err);
  }
}
