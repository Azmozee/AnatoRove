"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  AuthUser,
  HideBoxRect,
  SourceFigureItem,
  StudyDocumentItem,
} from "@/domain/study/types";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  TrashIcon,
} from "@/features/atlas/components/BrandIcons";
import { StudyAuthGate } from "./StudyAuthGate";

interface FigureAnnotationWorkspaceProps {
  documentId: string;
}

export function FigureAnnotationWorkspace({
  documentId,
}: FigureAnnotationWorkspaceProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [doc, setDoc] = useState<StudyDocumentItem | null>(null);
  const [figures, setFigures] = useState<SourceFigureItem[]>([]);
  const [selectedFigureId, setSelectedFigureId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [pendingPoint, setPendingPoint] = useState<{ x: number; y: number } | null>(null);
  const [hideBox, setHideBox] = useState<HideBoxRect | null>(null);
  const [includeHideBox, setIncludeHideBox] = useState(false);
  const [labelText, setLabelText] = useState("");
  const [synonymsInput, setSynonymsInput] = useState("");
  const [explanation, setExplanation] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadFigures = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/study/documents/${documentId}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        setUser(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        document: StudyDocumentItem;
        figures: SourceFigureItem[];
      };
      setDoc(data.document);
      setFigures(data.figures ?? []);
      setSelectedFigureId((prev) =>
        prev && data.figures.some((f) => f.id === prev)
          ? prev
          : data.figures[0]?.id ?? null
      );
    } finally {
      setLoading(false);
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
    if (user) void loadFigures();
  }, [user, loadFigures]);

  const activeFigure = figures.find((f) => f.id === selectedFigureId) ?? null;

  const handleImageClick = (e: React.MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setPendingPoint({ x, y });
    if (includeHideBox) {
      setHideBox({
        x: Math.max(0, x - 0.08),
        y: Math.max(0, y - 0.03),
        width: 0.16,
        height: 0.06,
      });
    }
    setSuccessMsg(null);
  };

  const handleSaveAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFigure || !pendingPoint || labelText.trim().length < 2) {
      setError("Click on the figure to place a hotspot and enter the structure name.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const synonyms = synonymsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch(`/api/study/documents/${documentId}/figures`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          figureId: activeFigure.id,
          labelText: labelText.trim(),
          acceptedSynonyms: synonyms,
          normX: pendingPoint.x,
          normY: pendingPoint.y,
          hideBox: includeHideBox ? hideBox : null,
          explanation: explanation.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to save verified annotation.");
        return;
      }
      setLabelText("");
      setSynonymsInput("");
      setExplanation("");
      setPendingPoint(null);
      setHideBox(null);
      setSuccessMsg(
        "Verified hotspot saved and added to this document's reusable identification question bank."
      );
      await loadFigures();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAnnotation = async (figureId: string, annotationId: string) => {
    const res = await fetch(
      `/api/study/figures/${figureId}/annotations/${annotationId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      await loadFigures();
    }
  };

  const handleToggleFigureStatus = async (
    figureId: string,
    verificationStatus: "verified" | "excluded"
  ) => {
    await fetch(`/api/study/documents/${documentId}/figures`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ figureId, verificationStatus }),
    });
    await loadFigures();
  };

  if (loadingAuth) {
    return (
      <div className="ar-doc-workspace">
        <p className="ar-page-lead">Loading figures workspace...</p>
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

  return (
    <div className="ar-doc-workspace" data-testid="figure-annotation-workspace">
      <header className="ar-doc-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <Link href={`/study/${documentId}`} className="ar-btn ar-btn-ghost ar-btn-sm">
            <ChevronLeftIcon size={15} />
            <span>Back to document</span>
          </Link>
          <div>
            <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>
              Verify &amp; annotate extracted figures
            </h1>
            <p style={{ margin: 0, fontSize: "12.5px", color: "var(--color-text-secondary)" }}>
              {doc?.title ?? "Study document"} · Original figures are never regenerated or altered.
              Hotspots are only used in visual identification once verified here.
            </p>
          </div>
        </div>
        <Link
          href={`/practice?source=pdf&mode=identification&doc=${encodeURIComponent(documentId)}`}
          className="ar-btn ar-btn-primary ar-btn-sm"
        >
          Practice identification
        </Link>
      </header>

      {loading ? (
        <p className="ar-page-lead">Loading extracted figures...</p>
      ) : figures.length === 0 ? (
        <div className="ar-config-panel">
          <p style={{ margin: 0, fontWeight: 600 }}>
            No embedded figures were extracted from this PDF.
          </p>
          <p className="ar-page-lead" style={{ margin: "4px 0 0", fontSize: "13.5px" }}>
            You can still practice text-based terminology and definition identification directly
            from this document&apos;s extracted text on the Practice page.
          </p>
        </div>
      ) : (
        <div className="ar-doc-split-grid is-side-by-side">
          {/* Left: Interactive Original Figure Stage */}
          <div className="ar-doc-panel">
            <div className="ar-doc-panel-head">
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {figures.map((fig, idx) => (
                  <button
                    key={fig.id}
                    type="button"
                    className={`ar-chip ${fig.id === activeFigure?.id ? "is-active" : ""}`}
                    onClick={() => {
                      setSelectedFigureId(fig.id);
                      setPendingPoint(null);
                      setHideBox(null);
                    }}
                  >
                    Fig {idx + 1} (p.{fig.pageNumber})
                  </button>
                ))}
              </div>
              {activeFigure && (
                <span className={`ar-status-pill is-${activeFigure.verificationStatus === "verified" ? "ready" : activeFigure.verificationStatus === "excluded" ? "failed" : "processing"}`}>
                  {activeFigure.verificationStatus}
                </span>
              )}
            </div>

            {activeFigure && (
              <div className="ar-doc-panel-body">
                <p style={{ margin: 0, fontSize: "13px", color: "var(--color-text-secondary)" }}>
                  Click directly on the original diagram below to place a verified hotspot.{" "}
                  <strong>{activeFigure.label}</strong> — {activeFigure.caption}
                </p>

                <div style={{ display: "flex", justifyContent: "center" }}>
                  <div className="ar-figure-stage-wrap">
                    <img
                      src={activeFigure.imageUrl}
                      alt={activeFigure.caption || activeFigure.label}
                      className="ar-figure-stage-img"
                      style={{ cursor: "crosshair" }}
                      onClick={handleImageClick}
                      data-testid="figure-annotate-img"
                    />

                    {/* Existing verified annotations */}
                    {activeFigure.annotations.map((ann, idx) => (
                      <React.Fragment key={ann.id}>
                        {ann.hideBox && (
                          <div
                            className="ar-figure-hidebox"
                            style={{
                              left: `${ann.hideBox.x * 100}%`,
                              top: `${ann.hideBox.y * 100}%`,
                              width: `${ann.hideBox.width * 100}%`,
                              height: `${ann.hideBox.height * 100}%`,
                            }}
                            title={`Hide-label overlay for ${ann.labelText}`}
                          />
                        )}
                        <span
                          className="ar-figure-hotspot"
                          style={{
                            left: `${ann.normX * 100}%`,
                            top: `${ann.normY * 100}%`,
                          }}
                          title={ann.labelText}
                        >
                          {idx + 1}
                        </span>
                      </React.Fragment>
                    ))}

                    {/* Pending new hotspot */}
                    {pendingPoint && (
                      <>
                        {includeHideBox && hideBox && (
                          <div
                            className="ar-figure-hidebox"
                            style={{
                              left: `${hideBox.x * 100}%`,
                              top: `${hideBox.y * 100}%`,
                              width: `${hideBox.width * 100}%`,
                              height: `${hideBox.height * 100}%`,
                            }}
                          />
                        )}
                        <span
                          className="ar-figure-hotspot is-target"
                          style={{
                            left: `${pendingPoint.x * 100}%`,
                            top: `${pendingPoint.y * 100}%`,
                          }}
                        >
                          +
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="ar-btn ar-btn-ghost ar-btn-sm"
                    onClick={() =>
                      handleToggleFigureStatus(
                        activeFigure.id,
                        activeFigure.verificationStatus === "excluded"
                          ? "verified"
                          : "excluded"
                      )
                    }
                  >
                    {activeFigure.verificationStatus === "excluded"
                      ? "Re-enable figure for identification"
                      : "Exclude figure from visual quizzes"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right: Annotation Form & Saved Hotspots */}
          <div className="ar-doc-panel">
            <div className="ar-doc-panel-head">
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 600 }}>
                Verified hotspots ({activeFigure?.annotations.length ?? 0})
              </h2>
            </div>

            <div className="ar-doc-panel-body">
              <form className="ar-form-stack" onSubmit={handleSaveAnnotation}>
                <p style={{ margin: 0, fontSize: "12.5px", color: "var(--color-text-secondary)" }}>
                  {pendingPoint
                    ? `Selected hotspot at (${Math.round(pendingPoint.x * 100)}%, ${Math.round(pendingPoint.y * 100)}%). Enter the verified structure label below.`
                    : "Step 1: Click any anatomical structure on the figure to set its hotspot position."}
                </p>

                <label className="ar-config-field">
                  <span className="ar-config-label">Correct anatomical / scientific label</span>
                  <input
                    type="text"
                    className="ar-input"
                    required
                    value={labelText}
                    onChange={(e) => setLabelText(e.target.value)}
                    placeholder="e.g. Spine of scapula"
                    data-testid="annotation-label-input"
                  />
                </label>

                <label className="ar-config-field">
                  <span className="ar-config-label">Accepted synonyms (comma-separated, optional)</span>
                  <input
                    type="text"
                    className="ar-input"
                    value={synonymsInput}
                    onChange={(e) => setSynonymsInput(e.target.value)}
                    placeholder="e.g. Scapular spine, Spina scapulae"
                  />
                </label>

                <label className="ar-config-field">
                  <span className="ar-config-label">Explanation (optional)</span>
                  <textarea
                    className="ar-textarea"
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Source-grounded note shown after the student answers."
                  />
                </label>

                <label className="ar-checkbox-row">
                  <input
                    type="checkbox"
                    checked={includeHideBox}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIncludeHideBox(next);
                      if (next && pendingPoint) {
                        setHideBox({
                          x: Math.max(0, pendingPoint.x - 0.08),
                          y: Math.max(0, pendingPoint.y - 0.03),
                          width: 0.16,
                          height: 0.06,
                        });
                      }
                    }}
                  />
                  <span>
                    Add non-destructive hide-label overlay box to mask printed diagram text during quizzes
                  </span>
                </label>

                {error && (
                  <div className="ar-config-warning" role="alert">
                    <AlertTriangleIcon size={16} />
                    <span>{error}</span>
                  </div>
                )}

                {successMsg && (
                  <div className="ar-study-quota-strip" role="status">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                      <CheckCircleIcon size={15} />
                      {successMsg}
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  className="ar-btn ar-btn-primary"
                  disabled={saving || !pendingPoint}
                  data-testid="save-annotation-btn"
                >
                  {saving ? "Saving..." : "Save verified hotspot"}
                </button>
              </form>

              {activeFigure && activeFigure.annotations.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
                  {activeFigure.annotations.map((ann, idx) => (
                    <div
                      key={ann.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "10px",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        background: "var(--color-bg)",
                        border: "1px solid var(--color-border)",
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: "13.5px" }}>
                          {idx + 1}. {ann.labelText}
                        </strong>
                        {ann.acceptedSynonyms.length > 0 && (
                          <div style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                            Synonyms: {ann.acceptedSynonyms.join(", ")}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="ar-btn ar-btn-ghost ar-btn-sm"
                        onClick={() => handleDeleteAnnotation(activeFigure.id, ann.id)}
                        aria-label={`Remove ${ann.labelText}`}
                      >
                        <TrashIcon size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
