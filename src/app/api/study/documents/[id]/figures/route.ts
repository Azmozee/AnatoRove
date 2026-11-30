import { NextRequest } from "next/server";
import { z } from "zod";
import { dbQuery } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import { listDocumentFigures } from "@/server/study/documentsRepo";
import { createVerifiedFigureAnnotation } from "@/server/study/identificationEngine";

const CreateAnnotationSchema = z.object({
  figureId: z.string().uuid(),
  labelText: z.string().trim().min(2).max(140),
  acceptedSynonyms: z.array(z.string().trim().max(120)).max(12).optional(),
  normX: z.number().min(0).max(1),
  normY: z.number().min(0).max(1),
  normWidth: z.number().min(0.02).max(0.5).optional(),
  normHeight: z.number().min(0.02).max(0.5).optional(),
  hideBox: z
    .object({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      width: z.number().min(0.01).max(1),
      height: z.number().min(0.01).max(1),
    })
    .nullable()
    .optional(),
  sourceExcerpt: z.string().trim().max(360).optional(),
  explanation: z.string().trim().max(420).optional(),
});

const PatchFigureStatusSchema = z.object({
  figureId: z.string().uuid(),
  verificationStatus: z.enum(["unverified", "verified", "excluded"]),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return privateJson({ error: "Invalid document ID.", code: "INVALID_ID" }, 400);
    }
    const figures = await listDocumentFigures(auth.user.id, id);
    return privateJson({ figures });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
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

    const body = await req.json().catch(() => null);
    const parsed = CreateAnnotationSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid figure annotation.",
          code: "INVALID_INPUT",
        },
        400
      );
    }

    const annotation = await createVerifiedFigureAnnotation({
      userId: auth.user.id,
      documentId: id,
      ...parsed.data,
    });

    return privateJson({ annotation }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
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

    const body = await req.json().catch(() => null);
    const parsed = PatchFigureStatusSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson({ error: "Invalid figure status update.", code: "INVALID_INPUT" }, 400);
    }

    await dbQuery(
      `UPDATE source_figures
       SET verification_status = $3, suitable_for_identification = $4
       WHERE id = $1 AND document_id = $2 AND user_id = $5`,
      [
        parsed.data.figureId,
        id,
        parsed.data.verificationStatus,
        parsed.data.verificationStatus !== "excluded",
        auth.user.id,
      ]
    );

    return privateJson({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
