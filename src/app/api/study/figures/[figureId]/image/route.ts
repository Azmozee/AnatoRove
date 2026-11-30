import { NextRequest, NextResponse } from "next/server";
import { dbQuery } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import { getPrivateObjectBuffer } from "@/server/storage/privateStorage";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ figureId: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { figureId } = await context.params;
    if (!isValidUuid(figureId)) {
      return privateJson({ error: "Invalid figure ID.", code: "INVALID_ID" }, 400);
    }

    const res = await dbQuery<{
      storage_key: string;
      mime_type: string;
    }>(
      `SELECT storage_key, mime_type
       FROM source_figures
       WHERE id = $1 AND user_id = $2`,
      [figureId, auth.user.id]
    );

    if (res.rows.length === 0) {
      return privateJson({ error: "Figure not found.", code: "NOT_FOUND" }, 404);
    }

    const fig = res.rows[0];
    const buffer = await getPrivateObjectBuffer(fig.storage_key);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": fig.mime_type || "image/png",
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
