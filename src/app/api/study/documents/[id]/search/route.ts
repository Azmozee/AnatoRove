import { NextRequest } from "next/server";
import { dbQuery, toNum } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const query = (req.nextUrl.searchParams.get("q") ?? "").trim();
    if (!isValidUuid(id)) {
      return privateJson({ error: "Invalid document ID.", code: "INVALID_ID" }, 400);
    }
    if (query.length < 2) {
      return privateJson({ matches: [] });
    }

    const pattern = `%${query}%`;
    const res = await dbQuery<{
      page_number: number | string;
      text_content: string;
      heading_hint: string | null;
    }>(
      `SELECT page_number, text_content, heading_hint
       FROM document_pages
       WHERE document_id = $1 AND user_id = $2 AND text_content ILIKE $3
       ORDER BY page_number ASC
       LIMIT 30`,
      [id, auth.user.id, pattern]
    );

    const lowerQ = query.toLowerCase();
    const matches = res.rows.map((row) => {
      const idx = row.text_content.toLowerCase().indexOf(lowerQ);
      const start = Math.max(0, idx - 60);
      const end = Math.min(row.text_content.length, idx + query.length + 100);
      const snippet = row.text_content.slice(start, end).replace(/\s+/g, " ").trim();
      return {
        pageNumber: toNum(row.page_number, 1),
        heading: row.heading_hint,
        snippet,
      };
    });

    return privateJson({ matches });
  } catch (err) {
    return handleApiError(err);
  }
}
