import { acceptAiDisclosure } from "@/server/auth/session";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";

export async function POST() {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const acceptedAt = await acceptAiDisclosure(auth.user.id);
    return privateJson({ acceptedAt });
  } catch (err) {
    return handleApiError(err);
  }
}
