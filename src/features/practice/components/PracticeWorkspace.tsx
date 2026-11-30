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
  ArrowRightIcon,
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

  const currentQuestion =
    phase === "active" ? queue[currentIndex] ?? null : null;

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

  // Pin visual statuses — strictly blank before answer submission so zero answers leak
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
        label: `Selected: ${lastAttempt.selectedName}`,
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
  const progressPct = Math.round(
    (attempts.length / Math.max(queue.length, 1)) * 100
  );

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
      <header className="ar-page-header">
        <div className="ar-page-header-left">
          <p className="ar-eyebrow">IDENTIFICATION PRACTICE</p>
          <h1 className="ar-page-title">Practice anatomical identification</h1>
          <p className="ar-page-lead">
            Select the matching marker directly on the unlabeled diagram. Labels
            remain hidden until you submit an answer.
          </p>
        </div>

        <div className="ar-page-header-controls">
          <label className="ar-inline-select-wrap">
            <span className="ar-inline-select-label">Diagram</span>
            <select
              className="ar-view-select"
              value={activeDiagram?.diagramId ?? ""}
              onChange={(e) => handleViewChange(e.target.value)}
              aria-label="Choose practice diagram view"
              data-testid="practice-diagram-select"
            >
              {dataset.diagrams.map((d) => (
                <option key={d.diagramId} value={d.diagramId}>
                  {d.shortTitle} ({d.markers.length} markers)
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
      </header>

      {/* Active Question Prompt Banner */}
      {phase === "active" && currentQuestion && (
        <section
          className="ar-practice-prompt-bar"
          role="region"
          aria-live="polite"
          data-testid="practice-prompt-bar"
        >
          <div className="ar-practice-prompt-main">
            <div className="ar-practice-question-kicker">
              Question {currentIndex + 1} of {queue.length}
            </div>
            <div className="ar-practice-target-row">
              <p
                className="ar-practice-target-name"
                data-testid="practice-target-name"
              >
                {currentQuestion.structure.name}
              </p>
              {currentQuestion.structure.commonName && (
                <span className="ar-practice-target-sub">
                  ({currentQuestion.structure.commonName})
                </span>
              )}
            </div>
            {showClue && !lastAttempt && (
              <p className="ar-practice-hint-text">
                <strong>Region hint:</strong>{" "}
                {buildSafePracticeClue(currentQuestion.structure)}
              </p>
            )}
          </div>

          <div className="ar-practice-prompt-actions">
            <span
              className="ar-score-chip ar-tabular"
              data-testid="practice-score-badge"
            >
              Score {scoreSoFar} / {attempts.length}
            </span>
            {!lastAttempt && (
              <button
                type="button"
                className="ar-btn ar-btn-ghost ar-btn-sm"
                onClick={() => setShowClue((s) => !s)}
              >
                {showClue ? "Hide hint" : "Show hint"}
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
        </section>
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
              practiceInteractiveDisabled={
                phase !== "active" || Boolean(lastAttempt)
              }
              offlineUnavailable={viewUnavailableOffline}
            />
          ) : (
            <div className="ar-stage-card">
              <div className="ar-stage-error">
                <strong>No practice diagram available</strong>
                <p style={{ margin: 0 }}>
                  Download an offline study pack in Settings to practice
                  offline.
                </p>
              </div>
            </div>
          )}
        </div>

        <aside
          className="ar-practice-side"
          aria-label="Practice controls and feedback"
        >
          {phase === "ready" && pool && (
            <>
              <div>
                <h2 className="ar-practice-side-title">Ready to begin</h2>
                <p className="ar-practice-side-body">
                  Labels and structure details stay hidden until you choose a
                  marker. Use zoom and pan at any time to inspect dense regions.
                </p>
              </div>

              <div className="ar-practice-summary-box">
                <span className="ar-tabular">
                  <strong>{eligibleCandidates.length}</strong>{" "}
                  {eligibleCandidates.length === 1 ? "structure" : "structures"}{" "}
                  included in this view
                </span>
              </div>

              <button
                type="button"
                className="ar-btn ar-btn-primary ar-btn-block"
                onClick={() => startSession()}
                disabled={
                  eligibleCandidates.length === 0 || viewUnavailableOffline
                }
                data-testid="start-practice-btn"
              >
                <span>
                  Start practice ({eligibleCandidates.length} structures)
                </span>
                <ArrowRightIcon size={16} />
              </button>

              {eligibleCandidates.length === 0 && (
                <p className="ar-card-supporting" style={{ margin: 0 }}>
                  No eligible mapped structures exist on this view.
                </p>
              )}
            </>
          )}

          {phase === "active" && currentQuestion && (
            <>
              <div className="ar-practice-metric-head">
                <div className="ar-practice-metric-row">
                  <span className="ar-card-label">Progress</span>
                  <span className="ar-mono-meta ar-tabular">
                    {attempts.length} / {queue.length} answered ({progressPct}%)
                  </span>
                </div>
                <div
                  className="ar-progress-track"
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="ar-progress-fill"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {!lastAttempt ? (
                <div
                  className="ar-practice-awaiting"
                  data-testid="practice-awaiting-answer"
                >
                  <p style={{ margin: 0 }}>
                    <strong>Select a marker on the diagram</strong> matching{" "}
                    <strong>{currentQuestion.structure.name}</strong>.
                  </p>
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
                        <CheckCircleIcon size={17} />
                        <span>Correct · {lastAttempt.targetName}</span>
                      </>
                    ) : (
                      <>
                        <XCircleIcon size={17} />
                        <span>
                          Incorrect · Selected {lastAttempt.selectedName}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="ar-feedback-desc">
                    {lastAttempt.correct
                      ? currentQuestion.structure.shortDefinition
                      : `The target marker (★) is ${lastAttempt.targetName} (${currentQuestion.structure.bodyRegion}). ${currentQuestion.structure.shortDefinition}`}
                  </p>
                  <div className="ar-feedback-actions">
                    <button
                      type="button"
                      className="ar-btn ar-btn-primary ar-btn-sm"
                      onClick={handleNext}
                      data-testid="practice-next-btn"
                    >
                      <span>
                        {currentIndex + 1 >= queue.length
                          ? "View results"
                          : "Next structure"}
                      </span>
                      <ArrowRightIcon size={14} />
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
            <div className="ar-practice-finished" data-testid="practice-summary">
              <span className="ar-badge ar-badge-ok">Session complete</span>
              <h2 className="ar-practice-score-heading ar-tabular">
                {scoreSoFar} / {queue.length} correct (
                {Math.round((scoreSoFar / Math.max(queue.length, 1)) * 100)}%)
              </h2>
              <p className="ar-practice-side-body">
                Result saved locally on this device
                {isOfflineMode ? " while offline" : ""}.
              </p>

              <div className="ar-feedback-actions">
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
                  <span>Practice view again</span>
                </button>
              </div>

              {missedAttempts.length > 0 ? (
                <div className="ar-practice-mistakes">
                  <p className="ar-card-label">
                    Review missed structures ({missedAttempts.length})
                  </p>
                  <ul className="ar-citation-list">
                    {missedAttempts.map((m, i) => (
                      <li
                        key={`${m.targetStructureId}-${i}`}
                        className="ar-citation-item"
                      >
                        <div className="ar-citation-title">{m.targetName}</div>
                        <div className="ar-mistake-sub">
                          Selected instead: {m.selectedName}
                        </div>
                        <div style={{ marginTop: "6px" }}>
                          <Link
                            href={`/atlas?structure=${encodeURIComponent(m.targetStructureId)}&diagram=${encodeURIComponent(activeDiagram?.diagramId ?? "")}`}
                            className="ar-credit-link"
                          >
                            Review in Atlas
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
                    <span>All structures identified accurately.</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {practiceHistory.length > 0 && (
            <details className="ar-details-accordion">
              <summary>
                Recent practice history ({practiceHistory.length})
              </summary>
              <ul className="ar-subparts-list">
                {practiceHistory.slice(0, 6).map((item) => (
                  <li key={item.sessionId} className="ar-subpart-item">
                    <strong>{item.diagramTitle}</strong>
                    <div className="ar-card-supporting">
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
