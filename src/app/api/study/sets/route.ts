import { NextRequest } from "next/server";
import { z } from "zod";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import {
  createUserStudySet,
  listUserStudySets,
} from "@/server/study/documentsRepo";

const CreateSetSchema = z.object({
  title: z.string().trim().min(2).max(120),
  subject: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(400).optional(),
});

export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const studySets = await listUserStudySets(auth.user.id);
    return privateJson({ studySets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateSetSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        { error: parsed.error.issues[0]?.message ?? "Invalid study set details.", code: "INVALID_INPUT" },
        400
      );
    }

    const studySet = await createUserStudySet(auth.user.id, parsed.data);
    return privateJson({ studySet }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
