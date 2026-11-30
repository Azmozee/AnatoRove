import { dbQuery, getDbDialect, toNum } from "@/server/db/pool";

export interface RetrievedEvidenceChunk {
  chunkId: string;
  documentId: string;
  filename: string;
  documentTitle: string;
  subject: string;
  pageStart: number;
  pageEnd: number;
  maxDocPages: number;
  sectionTitle: string;
  content: string;
  tokenEstimate: number;
}

export interface RetrievalOptions {
  userId: string;
  documentIds: string[];
  chapterFilter?: string | null;
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
  topicQuery?: string | null;
  maxChars?: number;
}

interface RawChunkRow {
  id: string;
  document_id: string;
  original_filename: string;
  title: string;
  subject: string;
  page_count: number | string;
  chunk_index: number | string;
  page_start: number | string;
  page_end: number | string;
  section_title: string;
  content: string;
  token_estimate: number | string;
}

function scoreChunkRelevance(chunk: RawChunkRow, terms: string[]): number {
  if (terms.length === 0) return 1;
  const haySection = chunk.section_title.toLowerCase();
  const hayContent = chunk.content.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (haySection.includes(term)) score += 4;
    if (hayContent.includes(term)) score += 1;
  }
  return score;
}

/**
 * Retrieves grounded evidence chunks strictly scoped to the authenticated user's
 * selected ready documents, supporting full-document, chapter, page-range, and topic RAG.
 */
export async function retrieveGroundedChunks(
  options: RetrievalOptions
): Promise<{
  chunks: RetrievedEvidenceChunk[];
  truncatedForContext: boolean;
  totalMatchingChunks: number;
  documentsMeta: Array<{
    id: string;
    title: string;
    filename: string;
    subject: string;
    pageCount: number;
  }>;
}> {
  const uniqueDocIds = Array.from(new Set(options.documentIds)).slice(0, 3);
  if (uniqueDocIds.length === 0) {
    return {
      chunks: [],
      truncatedForContext: false,
      totalMatchingChunks: 0,
      documentsMeta: [],
    };
  }

  const maxChars = options.maxChars ?? 36_000;
  const placeholders = uniqueDocIds.map((_, i) => `$${i + 2}`).join(", ");

  // 1. Verify ownership & ready status of every requested document
  const docsRes = await dbQuery<{
    id: string;
    title: string;
    original_filename: string;
    subject: string;
    page_count: number | string;
  }>(
    `SELECT id, title, original_filename, subject, page_count
     FROM study_documents
     WHERE user_id = $1 AND status = 'ready' AND id IN (${placeholders})`,
    [options.userId, ...uniqueDocIds]
  );

  if (docsRes.rows.length === 0) {
    return {
      chunks: [],
      truncatedForContext: false,
      totalMatchingChunks: 0,
      documentsMeta: [],
    };
  }

  const ownedDocIds = docsRes.rows.map((d) => d.id);
  const docPlaceholders = ownedDocIds.map((_, i) => `$${i + 2}`).join(", ");
  const params: unknown[] = [options.userId, ...ownedDocIds];
  let idx = params.length + 1;

  const conditions: string[] = [
    "c.user_id = $1",
    `c.document_id IN (${docPlaceholders})`,
  ];

  if (options.pageRangeStart && options.pageRangeStart >= 1) {
    conditions.push(`c.page_end >= $${idx}`);
    params.push(options.pageRangeStart);
    idx += 1;
  }
  if (options.pageRangeEnd && options.pageRangeEnd >= 1) {
    conditions.push(`c.page_start <= $${idx}`);
    params.push(options.pageRangeEnd);
    idx += 1;
  }

  const dialect = getDbDialect();
  let rows: RawChunkRow[] = [];

  if (dialect === "postgres" && options.topicQuery?.trim()) {
    const queryParam = idx;
    params.push(options.topicQuery.trim());
    const pgRes = await dbQuery<RawChunkRow>(
      `SELECT c.id, c.document_id, d.original_filename, d.title, d.subject, d.page_count,
              c.chunk_index, c.page_start, c.page_end, c.section_title, c.content, c.token_estimate
       FROM document_chunks c
       JOIN study_documents d ON d.id = c.document_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY ts_rank(c.search_tsv, plainto_tsquery('english', $${queryParam})) DESC,
                c.document_id ASC, c.chunk_index ASC
       LIMIT 160`,
      params
    );
    rows = pgRes.rows;
  } else {
    const res = await dbQuery<RawChunkRow>(
      `SELECT c.id, c.document_id, d.original_filename, d.title, d.subject, d.page_count,
              c.chunk_index, c.page_start, c.page_end, c.section_title, c.content, c.token_estimate
       FROM document_chunks c
       JOIN study_documents d ON d.id = c.document_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY c.document_id ASC, c.chunk_index ASC
       LIMIT 300`,
      params
    );
    rows = res.rows;
  }

  // Apply chapter filter if requested
  if (options.chapterFilter?.trim()) {
    const filterLower = options.chapterFilter.trim().toLowerCase();
    const matched = rows.filter(
      (r) =>
        r.section_title.toLowerCase().includes(filterLower) ||
        r.content.toLowerCase().includes(filterLower)
    );
    if (matched.length > 0) {
      rows = matched;
    }
  }

  // Apply keyword scoring on SQLite or secondary topic ranking
  if (options.topicQuery?.trim() && dialect === "sqlite") {
    const terms = options.topicQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (terms.length > 0) {
      const scored = rows
        .map((r) => ({ row: r, score: scoreChunkRelevance(r, terms) }))
        .sort((a, b) => b.score - a.score || toNum(a.row.chunk_index) - toNum(b.row.chunk_index));
      const positive = scored.filter((s) => s.score > 0).map((s) => s.row);
      if (positive.length > 0) {
        rows = positive;
      }
    }
  }

  const totalMatchingChunks = rows.length;
  const totalChars = rows.reduce((sum, r) => sum + r.content.length, 0);

  let selectedRows: RawChunkRow[] = [];
  let truncatedForContext = false;

  if (totalChars <= maxChars) {
    // Smaller documents: use complete extracted content
    selectedRows = rows;
  } else {
    // Larger documents: distribute evenly across the full span so beginning, middle, and end are represented
    truncatedForContext = true;
    const targetCount = Math.max(
      4,
      Math.min(rows.length, Math.floor(maxChars / 2200))
    );
    const step = rows.length / targetCount;
    let runningChars = 0;
    for (let i = 0; i < targetCount; i += 1) {
      const candidate = rows[Math.min(rows.length - 1, Math.floor(i * step))];
      if (!candidate) continue;
      if (runningChars + candidate.content.length > maxChars && selectedRows.length >= 2) {
        break;
      }
      if (!selectedRows.some((s) => s.id === candidate.id)) {
        selectedRows.push(candidate);
        runningChars += candidate.content.length;
      }
    }
  }

  return {
    chunks: selectedRows.map((r) => ({
      chunkId: r.id,
      documentId: r.document_id,
      filename: r.original_filename,
      documentTitle: r.title,
      subject: r.subject,
      pageStart: toNum(r.page_start, 1),
      pageEnd: toNum(r.page_end, 1),
      maxDocPages: toNum(r.page_count, 1),
      sectionTitle: r.section_title,
      content: r.content,
      tokenEstimate: toNum(r.token_estimate, Math.ceil(r.content.length / 4)),
    })),
    truncatedForContext,
    totalMatchingChunks,
    documentsMeta: docsRes.rows.map((d) => ({
      id: d.id,
      title: d.title,
      filename: d.original_filename,
      subject: d.subject,
      pageCount: toNum(d.page_count, 1),
    })),
  };
}
