"use client";

import React from "react";
import type { ExamDiagramRef } from "@/domain/practice/types";

interface ExamDiagramPreviewProps {
  diagramRef: ExamDiagramRef;
  revealedLabel?: string;
  compact?: boolean;
}

/**
 * Displays an original, aspect-ratio-preserved, non-inverted canine anatomy
 * illustration with a single target pin for diagram-based Mock Examination
 * questions and post-submission answer review.
 */
export function ExamDiagramPreview({
  diagramRef,
  revealedLabel,
  compact = false,
}: ExamDiagramPreviewProps) {
  const aspectRatio = `${diagramRef.widthPx} / ${diagramRef.heightPx}`;
  const leftPct = `${(diagramRef.targetMarker.x * 100).toFixed(3)}%`;
  const topPct = `${(diagramRef.targetMarker.y * 100).toFixed(3)}%`;

  return (
    <figure
      className={`ar-exam-diagram-card ${compact ? "is-compact" : ""}`}
      aria-label={
        revealedLabel
          ? `${diagramRef.diagramTitle} diagram highlighting ${revealedLabel}`
          : `${diagramRef.diagramTitle} unlabeled diagram with highlighted target structure`
      }
    >
      <div className="ar-exam-diagram-well">
        <div
          className="ar-exam-diagram-frame"
          style={{ aspectRatio }}
        >
          <img
            src={diagramRef.imageUrl}
            alt={
              revealedLabel
                ? `${diagramRef.diagramTitle} showing ${revealedLabel}`
                : `${diagramRef.diagramTitle} unlabeled examination diagram`
            }
            width={diagramRef.widthPx}
            height={diagramRef.heightPx}
            className="ar-exam-diagram-img"
            draggable={false}
          />
          <span
            className={`ar-exam-target-pin ${revealedLabel ? "is-revealed" : ""}`}
            style={{ left: leftPct, top: topPct }}
            aria-hidden="true"
          >
            {revealedLabel ? "✓" : "?"}
          </span>
          {revealedLabel && (
            <span
              className="ar-exam-revealed-tag"
              style={{
                left: leftPct,
                top: topPct,
              }}
            >
              {revealedLabel}
            </span>
          )}
        </div>
      </div>
      <figcaption className="ar-exam-diagram-caption">
        <span>{diagramRef.diagramTitle}</span>
        <span>{diagramRef.viewingAngle}</span>
      </figcaption>
    </figure>
  );
}
