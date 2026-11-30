import { NextRequest } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { gradePdfIdentificationAnswer } from "@/server/study/identificationEngine";

const GradeSchema = z.object({
  questionId: z.string().uuid(),
  submittedText: z.string().max(260).nullable().optional(),
  selectedHotspotAnnotationId: z.string().uuid().nullable().optional(),
  responseTimeMs: z.number().int().min(1).max(600_000).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => null);
    const parsed = GradeSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson({ error: "Invalid answer payload.", code: "INVALID_INPUT" }, 400);
    }

    const graded = await gradePdfIdentificationAnswer({
      userId: auth.user.id,
      ...parsed.data,
    });
    return privateJson(graded, 200);
  } catch (err) {
    return handleApiError(err);
  }
}
