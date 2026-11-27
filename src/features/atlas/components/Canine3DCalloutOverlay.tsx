"use client";

import React from "react";
import type { Canine3DSide } from "@/domain/anatomy/canine3dTypes";
import type { Solved3DLabelItem } from "../canine3dLogic";

export interface Canine3DCalloutOverlayProps {
  items: Solved3DLabelItem[];
  viewportWidth: number;
  viewportHeight: number;
  hoveredKey: string | null;
  onSelectLabel: (structureId: string, side: Canine3DSide) => void;
  onHoverKeyChange: (key: string | null) => void;
}

/**
 * Isolated, lightweight screen-space callout overlay for 3D anatomy.
 * Reuses the exact 2D DiagramStage CSS classes (`ar-stage-overlay`, `ar-leaders-svg`,
 * `ar-leader-line`, `ar-pin-btn`, `ar-pin-dot`, `ar-callout-pill`, `ar-callout-dot`,
 * `ar-callout-text`) so 3D callouts match 2D callouts in light and dark mode.
 */
export const Canine3DCalloutOverlay = React.memo(function Canine3DCalloutOverlay({
  items,
  viewportWidth,
  viewportHeight,
  hoveredKey,
  onSelectLabel,
  onHoverKeyChange,
}: Canine3DCalloutOverlayProps) {
  if (items.length === 0 || viewportWidth <= 0 || viewportHeight <= 0) {
    return null;
  }

  return (
    <div
      className="ar-stage-overlay ar-3d-overlay"
      data-testid="canine-3d-callout-overlay"
    >
      {/* Crisp 1:1 SVG Leader Lines */}
      <svg
        className="ar-leaders-svg"
        viewBox={`0 0 ${viewportWidth} ${viewportHeight}`}
        width={viewportWidth}
        height={viewportHeight}
        aria-hidden="true"
      >
        {items.map(({ candidate, solved }) => {
          if (!solved.needsLeader) return null;
          const isSelected = candidate.isSelected;
          const isHovered = hoveredKey === candidate.key;
          const dimmed = hoveredKey !== null && !isHovered && !isSelected;
          const pointsAttr = solved.leaderPoints
            .map((pt) => `${pt.x},${pt.y}`)
            .join(" ");

          return (
            <polyline
              key={`ldr3d-${candidate.key}`}
              points={pointsAttr}
              fill="none"
              className={[
                "ar-leader-line",
                `is-layer-${candidate.layer}`,
                isSelected ? "is-selected" : "",
                isHovered ? "is-hovered" : "",
                dimmed ? "is-dimmed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              data-testid="canine-3d-leader"
              data-structure-id={candidate.structureId}
              data-side={candidate.side}
            />
          );
        })}
      </svg>

      {/* Surface-Anchored 1:1 Marker Dots */}
      {items.map(({ candidate }) => {
        const isSelected = candidate.isSelected;
        const isHovered = hoveredKey === candidate.key;

        return (
          <button
            key={`pin3d-${candidate.key}`}
            type="button"
            className={[
              "ar-pin-btn",
              `is-layer-${candidate.layer}`,
              isSelected ? "is-selected" : "",
              isHovered ? "is-hovered" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{
              left: `${candidate.screenX}px`,
              top: `${candidate.screenY}px`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectLabel(candidate.structureId, candidate.side);
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") {
                onHoverKeyChange(candidate.key);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") {
                onHoverKeyChange(null);
              }
            }}
            aria-label={`${candidate.fullName}${candidate.side === "L" ? " (Left)" : candidate.side === "R" ? " (Right)" : ""}`}
            aria-pressed={isSelected}
            data-testid="canine-3d-pin"
            data-structure-id={candidate.structureId}
            data-side={candidate.side}
          >
            <span className="ar-pin-dot" aria-hidden="true" />
          </button>
        );
      })}

      {/* Upright Collision-Free Callout Pills */}
      {items.map(({ candidate, solved }) => {
        const isSelected = candidate.isSelected;
        const isHovered = hoveredKey === candidate.key;
        const maxSafeWidth = Math.max(
          solved.maxWidth,
          Math.floor(viewportWidth - solved.pillX - 6)
        );
        const hasSideSuffix =
          candidate.side === "L" || candidate.side === "R";
        const sideSuffix = hasSideSuffix ? `(${candidate.side})` : null;
        const baseLabel =
          sideSuffix && candidate.label.endsWith(` ${sideSuffix}`)
            ? candidate.label.slice(0, -(sideSuffix.length + 1))
            : candidate.label;

        return (
          <button
            key={`lbl3d-${candidate.key}`}
            type="button"
            className={[
              "ar-callout-pill",
              `is-layer-${candidate.layer}`,
              `is-density-${solved.compactLevel}`,
              isSelected ? "is-selected" : "",
              isHovered ? "is-hovered" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{
              left: `${solved.pillX}px`,
              top: `${solved.pillY}px`,
              height: `${solved.pillHeight}px`,
              maxWidth: `${isSelected || isHovered ? maxSafeWidth : solved.maxWidth}px`,
            }}
            title={`${candidate.fullName}${candidate.side === "L" ? " (Left)" : candidate.side === "R" ? " (Right)" : ""}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectLabel(candidate.structureId, candidate.side);
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") {
                onHoverKeyChange(candidate.key);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") {
                onHoverKeyChange(null);
              }
            }}
            tabIndex={-1}
            data-testid="canine-3d-label"
            data-structure-id={candidate.structureId}
            data-side={candidate.side}
          >
            <span className="ar-callout-dot" aria-hidden="true" />
            <span className="ar-callout-text">{baseLabel}</span>
            {sideSuffix && (
              <span className="ar-callout-side">{sideSuffix}</span>
            )}
          </button>
        );
      })}
    </div>
  );
});
