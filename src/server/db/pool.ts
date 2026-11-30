import { Pool, type QueryResult, type QueryResultRow } from "pg";
import { getServerStudyConfig } from "@/server/config/env";
import {
  getLocalSqliteDb,
  runSqliteQuery,
} from "@/server/db/sqliteLocal";

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "PostgreSQL DATABASE_URL is not configured. Copy .env.example to .env.local, set DATABASE_URL, and run npm run db:migrate."
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

export type DbDialect = "postgres" | "sqlite";

export interface DbClientLike {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
}

declare global {
  var __anatorovePgPool: Pool | undefined;
}

export function isLocalSqliteFallbackAllowed(): boolean {
  if (process.env.STUDY_DB_MODE === "sqlite") return true;
  if (process.env.ALLOW_LOCAL_STUDY_DB === "false") return false;
  if (process.env.ALLOW_LOCAL_STUDY_DB === "true") return true;
  return process.env.NODE_ENV !== "production";
}

export function getDbDialect(): DbDialect {
  const cfg = getServerStudyConfig();
  if (cfg.databaseUrl && process.env.STUDY_DB_MODE !== "sqlite") {
    return "postgres";
  }
  if (isLocalSqliteFallbackAllowed()) {
    return "sqlite";
  }
  throw new DatabaseNotConfiguredError();
}

export function isDatabaseConfigured(): boolean {
  const cfg = getServerStudyConfig();
  if (cfg.databaseUrl && process.env.STUDY_DB_MODE !== "sqlite") return true;
  return isLocalSqliteFallbackAllowed();
}

export function isPostgresConfigured(): boolean {
  return Boolean(getServerStudyConfig().databaseUrl) && process.env.STUDY_DB_MODE !== "sqlite";
}

export function getPool(): Pool {
  const cfg = getServerStudyConfig();
  if (!cfg.databaseUrl) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalThis.__anatorovePgPool) {
    globalThis.__anatorovePgPool = new Pool({
      connectionString: cfg.databaseUrl,
      ssl: cfg.databaseSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalThis.__anatorovePgPool;
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<{ rows: T[]; rowCount: number }> {
  const dialect = getDbDialect();
  if (dialect === "sqlite") {
    return runSqliteQuery<T>(text, params);
  }
  const pool = getPool();
  const res: QueryResult<T> = await pool.query<T>(text, params);
  return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
}

let sqliteTxDepth = 0;

export async function withTransaction<T>(
  fn: (client: DbClientLike) => Promise<T>
): Promise<T> {
  const dialect = getDbDialect();
  if (dialect === "sqlite") {
    const db = getLocalSqliteDb();
    const savepoint = sqliteTxDepth > 0 ? `sp_${sqliteTxDepth}` : null;
    sqliteTxDepth += 1;
    try {
      if (savepoint) {
        db.exec(`SAVEPOINT ${savepoint}`);
      } else {
        db.exec("BEGIN IMMEDIATE");
      }

      const clientLike: DbClientLike = {
        async query<R extends QueryResultRow = QueryResultRow>(
          text: string,
          params?: unknown[]
        ) {
          return runSqliteQuery<R>(text, params);
        },
      };

      const result = await fn(clientLike);

      if (savepoint) {
        db.exec(`RELEASE SAVEPOINT ${savepoint}`);
      } else {
        db.exec("COMMIT");
      }
      return result;
    } catch (error) {
      try {
        if (savepoint) {
          db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        } else {
          db.exec("ROLLBACK");
        }
      } catch {
        // Ignore rollback errors if transaction already aborted
      }
      throw error;
    } finally {
      sqliteTxDepth = Math.max(0, sqliteTxDepth - 1);
    }
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const clientLike: DbClientLike = {
      async query<R extends QueryResultRow = QueryResultRow>(
        text: string,
        params?: unknown[]
      ) {
        const res = await client.query<R>(text, params);
        return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
      },
    };
    const result = await fn(clientLike);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors after fatal connection drop
    }
    throw error;
  } finally {
    client.release();
  }
}

export function parseJsonColumn<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

export function toBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

export function toNum(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}
