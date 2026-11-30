import { NextRequest } from "next/server";
import { z } from "zod";
import {
  authenticateUser,
  buildSessionCookieHeader,
  createSessionForUser,
} from "@/server/auth/session";
import { handleApiError, privateJson } from "@/server/http/apiHelpers";
import { checkRateLimit, extractClientIp } from "@/server/security/rateLimit";

const LoginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

export async function POST(req: NextRequest) {
  try {
    const ip = extractClientIp(req.headers);
    const limit = await checkRateLimit(`auth:login:${ip}`, 20, 300);
    if (!limit.allowed) {
      return privateJson(
        {
          error: "Too many sign-in attempts. Please wait a few minutes.",
          code: "RATE_LIMITED",
        },
        429,
        { "Retry-After": String(limit.retryAfterSeconds) }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return privateJson(
        { error: "Please enter a valid email and password.", code: "INVALID_INPUT" },
        400
      );
    }

    const user = await authenticateUser(parsed.data.email, parsed.data.password);
    if (!user) {
      return privateJson(
        { error: "Invalid email or password.", code: "INVALID_CREDENTIALS" },
        401
      );
    }

    const { rawToken, expiresAt } = await createSessionForUser(user.id, {
      ip,
      userAgent: req.headers.get("user-agent"),
    });

    const response = privateJson({ user }, 200);
    response.cookies.set(buildSessionCookieHeader(rawToken, expiresAt));
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
