import { NextRequest } from "next/server";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import { deleteFigureAnnotation } from "@/server/study/identificationEngine";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ figureId: string; annotationId: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { figureId, annotationId } = await context.params;
    if (!isValidUuid(figureId) || !isValidUuid(annotationId)) {
      return privateJson({ error: "Invalid identifier.", code: "INVALID_ID" }, 400);
    }
    const deleted = await deleteFigureAnnotation(
      auth.user.id,
      figureId,
      annotationId
    );
    if (!deleted) {
      return privateJson({ error: "Annotation not found.", code: "NOT_FOUND" }, 404);
    }
    return privateJson({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
