export class AiProviderNotConfiguredError extends Error {
  constructor() {
    super(
      "Gemini API key is not configured on the server. Saved summaries and saved question banks remain available."
    );
    this.name = "AiProviderNotConfiguredError";
  }
}

export class AiBudgetExceededError extends Error {
  public readonly code:
    | "USER_TOKEN_BUDGET_EXCEEDED"
    | "GLOBAL_DAILY_SPEND_EXCEEDED"
    | "GLOBAL_MONTHLY_SPEND_EXCEEDED"
    | "ACTIVE_AI_JOB_EXISTS";

  constructor(
    code:
      | "USER_TOKEN_BUDGET_EXCEEDED"
      | "GLOBAL_DAILY_SPEND_EXCEEDED"
      | "GLOBAL_MONTHLY_SPEND_EXCEEDED"
      | "ACTIVE_AI_JOB_EXISTS",
    message: string
  ) {
    super(message);
    this.name = "AiBudgetExceededError";
    this.code = code;
  }
}

export interface StructuredAiRequest {
  systemInstruction: string;
  userPrompt: string;
  modelTier?: "default" | "vision";
  maxOutputTokens?: number;
  temperature?: number;
  responseJsonSchema?: Record<string, unknown>;
  images?: Array<{
    mimeType: string;
    dataBase64: string;
  }>;
}

export interface StructuredAiResponse<T = unknown> {
  data: T;
  model: string;
  provider: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface StudyAiProvider {
  readonly name: string;
  isConfigured(): boolean;
  generateStructuredJson<T = unknown>(
    request: StructuredAiRequest
  ): Promise<StructuredAiResponse<T>>;
}
