"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Canine3DCatalog } from "@/domain/anatomy/canine3dTypes";
import type { AnatomyStructure } from "@/domain/anatomy/types";
import {
  countUnanswered,
  formatDuration,
  selectExamAnswer,
  toggleFlagQuestion,
} from "@/domain/practice/examSession";
import {
  SYSTEM_LABELS,
  type ExamSessionState,
} from "@/domain/practice/types";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
  ClockIcon,
  FlagIcon,
} from "@/features/atlas/components/BrandIcons";
import { ExamDiagramPreview } from "./ExamDiagramPreview";
import { LazyPractice3DStage } from "./LazyPractice3DStage";

interface MockExamSessionViewProps {
  initialSession: ExamSessionState;
  catalog3d: Canine3DCatalog | null;
  structuresById: Map<string, AnatomyStructure>;
  onSubmitExam: (finalSession: ExamSessionState, submittedAtMs: number) => void;
  onExitExam: () => void;
  onSessionProgress?: (state: ExamSessionState) => void;
  aiNotice?: string | null;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export function MockExamSessionView({
  initialSession,
  catalog3d,
  structuresById,
  onSubmitExam,
  onExitExam,
  onSessionProgress,
  aiNotice,
}: MockExamSessionViewProps) {
  const [session, setSession] = useState<ExamSessionState>(initialSession);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [confirmExitOpen, setConfirmExitOpen] = useState<boolean>(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [visualOverrides, setVisualOverrides] = useState<
    Record<string, "2d" | "3d">
  >({});
  const submittedGuardRef = useRef<boolean>(false);

  const timerLimitSeconds =
    session.config.timerMinutes !== null
      ? session.config.timerMinutes * 60
      : null;

  const finalizeSubmit = useCallback(
    (currentSession: ExamSessionState) => {
      if (submittedGuardRef.current) return;
      submittedGuardRef.current = true;
      const now = Date.now();
      const closed: ExamSessionState = {
        ...currentSession,
        submittedAtMs: now,
      };
      setSession(closed);
      setConfirmSubmitOpen(false);
      onSubmitExam(closed, now);
    },
    [onSubmitExam]
  );

  // Live timer (tracks elapsed time; auto-submits cleanly if optional countdown expires)
  useEffect(() => {
    if (session.submittedAtMs !== null) return;
    const interval = window.setInterval(() => {
      const elapsed = Math.max(
        0,
        Math.floor((Date.now() - session.startedAtMs) / 1000)
      );
      setElapsedSeconds(elapsed);
      if (timerLimitSeconds !== null && elapsed >= timerLimitSeconds) {
        window.clearInterval(interval);
        finalizeSubmit(session);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [session, timerLimitSeconds, finalizeSubmit]);

  const currentQuestion = session.questions[session.currentIndex];
  const totalQuestions = session.questions.length;
  const answeredCount = useMemo(
    () => Object.keys(session.answers).length,
    [session.answers]
  );
  const unansweredCount = useMemo(() => countUnanswered(session), [session]);
  const flaggedSet = useMemo(
    () => new Set(session.flaggedIds),
    [session.flaggedIds]
  );

  const selectedOptionId = currentQuestion
    ? session.answers[currentQuestion.id] ?? null
    : null;
  const isCurrentFlagged = currentQuestion
    ? flaggedSet.has(currentQuestion.id)
    : false;
  const progressPct = Math.round(
    (answeredCount / Math.max(totalQuestions, 1)) * 100
  );

  const remainingSeconds =
    timerLimitSeconds !== null
      ? Math.max(0, timerLimitSeconds - elapsedSeconds)
      : null;
  const timerLow = remainingSeconds !== null && remainingSeconds <= 120;

  const handleSelectOption = (optionId: string) => {
    if (!currentQuestion || submittedGuardRef.current) return;
    setSession((prev) => {
      const next = selectExamAnswer(prev, currentQuestion.id, optionId);
      onSessionProgress?.(next);
      return next;
    });
  };

  const handleToggleFlag = () => {
    if (!currentQuestion || submittedGuardRef.current) return;
    setSession((prev) => {
      const next = toggleFlagQuestion(prev, currentQuestion.id);
      onSessionProgress?.(next);
      return next;
    });
  };

  const handleJump = (index: number) => {
    if (index < 0 || index >= totalQuestions) return;
    setSession((prev) => ({ ...prev, currentIndex: index }));
    setMobileNavOpen(false);
  };

  if (!currentQuestion) return null;

  return (
    <div className="ar-page ar-exam-page" data-testid="mock-exam-session">
      {/* Focused Exam Header */}
      <header className="ar-exam-topbar">
        <div className="ar-exam-topbar-left">
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={() => setConfirmExitOpen(true)}
            data-testid="exam-exit-btn"
          >
            <ChevronLeftIcon size={15} />
            <span>Exit examination</span>
          </button>
          <span
            className="ar-session-counter ar-tabular"
            data-testid="exam-question-counter"
          >
            Question {session.currentIndex + 1} of {totalQuestions}
          </span>
        </div>

        <div className="ar-exam-topbar-right">
          <span
            className={`ar-exam-timer ar-tabular ${timerLow ? "is-low" : ""}`}
            aria-label={
              remainingSeconds !== null
                ? "Remaining examination time"
                : "Elapsed examination time"
            }
            data-testid="exam-timer"
          >
            <ClockIcon size={14} />
            <span>
              {remainingSeconds !== null
                ? formatDuration(remainingSeconds)
                : formatDuration(elapsedSeconds)}
            </span>
          </span>

          <button
            type="button"
            className="ar-btn ar-btn-secondary ar-btn-sm ar-exam-nav-mobile-btn"
            onClick={() => setMobileNavOpen((o) => !o)}
            aria-expanded={mobileNavOpen}
          >
            Questions ({answeredCount}/{totalQuestions})
          </button>

          <button
            type="button"
            className="ar-btn ar-btn-primary ar-btn-sm"
            onClick={() => setConfirmSubmitOpen(true)}
            disabled={submittedGuardRef.current}
            data-testid="exam-submit-btn"
          >
            Submit examination
          </button>
        </div>
      </header>

      {/* Progress Bar */}
      <div className="ar-exam-progress-row">
        <div
          className="ar-progress-track"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Examination progress"
        >
          <div
            className="ar-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="ar-exam-progress-text ar-tabular">
          {answeredCount} of {totalQuestions} answered
          {session.flaggedIds.length > 0
            ? ` · ${session.flaggedIds.length} flagged`
            : ""}
        </span>
      </div>

      {aiNotice && (
        <div className="ar-study-quota-strip" role="status" style={{ marginBottom: "10px" }}>
          <span className="ar-study-quota-meta">{aiNotice}</span>
        </div>
      )}

      {/* Main 2-column Exam Layout: Question Stage + Question Navigator */}
      <div className="ar-exam-layout">
        <section className="ar-exam-question-card" aria-live="polite" aria-label="Current examination question">
          <div className="ar-exam-question-head">
            <div className="ar-exam-kicker-group">
              <span className="ar-exam-kicker">
                {currentQuestion.pdfSource
                  ? currentQuestion.pdfSource.topic
                  : SYSTEM_LABELS[currentQuestion.system]}
              </span>
              <span className="ar-exam-kicker-dot" aria-hidden="true">
                ·
              </span>
              <span className="ar-exam-kicker-sub">
                {currentQuestion.categoryLabel}
              </span>
              <span className="ar-exam-kicker-dot" aria-hidden="true">
                ·
              </span>
              <span className="ar-exam-kicker-sub">
                {currentQuestion.difficulty.charAt(0).toUpperCase() +
                  currentQuestion.difficulty.slice(1)}
              </span>
            </div>

            <button
              type="button"
              className={`ar-btn ar-btn-sm ar-flag-btn ${isCurrentFlagged ? "is-flagged" : "ar-btn-ghost"}`}
              onClick={handleToggleFlag}
              aria-pressed={isCurrentFlagged}
              data-testid="exam-flag-btn"
            >
              <FlagIcon size={14} filled={isCurrentFlagged} />
              <span>{isCurrentFlagged ? "Flagged" : "Flag for review"}</span>
            </button>
          </div>

          <h1 className="ar-exam-prompt" data-testid="exam-question-prompt">
            {currentQuestion.prompt}
          </h1>

          {currentQuestion.pdfSource?.figureImageUrl && (
            <figure style={{ margin: "0 0 14px" }}>
              <div className="ar-figure-stage-wrap">
                <img
                  src={currentQuestion.pdfSource.figureImageUrl}
                  alt={currentQuestion.pdfSource.figureCaption || "Source PDF diagram"}
                  className="ar-figure-stage-img"
                />
              </div>
              {currentQuestion.pdfSource.figureCaption && (
                <figcaption style={{ fontSize: "12px", color: "var(--color-text-secondary)", marginTop: "6px" }}>
                  {currentQuestion.pdfSource.figureCaption}
                </figcaption>
              )}
            </figure>
          )}

          {(() => {
            const has2D = Boolean(currentQuestion.diagramRef);
            const has3D = Boolean(currentQuestion.model3dRef && catalog3d);
            if (!has2D && !has3D) return null;

            const defaultModality: "2d" | "3d" =
              currentQuestion.category === "model_3d_identification" && has3D
                ? "3d"
                : has2D
                  ? "2d"
                  : "3d";
            const activeModality =
              visualOverrides[currentQuestion.id] ?? defaultModality;

            if (activeModality === "3d" && currentQuestion.model3dRef && has3D) {
              return (
                <LazyPractice3DStage
                  model3dRef={currentQuestion.model3dRef}
                  catalog={catalog3d}
                  structuresById={structuresById}
                  interactionMode="highlight"
                  canSwitchTo2D={has2D}
                  onSwitchTo2D={() =>
                    setVisualOverrides((prev) => ({
                      ...prev,
                      [currentQuestion.id]: "2d",
                    }))
                  }
                />
              );
            }

            if (currentQuestion.diagramRef) {
              return (
                <ExamDiagramPreview
                  diagramRef={currentQuestion.diagramRef}
                  canSwitchTo3D={has3D}
                  onSwitchTo3D={() =>
                    setVisualOverrides((prev) => ({
                      ...prev,
                      [currentQuestion.id]: "3d",
                    }))
                  }
                />
              );
            }

            return null;
          })()}

          {/* Four selectable answer options — NO correctness revealed before submission */}
          <div
            className="ar-option-list"
            role="radiogroup"
            aria-label={`Answer choices for question ${session.currentIndex + 1}`}
          >
            {currentQuestion.options.map((opt, idx) => {
              const isSelected = selectedOptionId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`ar-option-btn ${isSelected ? "is-selected" : ""}`}
                  onClick={() => handleSelectOption(opt.id)}
                  data-testid={`exam-option-${idx}`}
                >
                  <span className="ar-option-letter">
                    {OPTION_LETTERS[idx]}
                  </span>
                  <span className="ar-option-text">{opt.text}</span>
                </button>
              );
            })}
          </div>

          {/* Previous / Next footer */}
          <div className="ar-exam-card-footer">
            <button
              type="button"
              className="ar-btn ar-btn-secondary"
              disabled={session.currentIndex === 0}
              onClick={() => handleJump(session.currentIndex - 1)}
              data-testid="exam-prev-btn"
            >
              <ChevronLeftIcon size={15} />
              <span>Previous</span>
            </button>

            {session.currentIndex + 1 < totalQuestions ? (
              <button
                type="button"
                className="ar-btn ar-btn-primary"
                onClick={() => handleJump(session.currentIndex + 1)}
                data-testid="exam-next-btn"
              >
                <span>Next</span>
                <ArrowRightIcon size={15} />
              </button>
            ) : (
              <button
                type="button"
                className="ar-btn ar-btn-primary"
                onClick={() => setConfirmSubmitOpen(true)}
                data-testid="exam-finish-btn"
              >
                <span>Submit examination</span>
                <ArrowRightIcon size={15} />
              </button>
            )}
          </div>
        </section>

        {/* Question Navigator Panel */}
        <aside
          className={`ar-exam-navigator ${mobileNavOpen ? "is-mobile-open" : ""}`}
          aria-label="Question navigator"
          data-testid="exam-navigator"
        >
          <div className="ar-exam-nav-head">
            <h2 className="ar-exam-nav-title">Question navigator</h2>
            <span className="ar-exam-nav-count ar-tabular">
              {answeredCount}/{totalQuestions}
            </span>
          </div>

          <div className="ar-exam-nav-grid">
            {session.questions.map((q, idx) => {
              const isCurrent = idx === session.currentIndex;
              const isAnswered = Boolean(session.answers[q.id]);
              const isFlagged = flaggedSet.has(q.id);
              return (
                <button
                  key={q.id}
                  type="button"
                  className={[
                    "ar-exam-nav-cell",
                    isCurrent ? "is-current" : "",
                    isAnswered ? "is-answered" : "",
                    isFlagged ? "is-flagged" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => handleJump(idx)}
                  aria-label={`Question ${idx + 1}${isAnswered ? ", answered" : ", unanswered"}${isFlagged ? ", flagged" : ""}`}
                  aria-current={isCurrent ? "step" : undefined}
                  data-testid={`exam-nav-q-${idx + 1}`}
                >
                  <span className="ar-tabular">{idx + 1}</span>
                  {isFlagged && <span className="ar-exam-nav-flag-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="ar-exam-nav-legend">
            <span className="ar-legend-item">
              <span className="ar-legend-swatch is-answered" /> Answered
            </span>
            <span className="ar-legend-item">
              <span className="ar-legend-swatch is-unanswered" /> Unanswered
            </span>
            <span className="ar-legend-item">
              <span className="ar-legend-swatch is-flagged" /> Flagged
            </span>
          </div>
        </aside>
      </div>

      {/* Exit Confirmation Dialog */}
      {confirmExitOpen && (
        <div
          className="ar-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-exam-title"
          data-testid="exam-exit-modal"
        >
          <div className="ar-confirm-modal">
            <h2 id="exit-exam-title" className="ar-confirm-title">
              Exit unfinished examination?
            </h2>
            <p className="ar-confirm-body">
              You have answered {answeredCount} of {totalQuestions} questions.
              Exiting now will discard your current session without saving a
              score.
            </p>
            <div className="ar-confirm-actions">
              <button
                type="button"
                className="ar-btn ar-btn-secondary"
                onClick={() => setConfirmExitOpen(false)}
              >
                Continue examination
              </button>
              <button
                type="button"
                className="ar-btn ar-btn-danger"
                onClick={onExitExam}
                data-testid="exam-confirm-exit-btn"
              >
                Exit examination
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit Confirmation Dialog */}
      {confirmSubmitOpen && (
        <div
          className="ar-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-exam-title"
          data-testid="exam-submit-modal"
        >
          <div className="ar-confirm-modal">
            <h2 id="submit-exam-title" className="ar-confirm-title">
              Submit examination?
            </h2>
            {unansweredCount > 0 ? (
              <div className="ar-config-warning" role="alert">
                <AlertTriangleIcon size={16} />
                <span>
                  You still have{" "}
                  <strong>
                    {unansweredCount}{" "}
                    {unansweredCount === 1 ? "unanswered question" : "unanswered questions"}
                  </strong>
                  . Unanswered questions are marked incorrect after submission.
                </span>
              </div>
            ) : (
              <p className="ar-confirm-body">
                All {totalQuestions} questions have been answered.
                {session.flaggedIds.length > 0
                  ? ` You have ${session.flaggedIds.length} flagged ${session.flaggedIds.length === 1 ? "question" : "questions"} if you wish to review before submitting.`
                  : " Ready to grade your examination and view detailed explanations?"}
              </p>
            )}
            <div className="ar-confirm-actions">
              <button
                type="button"
                className="ar-btn ar-btn-secondary"
                onClick={() => setConfirmSubmitOpen(false)}
              >
                Return to questions
              </button>
              <button
                type="button"
                className="ar-btn ar-btn-primary"
                onClick={() => finalizeSubmit(session)}
                disabled={submittedGuardRef.current}
                data-testid="exam-confirm-submit-btn"
              >
                Confirm &amp; submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
