import { NextRequest } from "next/server";
import { dbQuery } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { enqueueDocumentProcessing } from "@/server/pdf/processPdf";
import { isValidUuid } from "@/server/security/sanitize";
import { getUserDocumentById } from "@/server/study/documentsRepo";

export async function POST(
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

    await dbQuery(
      `UPDATE study_documents
       SET status = 'processing', processing_stage = 'Retrying extraction', processing_progress = 5, error_message = NULL, updated_at = $2
       WHERE id = $1 AND user_id = $3`,
      [id, new Date().toISOString(), auth.user.id]
    );

    enqueueDocumentProcessing(id, auth.user.id);
    const updated = await getUserDocumentById(auth.user.id, id);
    return privateJson({ document: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
