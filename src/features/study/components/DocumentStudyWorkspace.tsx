"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type {
  AuthUser,
  SavedSummaryRecord,
  SourceFigureItem,
  StudyDocumentItem,
  SummaryMode,
} from "@/domain/study/types";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  ClipboardCheckIcon,
  CopyIcon,
  PanelLeftIcon,
  PracticeIcon,
  ResetIcon,
  StudyIcon,
} from "@/features/atlas/components/BrandIcons";
import { LazyPdfViewer } from "./LazyPdfViewer";
import { StudyAuthGate } from "./StudyAuthGate";

interface DocumentStudyWorkspaceProps {
  documentId: string;
}

const SUMMARY_MODES: Array<{ id: SummaryMode; label: string; desc: string }> = [
  { id: "quick", label: "Quick summary", desc: "Concise overview of essential concepts" },
  { id: "detailed", label: "Detailed summary", desc: "Organized section-by-section explanation" },
  { id: "exam_reviewer", label: "Exam reviewer", desc: "High-yield definitions, relationships & tables" },
  { id: "key_terms", label: "Key terms", desc: "Veterinary & scientific terminology glossary" },
];

function summaryToPlainText(summary: SavedSummaryRecord): string {
  const lines: string[] = [
    summary.title,
    `Subject: ${summary.subjectDetected} · Mode: ${summary.mode}`,
    "",
    summary.content.overview,
    "",
  ];
  for (const sec of summary.content.sections) {
    lines.push(`## ${sec.heading}`);
    lines.push(sec.summary);
    for (const bp of sec.bulletPoints) lines.push(`- ${bp}`);
    if (sec.citations.length > 0) {
      lines.push(
        `Sources: ${sec.citations.map((c) => `${c.filename} p.${c.pageNumber}`).join(", ")}`
      );
    }
    lines.push("");
  }
  if (summary.content.keyTerms.length > 0) {
    lines.push("## Key Terms");
    for (const kt of summary.content.keyTerms) {
      lines.push(`- ${kt.term}: ${kt.definition}`);
    }
    lines.push("");
  }
  if (summary.content.reviewPoints.length > 0) {
    lines.push("## Review Points");
    for (const rp of summary.content.reviewPoints) lines.push(`- ${rp}`);
  }
  return lines.join("\n");
}

export function DocumentStudyWorkspace({ documentId }: DocumentStudyWorkspaceProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [doc, setDoc] = useState<StudyDocumentItem | null>(null);
  const [figures, setFigures] = useState<SourceFigureItem[]>([]);
  const [summaries, setSummaries] = useState<SavedSummaryRecord[]>([]);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"summary" | "exam" | "identification">("summary");
  const [sideBySide, setSideBySide] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<"summary" | "pdf">("summary");
  const [currentPage, setCurrentPage] = useState(1);

  // Summary generator state
  const [summaryMode, setSummaryMode] = useState<SummaryMode>("quick");
  const [chapterFilter, setChapterFilter] = useState("");
  const [pageStart, setPageStart] = useState("");
  const [pageEnd, setPageEnd] = useState("");
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingDoc(true);
    setDocError(null);
    try {
      const [docRes, sumRes] = await Promise.all([
        fetch(`/api/study/documents/${documentId}`, { cache: "no-store" }),
        fetch(`/api/study/summaries?documentId=${encodeURIComponent(documentId)}`, {
          cache: "no-store",
        }),
      ]);
      if (docRes.status === 401) {
        setUser(null);
        return;
      }
      if (!docRes.ok) {
        const errData = (await docRes.json().catch(() => ({}))) as { error?: string };
        setDocError(errData.error ?? "Document could not be loaded.");
        return;
      }
      const docPayload = (await docRes.json()) as {
        document: StudyDocumentItem;
        figures: SourceFigureItem[];
      };
      setDoc(docPayload.document);
      setFigures(docPayload.figures ?? []);

      if (sumRes.ok) {
        const sumPayload = (await sumRes.json()) as { summaries: SavedSummaryRecord[] };
        setSummaries(sumPayload.summaries ?? []);
      }
    } finally {
      setLoadingDoc(false);
    }
  }, [documentId]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { user?: AuthUser | null }) => {
        if (active) setUser(d.user ?? null);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      void loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  const activeSummary = useMemo(() => {
    return (
      summaries.find((s) => s.mode === summaryMode) ??
      summaries[0] ??
      null
    );
  }, [summaries, summaryMode]);

  const handleGenerateSummary = async (regenerate = false) => {
    if (!doc) return;
    setSummaryError(null);
    setGeneratingSummary(true);
    try {
      const pStart = pageStart.trim() ? Number.parseInt(pageStart, 10) : null;
      const pEnd = pageEnd.trim() ? Number.parseInt(pageEnd, 10) : null;

      const res = await fetch("/api/study/summaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentIds: [doc.id],
          mode: summaryMode,
          chapterFilter: chapterFilter.trim() || null,
          pageRangeStart: Number.isFinite(pStart) ? pStart : null,
          pageRangeEnd: Number.isFinite(pEnd) ? pEnd : null,
          regenerate,
        }),
      });
      const data = (await res.json()) as {
        summary?: SavedSummaryRecord;
        error?: string;
      };
      if (!res.ok || !data.summary) {
        setSummaryError(data.error ?? "Summary generation is currently unavailable.");
        return;
      }
      setSummaries((prev) => [
        data.summary!,
        ...prev.filter((s) => s.id !== data.summary!.id),
      ]);
    } catch {
      setSummaryError("Network error while requesting summary.");
    } finally {
      setGeneratingSummary(false);
    }
  };

  const handleJumpToPage = (page: number) => {
    setCurrentPage(page);
    setMobilePanel("pdf");
  };

  const handleCopySummary = async () => {
    if (!activeSummary) return;
    try {
      await navigator.clipboard.writeText(summaryToPlainText(activeSummary));
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  if (loadingAuth) {
    return (
      <div className="ar-doc-workspace">
        <p className="ar-page-lead">Loading study workspace...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="ar-doc-workspace">
        <StudyAuthGate onAuthenticated={(u) => setUser(u)} />
      </div>
    );
  }

  if (loadingDoc) {
    return (
      <div className="ar-doc-workspace">
        <p className="ar-page-lead">Opening document workspace...</p>
      </div>
    );
  }

  if (docError || !doc) {
    return (
      <div className="ar-doc-workspace">
        <div className="ar-config-warning" role="alert">
          <AlertTriangleIcon size={16} />
          <span>{docError ?? "Document not found."}</span>
        </div>
        <div>
          <Link href="/study" className="ar-btn ar-btn-secondary">
            <ChevronLeftIcon size={15} />
            <span>Back to Study materials</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="ar-doc-workspace" data-testid="document-study-workspace">
      {/* Workspace Header */}
      <header className="ar-doc-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <Link href="/study" className="ar-btn ar-btn-ghost ar-btn-sm">
            <ChevronLeftIcon size={15} />
            <span>Library</span>
          </Link>
          <div>
            <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>
              {doc.title}
            </h1>
            <p style={{ margin: 0, fontSize: "12.5px", color: "var(--color-text-secondary)" }}>
              {doc.subject} · <span className="ar-tabular">{doc.pageCount} pages</span> ·{" "}
              <span className="ar-tabular">{doc.questionBankCount ?? 0} saved questions</span> ·{" "}
              <span className="ar-tabular">{figures.length} extracted figures</span>
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <div className="ar-doc-tabs" role="tablist" aria-label="Document study modes">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "summary"}
              className={`ar-doc-tab ${activeTab === "summary" ? "is-active" : ""}`}
              onClick={() => setActiveTab("summary")}
              data-testid="doc-tab-summary"
            >
              Summary
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "exam"}
              className={`ar-doc-tab ${activeTab === "exam" ? "is-active" : ""}`}
              onClick={() => setActiveTab("exam")}
              data-testid="doc-tab-exam"
            >
              Mock exam
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "identification"}
              className={`ar-doc-tab ${activeTab === "identification" ? "is-active" : ""}`}
              onClick={() => setActiveTab("identification")}
              data-testid="doc-tab-identification"
            >
              Identification
            </button>
          </div>

          <button
            type="button"
            className="ar-btn ar-btn-secondary ar-btn-sm"
            onClick={() => setSideBySide((s) => !s)}
            title="Toggle side-by-side PDF layout"
          >
            <PanelLeftIcon size={14} />
            <span>{sideBySide ? "Hide PDF" : "Show PDF"}</span>
          </button>
        </div>
      </header>

      {/* Mobile View Switcher (Summary vs PDF) */}
      <div className="ar-study-sets-strip ar-doc-mobile-switcher" style={{ display: "flex" }}>
        <button
          type="button"
          className={`ar-chip ${mobilePanel === "summary" ? "is-active" : ""}`}
          onClick={() => setMobilePanel("summary")}
        >
          Study panel
        </button>
        <button
          type="button"
          className={`ar-chip ${mobilePanel === "pdf" ? "is-active" : ""}`}
          onClick={() => setMobilePanel("pdf")}
        >
          Original PDF (p.{currentPage})
        </button>
      </div>

      {/* Main Workspace Grid */}
      <div className={`ar-doc-split-grid ${sideBySide ? "is-side-by-side" : ""}`}>
        {/* Left/Top: Original PDF Viewer + TOC */}
        {(sideBySide || mobilePanel === "pdf") && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <LazyPdfViewer
              documentId={doc.id}
              fileUrl={`/api/study/documents/${doc.id}/file`}
              pageCount={doc.pageCount}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
            />

            {doc.toc.length > 0 && (
              <details className="ar-details-accordion">
                <summary>Table of contents ({doc.toc.length} sections)</summary>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "8px" }}>
                  {doc.toc.map((entry, i) => (
                    <button
                      key={`${entry.pageNumber}-${i}`}
                      type="button"
                      className="ar-btn ar-btn-ghost ar-btn-sm"
                      style={{ justifyContent: "space-between", textAlign: "left" }}
                      onClick={() => handleJumpToPage(entry.pageNumber)}
                    >
                      <span>{entry.title}</span>
                      <span className="ar-tabular">p. {entry.pageNumber}</span>
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}

        {/* Right/Main: Active Study Tab */}
        <div className="ar-doc-panel">
          {activeTab === "summary" && (
            <>
              <div className="ar-doc-panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <StudyIcon size={17} />
                  <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                    Source-grounded summary
                  </h2>
                </div>
                {activeSummary && (
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      className="ar-btn ar-btn-secondary ar-btn-sm"
                      onClick={handleCopySummary}
                      data-testid="copy-summary-btn"
                    >
                      <CopyIcon size={14} />
                      <span>{copiedNotice ? "Copied" : "Copy notes"}</span>
                    </button>
                    <button
                      type="button"
                      className="ar-btn ar-btn-ghost ar-btn-sm"
                      disabled={generatingSummary}
                      onClick={() => handleGenerateSummary(true)}
                    >
                      <ResetIcon size={14} />
                      <span>Regenerate</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="ar-doc-panel-body">
                {/* Mode & Scope Controls */}
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }} role="tablist" aria-label="Summary mode">
                  {SUMMARY_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={summaryMode === m.id}
                      className={`ar-chip ${summaryMode === m.id ? "is-active" : ""}`}
                      onClick={() => setSummaryMode(m.id)}
                      data-testid={`summary-mode-${m.id}`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="ar-upload-controls-row">
                  <label className="ar-config-field">
                    <span className="ar-config-label">Chapter / section (optional)</span>
                    <input
                      type="text"
                      className="ar-input"
                      placeholder="Full document"
                      value={chapterFilter}
                      onChange={(e) => setChapterFilter(e.target.value)}
                    />
                  </label>
                  <label className="ar-config-field">
                    <span className="ar-config-label">Start page</span>
                    <input
                      type="number"
                      className="ar-input"
                      min={1}
                      max={doc.pageCount}
                      placeholder="1"
                      value={pageStart}
                      onChange={(e) => setPageStart(e.target.value)}
                    />
                  </label>
                  <label className="ar-config-field">
                    <span className="ar-config-label">End page</span>
                    <input
                      type="number"
                      className="ar-input"
                      min={1}
                      max={doc.pageCount}
                      placeholder={String(doc.pageCount)}
                      value={pageEnd}
                      onChange={(e) => setPageEnd(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="ar-btn ar-btn-primary"
                    disabled={generatingSummary}
                    onClick={() => handleGenerateSummary(false)}
                    data-testid="generate-summary-btn"
                  >
                    <span>
                      {generatingSummary
                        ? "Generating..."
                        : activeSummary && activeSummary.mode === summaryMode
                          ? "Load / update summary"
                          : "Generate summary"}
                    </span>
                  </button>
                </div>

                {summaryError && (
                  <div className="ar-config-warning" role="alert" data-testid="summary-error">
                    <AlertTriangleIcon size={16} />
                    <span>{summaryError}</span>
                  </div>
                )}

                {activeSummary ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "16px" }} data-testid="saved-summary-content">
                    <div className="ar-study-quota-strip">
                      <span>
                        <strong>{activeSummary.title}</strong> ·{" "}
                        {activeSummary.coverageScope === "full_document"
                          ? "Covers full document"
                          : activeSummary.coverageScope === "page_range"
                            ? `Pages ${activeSummary.pageRangeStart ?? 1}–${activeSummary.pageRangeEnd ?? doc.pageCount}`
                            : activeSummary.coverageScope === "selected_chapters"
                              ? `Section: ${activeSummary.chapterFilter}`
                              : "Multi-document study set"}
                      </span>
                      <span className="ar-study-quota-meta">
                        Saved in library · {activeSummary.subjectDetected}
                      </span>
                    </div>

                    <p style={{ margin: 0, lineHeight: 1.65 }}>{activeSummary.content.overview}</p>

                    {activeSummary.content.sections.map((sec, idx) => (
                      <section key={idx} className="ar-summary-section-block">
                        <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                          {sec.heading}
                        </h3>
                        <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.6 }}>
                          {sec.summary}
                        </p>
                        {sec.bulletPoints.length > 0 && (
                          <ul style={{ margin: "4px 0 0", paddingLeft: "20px", fontSize: "14px", lineHeight: 1.6 }}>
                            {sec.bulletPoints.map((bp, bi) => (
                              <li key={bi}>{bp}</li>
                            ))}
                          </ul>
                        )}
                        {sec.citations.length > 0 && (
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "4px" }}>
                            {sec.citations.map((cite, ci) => (
                              <button
                                key={ci}
                                type="button"
                                className="ar-citation-chip"
                                onClick={() => handleJumpToPage(cite.pageNumber)}
                                data-testid={`summary-citation-p${cite.pageNumber}`}
                              >
                                {cite.filename} · p.{cite.pageNumber}
                              </button>
                            ))}
                          </div>
                        )}
                      </section>
                    ))}

                    {activeSummary.content.keyTerms.length > 0 && (
                      <section className="ar-summary-section-block">
                        <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                          Key terminology
                        </h3>
                        <dl style={{ margin: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
                          {activeSummary.content.keyTerms.map((kt, idx) => (
                            <div
                              key={idx}
                              style={{
                                padding: "10px 12px",
                                borderRadius: "8px",
                                background: "var(--color-bg)",
                                border: "1px solid var(--color-border)",
                              }}
                            >
                              <dt style={{ fontWeight: 600, fontSize: "14px" }}>{kt.term}</dt>
                              <dd style={{ margin: "4px 0 0", fontSize: "13.5px", color: "var(--color-text-secondary)" }}>
                                {kt.definition}
                              </dd>
                              {kt.citations.length > 0 && (
                                <div style={{ display: "flex", gap: "6px", marginTop: "6px", flexWrap: "wrap" }}>
                                  {kt.citations.map((c, ci) => (
                                    <button
                                      key={ci}
                                      type="button"
                                      className="ar-citation-chip"
                                      onClick={() => handleJumpToPage(c.pageNumber)}
                                    >
                                      p.{c.pageNumber}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </dl>
                      </section>
                    )}

                    {activeSummary.content.tables.map((tbl, idx) => (
                      <section key={idx} className="ar-summary-section-block">
                        <h3 style={{ margin: 0, fontSize: "15.5px", fontWeight: 600 }}>
                          {tbl.title}
                        </h3>
                        <div className="ar-summary-table-wrap">
                          <table className="ar-summary-table">
                            <thead>
                              <tr>
                                {tbl.headers.map((h, hi) => (
                                  <th key={hi}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {tbl.rows.map((row, ri) => (
                                <tr key={ri}>
                                  {row.map((cell, ci) => (
                                    <td key={ci}>{cell}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    ))}

                    {activeSummary.content.reviewPoints.length > 0 && (
                      <section className="ar-summary-section-block">
                        <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                          High-yield review points
                        </h3>
                        <ul style={{ margin: 0, paddingLeft: "20px", fontSize: "14px", lineHeight: 1.6 }}>
                          {activeSummary.content.reviewPoints.map((pt, i) => (
                            <li key={i}>{pt}</li>
                          ))}
                        </ul>
                      </section>
                    )}

                    {activeSummary.content.contradictions.length > 0 && (
                      <div className="ar-config-warning">
                        <AlertTriangleIcon size={16} />
                        <div>
                          <strong>Source contradictions noted:</strong>
                          <ul style={{ margin: "4px 0 0", paddingLeft: "18px" }}>
                            {activeSummary.content.contradictions.map((c, i) => (
                              <li key={i}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}

                    {activeSummary.limitationsNote && (
                      <p style={{ margin: 0, fontSize: "12.5px", color: "var(--color-text-secondary)" }}>
                        <strong>Source scope note:</strong> {activeSummary.limitationsNote}
                      </p>
                    )}
                  </div>
                ) : (
                  <div style={{ padding: "12px 0" }}>
                    <p style={{ margin: 0, fontWeight: 500 }}>
                      No summary saved for this mode yet.
                    </p>
                    <p style={{ margin: "4px 0 0", fontSize: "13.5px", color: "var(--color-text-secondary)" }}>
                      Choose a summary mode above and click Generate summary. Saved summaries open
                      instantly on future visits without using additional AI requests.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === "exam" && (
            <div className="ar-doc-panel-body">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="ar-module-icon" aria-hidden="true">
                  <ClipboardCheckIcon size={20} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>
                    Mock examination from this PDF
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "13.5px", color: "var(--color-text-secondary)" }}>
                    Uses this document&apos;s persistent private question bank ({doc.questionBankCount ?? 0} saved validated questions) with adaptive selection and unlimited attempts.
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <Link
                  href={`/practice?source=pdf&mode=exam&doc=${encodeURIComponent(doc.id)}`}
                  className="ar-btn ar-btn-primary"
                  data-testid="workspace-start-exam-link"
                >
                  <span>Configure &amp; start mock examination</span>
                  <ArrowRightIcon size={15} />
                </Link>
              </div>
            </div>
          )}

          {activeTab === "identification" && (
            <div className="ar-doc-panel-body">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span className="ar-module-icon" aria-hidden="true">
                  <PracticeIcon size={20} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>
                    PDF identification practice &amp; figures
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "13.5px", color: "var(--color-text-secondary)" }}>
                    {figures.length} original figure(s) extracted ({doc.verifiedFigureCount ?? 0} verified hotspot annotations). Practice visual diagram identification or text-based terminology identification.
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <Link
                  href={`/practice?source=pdf&mode=identification&doc=${encodeURIComponent(doc.id)}`}
                  className="ar-btn ar-btn-primary"
                  data-testid="workspace-start-ident-link"
                >
                  <span>Start identification practice</span>
                  <ArrowRightIcon size={15} />
                </Link>
                <Link
                  href={`/study/${doc.id}/figures`}
                  className="ar-btn ar-btn-secondary"
                  data-testid="workspace-annotate-figures-link"
                >
                  <span>Verify &amp; annotate extracted figures ({figures.length})</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
