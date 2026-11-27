"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import type { AnatomyDiagram, AnatomyStructure } from "@/domain/anatomy/types";
import type { SpecimenPartArt } from "@/domain/anatomy/specimenTypes";
import { getRegionLabel } from "@/domain/anatomy/regions";
import { solveLandmarkDiagramPins } from "@/features/bodymap/labelLayout";
import { useSpecimenBundle } from "../useSpecimenBundle";
import { IsolatedSpecimenSvg, scopeSpecimenMarkup } from "./IsolatedSpecimenSvg";
import { MappedLocationThumb } from "./MappedLocationThumb";

interface ExplorePartsModalProps {
  structure: AnatomyStructure;
  diagrams: AnatomyDiagram[];
  initialPartId?: string | null;
  onClose: () => void;
}

export function ExplorePartsModal({
  structure,
  diagrams,
  initialPartId = null,
  onClose,
}: ExplorePartsModalProps) {
  const { bundle, loading, error, isOfflineError } = useSpecimenBundle(
    structure.id
  );
  const [activePartId, setActivePartId] = useState<string | null>(initialPartId);
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);

  const rawId = useId();
  const diagramPrefix = useMemo(
    () => `epm_${rawId.replace(/[^a-zA-Z0-9_]/g, "")}_`,
    [rawId]
  );

  // Escape key closes specific part first, or modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activePartId && !initialPartId) {
          setActivePartId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activePartId, initialPartId, onClose]);

  const parts = useMemo(() => bundle?.parts ?? [], [bundle]);
  const activePartIndex = useMemo(
    () => (activePartId ? parts.findIndex((p) => p.partId === activePartId) : -1),
    [parts, activePartId]
  );
  const activePart: SpecimenPartArt | null =
    activePartIndex >= 0 ? parts[activePartIndex] : null;

  const pinNodes = useMemo(
    () =>
      solveLandmarkDiagramPins(
        parts.map((p) => ({
          id: p.partId,
          name: p.name,
          site: p.site,
        }))
      ),
    [parts]
  );

  const scopedDiagram = useMemo(() => {
    if (!bundle) return null;
    return scopeSpecimenMarkup(bundle.defsSvg, bundle.parentArtSvg, diagramPrefix);
  }, [bundle, diagramPrefix]);

  const typeLabel =
    structure.type === "bone"
      ? "Bone"
      : structure.type === "joint"
        ? "Joint"
        : "Muscle";
  const onParentLabel =
    structure.type === "bone"
      ? "On bone"
      : structure.type === "joint"
        ? "On joint"
        : "On muscle";

  return (
    <div
      className="epm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={activePart ? activePart.name : `Explore parts of ${structure.name}`}
      onClick={onClose}
      data-testid="explore-parts-modal"
    >
      <div
        className={`epm-dialog ${activePart ? "is-part-detail" : "is-overview"}`}
        onClick={(e) => e.stopPropagation()}
      >
        {loading && (
          <div className="epm-loading">
            <p>Loading isolated 2D vector specimens for {structure.name}…</p>
          </div>
        )}

        {error && !loading && (
          <div className="epm-loading" style={{ gap: "12px", textAlign: "left", maxWidth: "560px", margin: "0 auto" }}>
            <div>
              <p className="epm-eyebrow" style={{ marginBottom: "4px" }}>
                {getRegionLabel(structure.regionCategory)} · {typeLabel}
              </p>
              <h2 className="epm-title" style={{ marginBottom: "8px" }}>
                {structure.name}
              </h2>
              <p className="ar-error-text" style={{ margin: 0 }}>
                {isOfflineError
                  ? "Isolated 2D specimen diagrams for this structure aren't saved offline yet. Reconnect and download or update this study pack in Downloads."
                  : `Could not load specimen diagrams: ${error}`}
              </p>
            </div>

            {isOfflineError && structure.specificParts.length > 0 && (
              <div style={{ width: "100%", maxHeight: "42vh", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
                <p className="epm-list-heading" style={{ margin: 0 }}>
                  Offline text reference ({structure.specificParts.length} parts)
                </p>
                {structure.specificParts.map((part, idx) => (
                  <div
                    key={part.partId}
                    className="epm-note-box"
                    style={{ margin: 0, padding: "10px 12px" }}
                  >
                    <p style={{ margin: "0 0 4px", fontWeight: 700, fontSize: "13.5px" }}>
                      {idx + 1}. {part.name}
                      {part.latinName ? ` (${part.latinName})` : ""}
                    </p>
                    {part.description && (
                      <p className="epm-note-desc" style={{ margin: 0, fontSize: "12.5px" }}>
                        {part.description}
                      </p>
                    )}
                    {part.attachmentsOrContents && (
                      <p className="epm-note-attach" style={{ margin: "4px 0 0", fontSize: "12px" }}>
                        <strong>Attachments &amp; relations:</strong>{" "}
                        {part.attachmentsOrContents}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {isOfflineError && (
                <Link
                  href="/downloads"
                  className="ar-btn ar-btn-primary ar-btn-sm"
                  onClick={onClose}
                >
                  Open Downloads
                </Link>
              )}
              <button
                type="button"
                className="ar-btn ar-btn-secondary ar-btn-sm"
                onClick={onClose}
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* ==================== VIEW A: LANDMARK OVERVIEW + SELECT SPECIFIC PART ==================== */}
        {!loading && !error && bundle && !activePart && (
          <>
            <header className="epm-header">
              <div className="epm-header-text">
                <p className="epm-eyebrow">
                  {getRegionLabel(structure.regionCategory)} · {typeLabel}
                </p>
                <h2 className="epm-title">{structure.name}</h2>
              </div>
              <button
                type="button"
                className="epm-close-pill"
                onClick={onClose}
                data-testid="epm-close-btn"
              >
                Close ×
              </button>
            </header>

            <div className="epm-overview-body">
              {/* Left column: Interactive Landmark Diagram + Mapped Location / Selected Detail Context */}
              <div className="epm-left-col">
                <div className="epm-diagram-card">
                  <p className="epm-card-kicker">LANDMARK DIAGRAM · TAP ANY PIN</p>
                  <div className="epm-diagram-stage">
                    {scopedDiagram && (
                      <svg
                        viewBox="-114 -80 228 160"
                        className="epm-landmark-svg"
                        role="group"
                        aria-label={`Interactive landmark pins on ${structure.name}`}
                      >
                        <defs
                          dangerouslySetInnerHTML={{ __html: scopedDiagram.scopedDefs }}
                        />
                        {/* Isolated parent vector centered cleanly */}
                        <g
                          transform="scale(0.86)"
                          dangerouslySetInnerHTML={{ __html: scopedDiagram.scopedArt }}
                        />

                        {/* Leader lines & tappable numbered pins (collision-free!) */}
                        {pinNodes.map((node) => {
                          const isHovered = hoveredPartId === node.id;
                          const tx = node.targetX * 0.86;
                          const ty = node.targetY * 0.86;
                          return (
                            <g
                              key={node.id}
                              className={`epm-pin-group ${isHovered ? "is-hovered" : ""}`}
                              role="button"
                              tabIndex={0}
                              aria-label={`${node.index}. ${node.name}`}
                              onClick={() => setActivePartId(node.id)}
                              onMouseEnter={() => setHoveredPartId(node.id)}
                              onMouseLeave={() => setHoveredPartId(null)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setActivePartId(node.id);
                                }
                              }}
                              data-testid={`epm-pin-${node.index}`}
                            >
                              <title>{`${node.index}. ${node.name}`}</title>
                              <line
                                x1={tx}
                                y1={ty}
                                x2={node.badgeX}
                                y2={node.badgeY}
                                stroke={isHovered ? "#0f766e" : "#49877e"}
                                strokeWidth={isHovered ? 1.5 : 1.05}
                              />
                              <circle
                                cx={tx}
                                cy={ty}
                                r={isHovered ? 3.2 : 2.3}
                                fill={isHovered ? "#0f766e" : "#156d63"}
                                stroke="#ffffff"
                                strokeWidth="0.8"
                              />
                              <rect
                                x={node.badgeX - 11}
                                y={node.badgeY - 8.5}
                                width="22"
                                height="17"
                                rx="8.5"
                                fill={isHovered ? "#0f766e" : "#e3f3ee"}
                                stroke={isHovered ? "#0f766e" : "#b8ddd3"}
                                strokeWidth="0.9"
                              />
                              <text
                                x={node.badgeX}
                                y={node.badgeY + 0.4}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize="8.5"
                                fontWeight="700"
                                fill={isHovered ? "#ffffff" : "#0f766e"}
                              >
                                {node.index}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    )}
                  </div>
                </div>

                {/* Context Strip: Mapped Location + Isolated Selected Detail */}
                <div className="epm-context-card">
                  <div className="epm-context-col">
                    <span className="epm-context-label">
                      {structure.diagramMarkers.length > 0
                        ? "Mapped location"
                        : "Body region"}
                    </span>
                    <MappedLocationThumb
                      structure={structure}
                      diagrams={diagrams}
                      size="sm"
                    />
                    <p className="epm-context-caption">{structure.bodyRegion}</p>
                  </div>
                  <div className="epm-context-col">
                    <span className="epm-context-label">Selected detail</span>
                    <div className="epm-mini-vector-box">
                      <IsolatedSpecimenSvg
                        defsSvg={bundle.defsSvg}
                        artSvg={bundle.parentArtSvg}
                        label={structure.name}
                        className="epm-mini-svg"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right column: Select a specific part (ALL N parts!) */}
              <div className="epm-right-col">
                <p className="epm-list-heading">
                  Select a specific part ({parts.length})
                </p>
                <div className="epm-parts-list" role="list">
                  {parts.map((part, idx) => {
                    const isHovered = hoveredPartId === part.partId;
                    return (
                      <button
                        key={part.partId}
                        type="button"
                        role="listitem"
                        className={`epm-part-row ${isHovered ? "is-hovered" : ""}`}
                        onClick={() => setActivePartId(part.partId)}
                        onMouseEnter={() => setHoveredPartId(part.partId)}
                        onMouseLeave={() => setHoveredPartId(null)}
                        data-testid={`epm-part-item-${idx + 1}`}
                      >
                        <span className="epm-part-num">{idx + 1}</span>
                        <span className="epm-part-info">
                          <span className="epm-part-name">{part.name}</span>
                          <span className="epm-part-kind">{part.kindLabel}</span>
                        </span>
                        <span className="epm-part-chevron" aria-hidden="true">
                          ›
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ==================== VIEW B: SPECIFIC PART DETAIL MODAL (Parent location | On bone | Selected detail) ==================== */}
        {!loading && !error && bundle && activePart && (
          <>
            <header className="epm-header">
              <div className="epm-header-text">
                <p className="epm-eyebrow">
                  Plate {activePart.plateCode} · {activePart.kindLabel}
                </p>
                <h2 className="epm-title" data-testid="epm-specific-part-title">
                  {activePart.name}
                </h2>
              </div>
              <button
                type="button"
                className="epm-close-circle"
                onClick={onClose}
                aria-label="Close specific part detail"
                data-testid="epm-detail-close-x"
              >
                ×
              </button>
            </header>

            <div className="epm-detail-body">
              {/* 3-Column Visual Strip matching Figma 105:62440 */}
              <div className="epm-triptych-card">
                <div className="epm-triptych-grid">
                  <div className="epm-triptych-col">
                    <span className="epm-triptych-label">
                      {structure.diagramMarkers.length > 0
                        ? "Parent location"
                        : "Parent region"}
                    </span>
                    <div className="epm-triptych-stage">
                      <MappedLocationThumb
                        structure={structure}
                        diagrams={diagrams}
                        size="md"
                      />
                    </div>
                  </div>

                  <div className="epm-triptych-col">
                    <span className="epm-triptych-label">{onParentLabel}</span>
                    <div className="epm-triptych-stage">
                      <IsolatedSpecimenSvg
                        defsSvg={bundle.defsSvg}
                        artSvg={bundle.parentBoneMapSvg || bundle.parentArtSvg}
                        label={`${activePart.name} location on ${structure.name}`}
                        viewBox="-56 -56 112 112"
                        className="epm-triptych-svg is-on-bone"
                        highlightDot={activePart.site}
                      />
                    </div>
                  </div>

                  <div className="epm-triptych-col is-featured">
                    <span className="epm-triptych-label">Selected detail</span>
                    <div
                      className="epm-triptych-stage is-detail"
                      data-testid="epm-specific-part-svg"
                    >
                      <IsolatedSpecimenSvg
                        defsSvg={bundle.defsSvg}
                        artSvg={activePart.artSvg}
                        label={`Specific anatomical detail: ${activePart.name}`}
                        viewBox="-58 -58 116 116"
                        className="epm-triptych-svg is-detail-art"
                      />
                    </div>
                  </div>
                </div>

                <p className="epm-triptych-caption">
                  {structure.name} · {structure.bodyRegion}
                </p>
              </div>

              {/* Clinical Tabular Specification (Definition / Relations / Taxonomy) */}
              <dl className="epm-spec-table">
                <div className="epm-spec-row">
                  <dt>DEFINITION</dt>
                  <dd className="epm-note-desc">{activePart.description}</dd>
                </div>
                {activePart.attachmentsOrRelations && (
                  <div className="epm-spec-row">
                    <dt>RELATIONS</dt>
                    <dd className="epm-note-attach">
                      {activePart.attachmentsOrRelations}
                    </dd>
                  </div>
                )}
                <div className="epm-spec-row">
                  <dt>TAXONOMY</dt>
                  <dd className="epm-spec-taxon">
                    <span>
                      {structure.name}
                      {structure.latinName ? ` (${structure.latinName})` : ""} ·{" "}
                      {structure.bodyRegion}
                    </span>
                    <span className="ar-mono-meta">NAV 6th Ed.</span>
                  </dd>
                </div>
              </dl>
            </div>

            <footer className="epm-detail-footer">
              <span className="epm-footer-meta">
                Canine 2D Vector Atlas · Plate {activePart.plateCode}
              </span>
              <div className="epm-footer-actions">
                <button
                  type="button"
                  className="ar-btn ar-btn-secondary ar-btn-sm"
                  onClick={() => setActivePartId(null)}
                  data-testid="epm-back-to-parts"
                >
                  ← All parts ({parts.length})
                </button>
                {parts.length > 1 && (
                  <div className="epm-stepper">
                    <button
                      type="button"
                      className="ar-btn ar-btn-secondary ar-btn-sm"
                      onClick={() => {
                        const prev =
                          (activePartIndex - 1 + parts.length) % parts.length;
                        setActivePartId(parts[prev].partId);
                      }}
                      aria-label="Previous part"
                    >
                      ‹
                    </button>
                    <span className="epm-stepper-count">
                      {activePartIndex + 1}/{parts.length}
                    </span>
                    <button
                      type="button"
                      className="ar-btn ar-btn-secondary ar-btn-sm"
                      onClick={() => {
                        const next = (activePartIndex + 1) % parts.length;
                        setActivePartId(parts[next].partId);
                      }}
                      aria-label="Next part"
                    >
                      ›
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className="ar-btn ar-btn-primary ar-btn-sm"
                  onClick={onClose}
                  data-testid="epm-detail-close-btn"
                >
                  Close
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
