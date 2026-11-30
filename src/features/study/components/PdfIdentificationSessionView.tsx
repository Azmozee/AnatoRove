"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { PdfIdentificationQuestionItem } from "@/domain/study/types";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ResetIcon,
  XCircleIcon,
} from "@/features/atlas/components/BrandIcons";

interface PdfIdentificationSessionViewProps {
  questions: PdfIdentificationQuestionItem[];
  aiNotice?: string | null;
  onExit: () => void;
  onRestart: () => void;
}

interface GradedFeedback {
  isCorrect: boolean;
  correctAnswer: string;
  acceptedAnswers: string[];
  explanation: string;
  sourcePages: number[];
  sourceExcerpt: string;
  documentId: string;
  documentTitle: string;
}

export function PdfIdentificationSessionView({
  questions,
  aiNotice,
  onExit,
  onRestart,
}: PdfIdentificationSessionViewProps) {
  const [index, setIndex] = useState(0);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<GradedFeedback | null>(null);
  const [score, setScore] = useState(0);
  const [missedQuestions, setMissedQuestions] = useState<PdfIdentificationQuestionItem[]>([]);
  const [completed, setCompleted] = useState(false);
  const [questionStartedAt, setQuestionStartedAt] = useState<number>(() => Date.now());
  const [inputMode, setInputMode] = useState<"choice" | "type">("choice");

  const current = questions[index];
  const progressPct = Math.round(((index + (feedback ? 1 : 0)) / Math.max(questions.length, 1)) * 100);

  const canUseChoice = useMemo(
    () => Boolean(current && current.options.length >= 2),
    [current]
  );

  const effectiveInputMode = canUseChoice ? inputMode : "type";

  const submitAnswer = async (payload: {
    submittedText?: string;
    selectedHotspotAnnotationId?: string;
  }) => {
    if (!current || feedback || submitting) return;
    setSubmitting(true);
    try {
      const responseTimeMs = Math.max(100, Date.now() - questionStartedAt);
      const res = await fetch("/api/study/identification/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: current.id,
          submittedText: payload.submittedText ?? null,
          selectedHotspotAnnotationId: payload.selectedHotspotAnnotationId ?? null,
          responseTimeMs,
        }),
      });
      if (!res.ok) return;
      const graded = (await res.json()) as GradedFeedback;
      setFeedback(graded);
      if (graded.isCorrect) {
        setScore((s) => s + 1);
      } else {
        setMissedQuestions((prev) => [...prev, current]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    if (index + 1 >= questions.length) {
      setCompleted(true);
      return;
    }
    setIndex((i) => i + 1);
    setTypedAnswer("");
    setSelectedOption(null);
    setFeedback(null);
    setQuestionStartedAt(Date.now());
  };

  if (completed) {
    const pct = Math.round((score / Math.max(questions.length, 1)) * 100);
    const primaryDocId = questions[0]?.documentId;
    return (
      <div className="ar-page ar-practice-hub" data-testid="pdf-ident-complete">
        <section className="ar-results-header-card">
          <p className="ar-eyebrow">PDF IDENTIFICATION COMPLETE</p>
          <h1 className="ar-results-score-title ar-tabular">
            {score} / {questions.length}{" "}
            <span className="ar-results-pct">({pct}%)</span>
          </h1>
          <p className="ar-page-lead" style={{ marginTop: "6px" }}>
            Your adaptive learning schedule has been updated so missed structures and terms return earlier for review.
          </p>
          <div className="ar-results-actions" style={{ marginTop: "16px" }}>
            <button type="button" className="ar-btn ar-btn-primary" onClick={onRestart}>
              <ResetIcon size={15} />
              <span>Practice again</span>
            </button>
            {primaryDocId && (
              <Link href={`/study/${primaryDocId}`} className="ar-btn ar-btn-secondary">
                Open source PDF
              </Link>
            )}
            <button type="button" className="ar-btn ar-btn-ghost" onClick={onExit}>
              Return to Practice
            </button>
          </div>
          {missedQuestions.length > 0 && (
            <div style={{ marginTop: "16px", fontSize: "13px", color: "var(--color-text-secondary)" }}>
              Missed items recorded for priority review: {missedQuestions.length}
            </div>
          )}
        </section>
      </div>
    );
  }

  if (!current) return null;

  return (
    <div className="ar-page ar-practice-hub" data-testid="pdf-identification-session">
      <header className="ar-exam-topbar">
        <div className="ar-exam-topbar-left">
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={onExit}
          >
            <ChevronLeftIcon size={15} />
            <span>Exit identification</span>
          </button>
          <span className="ar-session-counter ar-tabular">
            Item {index + 1} of {questions.length}
          </span>
        </div>
        <div className="ar-exam-topbar-right">
          <span className="ar-status-pill">
            {current.isVisual ? "Visual diagram identification" : "Text-based identification"}
          </span>
          <span className="ar-tabular" style={{ fontSize: "13px", fontWeight: 600 }}>
            Score: {score}/{index + (feedback ? 1 : 0)}
          </span>
        </div>
      </header>

      <div className="ar-exam-progress-row">
        <div className="ar-progress-track">
          <div className="ar-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {aiNotice && (
        <div className="ar-study-quota-strip" role="status">
          <span className="ar-study-quota-meta">{aiNotice}</span>
        </div>
      )}

      <section className="ar-exam-question-card" aria-label="Identification prompt">
        <div className="ar-exam-question-head">
          <div className="ar-exam-kicker-group">
            <span className="ar-exam-kicker">{current.topic}</span>
            <span className="ar-exam-kicker-dot">·</span>
            <span className="ar-exam-kicker-sub">{current.documentTitle}</span>
            <span className="ar-exam-kicker-dot">·</span>
            <span className="ar-exam-kicker-sub">
              p. {current.sourcePages.join(", ")}
            </span>
          </div>

          {canUseChoice && !feedback && (
            <div style={{ display: "flex", gap: "4px" }}>
              <button
                type="button"
                className={`ar-chip ${effectiveInputMode === "choice" ? "is-active" : ""}`}
                onClick={() => setInputMode("choice")}
              >
                Choose term
              </button>
              <button
                type="button"
                className={`ar-chip ${effectiveInputMode === "type" ? "is-active" : ""}`}
                onClick={() => setInputMode("type")}
              >
                Type name
              </button>
            </div>
          )}
        </div>

        <h1 className="ar-exam-prompt" data-testid="pdf-ident-prompt">
          {current.prompt}
        </h1>

        {/* Original source PDF figure with non-destructive hide-label overlays */}
        {current.isVisual && current.figure && (
          <figure style={{ margin: "0 0 16px", display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div className="ar-figure-stage-wrap">
              <img
                src={current.figure.imageUrl}
                alt={`Source diagram from page ${current.figure.pageNumber}`}
                className="ar-figure-stage-img"
              />

              {/* Non-destructive hide-label boxes conceal printed labels until answered */}
              {!feedback &&
                (current.figure.allHotspots ?? []).map(
                  (h) =>
                    h.hideBox && (
                      <div
                        key={`hide-${h.id}`}
                        className="ar-figure-hidebox"
                        style={{
                          left: `${h.hideBox.x * 100}%`,
                          top: `${h.hideBox.y * 100}%`,
                          width: `${h.hideBox.width * 100}%`,
                          height: `${h.hideBox.height * 100}%`,
                        }}
                      />
                    )
                )}

              {/* Highlighted target hotspot */}
              {current.figure.annotation && (
                <span
                  className={`ar-figure-hotspot ${feedback ? "is-correct" : "is-target"}`}
                  style={{
                    left: `${current.figure.annotation.normX * 100}%`,
                    top: `${current.figure.annotation.normY * 100}%`,
                  }}
                  aria-label="Target anatomical structure"
                >
                  ?
                </span>
              )}
            </div>
            <figcaption style={{ marginTop: "6px", fontSize: "12px", color: "var(--color-text-secondary)" }}>
              Original figure · {current.documentTitle}, page {current.figure.pageNumber}
            </figcaption>
          </figure>
        )}

        {/* Answer Input: Multiple Choice OR Type Anatomical Name */}
        {effectiveInputMode === "choice" && current.options.length > 0 ? (
          <div className="ar-option-list" role="radiogroup" aria-label="Identification choices">
            {current.options.map((opt, idx) => {
              const isSelected = selectedOption === opt.text;
              const isRevealedCorrect =
                feedback &&
                feedback.correctAnswer.toLowerCase() === opt.text.toLowerCase();
              const isRevealedWrong =
                feedback && isSelected && !feedback.isCorrect;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={Boolean(feedback) || submitting}
                  className={[
                    "ar-option-btn",
                    isSelected ? "is-selected" : "",
                    isRevealedCorrect ? "is-correct" : "",
                    isRevealedWrong ? "is-wrong" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    setSelectedOption(opt.text);
                    void submitAnswer({ submittedText: opt.text });
                  }}
                  data-testid={`pdf-ident-opt-${idx}`}
                >
                  <span className="ar-option-letter">
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <span className="ar-option-text">{opt.text}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (typedAnswer.trim()) {
                void submitAnswer({ submittedText: typedAnswer.trim() });
              }
            }}
            style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}
          >
            <input
              type="text"
              className="ar-input"
              style={{ flex: "1 1 240px" }}
              disabled={Boolean(feedback) || submitting}
              value={typedAnswer}
              onChange={(e) => setTypedAnswer(e.target.value)}
              placeholder="Type the exact anatomical or scientific term..."
              aria-label="Type your identification answer"
              data-testid="pdf-ident-type-input"
            />
            <button
              type="submit"
              className="ar-btn ar-btn-primary"
              disabled={Boolean(feedback) || submitting || !typedAnswer.trim()}
              data-testid="pdf-ident-submit-btn"
            >
              Check answer
            </button>
          </form>
        )}

        {/* Immediate Feedback Panel */}
        {feedback && (
          <div
            className={`ar-review-card ${feedback.isCorrect ? "is-correct" : "is-wrong"}`}
            style={{ marginTop: "16px" }}
            role="status"
            data-testid="pdf-ident-feedback"
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
              {feedback.isCorrect ? (
                <>
                  <CheckCircleIcon size={17} />
                  <span>Correct — {feedback.correctAnswer}</span>
                </>
              ) : (
                <>
                  <XCircleIcon size={17} />
                  <span>Incorrect · Correct answer: {feedback.correctAnswer}</span>
                </>
              )}
            </div>
            <p style={{ margin: "8px 0 0", fontSize: "14px", lineHeight: 1.6 }}>
              {feedback.explanation}
            </p>
            <div className="ar-review-card-foot" style={{ marginTop: "10px" }}>
              <span className="ar-review-source">
                Source: {feedback.documentTitle} (p. {feedback.sourcePages.join(", ")})
              </span>
              <Link
                href={`/study/${feedback.documentId}`}
                className="ar-btn ar-btn-secondary ar-btn-sm"
              >
                Open source PDF
              </Link>
            </div>
          </div>
        )}

        <div className="ar-exam-card-footer">
          <div />
          {feedback && (
            <button
              type="button"
              className="ar-btn ar-btn-primary"
              onClick={handleNext}
              data-testid="pdf-ident-next-btn"
            >
              <span>{index + 1 < questions.length ? "Next item" : "View summary"}</span>
              <ArrowRightIcon size={15} />
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
