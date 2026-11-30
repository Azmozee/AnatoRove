import { NextRequest } from "next/server";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import { deleteUserStudySet } from "@/server/study/documentsRepo";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return privateJson({ error: "Invalid study set ID.", code: "INVALID_ID" }, 400);
    }

    const deleted = await deleteUserStudySet(auth.user.id, id);
    if (!deleted) {
      return privateJson({ error: "Study set not found.", code: "NOT_FOUND" }, 404);
    }

    return privateJson({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
