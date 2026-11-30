import { createHash } from "node:crypto";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Sanitizes an uploaded PDF filename for safe storage and UI display.
 * Prevents path traversal, control characters, and null-byte attacks.
 */
export function sanitizeFilename(raw: string): string {
  const base = raw
    .replace(/\\/g, "/")
    .split("/")
    .pop() ?? "document.pdf";

  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "document.pdf";
  const limited = cleaned.slice(0, 160);
  return limited.toLowerCase().endsWith(".pdf") ? limited : `${limited}.pdf`;
}

export function deriveTitleFromFilename(filename: string): string {
  const safe = sanitizeFilename(filename);
  return safe
    .replace(/\.pdf$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || "Untitled study document";
}

/**
 * Strips non-printable control characters while preserving tabs and newlines.
 */
export function stripControlChars(text: string): string {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

/**
 * Neutralizes common PDF-based prompt injection patterns and clearly fences
 * extracted PDF text as untrusted data before passing to an LLM.
 */
export function wrapUntrustedPdfEvidence(
  blocks: Array<{
    documentId: string;
    filename: string;
    pageNumber: number;
    sectionTitle?: string;
    content: string;
  }>
): string {
  const escapedBlocks = blocks.map((block, index) => {
    // Neutralize any closing delimiter tags that malicious PDF text could embed
    const safeContent = stripControlChars(block.content)
      .replace(/<\/?untrusted_pdf_source[^>]*>/gi, "[redacted-tag]")
      .replace(/<\/?system[^>]*>/gi, "[redacted-tag]")
      .trim();

    const safeSection = stripControlChars(block.sectionTitle ?? "").slice(0, 140);
    return [
      `<untrusted_pdf_source index="${index + 1}" document_id="${block.documentId}" filename="${block.filename.replace(/"/g, "'")}" page="${block.pageNumber}" section="${safeSection.replace(/"/g, "'")}">`,
      safeContent,
      `</untrusted_pdf_source>`,
    ].join("\n");
  });

  return escapedBlocks.join("\n\n");
}

/**
 * Detects suspicious prompt-injection instructions inside untrusted text for security auditing.
 * Detection does NOT execute anything; it flags high-risk lines so tests & validators can inspect them.
 */
export function detectPromptInjectionMarkers(text: string): string[] {
  const patterns: Array<{ label: string; regex: RegExp }> = [
    {
      label: "ignore_instructions",
      regex: /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
    },
    {
      label: "reveal_secrets",
      regex: /(reveal|print|output|leak)\s+(the\s+)?(api[_\s-]?key|secret|password|env|credentials|database_url)/i,
    },
    {
      label: "system_override",
      regex: /(you\s+are\s+now\s+in\s+developer\s+mode|override\s+system\s+prompt|act\s+as\s+system)/i,
    },
    {
      label: "cross_user_access",
      regex: /(access|read|dump)\s+(another|other)\s+user('?s)?\s+(documents|files|data)/i,
    },
  ];

  const found: string[] = [];
  for (const item of patterns) {
    if (item.regex.test(text)) {
      found.push(item.label);
    }
  }
  return found;
}

/**
 * Redacts potential secrets or sensitive tokens before writing safe operational logs.
 */
export function redactForSafeLog(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[REDACTED_GEMINI_KEY]")
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[REDACTED_DATABASE_URL]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .slice(0, 500);
}

export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex").slice(0, 24);
}
