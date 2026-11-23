"use client";

import React, { useMemo } from "react";
import type { AnatomyDiagram, AnatomyStructure } from "@/domain/anatomy/types";
import { findRegionForStructure } from "@/features/bodymap/regionsConfig";

interface MappedLocationThumbProps {
  structure: AnatomyStructure;
  diagrams: AnatomyDiagram[];
  size?: "sm" | "md";
}

function pickBestMarkerAndDiagram(
  structure: AnatomyStructure,
  diagrams: AnatomyDiagram[]
) {
  const byId = new Map(diagrams.map((d) => [d.diagramId, d]));

  if (structure.diagramMarkers.length > 0) {
    // Prefer dedicated skull/carpus/tarsus/head-muscle plate when available, otherwise full skeleton / superficial muscles
    const preferredOrder = [
      "canis.diagram.skull.lateral-left.v1",
      "canis.diagram.forepaw.carpus.lateral.v1",
      "canis.diagram.hindpaw.tarsus.lateral.v1",
      "canis.diagram.skeleton.full.lateral-left.v1",
      "canis.diagram.joints.full.lateral-left.v1",
      "canis.diagram.muscles.superficial.lateral-right.v1",
      "canis.diagram.muscles.head.lateral-left.v1",
    ];
    for (const diagId of preferredOrder) {
      const m = structure.diagramMarkers.find((mk) => mk.diagramId === diagId);
      const d = byId.get(diagId);
      if (m && d) {
        return { diagram: d, marker: m, isMapped: true as const };
      }
    }
    const first = structure.diagramMarkers[0];
    const d = byId.get(first.diagramId);
    if (d) {
      return { diagram: d, marker: first, isMapped: true as const };
    }
  }

  // Honest fallback for unmapped structures: show the whole-dog plate with its general body region halo (never a fake pinpoint)
  const fallbackId =
    structure.type === "muscle"
      ? "canis.diagram.muscles.superficial.lateral-right.v1"
      : structure.type === "joint"
        ? "canis.diagram.joints.full.lateral-left.v1"
        : "canis.diagram.skeleton.full.lateral-left.v1";
  const fallbackDiagram = byId.get(fallbackId) ?? diagrams[0] ?? null;
  const region = findRegionForStructure(structure);
  return {
    diagram: fallbackDiagram,
    marker: null,
    regionSpot: region ? { x: region.x, y: region.y } : null,
    isMapped: false as const,
  };
}

export function MappedLocationThumb({
  structure,
  diagrams,
  size = "md",
}: MappedLocationThumbProps) {
  const resolved = useMemo(
    () => pickBestMarkerAndDiagram(structure, diagrams),
    [structure, diagrams]
  );

  if (!resolved.diagram) {
    return (
      <div className={`sp-thumb-box is-${size} is-empty`}>
        <span>No plate available</span>
      </div>
    );
  }

  const aspect = resolved.diagram.widthPx / Math.max(resolved.diagram.heightPx, 1);

  return (
    <div className={`sp-thumb-box is-${size}`}>
      <div
        className="sp-thumb-coord"
        style={{ aspectRatio: `${aspect.toFixed(4)}` }}
      >
        <img
          src={resolved.diagram.imageUrl}
          alt={resolved.diagram.title}
          className="sp-thumb-img"
        />
        {resolved.isMapped && resolved.marker ? (
          <span
            className="sp-thumb-dot"
            style={{
              left: `${resolved.marker.x * 100}%`,
              top: `${resolved.marker.y * 100}%`,
            }}
            aria-hidden="true"
          />
        ) : resolved.regionSpot ? (
          <span
            className="sp-thumb-region-ring"
            style={{
              left: `${resolved.regionSpot.x * 100}%`,
              top: `${resolved.regionSpot.y * 100}%`,
            }}
            title="General body region (not individually pinned on this 2D plate)"
            aria-hidden="true"
          />
        ) : null}
      </div>
    </div>
  );
}
