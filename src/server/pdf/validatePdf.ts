import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { getServerStudyConfig } from "@/server/config/env";

export interface PdfValidationSuccess {
  valid: true;
  pageCount: number;
  sha256Hash: string;
  byteLength: number;
  warnings: string[];
}

export interface PdfValidationFailure {
  valid: false;
  code:
    | "INVALID_MIME"
    | "INVALID_SIGNATURE"
    | "EMPTY_FILE"
    | "FILE_TOO_LARGE"
    | "ENCRYPTED_PDF"
    | "CORRUPTED_PDF"
    | "PAGE_LIMIT_EXCEEDED"
    | "ACTIVE_EXECUTABLE_CONTENT";
  error: string;
}

export type PdfValidationResult = PdfValidationSuccess | PdfValidationFailure;

const DANGEROUS_PDF_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "embedded_javascript", regex: /\/JavaScript\b/i },
  { label: "js_action", regex: /\/JS\s*(\(|<|\d+\s+\d+\s+R)/i },
  { label: "launch_action", regex: /\/Launch\b/i },
  { label: "open_action_script", regex: /\/OpenAction[\s\S]{0,120}\/(JavaScript|JS|Launch)\b/i },
];

/**
 * Validates an uploaded PDF buffer on the server before accepting or consuming quota.
 * Checks MIME type, %PDF- signature, size cap, dangerous active script/launch actions,
 * structural integrity via pdf-lib, encryption status, and 500-page cap.
 */
export async function validateUploadedPdf(input: {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}): Promise<PdfValidationResult> {
  const cfg = getServerStudyConfig();
  const { buffer, filename, mimeType } = input;

  const lowerName = filename.trim().toLowerCase();
  const normalizedMime = mimeType.trim().toLowerCase();
  const allowedMime =
    normalizedMime === "application/pdf" ||
    normalizedMime === "application/x-pdf" ||
    (normalizedMime === "application/octet-stream" && lowerName.endsWith(".pdf")) ||
    (normalizedMime === "" && lowerName.endsWith(".pdf"));

  if (!allowedMime || !lowerName.endsWith(".pdf")) {
    return {
      valid: false,
      code: "INVALID_MIME",
      error: "Only PDF files (.pdf) are supported.",
    };
  }

  if (buffer.byteLength === 0) {
    return {
      valid: false,
      code: "EMPTY_FILE",
      error: "The uploaded PDF file is empty.",
    };
  }

  if (buffer.byteLength > cfg.maxPdfSizeBytes) {
    const maxMb = Math.round(cfg.maxPdfSizeBytes / (1024 * 1024));
    return {
      valid: false,
      code: "FILE_TOO_LARGE",
      error: `PDF exceeds the maximum file size of ${maxMb} MB.`,
    };
  }

  // PDF spec allows %PDF- header within the first 1024 bytes
  const headerSlice = buffer.subarray(0, Math.min(1024, buffer.byteLength)).toString("latin1");
  if (!headerSlice.includes("%PDF-")) {
    return {
      valid: false,
      code: "INVALID_SIGNATURE",
      error: "Invalid file signature. The file does not appear to be a genuine PDF document.",
    };
  }

  // Scan raw PDF dictionary tokens for embedded JavaScript / Launch executable actions
  const rawLatin1 = buffer.toString("latin1");
  for (const rule of DANGEROUS_PDF_PATTERNS) {
    if (rule.regex.test(rawLatin1)) {
      return {
        valid: false,
        code: "ACTIVE_EXECUTABLE_CONTENT",
        error:
          "This PDF contains active JavaScript or executable launch actions and was rejected for security.",
      };
    }
  }

  let pageCount = 0;
  const warnings: string[] = [];

  try {
    const pdfDoc = await PDFDocument.load(buffer, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
    pageCount = pdfDoc.getPageCount();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt/i.test(msg)) {
      return {
        valid: false,
        code: "ENCRYPTED_PDF",
        error:
          "Password-protected or encrypted PDFs cannot be processed. Please upload an unlocked lecture PDF.",
      };
    }
    return {
      valid: false,
      code: "CORRUPTED_PDF",
      error:
        "This PDF appears corrupted or malformed and could not be read safely.",
    };
  }

  if (pageCount < 1) {
    return {
      valid: false,
      code: "CORRUPTED_PDF",
      error: "This PDF has zero readable pages.",
    };
  }

  if (pageCount > cfg.maxPdfPages) {
    return {
      valid: false,
      code: "PAGE_LIMIT_EXCEEDED",
      error: `This PDF has ${pageCount} pages, which exceeds the ${cfg.maxPdfPages}-page limit.`,
    };
  }

  const sha256Hash = createHash("sha256").update(buffer).digest("hex");

  return {
    valid: true,
    pageCount,
    sha256Hash,
    byteLength: buffer.byteLength,
    warnings,
  };
}
