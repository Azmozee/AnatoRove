import { NextRequest } from "next/server";
import { z } from "zod";
import {
  getOrGenerateGroundedSummary,
  listUserSummariesForDocument,
} from "@/server/ai/summaries";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { checkRateLimit } from "@/server/security/rateLimit";
import { isValidUuid } from "@/server/security/sanitize";

const GenerateSummarySchema = z.object({
  documentIds: z.array(z.string().uuid()).min(1).max(3),
  studySetId: z.string().uuid().nullable().optional(),
  mode: z.enum(["quick", "detailed", "exam_reviewer", "key_terms"]),
  chapterFilter: z.string().trim().max(120).nullable().optional(),
  pageRangeStart: z.number().int().min(1).max(500).nullable().optional(),
  pageRangeEnd: z.number().int().min(1).max(500).nullable().optional(),
  regenerate: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const documentId = req.nextUrl.searchParams.get("documentId") ?? "";
    if (!isValidUuid(documentId)) {
      return privateJson({ error: "Invalid documentId.", code: "INVALID_ID" }, 400);
    }

    const summaries = await listUserSummariesForDocument(auth.user.id, documentId);
    return privateJson({ summaries });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const rate = await checkRateLimit(`study:summary:${auth.user.id}`, 15, 300);
    if (!rate.allowed) {
      return privateJson(
        { error: "Too many summary requests. Please wait a moment.", code: "RATE_LIMITED" },
        429,
        { "Retry-After": String(rate.retryAfterSeconds) }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = GenerateSummarySchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid summary request.",
          code: "INVALID_INPUT",
        },
        400
      );
    }

    if (
      parsed.data.pageRangeStart &&
      parsed.data.pageRangeEnd &&
      parsed.data.pageRangeEnd < parsed.data.pageRangeStart
    ) {
      return privateJson(
        { error: "End page must be greater than or equal to start page.", code: "INVALID_RANGE" },
        400
      );
    }

    const result = await getOrGenerateGroundedSummary({
      userId: auth.user.id,
      ...parsed.data,
    });

    return privateJson(result, result.fromCache ? 200 : 201);
  } catch (err) {
    return handleApiError(err);
  }
}
