"use client";

import React from "react";
import Link from "next/link";
import type { AnatomyDiagram, AnatomyStructure } from "@/domain/anatomy/types";
import { findRegionForStructure } from "@/features/bodymap/regionsConfig";
import { useSpecimenBundle } from "../useSpecimenBundle";
import { IsolatedSpecimenSvg } from "./IsolatedSpecimenSvg";
import { MappedLocationThumb } from "./MappedLocationThumb";

interface StructureSpecimenStageProps {
  structure: AnatomyStructure;
  diagrams: AnatomyDiagram[];
  activeDiagram: AnatomyDiagram | null;
  onOpenExploreParts: (initialPartId?: string | null) => void;
  onSwitchToOriginalPlate: () => void;
}

export function StructureSpecimenStage({
  structure,
  diagrams,
  activeDiagram,
  onOpenExploreParts,
  onSwitchToOriginalPlate,
}: StructureSpecimenStageProps) {
  const { bundle, loading, isOfflineError } = useSpecimenBundle(structure.id);
  const region = findRegionForStructure(structure);
  const partsCount = structure.specificParts.length;
  const practiceDiagramId =
    structure.diagramMarkers[0]?.diagramId ??
    activeDiagram?.diagramId ??
    "canis.diagram.skeleton.full.lateral-left.v1";

  const plateCredit =
    activeDiagram?.attribution.creditText ??
    (structure.type === "muscle"
      ? "Sisson · Veterinary Myology · Public domain"
      : "Ellenberger, Baum, Dittrich & Münch · Public domain");

  return (
    <div className="sp-stage" data-testid="structure-specimen-stage">
      {/* Main Selected Specimen Card (exact match to Figma 45:3448 Screenshot 2) */}
      <div className="sp-specimen-card">
        <p className="sp-card-kicker">
          SELECTED SPECIMEN · CLICK EXPLORE PARTS FOR LANDMARK GUIDE
        </p>

        <div className="sp-specimen-grid">
          {/* Left: Mapped location */}
          <div className="sp-specimen-col">
            <span className="sp-col-heading">
              {structure.diagramMarkers.length > 0 ? "Mapped location" : "Body region"}
            </span>
            <MappedLocationThumb structure={structure} diagrams={diagrams} size="md" />
            <p className="sp-col-caption">{structure.bodyRegion}</p>
          </div>

          {/* Right: Selected isolated 2D vector detail + Explore parts button */}
          <div className="sp-specimen-col is-detail-col">
            <span className="sp-col-heading">Selected detail</span>
            <button
              type="button"
              className="sp-detail-preview-btn"
              onClick={() => onOpenExploreParts(null)}
              aria-label={`Explore all ${partsCount} specific parts of ${structure.name}`}
              data-testid="sp-selected-detail-vector"
            >
              {loading ? (
                <span className="sp-vector-loading">Loading vector specimen…</span>
              ) : !bundle ? (
                <span className="sp-vector-loading">
                  {isOfflineError
                    ? "Offline vector not cached · Download/update pack"
                    : "Vector preview unavailable"}
                </span>
              ) : (
                <IsolatedSpecimenSvg
                  defsSvg={bundle.defsSvg}
                  artSvg={bundle.parentArtSvg}
                  label={`Isolated 2D vector illustration of ${structure.name}`}
                  className="sp-main-svg"
                />
              )}
            </button>
            <button
              type="button"
              className="sp-explore-parts-btn"
              onClick={() => onOpenExploreParts(null)}
              data-testid="sp-explore-parts-btn"
            >
              Explore parts ({partsCount}) ›
            </button>
          </div>
        </div>
      </div>

      {/* Structure Title + Plate Credit + Primary Practice Action */}
      <div className="sp-title-block">
        <div className="sp-title-row">
          <h2 className="sp-structure-name">{structure.name}</h2>
          {structure.latinName && (
            <span className="sp-structure-latin">{structure.latinName}</span>
          )}
        </div>
        <p className="sp-plate-credit">{plateCredit}</p>
      </div>

      <Link
        href={`/practice?diagram=${encodeURIComponent(practiceDiagramId)}`}
        className="ar-btn ar-btn-primary sp-practice-cta"
      >
        Practice identification
      </Link>

      {/* Two Figma Bento Shortcut Cards: 4× Zoom Workspace & Regional Body Map */}
      <div className="sp-bento-row">
        <Link
          href={`/parts?structure=${encodeURIComponent(structure.id)}${region ? `&region=${encodeURIComponent(region.id)}` : ""}`}
          className="sp-bento-card"
        >
          <span className="sp-bento-kicker">4× ZOOM WORKSPACE</span>
          <div className="sp-bento-head">
            <strong>{structure.name} 4× Deep Dive</strong>
            <span aria-hidden="true">→</span>
          </div>
          <p className="sp-bento-sub">
            Inspect {partsCount} numbered {structure.type === "muscle" ? "attachments" : "landmarks"} on Plate{" "}
            {bundle?.plateCode ?? "Miller 2D"}.
          </p>
        </Link>

        <Link
          href={
            region
              ? `/body-map?layer=${region.layer}&region=${encodeURIComponent(region.id)}`
              : "/body-map"
          }
          className="sp-bento-card"
        >
          <span className="sp-bento-kicker">REGIONAL MAP</span>
          <div className="sp-bento-head">
            <strong>Zoomable Body Map</strong>
            <span aria-hidden="true">→</span>
          </div>
          <p className="sp-bento-sub">
            Locate this structure on the interactive canine{" "}
            {structure.type === "muscle"
              ? "muscular map"
              : structure.type === "joint"
                ? "joints map"
                : "skeleton"}
            .
          </p>
        </Link>
      </div>

      {/* Quick Specific Parts Preview Pills (so user can also jump straight to any specific part!) */}
      {partsCount > 0 && (
        <div className="sp-quick-parts-card">
          <div className="sp-quick-parts-head">
            <span className="sp-meta-kicker">
              SPECIFIC PARTS ({partsCount}) · CLICK ANY PART TO INSPECT ITS DIAGRAM
            </span>
            <button
              type="button"
              className="ar-link-btn"
              onClick={() => onOpenExploreParts(null)}
            >
              Open landmark diagram →
            </button>
          </div>
          <div className="sp-quick-parts-pills">
            {structure.specificParts.map((part, idx) => (
              <button
                key={part.partId}
                type="button"
                className="sp-part-chip"
                onClick={() => onOpenExploreParts(part.partId)}
              >
                <span className="sp-part-chip-num ar-tabular">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span className="sp-part-chip-label">{part.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Study Metadata Footer Card (matches Figma 45:3448 bottom card) */}
      <div className="sp-meta-card">
        <span className="sp-meta-kicker">STUDY METADATA · CANIS LUPUS FAMILIARIS</span>
        <div className="sp-meta-grid">
          <div className="sp-meta-cell">
            <span className="sp-meta-label">2D Vector Plate</span>
            <strong>
              {bundle?.plateCode ? `Plate ${bundle.plateCode} · Miller Atlas` : "Miller Atlas · High-DPI"}
            </strong>
          </div>
          <div className="sp-meta-cell">
            <span className="sp-meta-label">Interactive Parts</span>
            <strong>{partsCount} Specific Parts</strong>
          </div>
          <div className="sp-meta-cell">
            <span className="sp-meta-label">Original 2D Plate</span>
            <button
              type="button"
              className="sp-meta-link"
              onClick={onSwitchToOriginalPlate}
            >
              {structure.diagramMarkers.length > 0
                ? `View on ${structure.diagramMarkers.length} plate(s) →`
                : "List only (unmapped)"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
