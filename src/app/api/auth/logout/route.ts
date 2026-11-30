import { cookies } from "next/headers";
import {
  revokeSessionByRawToken,
  SESSION_COOKIE_NAME,
} from "@/server/auth/session";
import { handleApiError, privateJson } from "@/server/http/apiHelpers";

export async function POST() {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      await revokeSessionByRawToken(rawToken);
    }
    const response = privateJson({ ok: true }, 200);
    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
