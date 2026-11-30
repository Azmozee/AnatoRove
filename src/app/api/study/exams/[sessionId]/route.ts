import { NextRequest } from "next/server";
import { z } from "zod";
import { dbQuery, parseJsonColumn } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import { saveInProgressExamState } from "@/server/study/examEngine";

const PatchSessionSchema = z.object({
  answers: z.record(z.string(), z.string()),
  flaggedIds: z.array(z.string()),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ sessionId: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { sessionId } = await context.params;
    if (!isValidUuid(sessionId)) {
      return privateJson({ error: "Invalid session ID.", code: "INVALID_ID" }, 400);
    }

    const res = await dbQuery<{
      id: string;
      status: string;
      exam_mode: string;
      document_ids: unknown;
      config_json: unknown;
      questions_snapshot_json: unknown;
      answers_json: unknown;
      flagged_ids: unknown;
      started_at: string | Date;
      submitted_at: string | Date | null;
      results_json: unknown;
    }>(
      `SELECT id, status, exam_mode, document_ids, config_json, questions_snapshot_json,
              answers_json, flagged_ids, started_at, submitted_at, results_json
       FROM exam_sessions
       WHERE id = $1 AND user_id = $2`,
      [sessionId, auth.user.id]
    );

    if (res.rows.length === 0) {
      return privateJson({ error: "Examination session not found.", code: "NOT_FOUND" }, 404);
    }

    const row = res.rows[0];
    return privateJson({
      session: {
        sessionId: row.id,
        status: row.status,
        examMode: row.exam_mode,
        documentIds: parseJsonColumn<string[]>(row.document_ids, []),
        config: parseJsonColumn(row.config_json, {}),
        questions: parseJsonColumn(row.questions_snapshot_json, []),
        answers: parseJsonColumn<Record<string, string>>(row.answers_json, {}),
        flaggedIds: parseJsonColumn<string[]>(row.flagged_ids, []),
        startedAtMs: new Date(row.started_at).getTime(),
        submittedAtMs: row.submitted_at ? new Date(row.submitted_at).getTime() : null,
        results: row.results_json ? parseJsonColumn(row.results_json, null) : null,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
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
    const parsed = PatchSessionSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson({ error: "Invalid session progress payload.", code: "INVALID_INPUT" }, 400);
    }

    const updated = await saveInProgressExamState({
      userId: auth.user.id,
      sessionId,
      answers: parsed.data.answers,
      flaggedIds: parsed.data.flaggedIds,
    });

    return privateJson({ saved: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
