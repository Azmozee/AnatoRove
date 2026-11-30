import { NextResponse } from "next/server";
import type { AuthUser } from "@/domain/study/types";
import {
  AiBudgetExceededError,
  AiProviderNotConfiguredError,
} from "@/server/ai/provider";
import { getCurrentUser } from "@/server/auth/session";
import { DatabaseNotConfiguredError } from "@/server/db/pool";
import { QuotaExceededError } from "@/server/quota/uploadQuota";
import { redactForSafeLog } from "@/server/security/sanitize";
import { StorageNotConfiguredError } from "@/server/storage/privateStorage";

export function privateJson(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      ...extraHeaders,
    },
  });
}

export async function requireAuthenticatedUser(): Promise<
  { ok: true; user: AuthUser } | { ok: false; response: NextResponse }
> {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return {
        ok: false,
        response: privateJson(
          { error: "Authentication required. Please sign in to continue.", code: "UNAUTHORIZED" },
          401
        ),
      };
    }
    return { ok: true, user };
  } catch (err) {
    return {
      ok: false,
      response: handleApiError(err),
    };
  }
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof QuotaExceededError) {
    return privateJson(
      { error: err.message, code: err.code },
      err.statusCode
    );
  }
  if (err instanceof AiBudgetExceededError) {
    return privateJson(
      { error: err.message, code: err.code },
      429
    );
  }
  if (err instanceof AiProviderNotConfiguredError) {
    return privateJson(
      { error: err.message, code: "AI_NOT_CONFIGURED" },
      503
    );
  }
  if (err instanceof DatabaseNotConfiguredError) {
    return privateJson(
      { error: err.message, code: "DATABASE_NOT_CONFIGURED" },
      503
    );
  }
  if (err instanceof StorageNotConfiguredError) {
    return privateJson(
      { error: err.message, code: "STORAGE_NOT_CONFIGURED" },
      503
    );
  }

  const rawMsg = err instanceof Error ? err.message : "Internal server error";
  const safeMsg = redactForSafeLog(rawMsg);
  return privateJson(
    { error: safeMsg, code: "INTERNAL_ERROR" },
    500
  );
}
