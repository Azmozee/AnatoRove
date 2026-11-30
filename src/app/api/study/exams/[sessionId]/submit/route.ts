import { NextRequest } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import { submitPdfMockExamSession } from "@/server/study/examEngine";

const SubmitExamSchema = z.object({
  answers: z.record(z.string(), z.string()),
  flaggedIds: z.array(z.string()).default([]),
  elapsedSeconds: z.number().int().min(1).max(86400).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { sessionId } = await context.params;
    if (!isValidUuid(sessionId)) {
      return privateJson({ error: "Invalid session ID.", code: "INVALID_ID" }, 400);
    }

    const body = await req.json().catch(() => null);
    const parsed = SubmitExamSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson({ error: "Invalid submission payload.", code: "INVALID_INPUT" }, 400);
    }

    const result = await submitPdfMockExamSession({
      userId: auth.user.id,
      sessionId,
      answers: parsed.data.answers,
      flaggedIds: parsed.data.flaggedIds,
      elapsedSeconds: parsed.data.elapsedSeconds,
    });

    return privateJson({ result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to submit examination.";
    if (/not found/i.test(msg)) {
      return privateJson({ error: msg, code: "NOT_FOUND" }, 404);
    }
    return handleApiError(err);
  }
}
