import { NextRequest } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { buildPdfIdentificationSession } from "@/server/study/identificationEngine";

const StartIdentificationSchema = z.object({
  documentIds: z.array(z.string().uuid()).min(1).max(3),
  examMode: z
    .enum(["mixed", "new_questions", "weak_areas", "review_mistakes", "custom"])
    .default("mixed"),
  questionCount: z.number().int().min(1).max(50).default(10),
  difficulty: z.enum(["mixed", "easy", "medium", "hard"]).default("mixed"),
  modality: z.enum(["mixed", "visual", "text"]).default("mixed"),
  topics: z.array(z.string().trim().max(100)).max(20).optional(),
  pageRangeStart: z.number().int().min(1).max(500).nullable().optional(),
  pageRangeEnd: z.number().int().min(1).max(500).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => null);
    const parsed = StartIdentificationSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid identification configuration.",
          code: "INVALID_INPUT",
        },
        400
      );
    }

    const session = await buildPdfIdentificationSession({
      userId: auth.user.id,
      ...parsed.data,
    });
    return privateJson(session, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not start identification.";
    if (/no verified figure|no identification questions|select at least one/i.test(msg)) {
      return privateJson({ error: msg, code: "INSUFFICIENT_QUESTIONS" }, 400);
    }
    return handleApiError(err);
  }
}
