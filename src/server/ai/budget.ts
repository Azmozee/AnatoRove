import { randomUUID } from "node:crypto";
import { AiBudgetExceededError } from "@/server/ai/provider";
import { getServerStudyConfig } from "@/server/config/env";
import { dbQuery, toNum, withTransaction } from "@/server/db/pool";
import {
  getQuotaDateString,
  getQuotaMonthString,
} from "@/server/quota/uploadQuota";

/**
 * Conservative USD per 1M token estimates for budget enforcement.
 * Actual billed rates should be verified against Google AI pricing for your tier.
 */
export function estimateModelCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const lower = model.toLowerCase();
  // Flash-Lite models (~$0.10/1M input, $0.40/1M output)
  if (lower.includes("flash-lite")) {
    return (inputTokens / 1_000_000) * 0.1 + (outputTokens / 1_000_000) * 0.4;
  }
  // Standard Flash / Vision models (~$0.30/1M input, $1.20/1M output)
  if (lower.includes("flash")) {
    return (inputTokens / 1_000_000) * 0.3 + (outputTokens / 1_000_000) * 1.2;
  }
  // Higher Pro tier fallback estimate (~$1.25/1M input, $5.00/1M output)
  return (inputTokens / 1_000_000) * 1.25 + (outputTokens / 1_000_000) * 5.0;
}

export interface AiBudgetReservation {
  jobId: string;
  usageId: string;
  model: string;
}

export async function reserveAiBudgetAndJob(input: {
  userId: string;
  jobType: "summary" | "question_bank" | "identification" | "vision_analysis";
  operation: string;
  documentIds: string[];
  model: string;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  idempotencyKey?: string;
}): Promise<AiBudgetReservation> {
  const cfg = getServerStudyConfig();
  const now = new Date();
  const nowIso = now.toISOString();
  const staleCutoffIso = new Date(
    now.getTime() - Math.max(cfg.geminiRequestTimeoutMs * 2, 120_000)
  ).toISOString();
  const usageDate = getQuotaDateString(now, cfg.quotaTimezone);
  const usageMonth = getQuotaMonthString(now, cfg.quotaTimezone);
  const reservedTokens = Math.max(
    500,
    input.estimatedInputTokens + input.estimatedOutputTokens
  );
  const estimatedCostUsd = estimateModelCostUsd(
    input.model,
    input.estimatedInputTokens,
    input.estimatedOutputTokens
  );

  return withTransaction(async (tx) => {
    // Clean up stale crashed AI jobs so a student is never permanently locked out
    await tx.query(
      `UPDATE ai_generation_jobs
       SET status = 'failed', error_message = 'Timed out before completion', completed_at = $2
       WHERE user_id = $1 AND status IN ('queued', 'running') AND job_type <> 'pdf_process' AND started_at < $3`,
      [input.userId, nowIso, staleCutoffIso]
    );

    // 1. Enforce max 1 active AI generation job per user
    const activeJobRes = await tx.query<{ cnt: number | string }>(
      `SELECT COUNT(*) AS cnt
       FROM ai_generation_jobs
       WHERE user_id = $1 AND status IN ('queued', 'running') AND job_type <> 'pdf_process'`,
      [input.userId]
    );
    if (toNum(activeJobRes.rows[0]?.cnt, 0) >= cfg.maxActiveAiJobsPerUser) {
      throw new AiBudgetExceededError(
        "ACTIVE_AI_JOB_EXISTS",
        "Another AI study generation is already in progress for your account. Please wait for it to finish before starting a new one."
      );
    }

    // 2. Enforce per-user daily token budget
    const userTokRes = await tx.query<{ used_tokens: number | string }>(
      `SELECT COALESCE(SUM(CASE WHEN status = 'completed' THEN input_tokens + output_tokens ELSE reserved_tokens END), 0) AS used_tokens
       FROM ai_usage_records
       WHERE user_id = $1 AND usage_date = $2 AND status IN ('reserved', 'completed')`,
      [input.userId, usageDate]
    );
    const userTokensUsed = toNum(userTokRes.rows[0]?.used_tokens, 0);
    if (userTokensUsed + reservedTokens > cfg.userDailyTokenBudget) {
      throw new AiBudgetExceededError(
        "USER_TOKEN_BUDGET_EXCEEDED",
        "You have reached today's fresh AI generation allowance. All your saved summaries and saved question banks remain fully available for unlimited practice."
      );
    }

    // 3. Enforce global daily USD spending cap
    const globalDayRes = await tx.query<{ total_usd: number | string }>(
      `SELECT COALESCE(SUM(estimated_cost_usd), 0) AS total_usd
       FROM ai_usage_records
       WHERE usage_date = $1 AND status IN ('reserved', 'completed')`,
      [usageDate]
    );
    if (
      toNum(globalDayRes.rows[0]?.total_usd, 0) + estimatedCostUsd >
      cfg.globalDailySpendCapUsd
    ) {
      throw new AiBudgetExceededError(
        "GLOBAL_DAILY_SPEND_EXCEEDED",
        "Fresh AI generation is temporarily paused for today due to service budget limits. Saved summaries and question banks remain available to study."
      );
    }

    // 4. Enforce global monthly USD spending cap
    const globalMonthRes = await tx.query<{ total_usd: number | string }>(
      `SELECT COALESCE(SUM(estimated_cost_usd), 0) AS total_usd
       FROM ai_usage_records
       WHERE usage_month = $1 AND status IN ('reserved', 'completed')`,
      [usageMonth]
    );
    if (
      toNum(globalMonthRes.rows[0]?.total_usd, 0) + estimatedCostUsd >
      cfg.globalMonthlySpendCapUsd
    ) {
      throw new AiBudgetExceededError(
        "GLOBAL_MONTHLY_SPEND_EXCEEDED",
        "Fresh AI generation is temporarily paused this month due to service budget limits. Saved summaries and question banks remain available to study."
      );
    }

    const jobId = randomUUID();
    const usageId = randomUUID();

    await tx.query(
      `INSERT INTO ai_generation_jobs (
         id, user_id, job_type, idempotency_key, status, document_ids, payload_json, attempts, started_at, created_at
       )
       VALUES ($1, $2, $3, $4, 'running', $5, $6, 1, $7, $7)`,
      [
        jobId,
        input.userId,
        input.jobType,
        input.idempotencyKey ?? null,
        JSON.stringify(input.documentIds),
        JSON.stringify({ operation: input.operation }),
        nowIso,
      ]
    );

    await tx.query(
      `INSERT INTO ai_usage_records (
         id, user_id, job_id, provider, model, operation, status,
         reserved_tokens, input_tokens, output_tokens, estimated_cost_usd,
         usage_date, usage_month, created_at
       )
       VALUES ($1, $2, $3, 'gemini', $4, $5, 'reserved', $6, 0, 0, $7, $8, $9, $10)`,
      [
        usageId,
        input.userId,
        jobId,
        input.model,
        input.operation,
        reservedTokens,
        estimatedCostUsd,
        usageDate,
        usageMonth,
        nowIso,
      ]
    );

    return { jobId, usageId, model: input.model };
  });
}

export async function reconcileAiBudgetAndJob(
  reservation: AiBudgetReservation,
  actual: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    resultId?: string | null;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  const actualCost = estimateModelCostUsd(
    actual.model,
    actual.inputTokens,
    actual.outputTokens
  );

  await dbQuery(
    `UPDATE ai_usage_records
     SET status = 'completed',
         model = $2,
         input_tokens = $3,
         output_tokens = $4,
         estimated_cost_usd = $5,
         latency_ms = $6
     WHERE id = $1`,
    [
      reservation.usageId,
      actual.model,
      actual.inputTokens,
      actual.outputTokens,
      actualCost,
      actual.latencyMs,
    ]
  );

  await dbQuery(
    `UPDATE ai_generation_jobs
     SET status = 'completed', result_id = $2, completed_at = $3
     WHERE id = $1`,
    [reservation.jobId, actual.resultId ?? null, nowIso]
  );
}

export async function releaseAiBudgetAndJob(
  reservation: AiBudgetReservation,
  errorMessage: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  await dbQuery(
    `UPDATE ai_usage_records
     SET status = 'released', estimated_cost_usd = 0
     WHERE id = $1 AND status = 'reserved'`,
    [reservation.usageId]
  );
  await dbQuery(
    `UPDATE ai_generation_jobs
     SET status = 'failed', error_message = $2, completed_at = $3
     WHERE id = $1`,
    [reservation.jobId, errorMessage.slice(0, 400), nowIso]
  );
}
