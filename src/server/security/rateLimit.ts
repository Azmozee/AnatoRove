import { dbQuery, toNum } from "@/server/db/pool";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Lightweight database-backed fixed-window rate limiter.
 * Works identically on PostgreSQL and local SQLite without requiring Redis.
 */
export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowStartIso = new Date(now).toISOString();
  const cutoffIso = new Date(now - windowSeconds * 1000).toISOString();

  const existing = await dbQuery<{
    bucket_key: string;
    window_start: string;
    request_count: number;
  }>(
    "SELECT bucket_key, window_start, request_count FROM rate_limit_buckets WHERE bucket_key = $1",
    [bucketKey]
  );

  if (existing.rows.length === 0) {
    await dbQuery(
      `INSERT INTO rate_limit_buckets (bucket_key, window_start, request_count)
       VALUES ($1, $2, 1)
       ON CONFLICT (bucket_key) DO UPDATE SET window_start = $2, request_count = 1`,
      [bucketKey, windowStartIso]
    );
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: 0,
    };
  }

  const row = existing.rows[0];
  const rowWindowMs = new Date(row.window_start).getTime();
  if (!Number.isFinite(rowWindowMs) || row.window_start <= cutoffIso) {
    await dbQuery(
      `UPDATE rate_limit_buckets SET window_start = $2, request_count = 1 WHERE bucket_key = $1`,
      [bucketKey, windowStartIso]
    );
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: 0,
    };
  }

  const currentCount = toNum(row.request_count, 0);
  if (currentCount >= maxRequests) {
    const resetMs = rowWindowMs + windowSeconds * 1000;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  await dbQuery(
    `UPDATE rate_limit_buckets SET request_count = request_count + 1 WHERE bucket_key = $1`,
    [bucketKey]
  );

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - (currentCount + 1)),
    retryAfterSeconds: 0,
  };
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}
