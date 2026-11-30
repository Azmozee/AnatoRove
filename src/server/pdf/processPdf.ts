import { randomUUID } from "node:crypto";
import type { DocumentTocEntry } from "@/domain/study/types";
import { getServerStudyConfig } from "@/server/config/env";
import { dbQuery } from "@/server/db/pool";
import {
  extractEmbeddedPdfImages,
  type ExtractedPdfImage,
} from "@/server/pdf/imageExtractor";
import { redactForSafeLog, stripControlChars } from "@/server/security/sanitize";
import {
  buildFigureStorageKey,
  getPrivateObjectBuffer,
  putPrivateObject,
} from "@/server/storage/privateStorage";

interface PageTextExtract {
  pageNumber: number;
  text: string;
  headingHint: string | null;
  tables: Array<{ rows: string[][] }>;
  captions: Array<{ label: string; caption: string; nearbyText: string }>;
  extractionMethod: "text" | "ocr" | "mixed" | "empty";
}

interface TextItemLike {
  str?: string;
  transform?: number[];
  height?: number;
  hasEOL?: boolean;
}

const MAX_CONCURRENT_JOBS = 2;
const pendingQueue: Array<{ documentId: string; userId: string }> = [];
const activeDocumentIds = new Set<string>();

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function detectHeadingsAndLines(items: TextItemLike[]): {
  lines: Array<{ text: string; fontSize: number; y: number }>;
  fullText: string;
} {
  const rawLines: Array<{ y: number; fontSize: number; parts: string[] }> = [];

  for (const item of items) {
    const str = stripControlChars(item.str ?? "");
    if (!str) continue;
    const y = Math.round(item.transform?.[5] ?? 0);
    const fontSize = Math.abs(item.height || item.transform?.[0] || 11);

    const last = rawLines[rawLines.length - 1];
    if (last && Math.abs(last.y - y) <= 3) {
      last.parts.push(str);
      last.fontSize = Math.max(last.fontSize, fontSize);
    } else {
      rawLines.push({ y, fontSize, parts: [str] });
    }
  }

  const lines = rawLines
    .map((line) => ({
      text: line.parts.join(" ").replace(/\s+/g, " ").trim(),
      fontSize: line.fontSize,
      y: line.y,
    }))
    .filter((l) => l.text.length > 0);

  return {
    lines,
    fullText: lines.map((l) => l.text).join("\n"),
  };
}

function extractSimpleTables(lines: Array<{ text: string }>): Array<{ rows: string[][] }> {
  const tables: Array<{ rows: string[][] }> = [];
  let currentRows: string[][] = [];

  for (const line of lines) {
    // Heuristic: lines containing multiple tab/pipe/multi-space column breaks
    const cells = line.text
      .split(/\t|\s*\|\s*|\s{3,}/)
      .map((c) => c.trim())
      .filter(Boolean);

    if (cells.length >= 2 && cells.length <= 8 && line.text.length < 220) {
      currentRows.push(cells);
    } else {
      if (currentRows.length >= 3) {
        tables.push({ rows: currentRows.slice(0, 30) });
      }
      currentRows = [];
    }
  }
  if (currentRows.length >= 3) {
    tables.push({ rows: currentRows.slice(0, 30) });
  }
  return tables.slice(0, 5);
}

function extractCaptionsFromText(
  lines: Array<{ text: string }>
): Array<{ label: string; caption: string; nearbyText: string }> {
  const captions: Array<{ label: string; caption: string; nearbyText: string }> = [];
  const figRegex = /^(Fig(?:ure)?\.?\s*\d+[A-Za-z0-9.\-]*|Plate\s+\d+|Diagram\s+\d+|Table\s+\d+)\s*[:.\-–]?\s*(.*)$/i;

  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].text.match(figRegex);
    if (!match) continue;
    const label = match[1].trim();
    if (/^table/i.test(label)) continue;
    const captionLine = [match[2]?.trim(), lines[i + 1]?.text]
      .filter(Boolean)
      .join(" ")
      .slice(0, 360);
    const nearby = lines
      .slice(Math.max(0, i - 2), Math.min(lines.length, i + 4))
      .map((l) => l.text)
      .join(" ")
      .slice(0, 600);

    captions.push({
      label,
      caption: captionLine || lines[i].text,
      nearbyText: nearby,
    });
  }
  return captions;
}

function pickHeadingFromLines(
  lines: Array<{ text: string; fontSize: number }>
): string | null {
  if (lines.length === 0) return null;
  const sizes = lines.map((l) => l.fontSize).sort((a, b) => a - b);
  const medianSize = sizes[Math.floor(sizes.length / 2)] || 11;

  for (const line of lines.slice(0, 8)) {
    const text = line.text.trim();
    if (text.length < 4 || text.length > 110) continue;
    if (/^page\s+\d+$/i.test(text) || /^\d+$/.test(text)) continue;

    const looksLikeChapter =
      /^(chapter|unit|section|part|lecture|module|\d+(\.\d+)?)\b/i.test(text);
    const isLargerFont = line.fontSize >= medianSize * 1.18;
    const isAllCapsHeading =
      text.length >= 5 &&
      text.length <= 70 &&
      text === text.toUpperCase() &&
      /[A-Z]{3,}/.test(text);

    if (looksLikeChapter || isLargerFont || isAllCapsHeading) {
      return text;
    }
  }
  return null;
}

function extractCandidateTopics(
  toc: DocumentTocEntry[],
  pages: PageTextExtract[]
): string[] {
  const topics: string[] = [];
  const seen = new Set<string>();

  for (const entry of toc) {
    const clean = entry.title.replace(/^\d+[\.\d\s\-:)]*/, "").trim();
    const key = clean.toLowerCase();
    if (clean.length >= 3 && clean.length <= 80 && !seen.has(key)) {
      seen.add(key);
      topics.push(clean);
    }
  }

  if (topics.length < 4) {
    for (const page of pages) {
      if (!page.headingHint) continue;
      const clean = page.headingHint.replace(/^\d+[\.\d\s\-:)]*/, "").trim();
      const key = clean.toLowerCase();
      if (clean.length >= 3 && clean.length <= 80 && !seen.has(key)) {
        seen.add(key);
        topics.push(clean);
      }
      if (topics.length >= 16) break;
    }
  }

  return topics.slice(0, 20);
}

interface BuiltChunk {
  chunkIndex: number;
  pageStart: number;
  pageEnd: number;
  sectionTitle: string;
  content: string;
  tokenEstimate: number;
}

export function buildDocumentChunks(
  pages: PageTextExtract[],
  targetChars: number,
  overlapChars: number
): BuiltChunk[] {
  const chunks: BuiltChunk[] = [];
  let currentSection = "Document Overview";
  let bufferText = "";
  let bufferPageStart = 1;
  let bufferPageEnd = 1;

  const flush = () => {
    const trimmed = bufferText.trim();
    if (!trimmed) return;
    chunks.push({
      chunkIndex: chunks.length,
      pageStart: bufferPageStart,
      pageEnd: bufferPageEnd,
      sectionTitle: currentSection,
      content: trimmed,
      tokenEstimate: estimateTokens(trimmed),
    });
  };

  for (const page of pages) {
    if (page.headingHint) {
      if (bufferText.length >= Math.floor(targetChars * 0.45)) {
        flush();
        bufferText = "";
      }
      currentSection = page.headingHint;
    }

    const pageText = page.text.trim();
    if (!pageText) continue;

    const annotated = `[Page ${page.pageNumber}]\n${pageText}`;
    if (!bufferText) {
      bufferPageStart = page.pageNumber;
      bufferPageEnd = page.pageNumber;
    }

    // If single page exceeds targetChars, split cleanly on paragraph/sentence boundaries
    if (bufferText.length + annotated.length + 2 > targetChars) {
      if (bufferText.length > 0) {
        flush();
        const tail =
          overlapChars > 0 ? bufferText.slice(-overlapChars).trim() : "";
        bufferText = tail ? `${tail}\n\n${annotated}` : annotated;
        bufferPageStart = tail ? bufferPageEnd : page.pageNumber;
        bufferPageEnd = page.pageNumber;
      } else {
        bufferText = annotated;
        bufferPageStart = page.pageNumber;
        bufferPageEnd = page.pageNumber;
      }

      while (bufferText.length > targetChars * 1.35) {
        const splitAt = findCleanSplitPoint(bufferText, targetChars);
        const piece = bufferText.slice(0, splitAt).trim();
        if (piece) {
          chunks.push({
            chunkIndex: chunks.length,
            pageStart: bufferPageStart,
            pageEnd: bufferPageEnd,
            sectionTitle: currentSection,
            content: piece,
            tokenEstimate: estimateTokens(piece),
          });
        }
        const nextStart = Math.max(1, splitAt - overlapChars);
        bufferText = bufferText.slice(nextStart).trim();
        bufferPageStart = page.pageNumber;
      }
    } else {
      bufferText = bufferText ? `${bufferText}\n\n${annotated}` : annotated;
      bufferPageEnd = page.pageNumber;
    }
  }

  flush();
  return chunks;
}

function findCleanSplitPoint(text: string, target: number): number {
  const minPos = Math.floor(target * 0.65);
  const paraBreak = text.lastIndexOf("\n\n", target);
  if (paraBreak >= minPos) return paraBreak;
  const lineBreak = text.lastIndexOf("\n", target);
  if (lineBreak >= minPos) return lineBreak;
  const sentenceBreak = text.lastIndexOf(". ", target);
  if (sentenceBreak >= minPos) return sentenceBreak + 1;
  return target;
}

async function runOcrOnImageWithTimeout(
  imageBuffer: Buffer,
  timeoutMs: number
): Promise<string> {
  const tesseract = await import("tesseract.js");
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<string>((_, reject) => {
    timer = setTimeout(() => reject(new Error("OCR timeout")), timeoutMs);
  });

  try {
    const ocrPromise = tesseract
      .recognize(imageBuffer, "eng")
      .then((res) => stripControlChars(res.data?.text ?? "").trim());
    return await Promise.race([ocrPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function updateProgress(
  documentId: string,
  stage: string,
  progress: number
): Promise<void> {
  await dbQuery(
    `UPDATE study_documents
     SET processing_stage = $2, processing_progress = $3, updated_at = $4
     WHERE id = $1`,
    [documentId, stage, Math.max(0, Math.min(100, Math.round(progress))), new Date().toISOString()]
  );
}

/**
 * Full server-side PDF extraction, OCR fallback, figure extraction, and indexing pipeline.
 */
export async function processStudyDocumentNow(
  documentId: string,
  userId: string
): Promise<void> {
  const cfg = getServerStudyConfig();
  const startedAt = Date.now();

  const docRes = await dbQuery<{
    id: string;
    user_id: string;
    storage_key: string;
    original_filename: string;
    page_count: number;
  }>(
    `SELECT id, user_id, storage_key, original_filename, page_count
     FROM study_documents
     WHERE id = $1 AND user_id = $2`,
    [documentId, userId]
  );

  if (docRes.rows.length === 0) return;
  const doc = docRes.rows[0];

  try {
    await dbQuery(
      `UPDATE study_documents
       SET status = 'processing', processing_stage = 'Loading private PDF', processing_progress = 8, error_message = NULL, updated_at = $2
       WHERE id = $1`,
      [documentId, new Date().toISOString()]
    );

    const pdfBuffer = await getPrivateObjectBuffer(doc.storage_key);

    await updateProgress(documentId, "Extracting text & headings", 20);

    // Dynamic ESM import of pdfjs-dist legacy build for Node.js
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const pdf = await loadingTask.promise;
    const totalPages = Math.min(pdf.numPages, cfg.maxPdfPages);

    // Try reading embedded PDF outline (TOC) if present
    const tocEntries: DocumentTocEntry[] = [];
    try {
      const outline = await pdf.getOutline();
      if (Array.isArray(outline)) {
        for (const item of outline.slice(0, 60)) {
          const title = stripControlChars(item.title ?? "").trim();
          if (!title) continue;
          let pageNum = 1;
          try {
            if (typeof item.dest === "string") {
              const dest = await pdf.getDestination(item.dest);
              if (Array.isArray(dest) && dest[0]) {
                pageNum = (await pdf.getPageIndex(dest[0])) + 1;
              }
            } else if (Array.isArray(item.dest) && item.dest[0]) {
              pageNum = (await pdf.getPageIndex(item.dest[0])) + 1;
            }
          } catch {
            pageNum = 1;
          }
          tocEntries.push({
            title: title.slice(0, 120),
            pageNumber: Math.max(1, Math.min(totalPages, pageNum)),
            level: 1,
          });
        }
      }
    } catch {
      // Outline is optional; we also detect headings from page text
    }

    const pages: PageTextExtract[] = [];
    let pagesWithText = 0;

    for (let p = 1; p <= totalPages; p += 1) {
      if (Date.now() - startedAt > cfg.pdfProcessTimeoutMs) {
        throw new Error("PDF processing exceeded the configured timeout limit.");
      }
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const items = (textContent.items ?? []) as TextItemLike[];
      const { lines, fullText } = detectHeadingsAndLines(items);
      const headingHint = pickHeadingFromLines(lines);
      const tables = extractSimpleTables(lines);
      const captions = extractCaptionsFromText(lines);

      if (fullText.trim().length >= 30) {
        pagesWithText += 1;
      }

      if (headingHint && tocEntries.length < 40) {
        const duplicate = tocEntries.some(
          (t) =>
            t.pageNumber === p &&
            t.title.toLowerCase() === headingHint.toLowerCase()
        );
        if (!duplicate) {
          tocEntries.push({
            title: headingHint.slice(0, 120),
            pageNumber: p,
            level: 2,
          });
        }
      }

      pages.push({
        pageNumber: p,
        text: fullText,
        headingHint,
        tables,
        captions,
        extractionMethod: fullText.trim().length > 0 ? "text" : "empty",
      });

      if (p % 10 === 0 || p === totalPages) {
        const pct = 20 + Math.round((p / Math.max(totalPages, 1)) * 35);
        await updateProgress(
          documentId,
          `Extracting text (page ${p} of ${totalPages})`,
          pct
        );
      }
    }

    await loadingTask.destroy();

    // Extract original embedded figures from PDF XObjects
    await updateProgress(documentId, "Extracting figures & diagrams", 60);
    const extractedImages: ExtractedPdfImage[] = await extractEmbeddedPdfImages(
      pdfBuffer,
      cfg.maxFiguresPerDoc
    );

    // Perform OCR fallback for scanned / image-only pages when enabled & within budget
    let ocrPagesCount = 0;
    if (cfg.ocrEnabled && cfg.ocrMaxPagesPerDoc > 0 && extractedImages.length > 0) {
      const imagesByPage = new Map<number, ExtractedPdfImage[]>();
      for (const img of extractedImages) {
        const list = imagesByPage.get(img.pageNumber) ?? [];
        list.push(img);
        imagesByPage.set(img.pageNumber, list);
      }

      for (const page of pages) {
        if (ocrPagesCount >= cfg.ocrMaxPagesPerDoc) break;
        if (Date.now() - startedAt > cfg.pdfProcessTimeoutMs) break;
        if (page.text.trim().length >= 40) continue;

        const pageImages = imagesByPage.get(page.pageNumber);
        if (!pageImages || pageImages.length === 0) continue;

        // Run OCR on the largest embedded image on that low-text page
        const largest = [...pageImages].sort(
          (a, b) => b.widthPx * b.heightPx - a.widthPx * a.heightPx
        )[0];

        try {
          await updateProgress(
            documentId,
            `Running OCR on scanned page ${page.pageNumber}`,
            68
          );
          const ocrText = await runOcrOnImageWithTimeout(
            largest.buffer,
            cfg.ocrTimeoutMs
          );
          if (ocrText.length > 0) {
            page.text = page.text.trim()
              ? `${page.text.trim()}\n\n${ocrText}`
              : ocrText;
            page.extractionMethod = page.extractionMethod === "text" ? "mixed" : "ocr";
            ocrPagesCount += 1;
          }
        } catch {
          // Non-fatal: continue processing remaining pages if OCR fails on one image
        }
      }
    }

    // Store extracted figures privately and record derived_bytes
    await updateProgress(documentId, "Storing extracted figures", 76);
    await dbQuery("DELETE FROM source_figures WHERE document_id = $1", [documentId]);

    let derivedBytes = 0;
    const pagesByNumber = new Map(pages.map((p) => [p.pageNumber, p]));

    for (const img of extractedImages) {
      const figureId = randomUUID();
      const figureKey = buildFigureStorageKey(
        userId,
        documentId,
        figureId,
        img.extension
      );
      await putPrivateObject(figureKey, img.buffer, img.mimeType);
      derivedBytes += img.buffer.byteLength;

      const pageMeta = pagesByNumber.get(img.pageNumber);
      const matchedCaption =
        pageMeta?.captions[img.figureIndex] ?? pageMeta?.captions[0] ?? null;
      const nearbyText =
        matchedCaption?.nearbyText ||
        (pageMeta?.text ?? "").slice(0, 500);
      const label =
        matchedCaption?.label || `Figure (Page ${img.pageNumber}.${img.figureIndex + 1})`;
      const caption =
        matchedCaption?.caption ||
        `Extracted figure from page ${img.pageNumber} of ${doc.original_filename}`;

      // Large clear images with nearby explanatory context are candidates for identification
      // (still require verified annotations before automated hotspot exercises!)
      const suitable = img.widthPx >= 180 && img.heightPx >= 140;

      await dbQuery(
        `INSERT INTO source_figures (
           id, document_id, user_id, page_number, figure_index, label, caption, nearby_text,
           storage_key, mime_type, width_px, height_px, byte_size, extraction_kind,
           suitable_for_identification, verification_status, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'embedded_image', $14, 'unverified', $15)`,
        [
          figureId,
          documentId,
          userId,
          img.pageNumber,
          img.figureIndex,
          label.slice(0, 140),
          caption.slice(0, 500),
          nearbyText.slice(0, 800),
          figureKey,
          img.mimeType,
          img.widthPx,
          img.heightPx,
          img.buffer.byteLength,
          suitable,
          new Date().toISOString(),
        ]
      );
    }

    // Save extracted pages and build searchable chunks
    await updateProgress(documentId, "Indexing pages & chunks", 88);
    await dbQuery("DELETE FROM document_pages WHERE document_id = $1", [documentId]);
    await dbQuery("DELETE FROM document_chunks WHERE document_id = $1", [documentId]);

    const nowIso = new Date().toISOString();
    for (const page of pages) {
      await dbQuery(
        `INSERT INTO document_pages (
           id, document_id, user_id, page_number, text_content, extraction_method,
           char_count, heading_hint, tables_json, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          randomUUID(),
          documentId,
          userId,
          page.pageNumber,
          page.text,
          page.extractionMethod,
          page.text.length,
          page.headingHint,
          JSON.stringify(page.tables),
          nowIso,
        ]
      );
    }

    const chunks = buildDocumentChunks(
      pages,
      cfg.chunkTargetChars,
      cfg.chunkOverlapChars
    );
    for (const chunk of chunks) {
      await dbQuery(
        `INSERT INTO document_chunks (
           id, document_id, user_id, chunk_index, page_start, page_end,
           section_title, content, token_estimate, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          randomUUID(),
          documentId,
          userId,
          chunk.chunkIndex,
          chunk.pageStart,
          chunk.pageEnd,
          chunk.sectionTitle,
          chunk.content,
          chunk.tokenEstimate,
          nowIso,
        ]
      );
    }

    // Ensure a persistent private question bank exists for this PDF
    await dbQuery(
      `INSERT INTO question_banks (id, user_id, document_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (user_id, document_id) DO NOTHING`,
      [randomUUID(), userId, documentId, nowIso]
    );

    const sortedToc = tocEntries.sort((a, b) => a.pageNumber - b.pageNumber);
    const topics = extractCandidateTopics(sortedToc, pages);

    await dbQuery(
      `UPDATE study_documents
       SET status = 'ready',
           processing_stage = 'Ready to study',
           processing_progress = 100,
           error_message = NULL,
           page_count = $2,
           derived_bytes = $3,
           has_text_layer = $4,
           ocr_pages_count = $5,
           toc_json = $6,
           topics_json = $7,
           updated_at = $8
       WHERE id = $1`,
      [
        documentId,
        totalPages,
        derivedBytes,
        pagesWithText > 0,
        ocrPagesCount,
        JSON.stringify(sortedToc),
        JSON.stringify(topics),
        new Date().toISOString(),
      ]
    );
  } catch (err) {
    const safeError = redactForSafeLog(
      err instanceof Error ? err.message : "Failed to process PDF document."
    );
    await dbQuery(
      `UPDATE study_documents
       SET status = 'failed',
           processing_stage = 'Processing failed',
           error_message = $2,
           updated_at = $3
       WHERE id = $1`,
      [documentId, safeError, new Date().toISOString()]
    );
  }
}

function drainQueue(): void {
  while (activeDocumentIds.size < MAX_CONCURRENT_JOBS && pendingQueue.length > 0) {
    const job = pendingQueue.shift();
    if (!job) break;
    if (activeDocumentIds.has(job.documentId)) continue;
    activeDocumentIds.add(job.documentId);

    void processStudyDocumentNow(job.documentId, job.userId).finally(() => {
      activeDocumentIds.delete(job.documentId);
      drainQueue();
    });
  }
}

/**
 * Enqueues a PDF document for asynchronous background processing without blocking
 * the HTTP response or the main atlas application.
 */
export function enqueueDocumentProcessing(
  documentId: string,
  userId: string
): void {
  if (activeDocumentIds.has(documentId)) return;
  if (pendingQueue.some((item) => item.documentId === documentId)) return;
  pendingQueue.push({ documentId, userId });
  setImmediate(() => drainQueue());
}
