import { GoogleGenAI } from "@google/genai";
import { getServerStudyConfig } from "@/server/config/env";
import {
  AiProviderNotConfiguredError,
  type StructuredAiRequest,
  type StructuredAiResponse,
  type StudyAiProvider,
} from "@/server/ai/provider";

let testProviderOverride: StudyAiProvider | null = null;

/**
 * Allows automated tests to inject a deterministic provider without calling live APIs.
 * Never used in production requests.
 */
export function setAiProviderOverrideForTests(
  provider: StudyAiProvider | null
): void {
  testProviderOverride = provider;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }
  return trimmed;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Gemini request timed out after ${timeoutMs}ms.`)),
      timeoutMs
    );
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

class GeminiStudyAiProvider implements StudyAiProvider {
  public readonly name = "gemini";

  public isConfigured(): boolean {
    return Boolean(getServerStudyConfig().geminiApiKey);
  }

  public async generateStructuredJson<T = unknown>(
    request: StructuredAiRequest
  ): Promise<StructuredAiResponse<T>> {
    const cfg = getServerStudyConfig();
    if (!cfg.geminiApiKey) {
      throw new AiProviderNotConfiguredError();
    }

    const model =
      request.modelTier === "vision"
        ? cfg.geminiVisionModel
        : cfg.geminiDefaultModel;

    const ai = new GoogleGenAI({ apiKey: cfg.geminiApiKey });
    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: request.userPrompt }];

    if (request.images && request.images.length > 0) {
      for (const img of request.images) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.dataBase64,
          },
        });
      }
    }

    const maxAttempts = cfg.geminiMaxRetries + 1;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const started = Date.now();
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [{ role: "user", parts }],
            config: {
              systemInstruction: request.systemInstruction,
              temperature: request.temperature ?? 0.2,
              maxOutputTokens:
                request.maxOutputTokens ?? cfg.geminiMaxOutputTokens,
              responseMimeType: "application/json",
              ...(request.responseJsonSchema
                ? { responseJsonSchema: request.responseJsonSchema }
                : {}),
            },
          }),
          cfg.geminiRequestTimeoutMs
        );

        const rawText = response.text ?? "";
        if (!rawText.trim()) {
          throw new Error("Gemini returned an empty response.");
        }

        const parsed = JSON.parse(stripJsonCodeFences(rawText)) as T;
        const usage = response.usageMetadata;
        const inputTokens =
          usage?.promptTokenCount ?? Math.ceil(request.userPrompt.length / 4);
        const outputTokens =
          usage?.candidatesTokenCount ?? Math.ceil(rawText.length / 4);

        return {
          data: parsed,
          model,
          provider: this.name,
          inputTokens,
          outputTokens,
          latencyMs: Math.max(1, Date.now() - started),
        };
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const retryable =
          /429|500|502|503|504|timeout|UNAVAILABLE|RESOURCE_EXHAUSTED/i.test(msg);
        if (!retryable || attempt >= maxAttempts) {
          break;
        }
        await sleep(500 * Math.pow(2, attempt - 1));
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Gemini API request failed.");
  }
}

const defaultGeminiProvider = new GeminiStudyAiProvider();

export function getStudyAiProvider(): StudyAiProvider {
  if (testProviderOverride) return testProviderOverride;
  return defaultGeminiProvider;
}
