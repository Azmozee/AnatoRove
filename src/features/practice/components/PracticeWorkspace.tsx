"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  buildPracticePool,
  buildSafePracticeClue,
  shuffleCandidates,
  type PracticeCandidate,
} from "@/domain/anatomy/practice";
import type { DiagramMarker } from "@/domain/anatomy/types";
import {
  DiagramStage,
  type PracticePinStatus,
} from "@/features/atlas/components/DiagramStage";
import {
  CheckCircleIcon,
  ResetIcon,
  XCircleIcon,
} from "@/features/atlas/components/BrandIcons";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";

type SessionPhase = "ready" | "active" | "finished";

interface AttemptRecord {
  targetStructureId: string;
  targetName: string;
  selectedStructureId: string;
  selectedName: string;
  correct: boolean;
}

export function PracticeWorkspace() {
  const searchParams = useSearchParams();
  const {
    dataset,
    isOfflineMode,
    offlineDiagramIds,
    practiceHistory,
    recordPracticeSession,
  } = useOfflineAtlas();

  const structuresById = useMemo(
    () => new Map(dataset.structures.map((s) => [s.id, s])),
    [dataset.structures]
  );
  const diagramsById = useMemo(
    () => new Map(dataset.diagrams.map((d) => [d.diagramId, d])),
    [dataset.diagrams]
  );

  const initialDiagramId = useMemo(() => {
    const param = searchParams.get("diagram");
    if (param && diagramsById.has(param)) return param;
    if (diagramsById.has("canis.diagram.skeleton.lateral-left.v1")) {
      return "canis.diagram.skeleton.lateral-left.v1";
    }
    return dataset.diagrams[0]?.diagramId ?? "";
  }, [searchParams, diagramsById, dataset.diagrams]);

  const [diagramId, setDiagramId] = useState<string>(initialDiagramId);
  const [phase, setPhase] = useState<SessionPhase>("ready");
  const [queue, setQueue] = useState<PracticeCandidate[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [lastAttempt, setLastAttempt] = useState<AttemptRecord | null>(null);
  const [showClue, setShowClue] = useState<boolean>(false);

  useEffect(() => {
    if (!diagramsById.has(diagramId) && dataset.diagrams[0]) {
      setDiagramId(dataset.diagrams[0].diagramId);
    }
  }, [diagramId, diagramsById, dataset.diagrams]);

  const activeDiagram =
    diagramsById.get(diagramId) ?? dataset.diagrams[0] ?? null;

  const pool = useMemo(() => {
    if (!activeDiagram) return null;
    return buildPracticePool(activeDiagram, structuresById);
  }, [activeDiagram, structuresById]);

  const eligibleCandidates = useMemo(() => {
    if (!pool) return [];
    return pool.eligibleDraftCandidates;
  }, [pool]);

  const startSession = (customCandidates?: PracticeCandidate[]) => {
    const source = customCandidates ?? eligibleCandidates;
    if (source.length === 0) return;
    const shuffled = shuffleCandidates(source);
    setQueue(shuffled);
    setCurrentIndex(0);
    setAttempts([]);
    setLastAttempt(null);
    setShowClue(false);
    setPhase("active");
  };

  const handleViewChange = (nextId: string) => {
    setDiagramId(nextId);
    setPhase("ready");
    setQueue([]);
    setAttempts([]);
    setLastAttempt(null);
    setShowClue(false);
  };

  const currentQuestion = phase === "active" ? queue[currentIndex] ?? null : null;

  const handleMarkerAnswer = (marker: DiagramMarker) => {
    if (phase !== "active" || !currentQuestion || lastAttempt) return;

    const tappedStruct = structuresById.get(marker.structureId);
    const correct = marker.structureId === currentQuestion.structure.id;

    const record: AttemptRecord = {
      targetStructureId: currentQuestion.structure.id,
      targetName: currentQuestion.structure.name,
      selectedStructureId: marker.structureId,
      selectedName: tappedStruct?.name ?? marker.label,
      correct,
    };

    setLastAttempt(record);
    setAttempts((prev) => [...prev, record]);
  };

  const handleNext = async () => {
    if (!currentQuestion || !activeDiagram) return;
    const nextIdx = currentIndex + 1;
    if (nextIdx >= queue.length) {
      setPhase("finished");
      setLastAttempt(null);
      const score = attempts.filter((a) => a.correct).length;
      const missedIds = attempts
        .filter((a) => !a.correct)
        .map((a) => a.targetStructureId);
      await recordPracticeSession({
        diagramId: activeDiagram.diagramId,
        diagramTitle: activeDiagram.shortTitle,
        score,
        total: queue.length,
        missedStructureIds: missedIds,
      }).catch(() => {});
      return;
    }
    setCurrentIndex(nextIdx);
    setLastAttempt(null);
    setShowClue(false);
  };

  // Pin visual statuses — strictly blank before answer submission so zero answers leak!
  const practicePinStatuses = useMemo<Record<string, PracticePinStatus>>(() => {
    if (phase !== "active" || !lastAttempt || !currentQuestion) return {};
    const statuses: Record<string, PracticePinStatus> = {};
    if (lastAttempt.correct) {
      statuses[lastAttempt.targetStructureId] = {
        kind: "correct",
        label: lastAttempt.targetName,
      };
    } else {
      statuses[lastAttempt.selectedStructureId] = {
        kind: "wrong",
        label: `You tapped: ${lastAttempt.selectedName}`,
      };
      statuses[lastAttempt.targetStructureId] = {
        kind: "target",
        label: `Target: ${lastAttempt.targetName}`,
      };
    }
    return statuses;
  }, [phase, lastAttempt, currentQuestion]);

  const scoreSoFar = attempts.filter((a) => a.correct).length;
  const missedAttempts = attempts.filter((a) => !a.correct);

  const handleRetryMissed = () => {
    const missedIds = new Set(missedAttempts.map((m) => m.targetStructureId));
    const missedCandidates = eligibleCandidates.filter((c) =>
      missedIds.has(c.structure.id)
    );
    if (missedCandidates.length > 0) {
      startSession(missedCandidates);
    }
  };

  const viewUnavailableOffline =
    isOfflineMode &&
    activeDiagram !== null &&
    !offlineDiagramIds.has(activeDiagram.diagramId);

  return (
    <div className="ar-page">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "14px",
        }}
      >
        <div>
          <span className="ar-badge ar-badge-teal">
            Identification Practice · Labels Hidden
          </span>
          <h1
            className="ar-home-title"
            style={{ fontSize: "clamp(24px, 3vw, 32px)", marginTop: "6px" }}
          >
            Tap-to-Identify Canine Anatomy
          </h1>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--atlas-muted)" }}>
              Diagram:
            </span>
            <select
              className="ar-view-select"
              value={activeDiagram?.diagramId ?? ""}
              onChange={(e) => handleViewChange(e.target.value)}
              aria-label="Choose practice diagram view"
              data-testid="practice-diagram-select"
            >
              {dataset.diagrams.map((d) => (
                <option key={d.diagramId} value={d.diagramId}>
                  [{d.layer.toUpperCase()}] {d.shortTitle} ({d.markers.length} pins)
                </option>
              ))}
            </select>
          </label>
          {activeDiagram && (
            <Link
              href={`/atlas?diagram=${encodeURIComponent(activeDiagram.diagramId)}`}
              className="ar-btn ar-btn-secondary ar-btn-sm"
            >
              Open in Atlas
            </Link>
          )}
        </div>
      </div>

      {/* Prompt bar during active quiz */}
      {phase === "active" && currentQuestion && (
        <div
          className="ar-practice-prompt-bar"
          style={{ marginBottom: "14px" }}
          role="region"
          aria-live="polite"
          data-testid="practice-prompt-bar"
        >
          <div>
            <div style={{ fontSize: "11.5px", fontWeight: 700, color: "var(--atlas-teal)", textTransform: "uppercase" }}>
              Question {currentIndex + 1} of {queue.length} · Tap the matching marker
            </div>
            <p className="ar-practice-target-name" data-testid="practice-target-name">
              {currentQuestion.structure.name}
            </p>
            {currentQuestion.structure.commonName && (
              <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--atlas-muted)" }}>
                ({currentQuestion.structure.commonName})
              </p>
            )}
            {showClue && !lastAttempt && (
              <p style={{ margin: "6px 0 0", fontSize: "12.5px", color: "var(--atlas-body)" }}>
                Hint: {buildSafePracticeClue(currentQuestion.structure)}
              </p>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span className="ar-badge ar-badge-slate" data-testid="practice-score-badge">
              Score: {scoreSoFar} / {attempts.length}
            </span>
            {!lastAttempt && (
              <button
                type="button"
                className="ar-btn ar-btn-ghost ar-btn-sm"
                onClick={() => setShowClue((s) => !s)}
              >
                {showClue ? "Hide hint" : "Show region hint"}
              </button>
            )}
            <button
              type="button"
              className="ar-btn ar-btn-secondary ar-btn-sm"
              onClick={() => setPhase("ready")}
            >
              End session
            </button>
          </div>
        </div>
      )}

      <div className="ar-practice-grid">
        <div>
          {activeDiagram ? (
            <DiagramStage
              diagram={activeDiagram}
              selectedStructureId={null}
              onSelectMarker={handleMarkerAnswer}
              hideLabels={true}
              practiceMode={true}
              practicePinStatuses={practicePinStatuses}
              practiceInteractiveDisabled={phase !== "active" || Boolean(lastAttempt)}
              offlineUnavailable={viewUnavailableOffline}
            />
          ) : (
            <div className="ar-stage-card">
              <div className="ar-stage-error">
                <strong>No practice diagram available</strong>
                <p style={{ margin: 0 }}>
                  Download an offline study pack in Downloads to practice offline.
                </p>
              </div>
            </div>
          )}
        </div>

        <aside className="ar-practice-side" aria-label="Practice controls and feedback">
          {phase === "ready" && pool && (
            <>
              <div>
                <h2 style={{ margin: "0 0 6px", fontSize: "17px" }}>
                  Ready to practice
                </h2>
                <p style={{ margin: 0, fontSize: "13.5px", color: "var(--atlas-body)" }}>
                  Labels and anatomy cards remain hidden until you tap a marker on
                  the diagram. Zoom in anytime for closely packed structures.
                </p>
              </div>

              <div className="ar-pack-meta">
                <span>
                  <strong>{eligibleCandidates.length}</strong>{" "}
                  {eligibleCandidates.length === 1 ? "structure" : "structures"} ready on this view
                </span>
              </div>

              <button
                type="button"
                className="ar-btn ar-btn-primary"
                onClick={() => startSession()}
                disabled={eligibleCandidates.length === 0 || viewUnavailableOffline}
                data-testid="start-practice-btn"
              >
                Start practice ({eligibleCandidates.length} structures)
              </button>

              {eligibleCandidates.length === 0 && (
                <p style={{ margin: 0, fontSize: "12.5px", color: "var(--atlas-muted)" }}>
                  No eligible mapped structures exist on this view.
                </p>
              )}
            </>
          )}

          {phase === "active" && currentQuestion && (
            <>
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                    color: "var(--atlas-muted)",
                    marginBottom: "6px",
                  }}
                >
                  <span>Progress</span>
                  <span>
                    {attempts.length} / {queue.length} answered
                  </span>
                </div>
                <div className="ar-progress-track">
                  <div
                    className="ar-progress-fill"
                    style={{
                      width: `${Math.round((attempts.length / Math.max(queue.length, 1)) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              {!lastAttempt ? (
                <div
                  style={{
                    padding: "14px",
                    borderRadius: "10px",
                    background: "var(--atlas-pale)",
                    border: "1px solid var(--atlas-line)",
                    fontSize: "13px",
                    color: "var(--atlas-body)",
                  }}
                  data-testid="practice-awaiting-answer"
                >
                  <strong>Waiting for your selection.</strong> Tap or press Enter on
                  the marker for <strong>{currentQuestion.structure.name}</strong>.
                  Anatomy cards and pin labels stay hidden until you answer.
                </div>
              ) : (
                <div
                  className={`ar-feedback-box ${lastAttempt.correct ? "is-correct" : "is-wrong"}`}
                  role="status"
                  aria-live="assertive"
                  data-testid="practice-feedback"
                >
                  <div className="ar-feedback-title">
                    {lastAttempt.correct ? (
                      <>
                        <CheckCircleIcon size={18} />
                        <span>Correct · {lastAttempt.targetName}</span>
                      </>
                    ) : (
                      <>
                        <XCircleIcon size={18} />
                        <span>Incorrect · You tapped {lastAttempt.selectedName}</span>
                      </>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: "13px", lineHeight: 1.45 }}>
                    {lastAttempt.correct
                      ? currentQuestion.structure.shortDefinition
                      : `The target marker (★) is ${lastAttempt.targetName} (${currentQuestion.structure.bodyRegion}). ${currentQuestion.structure.shortDefinition}`}
                  </p>
                  <div style={{ display: "flex", gap: "8px", marginTop: "6px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="ar-btn ar-btn-primary ar-btn-sm"
                      onClick={handleNext}
                      data-testid="practice-next-btn"
                    >
                      {currentIndex + 1 >= queue.length ? "Finish & view results" : "Next structure →"}
                    </button>
                    <Link
                      href={`/atlas?structure=${encodeURIComponent(currentQuestion.structure.id)}&diagram=${encodeURIComponent(activeDiagram?.diagramId ?? "")}`}
                      className="ar-btn ar-btn-secondary ar-btn-sm"
                    >
                      Study card
                    </Link>
                  </div>
                </div>
              )}
            </>
          )}

          {phase === "finished" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }} data-testid="practice-summary">
              <span className="ar-badge ar-badge-ok">Session Complete</span>
              <h2 style={{ margin: 0, fontSize: "24px", fontFamily: "var(--font-jakarta), sans-serif" }}>
                Score: {scoreSoFar} / {queue.length} (
                {Math.round((scoreSoFar / Math.max(queue.length, 1)) * 100)}%)
              </h2>
              <p style={{ margin: 0, fontSize: "13px", color: "var(--atlas-body)" }}>
                Result saved locally on this device{isOfflineMode ? " while offline" : ""}.
              </p>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {missedAttempts.length > 0 && (
                  <button
                    type="button"
                    className="ar-btn ar-btn-primary ar-btn-sm"
                    onClick={handleRetryMissed}
                    data-testid="practice-retry-missed-btn"
                  >
                    Retry {missedAttempts.length} missed
                  </button>
                )}
                <button
                  type="button"
                  className="ar-btn ar-btn-secondary ar-btn-sm"
                  onClick={() => startSession()}
                >
                  <ResetIcon size={14} />
                  <span>Practice full view again</span>
                </button>
              </div>

              {missedAttempts.length > 0 ? (
                <div>
                  <p className="ar-card-label" style={{ marginBottom: "8px" }}>
                    Review Mistakes ({missedAttempts.length})
                  </p>
                  <ul className="ar-citation-list">
                    {missedAttempts.map((m, i) => (
                      <li key={`${m.targetStructureId}-${i}`} className="ar-citation-item">
                        <div className="ar-citation-title">{m.targetName}</div>
                        <div style={{ fontSize: "12px", color: "var(--err-ink)" }}>
                          Selected instead: {m.selectedName}
                        </div>
                        <div style={{ marginTop: "6px" }}>
                          <Link
                            href={`/atlas?structure=${encodeURIComponent(m.targetStructureId)}&diagram=${encodeURIComponent(activeDiagram?.diagramId ?? "")}`}
                            className="ar-credit-link"
                          >
                            Review anatomy card →
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="ar-feedback-box is-correct">
                  <div className="ar-feedback-title">
                    <CheckCircleIcon size={18} />
                    <span>Zero mistakes on this pass!</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {practiceHistory.length > 0 && (
            <details className="ar-details-accordion">
              <summary>Local Practice History ({practiceHistory.length})</summary>
              <ul className="ar-subparts-list">
                {practiceHistory.slice(0, 6).map((item) => (
                  <li key={item.sessionId} className="ar-subpart-item">
                    <strong>{item.diagramTitle}</strong>
                    <div style={{ fontSize: "12px", color: "var(--atlas-body)" }}>
                      Score: {item.score}/{item.total}
                      {item.wasOffline ? " · Offline" : ""} ·{" "}
                      {new Date(item.completedAt).toLocaleString()}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}
