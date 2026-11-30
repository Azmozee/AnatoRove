import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { AuthUser } from "@/domain/study/types";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { getServerStudyConfig } from "@/server/config/env";
import { dbQuery, toNum } from "@/server/db/pool";
import { hashIp } from "@/server/security/sanitize";

export const SESSION_COOKIE_NAME = "anatorove_session";

interface DbUserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: "student" | "admin";
  storage_quota_bytes: number | string;
  ai_disclosure_accepted_at: string | Date | null;
  created_at: string | Date;
}

function toIsoStringOrNull(val: string | Date | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function mapUserRow(row: DbUserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role === "admin" ? "admin" : "student",
    storageQuotaBytes: toNum(row.storage_quota_bytes, 1073741824),
    aiDisclosureAcceptedAt: toIsoStringOrNull(row.ai_disclosure_accepted_at),
    createdAt: toIsoStringOrNull(row.created_at) ?? new Date().toISOString(),
  };
}

export function hashSessionToken(rawToken: string): string {
  const cfg = getServerStudyConfig();
  return createHmac("sha256", cfg.sessionSecret)
    .update(rawToken)
    .digest("hex");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export async function registerUser(input: {
  email: string;
  displayName: string;
  password: string;
  aiDisclosureAccepted?: boolean;
}): Promise<AuthUser> {
  const email = input.email.trim();
  const normalized = normalizeEmail(email);
  const displayName = input.displayName.trim().slice(0, 80);

  if (!validateEmail(email)) {
    throw new Error("Please enter a valid email address.");
  }
  if (displayName.length < 2) {
    throw new Error("Display name must be at least 2 characters.");
  }
  if (input.password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }

  const existing = await dbQuery<{ id: string }>(
    "SELECT id FROM users WHERE email_normalized = $1",
    [normalized]
  );
  if (existing.rows.length > 0) {
    throw new Error("An account with this email already exists.");
  }

  const cfg = getServerStudyConfig();
  const passwordHash = await hashPassword(input.password);
  const userId = randomUUID();
  const nowIso = new Date().toISOString();
  const disclosureAt = input.aiDisclosureAccepted ? nowIso : null;

  const inserted = await dbQuery<DbUserRow>(
    `INSERT INTO users (id, email, email_normalized, display_name, password_hash, role, storage_quota_bytes, ai_disclosure_accepted_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'student', $6, $7, $8, $8)
     RETURNING id, email, display_name, password_hash, role, storage_quota_bytes, ai_disclosure_accepted_at, created_at`,
    [
      userId,
      email,
      normalized,
      displayName,
      passwordHash,
      cfg.userStorageQuotaBytes,
      disclosureAt,
      nowIso,
    ]
  );

  return mapUserRow(inserted.rows[0]);
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<AuthUser | null> {
  const normalized = normalizeEmail(email);
  const res = await dbQuery<DbUserRow>(
    `SELECT id, email, display_name, password_hash, role, storage_quota_bytes, ai_disclosure_accepted_at, created_at
     FROM users WHERE email_normalized = $1`,
    [normalized]
  );
  if (res.rows.length === 0) return null;

  const userRow = res.rows[0];
  const ok = await verifyPassword(password, userRow.password_hash);
  if (!ok) return null;

  return mapUserRow(userRow);
}

export async function createSessionForUser(
  userId: string,
  meta?: { ip?: string | null; userAgent?: string | null }
): Promise<{ rawToken: string; expiresAt: Date }> {
  const cfg = getServerStudyConfig();
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const sessionId = randomUUID();
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + cfg.sessionTtlDays * 24 * 60 * 60 * 1000
  );

  await dbQuery(
    `INSERT INTO user_sessions (id, user_id, token_hash, expires_at, ip_hash, user_agent, created_at, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
    [
      sessionId,
      userId,
      tokenHash,
      expiresAt.toISOString(),
      hashIp(meta?.ip),
      meta?.userAgent ? meta.userAgent.slice(0, 240) : null,
      now.toISOString(),
    ]
  );

  return { rawToken, expiresAt };
}

export async function revokeSessionByRawToken(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await dbQuery("DELETE FROM user_sessions WHERE token_hash = $1", [tokenHash]);
}

export async function getUserBySessionToken(
  rawToken: string | null | undefined
): Promise<AuthUser | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = new Date().toISOString();

  const res = await dbQuery<
    DbUserRow & { session_id: string; expires_at: string | Date }
  >(
    `SELECT u.id, u.email, u.display_name, u.password_hash, u.role, u.storage_quota_bytes,
            u.ai_disclosure_accepted_at, u.created_at, s.id AS session_id, s.expires_at
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1`,
    [tokenHash]
  );

  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  const expMs = new Date(row.expires_at).getTime();
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    await dbQuery("DELETE FROM user_sessions WHERE id = $1", [row.session_id]);
    return null;
  }

  // Opportunistically update last_seen_at without blocking response on error
  dbQuery("UPDATE user_sessions SET last_seen_at = $2 WHERE id = $1", [
    row.session_id,
    nowIso,
  ]).catch(() => {});

  return mapUserRow(row);
}

export function buildSessionCookieHeader(
  rawToken: string,
  expiresAt: Date
): {
  name: string;
  value: string;
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  path: string;
  expires: Date;
} {
  return {
    name: SESSION_COOKIE_NAME,
    value: rawToken,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getUserBySessionToken(token);
}

export async function acceptAiDisclosure(userId: string): Promise<string> {
  const nowIso = new Date().toISOString();
  await dbQuery(
    "UPDATE users SET ai_disclosure_accepted_at = $2, updated_at = $2 WHERE id = $1",
    [userId, nowIso]
  );
  return nowIso;
}
