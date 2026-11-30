"use client";

import React, { useState } from "react";
import type { ExamDiagramRef } from "@/domain/practice/types";
import {
  AtlasIcon,
  Cube3DIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/features/atlas/components/BrandIcons";

interface ExamDiagramPreviewProps {
  diagramRef: ExamDiagramRef;
  revealedLabel?: string;
  compact?: boolean;
  /** Optional 2D/3D view switcher shown in the top toolbar when the question also has a 3D model. */
  canSwitchTo3D?: boolean;
  onSwitchTo3D?: () => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Displays an original, aspect-ratio-preserved, non-inverted canine anatomy
 * illustration with a 1:1 pixel-locked target anchor dot, crisp SVG leader line,
 * and callout pill (? during exam, revealed structure name during review).
 */
export function ExamDiagramPreview({
  diagramRef,
  revealedLabel,
  compact = false,
  canSwitchTo3D = false,
  onSwitchTo3D,
}: ExamDiagramPreviewProps) {
  const [zoomed, setZoomed] = useState(false);

  const x = clamp(diagramRef.targetMarker.x, 0.01, 0.99);
  const y = clamp(diagramRef.targetMarker.y, 0.01, 0.99);

  // Place the ? / revealed callout pill neatly away from the exact anatomical point
  // while staying strictly inside the image bounds.
  const dx = x > 0.68 ? -0.15 : x < 0.32 ? 0.15 : x >= 0.5 ? 0.15 : -0.15;
  const dy = y > 0.72 ? -0.16 : y < 0.25 ? 0.16 : -0.14;
  const pillX = clamp(x + dx, 0.12, 0.88);
  const pillY = clamp(y + dy, 0.1, 0.9);

  // Elbow bend halfway horizontally for a clean textbook anatomy leader line
  const kneeX = x + (pillX - x) * 0.45;
  const kneeY = pillY;

  const anchorLeftPct = `${(x * 100).toFixed(3)}%`;
  const anchorTopPct = `${(y * 100).toFixed(3)}%`;
  const pillLeftPct = `${(pillX * 100).toFixed(3)}%`;
  const pillTopPct = `${(pillY * 100).toFixed(3)}%`;

  // Use native image coordinate space for exact non-distorted SVG stroke & elbow geometry
  const w = Math.max(diagramRef.widthPx || 1000, 100);
  const h = Math.max(diagramRef.heightPx || 800, 100);
  const strokeUnit = Math.max(w, h) / 420;
  const x1 = x * w;
  const y1 = y * h;
  const xk = kneeX * w;
  const yk = kneeY * h;
  const x2 = pillX * w;
  const y2 = pillY * h;

  return (
    <figure
      className={`ar-exam-diagram-card ${compact ? "is-compact" : ""}`}
      aria-label={
        revealedLabel
          ? `${diagramRef.diagramTitle} diagram highlighting ${revealedLabel}`
          : `${diagramRef.diagramTitle} unlabeled diagram with leader line pointing to target structure`
      }
      data-testid="exam-diagram-preview"
    >
      <div className="ar-practice-3d-toolbar">
        <div className="ar-practice-3d-title">
          <AtlasIcon size={15} />
          <span>2D · {diagramRef.diagramTitle}</span>
          {revealedLabel && (
            <span className="ar-practice-3d-revealed">{revealedLabel}</span>
          )}
        </div>

        <div className="ar-practice-3d-controls">
          {canSwitchTo3D && onSwitchTo3D && (
            <div
              className="ar-modality-switch"
              role="group"
              aria-label="Switch viewer between 2D diagram and 3D model"
            >
              <button
                type="button"
                className="ar-modality-btn is-active"
                aria-pressed={true}
              >
                <AtlasIcon size={13} />
                <span>2D</span>
              </button>
              <button
                type="button"
                className="ar-modality-btn"
                aria-pressed={false}
                onClick={onSwitchTo3D}
                data-testid="switch-to-3d-btn"
              >
                <Cube3DIcon size={13} />
                <span>3D</span>
              </button>
            </div>
          )}

          <button
            type="button"
            className={`ar-btn ar-btn-sm ${zoomed ? "ar-btn-primary" : "ar-btn-ghost"}`}
            onClick={() => setZoomed((z) => !z)}
            aria-pressed={zoomed}
            title={zoomed ? "Reset to full diagram" : "Zoom in on target structure"}
            data-testid="diagram-zoom-toggle-btn"
          >
            {zoomed ? <ZoomOutIcon size={14} /> : <ZoomInIcon size={14} />}
            <span>{zoomed ? "Full view" : "Zoom to target"}</span>
          </button>
        </div>
      </div>

      <div className="ar-exam-diagram-well">
        {/*
          inline-block wrapper shrinks to the EXACT rendered pixel bounds of <img>,
          guaranteeing 0px coordinate drift across every aspect ratio and screen size.
        */}
        <div
          className="ar-exam-diagram-stage-box"
          style={{
            transform: zoomed ? "scale(2.15)" : "scale(1)",
            transformOrigin: `${anchorLeftPct} ${anchorTopPct}`,
          }}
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

          {/* Crisp SVG leader line connecting exact anatomical anchor to ? / revealed callout */}
          <svg
            className="ar-exam-leader-svg"
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            data-testid="exam-diagram-leader-line"
          >
            <polyline
              points={`${x1},${y1} ${xk},${yk} ${x2},${y2}`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={strokeUnit * 2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.94}
            />
            <polyline
              points={`${x1},${y1} ${xk},${yk} ${x2},${y2}`}
              fill="none"
              stroke="#013237"
              strokeWidth={strokeUnit * 1.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          {/* Exact small anchor dot right on the target landmark */}
          <span
            className={`ar-exam-anchor-dot ${revealedLabel ? "is-revealed" : ""}`}
            style={{ left: anchorLeftPct, top: anchorTopPct }}
            aria-hidden="true"
            data-testid="exam-diagram-anchor-dot"
          />

          {/* Offset ? or revealed label callout pill at the end of the leader line */}
          <span
            className={`ar-exam-callout-badge ${revealedLabel ? "is-revealed" : ""}`}
            style={{ left: pillLeftPct, top: pillTopPct }}
            aria-hidden="true"
          >
            {revealedLabel ? `✓ ${revealedLabel}` : "?"}
          </span>
        </div>
      </div>

      <figcaption className="ar-exam-diagram-caption">
        <span>{diagramRef.viewingAngle}</span>
        <span>
          {canSwitchTo3D
            ? "Leader line marks target · Switch to 3D to rotate and inspect"
            : "Leader line marks the exact anatomical target"}
        </span>
      </figcaption>
    </figure>
  );
}
