"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Canine3DCatalog } from "@/domain/anatomy/canine3dTypes";
import type { AnatomyStructure } from "@/domain/anatomy/types";
import { formatDuration } from "@/domain/practice/examSession";
import {
  SYSTEM_LABELS,
  type ExamConfig,
  type ExamEvaluationResult,
} from "@/domain/practice/types";
import type { PdfExamMetadata } from "@/domain/study/types";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  Cube3DIcon,
  FlagIcon,
  ResetIcon,
  XCircleIcon,
} from "@/features/atlas/components/BrandIcons";
import { ExamDiagramPreview } from "./ExamDiagramPreview";
import { LazyPractice3DStage } from "./LazyPractice3DStage";

interface MockExamResultsViewProps {
  config: ExamConfig;
  result: ExamEvaluationResult;
  catalog3d: Canine3DCatalog | null;
  structuresById: Map<string, AnatomyStructure>;
  onRetryExam: () => void;
  onReturnToPractice: () => void;
  pdfMetadata?: PdfExamMetadata | null;
  onPracticeWeakTopics?: (weakTopics: string[]) => void;
  onGenerateAnotherExam?: () => void;
}

type ReviewFilter = "all" | "missed" | "flagged" | "correct";

export function MockExamResultsView({
  config,
  result,
  catalog3d,
  structuresById,
  onRetryExam,
  onReturnToPractice,
  pdfMetadata,
  onPracticeWeakTopics,
  onGenerateAnotherExam,
}: MockExamResultsViewProps) {
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [active3DReviewId, setActive3DReviewId] = useState<string | null>(null);
  const reviewSectionRef = useRef<HTMLElement | null>(null);

  const filteredItems = useMemo(() => {
    switch (reviewFilter) {
      case "missed":
        return result.reviewItems.filter((item) => !item.isCorrect);
      case "flagged":
        return result.reviewItems.filter((item) => item.wasFlagged);
      case "correct":
        return result.reviewItems.filter((item) => item.isCorrect);
      default:
        return result.reviewItems;
    }
  }, [result.reviewItems, reviewFilter]);

  const missedCount = result.incorrectCount + result.unansweredCount;
  const flaggedCount = result.reviewItems.filter((i) => i.wasFlagged).length;

  const exploreAtlasHref = useMemo(() => {
    const firstMissed = result.missedStructureIds[0];
    if (firstMissed) {
      return `/atlas?structure=${encodeURIComponent(firstMissed)}`;
    }
    if (config.system === "bone") return "/atlas?layer=skeleton";
    if (config.system === "joint") return "/atlas?layer=joints";
    if (config.system === "muscle") return "/atlas?layer=muscles";
    return "/atlas";
  }, [result.missedStructureIds, config.system]);

  const isPdfExam = Boolean(pdfMetadata || (result.byTopic && result.byTopic.length > 0));
  const primaryPdfDocId =
    pdfMetadata?.documentIds[0] ??
    result.reviewItems[0]?.question.pdfSource?.documentId ??
    null;

  const scrollToReview = (filter?: ReviewFilter) => {
    if (filter) setReviewFilter(filter);
    reviewSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="ar-page ar-practice-hub" data-testid="mock-exam-results">
      {/* Summary Header Card */}
      <section className="ar-results-header-card">
        <div className="ar-results-header-top">
          <div>
            <p className="ar-eyebrow">EXAMINATION RESULTS</p>
            <h1 className="ar-results-score-title ar-tabular" data-testid="exam-results-score">
              {result.correctCount} / {result.totalQuestions}{" "}
              <span className="ar-results-pct">({result.percentage}%)</span>
            </h1>
            <p className="ar-page-lead" style={{ marginTop: "6px" }}>
              Completed in{" "}
              <span className="ar-tabular">{formatDuration(result.elapsedSeconds)}</span>.
              Review your answers and explanations below.
            </p>
          </div>

          <div className="ar-results-actions">
            <button
              type="button"
              className="ar-btn ar-btn-primary"
              onClick={() => scrollToReview(missedCount > 0 ? "missed" : "all")}
              data-testid="results-review-btn"
            >
              <span>{missedCount > 0 ? "Review incorrect answers" : "Review answers"}</span>
              <ArrowRightIcon size={15} />
            </button>
            <button
              type="button"
              className="ar-btn ar-btn-secondary"
              onClick={onRetryExam}
              data-testid="results-retry-btn"
            >
              <ResetIcon size={15} />
              <span>Retry examination</span>
            </button>
            {isPdfExam && onPracticeWeakTopics && (result.weakTopics?.length ?? 0) > 0 && (
              <button
                type="button"
                className="ar-btn ar-btn-secondary"
                onClick={() => onPracticeWeakTopics(result.weakTopics ?? [])}
                data-testid="results-weak-topics-btn"
              >
                Practice weak topics
              </button>
            )}
            {isPdfExam && onGenerateAnotherExam && (
              <button
                type="button"
                className="ar-btn ar-btn-secondary"
                onClick={onGenerateAnotherExam}
                data-testid="results-generate-another-btn"
              >
                Generate another examination
              </button>
            )}
            {isPdfExam && primaryPdfDocId ? (
              <Link
                href={`/study/${encodeURIComponent(primaryPdfDocId)}`}
                className="ar-btn ar-btn-secondary"
                data-testid="results-open-pdf-link"
              >
                Return to study summary
              </Link>
            ) : (
              <Link
                href={exploreAtlasHref}
                className="ar-btn ar-btn-secondary"
                data-testid="results-explore-atlas-link"
              >
                Explore relevant anatomy
              </Link>
            )}
            <button
              type="button"
              className="ar-btn ar-btn-ghost"
              onClick={onReturnToPractice}
              data-testid="results-return-btn"
            >
              Return to Practice
            </button>
          </div>
        </div>

        {/* Clean 4-column summary metrics */}
        <dl className="ar-results-metrics">
          <div className="ar-results-metric-cell">
            <dt>Correct</dt>
            <dd className="ar-tabular is-correct" data-testid="results-correct-count">
              {result.correctCount}
            </dd>
          </div>
          <div className="ar-results-metric-cell">
            <dt>Incorrect</dt>
            <dd className="ar-tabular is-incorrect" data-testid="results-incorrect-count">
              {result.incorrectCount}
            </dd>
          </div>
          <div className="ar-results-metric-cell">
            <dt>Unanswered</dt>
            <dd className="ar-tabular" data-testid="results-unanswered-count">
              {result.unansweredCount}
            </dd>
          </div>
          <div className="ar-results-metric-cell">
            <dt>Time spent</dt>
            <dd className="ar-tabular" data-testid="results-time-spent">
              {formatDuration(result.elapsedSeconds)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Performance Breakdown by Topic & Document (PDF Exams) */}
      {((result.byTopic && result.byTopic.length > 0) ||
        (result.byDocument && result.byDocument.length > 0)) && (
        <section
          className="ar-results-breakdown-grid"
          aria-label="Study material performance breakdown"
        >
          {result.byTopic && result.byTopic.length > 0 && (
            <div className="ar-config-panel ar-breakdown-card">
              <h2 className="ar-config-heading">Topic performance</h2>
              <ul className="ar-breakdown-list">
                {result.byTopic.map((bucket) => (
                  <li key={bucket.key} className="ar-breakdown-row">
                    <div className="ar-breakdown-label-row">
                      <span>{bucket.label}</span>
                      <span className="ar-tabular ar-breakdown-score">
                        {bucket.correct}/{bucket.total} ({bucket.percentage}%)
                      </span>
                    </div>
                    <div className="ar-progress-track">
                      <div
                        className="ar-progress-fill"
                        style={{ width: `${bucket.percentage}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              {result.weakTopics && result.weakTopics.length > 0 && (
                <p style={{ margin: "10px 0 0", fontSize: "12.5px", color: "var(--color-warning)" }}>
                  Focus areas: {result.weakTopics.join(", ")}
                </p>
              )}
            </div>
          )}

          {result.byDocument && result.byDocument.length > 0 && (
            <div className="ar-config-panel ar-breakdown-card">
              <h2 className="ar-config-heading">Document performance</h2>
              <ul className="ar-breakdown-list">
                {result.byDocument.map((bucket) => (
                  <li key={bucket.key} className="ar-breakdown-row">
                    <div className="ar-breakdown-label-row">
                      <span>{bucket.label}</span>
                      <span className="ar-tabular ar-breakdown-score">
                        {bucket.correct}/{bucket.total} ({bucket.percentage}%)
                      </span>
                    </div>
                    <div className="ar-progress-track">
                      <div
                        className="ar-progress-fill"
                        style={{ width: `${bucket.percentage}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Performance Breakdown by System & Region */}
      {(result.bySystem.length > 0 || result.byRegion.length > 0) && (
        <section
          className="ar-results-breakdown-grid"
          aria-label="Performance breakdown"
        >
          {result.bySystem.length > 0 && (
            <div className="ar-config-panel ar-breakdown-card">
              <h2 className="ar-config-heading">Performance by anatomical system</h2>
              <ul className="ar-breakdown-list">
                {result.bySystem.map((bucket) => (
                  <li key={bucket.key} className="ar-breakdown-row">
                    <div className="ar-breakdown-label-row">
                      <span>{bucket.label}</span>
                      <span className="ar-tabular ar-breakdown-score">
                        {bucket.correct}/{bucket.total} ({bucket.percentage}%)
                      </span>
                    </div>
                    <div className="ar-progress-track">
                      <div
                        className="ar-progress-fill"
                        style={{ width: `${bucket.percentage}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.byRegion.length > 0 && (
            <div className="ar-config-panel ar-breakdown-card">
              <h2 className="ar-config-heading">Performance by region</h2>
              <ul className="ar-breakdown-list">
                {result.byRegion.map((bucket) => (
                  <li key={bucket.key} className="ar-breakdown-row">
                    <div className="ar-breakdown-label-row">
                      <span>{bucket.label}</span>
                      <span className="ar-tabular ar-breakdown-score">
                        {bucket.correct}/{bucket.total} ({bucket.percentage}%)
                      </span>
                    </div>
                    <div className="ar-progress-track">
                      <div
                        className="ar-progress-fill"
                        style={{ width: `${bucket.percentage}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Answer Review Section */}
      <section
        ref={reviewSectionRef}
        className="ar-review-section"
        aria-labelledby="exam-review-heading"
        data-testid="exam-answer-review"
      >
        <div className="ar-review-head">
          <h2 id="exam-review-heading" className="ar-section-heading-lg">
            Answer review
          </h2>

          <div
            className="ar-review-filters"
            role="tablist"
            aria-label="Filter answer review"
          >
            <button
              type="button"
              role="tab"
              aria-selected={reviewFilter === "all"}
              className={`ar-chip ${reviewFilter === "all" ? "is-active" : ""}`}
              onClick={() => setReviewFilter("all")}
            >
              All ({result.totalQuestions})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={reviewFilter === "missed"}
              className={`ar-chip ${reviewFilter === "missed" ? "is-active" : ""}`}
              onClick={() => setReviewFilter("missed")}
            >
              Incorrect &amp; unanswered ({missedCount})
            </button>
            {flaggedCount > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={reviewFilter === "flagged"}
                className={`ar-chip ${reviewFilter === "flagged" ? "is-active" : ""}`}
                onClick={() => setReviewFilter("flagged")}
              >
                Flagged ({flaggedCount})
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={reviewFilter === "correct"}
              className={`ar-chip ${reviewFilter === "correct" ? "is-active" : ""}`}
              onClick={() => setReviewFilter("correct")}
            >
              Correct ({result.correctCount})
            </button>
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="ar-config-panel">
            <p className="ar-page-lead" style={{ margin: 0 }}>
              No questions match this filter.
            </p>
          </div>
        ) : (
          <div className="ar-review-list">
            {filteredItems.map((item) => {
              const atlasHref = item.question.model3dRef
                ? `/atlas?structure=${encodeURIComponent(item.question.structureId)}&view=3d`
                : item.question.diagramRef
                  ? `/atlas?structure=${encodeURIComponent(item.question.structureId)}&diagram=${encodeURIComponent(item.question.diagramRef.diagramId)}`
                  : `/atlas?structure=${encodeURIComponent(item.question.structureId)}`;
              const is3DOpen = active3DReviewId === item.question.id;

              return (
                <article
                  key={item.question.id}
                  className={`ar-review-card ${item.isCorrect ? "is-correct" : item.isUnanswered ? "is-unanswered" : "is-wrong"}`}
                  data-testid={`review-item-${item.index + 1}`}
                >
                  <div className="ar-review-card-top">
                    <div className="ar-review-status-group">
                      <span className="ar-review-qnum ar-tabular">
                        Question {item.index + 1}
                      </span>
                      <span
                        className={`ar-review-status ${item.isCorrect ? "is-correct" : item.isUnanswered ? "is-unanswered" : "is-wrong"}`}
                      >
                        {item.isCorrect ? (
                          <>
                            <CheckCircleIcon size={14} />
                            <span>Correct</span>
                          </>
                        ) : item.isUnanswered ? (
                          <span>Unanswered</span>
                        ) : (
                          <>
                            <XCircleIcon size={14} />
                            <span>Incorrect</span>
                          </>
                        )}
                      </span>
                      {item.wasFlagged && (
                        <span className="ar-review-flag-tag">
                          <FlagIcon size={12} filled={true} />
                          <span>Flagged</span>
                        </span>
                      )}
                    </div>
                    <span className="ar-review-meta">
                      {item.question.pdfSource
                        ? `${item.question.pdfSource.topic} · ${item.question.categoryLabel}`
                        : `${SYSTEM_LABELS[item.question.system]} · ${item.question.categoryLabel}`}
                    </span>
                  </div>

                  <h3 className="ar-review-prompt">{item.question.prompt}</h3>

                  {item.question.pdfSource?.figureImageUrl && (
                    <div className="ar-figure-stage-wrap" style={{ marginBottom: "10px" }}>
                      <img
                        src={item.question.pdfSource.figureImageUrl}
                        alt={item.question.pdfSource.figureCaption || "Source figure"}
                        className="ar-figure-stage-img"
                        style={{ maxHeight: "260px" }}
                      />
                    </div>
                  )}

                  {item.question.diagramRef && !is3DOpen && (
                    <ExamDiagramPreview
                      diagramRef={item.question.diagramRef}
                      revealedLabel={item.question.structureName}
                      compact={true}
                      canSwitchTo3D={Boolean(item.question.model3dRef && catalog3d)}
                      onSwitchTo3D={() => setActive3DReviewId(item.question.id)}
                    />
                  )}

                  {item.question.model3dRef && (
                    <div className="ar-review-3d-wrap">
                      {is3DOpen ? (
                        <>
                          <LazyPractice3DStage
                            model3dRef={item.question.model3dRef}
                            catalog={catalog3d}
                            structuresById={structuresById}
                            interactionMode="highlight"
                            revealedLabel={item.question.structureName}
                            compact={true}
                            canSwitchTo2D={Boolean(item.question.diagramRef)}
                            onSwitchTo2D={() => setActive3DReviewId(null)}
                          />
                          <button
                            type="button"
                            className="ar-btn ar-btn-ghost ar-btn-sm"
                            onClick={() => setActive3DReviewId(null)}
                          >
                            Hide 3D preview
                          </button>
                        </>
                      ) : !item.question.diagramRef ? (
                        <button
                          type="button"
                          className="ar-btn ar-btn-secondary ar-btn-sm"
                          onClick={() => setActive3DReviewId(item.question.id)}
                          data-testid={`review-3d-toggle-${item.index + 1}`}
                        >
                          <Cube3DIcon size={15} />
                          <span>
                            Inspect {item.question.structureName} in 3D (
                            {item.question.model3dRef.regionLabel})
                          </span>
                        </button>
                      ) : null}
                    </div>
                  )}

                  <div className="ar-review-answers">
                    <div className="ar-review-answer-row">
                      <span className="ar-review-answer-label">Your answer</span>
                      <span
                        className={`ar-review-answer-value ${item.isCorrect ? "is-correct" : "is-wrong"}`}
                      >
                        {item.selectedText ?? "Not answered"}
                      </span>
                    </div>
                    <div className="ar-review-answer-row">
                      <span className="ar-review-answer-label">Correct answer</span>
                      <span className="ar-review-answer-value is-correct">
                        {item.correctText}
                      </span>
                    </div>
                  </div>

                  <div className="ar-review-explanation">
                    <p style={{ margin: 0 }}>{item.question.explanation}</p>
                  </div>

                  <div className="ar-review-card-foot">
                    <span className="ar-review-source">
                      Source: {item.question.sourceLabel}
                    </span>
                    {item.question.pdfSource ? (
                      <Link
                        href={`/study/${encodeURIComponent(item.question.pdfSource.documentId)}`}
                        className="ar-btn ar-btn-secondary ar-btn-sm"
                      >
                        <span>Open source PDF</span>
                        <ArrowRightIcon size={13} />
                      </Link>
                    ) : (
                      <Link
                        href={atlasHref}
                        className="ar-btn ar-btn-secondary ar-btn-sm"
                      >
                        <span>
                          {item.question.model3dRef
                            ? `View ${item.question.structureName} in 3D Atlas`
                            : `View ${item.question.structureName} in Atlas`}
                        </span>
                        <ArrowRightIcon size={13} />
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
