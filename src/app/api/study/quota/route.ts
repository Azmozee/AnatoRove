import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { getDailyQuotaStatus } from "@/server/quota/uploadQuota";

export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const quota = await getDailyQuotaStatus(auth.user.id);
    return privateJson({ quota });
  } catch (err) {
    return handleApiError(err);
  }
}
