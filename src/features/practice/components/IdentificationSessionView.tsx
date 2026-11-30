"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { buildSafePracticeClue } from "@/domain/anatomy/practice";
import type { AnatomyStructure, DiagramMarker } from "@/domain/anatomy/types";
import type { IdentificationQuestion } from "@/domain/practice/types";
import {
  DiagramStage,
  type PracticePinStatus,
} from "@/features/atlas/components/DiagramStage";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ResetIcon,
  XCircleIcon,
} from "@/features/atlas/components/BrandIcons";

interface IdentificationAttempt {
  question: IdentificationQuestion;
  selectedLabel: string;
  selectedStructureId: string | null;
  selectedOptionId: string | null;
  correct: boolean;
}

interface IdentificationSessionViewProps {
  questions: IdentificationQuestion[];
  structuresById: Map<string, AnatomyStructure>;
  isOfflineMode: boolean;
  offlineDiagramIds: Set<string>;
  onComplete: (summary: {
    score: number;
    total: number;
    missedStructureIds: string[];
    title: string;
    diagramId: string;
  }) => void;
  onRetryMissed: (missedQuestions: IdentificationQuestion[]) => void;
  onRestart: () => void;
  onExit: () => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export function IdentificationSessionView({
  questions,
  structuresById,
  isOfflineMode,
  offlineDiagramIds,
  onComplete,
  onRetryMissed,
  onRestart,
  onExit,
}: IdentificationSessionViewProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [attempts, setAttempts] = useState<IdentificationAttempt[]>([]);
  const [lastAttempt, setLastAttempt] = useState<IdentificationAttempt | null>(
    null
  );
  const [showClue, setShowClue] = useState(false);
  const [finished, setFinished] = useState(false);

  const currentQuestion = !finished ? questions[currentIndex] ?? null : null;

  const handleMarkerSelect = (marker: DiagramMarker) => {
    if (
      !currentQuestion ||
      lastAttempt ||
      currentQuestion.kind !== "locate_on_diagram"
    ) {
      return;
    }

    const tappedStruct = structuresById.get(marker.structureId);
    const correct = marker.structureId === currentQuestion.structure.id;
    const record: IdentificationAttempt = {
      question: currentQuestion,
      selectedLabel: tappedStruct?.name ?? marker.label,
      selectedStructureId: marker.structureId,
      selectedOptionId: null,
      correct,
    };
    setLastAttempt(record);
    setAttempts((prev) => [...prev, record]);
  };

  const handleOptionSelect = (optionId: string, optionText: string) => {
    if (
      !currentQuestion ||
      lastAttempt ||
      currentQuestion.kind === "locate_on_diagram"
    ) {
      return;
    }
    const correct = optionId === currentQuestion.correctOptionId;
    const record: IdentificationAttempt = {
      question: currentQuestion,
      selectedLabel: optionText,
      selectedStructureId: null,
      selectedOptionId: optionId,
      correct,
    };
    setLastAttempt(record);
    setAttempts((prev) => [...prev, record]);
  };

  const handleNext = () => {
    if (!currentQuestion) return;
    const nextIdx = currentIndex + 1;
    if (nextIdx >= questions.length) {
      setFinished(true);
      setLastAttempt(null);
      const score = attempts.filter((a) => a.correct).length;
      const missedIds = attempts
        .filter((a) => !a.correct)
        .map((a) => a.question.structure.id);
      const uniqueDiagrams = new Set(questions.map((q) => q.diagram.diagramId));
      const firstDiag = questions[0]?.diagram;
      onComplete({
        score,
        total: questions.length,
        missedStructureIds: missedIds,
        title:
          uniqueDiagrams.size === 1 && firstDiag
            ? firstDiag.shortTitle
            : `Identification practice (${questions.length} structures)`,
        diagramId:
          uniqueDiagrams.size === 1 && firstDiag
            ? firstDiag.diagramId
            : "multi-diagram",
      });
      return;
    }
    setCurrentIndex(nextIdx);
    setLastAttempt(null);
    setShowClue(false);
  };

  const practicePinStatuses = useMemo<Record<string, PracticePinStatus>>(() => {
    if (!currentQuestion) return {};

    // Before answering:
    // - locate_on_diagram: all pins completely blank (zero spoilers)
    // - identify_highlighted / name_multiple_choice: highlight ONLY the target pin with "?" (no label leak)
    if (!lastAttempt) {
      if (currentQuestion.kind !== "locate_on_diagram") {
        return {
          [currentQuestion.structure.id]: {
            kind: "highlight",
          },
        };
      }
      return {};
    }

    // After answering: reveal feedback pin statuses & structure name
    const statuses: Record<string, PracticePinStatus> = {};
    if (lastAttempt.correct) {
      statuses[currentQuestion.structure.id] = {
        kind: "correct",
        label: currentQuestion.structure.name,
      };
    } else {
      if (lastAttempt.selectedStructureId) {
        statuses[lastAttempt.selectedStructureId] = {
          kind: "wrong",
          label: `Selected: ${lastAttempt.selectedLabel}`,
        };
      }
      statuses[currentQuestion.structure.id] = {
        kind: "target",
        label: `Target: ${currentQuestion.structure.name}`,
      };
    }
    return statuses;
  }, [currentQuestion, lastAttempt]);

  const scoreSoFar = attempts.filter((a) => a.correct).length;
  const missedAttempts = attempts.filter((a) => !a.correct);
  const progressPct = Math.round(
    (attempts.length / Math.max(questions.length, 1)) * 100
  );

  if (finished) {
    const pct = Math.round((scoreSoFar / Math.max(questions.length, 1)) * 100);
    return (
      <div className="ar-page ar-practice-hub" data-testid="practice-summary">
        <div className="ar-results-header-card">
          <div className="ar-results-header-top">
            <div>
              <p className="ar-eyebrow">IDENTIFICATION COMPLETE</p>
              <h1 className="ar-page-title ar-tabular">
                {scoreSoFar} / {questions.length} correct ({pct}%)
              </h1>
              <p className="ar-page-lead">
                Session saved locally on this device
                {isOfflineMode ? " while offline" : ""}.
              </p>
            </div>
            <div className="ar-results-actions">
              {missedAttempts.length > 0 && (
                <button
                  type="button"
                  className="ar-btn ar-btn-primary"
                  onClick={() =>
                    onRetryMissed(missedAttempts.map((m) => m.question))
                  }
                  data-testid="practice-retry-missed-btn"
                >
                  Retry {missedAttempts.length} missed
                </button>
              )}
              <button
                type="button"
                className="ar-btn ar-btn-secondary"
                onClick={onRestart}
              >
                <ResetIcon size={15} />
                <span>Practice again</span>
              </button>
              <button
                type="button"
                className="ar-btn ar-btn-ghost"
                onClick={onExit}
              >
                Return to Practice
              </button>
            </div>
          </div>
        </div>

        {missedAttempts.length > 0 ? (
          <section className="ar-config-panel">
            <h2 className="ar-config-heading">
              Review missed structures ({missedAttempts.length})
            </h2>
            <ul className="ar-review-simple-list">
              {missedAttempts.map((m, idx) => (
                <li key={`${m.question.id}-${idx}`} className="ar-review-simple-item">
                  <div className="ar-review-simple-main">
                    <strong>{m.question.structure.name}</strong>
                    <span className="ar-mistake-sub">
                      Your answer: {m.selectedLabel}
                    </span>
                    <p className="ar-card-supporting" style={{ margin: "4px 0 0" }}>
                      {m.question.explanation}
                    </p>
                  </div>
                  <Link
                    href={`/atlas?structure=${encodeURIComponent(m.question.structure.id)}&diagram=${encodeURIComponent(m.question.diagram.diagramId)}`}
                    className="ar-btn ar-btn-secondary ar-btn-sm"
                  >
                    Open in Atlas
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="ar-feedback-box is-correct">
            <div className="ar-feedback-title">
              <CheckCircleIcon size={18} />
              <span>All structures identified accurately.</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!currentQuestion) return null;

  const viewUnavailableOffline =
    isOfflineMode && !offlineDiagramIds.has(currentQuestion.diagram.diagramId);

  const kindLabel =
    currentQuestion.kind === "locate_on_diagram"
      ? "Select on diagram"
      : currentQuestion.kind === "identify_highlighted"
        ? "Identify highlighted marker"
        : "Choose anatomical name";

  return (
    <div className="ar-page">
      {/* Compact Session Top Strip */}
      <section
        className="ar-session-topbar"
        aria-label="Identification session status"
        data-testid="practice-prompt-bar"
      >
        <div className="ar-session-topbar-left">
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={onExit}
            data-testid="practice-exit-btn"
          >
            <ChevronLeftIcon size={15} />
            <span>Back to Practice</span>
          </button>
          <span className="ar-session-counter ar-tabular">
            Question {currentIndex + 1} of {questions.length}
          </span>
          <span className="ar-session-meta-pill">{kindLabel}</span>
        </div>

        <div className="ar-session-topbar-right">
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
        </div>
      </section>

      <div
        className="ar-progress-track ar-session-progress"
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

      <div className="ar-practice-grid">
        <div>
          <DiagramStage
            diagram={currentQuestion.diagram}
            selectedStructureId={null}
            onSelectMarker={handleMarkerSelect}
            hideLabels={true}
            practiceMode={true}
            practicePinStatuses={practicePinStatuses}
            practiceInteractiveDisabled={
              currentQuestion.kind !== "locate_on_diagram" ||
              Boolean(lastAttempt)
            }
            offlineUnavailable={viewUnavailableOffline}
          />
        </div>

        <aside
          className="ar-practice-side"
          aria-label="Question prompt and feedback"
        >
          <div className="ar-ident-prompt-block">
            <span className="ar-practice-question-kicker">
              {currentQuestion.diagram.shortTitle}
            </span>
            {currentQuestion.kind === "locate_on_diagram" ? (
              <>
                <h2
                  className="ar-practice-target-name"
                  data-testid="practice-target-name"
                >
                  {currentQuestion.structure.name}
                </h2>
                {currentQuestion.structure.commonName && (
                  <p className="ar-practice-target-sub" style={{ margin: "2px 0 0" }}>
                    ({currentQuestion.structure.commonName})
                  </p>
                )}
                <p className="ar-practice-side-body" style={{ marginTop: "8px" }}>
                  Select the matching marker directly on the unlabeled diagram.
                </p>
              </>
            ) : (
              <h2
                className="ar-ident-question-heading"
                data-testid="practice-target-name"
              >
                {currentQuestion.prompt}
              </h2>
            )}

            {showClue && !lastAttempt && (
              <p className="ar-practice-hint-text">
                <strong>Hint:</strong>{" "}
                {buildSafePracticeClue(currentQuestion.structure)}
              </p>
            )}
          </div>

          {/* Multiple-choice options for identify_highlighted / name_multiple_choice */}
          {currentQuestion.kind !== "locate_on_diagram" &&
            currentQuestion.options && (
              <div
                className="ar-option-list"
                role="radiogroup"
                aria-label="Answer options"
              >
                {currentQuestion.options.map((opt, idx) => {
                  const isSelected = lastAttempt?.selectedOptionId === opt.id;
                  const isCorrectOpt =
                    Boolean(lastAttempt) &&
                    opt.id === currentQuestion.correctOptionId;
                  const isWrongSelected =
                    Boolean(lastAttempt) && isSelected && !isCorrectOpt;

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={[
                        "ar-option-btn",
                        isSelected ? "is-selected" : "",
                        isCorrectOpt ? "is-correct" : "",
                        isWrongSelected ? "is-wrong" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      disabled={Boolean(lastAttempt)}
                      onClick={() => handleOptionSelect(opt.id, opt.text)}
                      data-testid={`ident-option-${idx}`}
                    >
                      <span className="ar-option-letter">
                        {OPTION_LETTERS[idx]}
                      </span>
                      <span className="ar-option-text">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            )}

          {!lastAttempt && currentQuestion.kind === "locate_on_diagram" && (
            <div
              className="ar-practice-awaiting"
              data-testid="practice-awaiting-answer"
            >
              <p style={{ margin: 0 }}>
                Tap a marker pin on the diagram. Zoom and pan at any time to
                inspect dense regions.
              </p>
            </div>
          )}

          {lastAttempt && (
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
                    <span>Correct · {currentQuestion.structure.name}</span>
                  </>
                ) : (
                  <>
                    <XCircleIcon size={17} />
                    <span>Incorrect · Selected {lastAttempt.selectedLabel}</span>
                  </>
                )}
              </div>
              <p className="ar-feedback-desc">
                {lastAttempt.correct
                  ? currentQuestion.explanation
                  : `Correct structure: ${currentQuestion.structure.name}. ${currentQuestion.structure.shortDefinition}`}
              </p>
              <div className="ar-feedback-actions">
                <button
                  type="button"
                  className="ar-btn ar-btn-primary ar-btn-sm"
                  onClick={handleNext}
                  data-testid="practice-next-btn"
                >
                  <span>
                    {currentIndex + 1 >= questions.length
                      ? "View summary"
                      : "Next question"}
                  </span>
                  <ArrowRightIcon size={14} />
                </button>
                <Link
                  href={`/atlas?structure=${encodeURIComponent(currentQuestion.structure.id)}&diagram=${encodeURIComponent(currentQuestion.diagram.diagramId)}`}
                  className="ar-btn ar-btn-secondary ar-btn-sm"
                >
                  Study in Atlas
                </Link>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
