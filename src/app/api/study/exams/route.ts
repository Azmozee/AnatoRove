import { NextRequest } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { checkRateLimit } from "@/server/security/rateLimit";
import { createPdfMockExamSession } from "@/server/study/examEngine";

const CreateExamSchema = z.object({
  documentIds: z.array(z.string().uuid()).min(1).max(3),
  examMode: z
    .enum(["mixed", "new_questions", "weak_areas", "review_mistakes", "custom"])
    .default("mixed"),
  questionCount: z.number().int().min(1).max(100).default(10),
  difficulty: z.enum(["mixed", "easy", "medium", "hard"]).default("mixed"),
  topics: z.array(z.string().trim().max(100)).max(20).optional(),
  pageRangeStart: z.number().int().min(1).max(500).nullable().optional(),
  pageRangeEnd: z.number().int().min(1).max(500).nullable().optional(),
  allowedFormats: z
    .array(
      z.enum([
        "multiple_choice",
        "true_false",
        "conceptual",
        "application",
        "definition_identification",
        "terminology_identification",
      ])
    )
    .optional(),
  timerMinutes: z.number().int().min(5).max(180).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const rate = await checkRateLimit(`study:exam:${auth.user.id}`, 30, 300);
    if (!rate.allowed) {
      return privateJson(
        { error: "Too many examination requests. Please wait a moment.", code: "RATE_LIMITED" },
        429,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = CreateExamSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid examination configuration.",
          code: "INVALID_INPUT",
        },
        400
      );
    }

    const session = await createPdfMockExamSession({
      userId: auth.user.id,
      ...parsed.data,
    });

    return privateJson(session, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not create examination.";
    if (
      /no previously incorrect|no validated questions|select at least one|no ready pdf/i.test(
        msg
      )
    ) {
      return privateJson({ error: msg, code: "INSUFFICIENT_QUESTIONS" }, 400);
    }
    return handleApiError(err);
  }
}
