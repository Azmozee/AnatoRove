import { NextRequest, NextResponse } from "next/server";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import { getPrivateObjectBuffer } from "@/server/storage/privateStorage";
import { getUserDocumentById } from "@/server/study/documentsRepo";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return privateJson({ error: "Invalid document ID.", code: "INVALID_ID" }, 400);
    }

    const doc = await getUserDocumentById(auth.user.id, id);
    if (!doc) {
      return privateJson({ error: "Document not found.", code: "NOT_FOUND" }, 404);
    }

    const buffer = await getPrivateObjectBuffer(doc.storageKey);
    const totalLength = buffer.byteLength;
    const rangeHeader = req.headers.get("range");

    const baseHeaders: Record<string, string> = {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${doc.originalFilename.replace(/"/g, "'")}"`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    };

    if (rangeHeader && rangeHeader.startsWith("bytes=")) {
      const [startStr, endStr] = rangeHeader.replace("bytes=", "").split("-");
      const start = Number.parseInt(startStr, 10);
      const end = endStr ? Number.parseInt(endStr, 10) : totalLength - 1;
      if (
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start >= 0 &&
        end < totalLength &&
        start <= end
      ) {
        const chunk = buffer.subarray(start, end + 1);
        return new NextResponse(new Uint8Array(chunk), {
          status: 206,
          headers: {
            ...baseHeaders,
            "Content-Range": `bytes ${start}-${end}/${totalLength}`,
            "Content-Length": String(chunk.byteLength),
          },
        });
      }
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Length": String(totalLength),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
