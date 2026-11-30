import { getCurrentUser } from "@/server/auth/session";
import { getBackendReadiness } from "@/server/config/env";
import { getDbDialect, isDatabaseConfigured } from "@/server/db/pool";
import { handleApiError, privateJson } from "@/server/http/apiHelpers";
import { getEffectiveStorageMode } from "@/server/storage/privateStorage";

export async function GET() {
  try {
    const readiness = getBackendReadiness();
    let dbMode: "postgres" | "sqlite" | "unconfigured" = "unconfigured";
    let storageMode: "supabase" | "s3" | "local" | "unconfigured" = "unconfigured";

    if (isDatabaseConfigured()) {
      dbMode = getDbDialect();
    }
    try {
      storageMode = getEffectiveStorageMode();
    } catch {
      storageMode = "unconfigured";
    }

    const user = dbMode !== "unconfigured" ? await getCurrentUser() : null;

    return privateJson({
      user,
      readiness: {
        ...readiness,
        dbMode,
        storageMode,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
