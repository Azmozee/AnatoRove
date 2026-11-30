import { NextRequest } from "next/server";
import { z } from "zod";
import {
  buildSessionCookieHeader,
  createSessionForUser,
  registerUser,
} from "@/server/auth/session";
import { handleApiError, privateJson } from "@/server/http/apiHelpers";
import { checkRateLimit, extractClientIp } from "@/server/security/rateLimit";

const RegisterSchema = z.object({
  email: z.string().trim().email().max(160),
  displayName: z.string().trim().min(2).max(80),
  password: z.string().min(8).max(128),
  aiDisclosureAccepted: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ip = extractClientIp(req.headers);
    const limit = await checkRateLimit(`auth:register:${ip}`, 10, 600);
    if (!limit.allowed) {
      return privateJson(
        {
          error: "Too many registration attempts. Please try again shortly.",
          code: "RATE_LIMITED",
        },
        429,
        { "Retry-After": String(limit.retryAfterSeconds) }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Please provide a valid email, name, and 8+ character password.",
          code: "INVALID_INPUT",
        },
        400
      );
    }

    const user = await registerUser(parsed.data);
    const { rawToken, expiresAt } = await createSessionForUser(user.id, {
      ip,
      userAgent: req.headers.get("user-agent"),
    });

    const response = privateJson({ user }, 201);
    response.cookies.set(buildSessionCookieHeader(rawToken, expiresAt));
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Registration failed.";
    if (/already exists/i.test(msg)) {
      return privateJson({ error: msg, code: "EMAIL_EXISTS" }, 409);
    }
    return handleApiError(err);
  }
}
