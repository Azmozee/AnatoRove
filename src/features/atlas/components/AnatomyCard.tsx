"use client";

import React, { useState } from "react";
import Link from "next/link";
import type {
  Canine3DCoverageRecord,
  Canine3DLandmarkCandidate,
  Canine3DSide,
} from "@/domain/anatomy/canine3dTypes";
import type { AnatomyDiagram, AnatomyStructure } from "@/domain/anatomy/types";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { formatSideBadge } from "../canine3dLogic";
import { PracticeIcon } from "./BrandIcons";

export interface AnatomyCard3DContext {
  activeIn3D: boolean;
  selectedSide: Canine3DSide | null;
  coverage: Canine3DCoverageRecord | null;
  landmarkCandidates: Canine3DLandmarkCandidate[];
  unverifiedLandmarkCount: number;
  activeCandidatePartId: string | null;
  onHighlightCandidatePart?: (
    objectNames: string[] | null,
    partId: string | null
  ) => void;
  onOpenIn3D?: () => void;
}

interface AnatomyCardProps {
  structure: AnatomyStructure | null;
  diagramsById: Map<string, AnatomyDiagram>;
  structuresById: Map<string, AnatomyStructure>;
  activeDiagramId: string;
  onSelectDiagram: (diagramId: string, structureId: string) => void;
  onSelectRelatedStructure: (structureId: string) => void;
  onExploreParts?: (initialPartId?: string | null) => void;
  canine3dContext?: AnatomyCard3DContext;
}

export const AnatomyCard = React.memo(function AnatomyCard({
  structure,
  diagramsById,
  structuresById,
  activeDiagramId,
  onSelectDiagram,
  onSelectRelatedStructure,
  onExploreParts,
  canine3dContext,
}: AnatomyCardProps) {
  const { submitLocalIssueReport } = useOfflineAtlas();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [reportSaved, setReportSaved] = useState(false);

  if (!structure) {
    const in3D = Boolean(canine3dContext?.activeIn3D);
    return (
      <div className="ar-card-empty" data-testid="anatomy-card-empty">
        <span className="ar-badge ar-badge-teal">
          {in3D ? "Canine 3D Atlas" : "Canine 2D Atlas"}
        </span>
        <h2 className="ar-card-title" style={{ fontSize: "22px" }}>
          Select a structure to inspect
        </h2>
        <p className="ar-card-text">
          {in3D
            ? "Click any mesh or callout label on the 3D dog, or search the structure index to inspect its anatomy, sidedness, and 3D review scope."
            : "Tap any marker on the anatomical illustration or search the structure index to read its classification, location, definition, and function or attachments."}
        </p>
        <p style={{ margin: 0, fontSize: "12.5px", color: "var(--atlas-muted)" }}>
          {in3D
            ? "Tip: Drag to orbit 360°, scroll or pinch to zoom, switch Bones/Joints/Muscles above, or load a regional detail model."
            : `Tip: You can zoom in on dense areas like the ulna, carpus, or head muscles, or switch between all ${diagramsById.size} active plates above.`}
        </p>
      </div>
    );
  }

  const sideBadge = canine3dContext?.activeIn3D
    ? formatSideBadge(canine3dContext.selectedSide)
    : null;
  const reviewStatusLabel =
    structure.reviewStatus === "reviewed"
      ? "Veterinary reviewed"
      : "Draft · awaiting veterinary review";

  const isMapped = structure.diagramMarkers.length > 0;
  const uniqueMappedDiagramIds = Array.from(
    new Set(structure.diagramMarkers.map((m) => m.diagramId))
  );
  const practiceDiagramId = uniqueMappedDiagramIds.includes(activeDiagramId)
    ? activeDiagramId
    : uniqueMappedDiagramIds[0] ?? null;

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportNote.trim()) return;
    await submitLocalIssueReport(
      structure.id,
      activeDiagramId || null,
      reportNote
    );
    setReportNote("");
    setReportOpen(false);
    setReportSaved(true);
    setTimeout(() => setReportSaved(false), 3500);
  };

  return (
    <article
      className="ar-card"
      aria-label={`Anatomy card for ${structure.name}`}
      data-testid="anatomy-card"
      data-structure-id={structure.id}
    >
      <header className="ar-card-header">
        <div className="ar-card-top-row">
          <div className="ar-card-badges">
            <span className={`ar-type-tag is-${structure.type}`}>
              {structure.type}
            </span>
            {sideBadge && (
              <span
                className="ar-badge ar-badge-teal"
                data-testid="anatomy-card-side-badge"
              >
                {sideBadge}
              </span>
            )}
            {structure.paired !== null && (
              <span className="ar-badge ar-badge-slate">
                {structure.paired ? "Paired" : "Unpaired"}
              </span>
            )}
          </div>
          <span className="ar-mono-id">{structure.id}</span>
        </div>

        <h2 className="ar-card-title">{structure.name}</h2>
        {structure.latinName && (
          <p className="ar-card-latin">{structure.latinName}</p>
        )}
        {structure.commonName && (
          <p className="ar-card-common">Common name: {structure.commonName}</p>
        )}
      </header>

      {((onExploreParts && structure.specificParts.length > 0) ||
        practiceDiagramId ||
        structure.primaryPlateId) && (
        <div
          className="ar-card-actions"
          role="group"
          aria-label="Study actions"
        >
          {onExploreParts && structure.specificParts.length > 0 && (
            <button
              type="button"
              className="ar-btn ar-btn-primary ar-btn-block"
              onClick={() => onExploreParts(null)}
              data-testid="card-explore-parts-btn"
            >
              <span>Explore parts ({structure.specificParts.length})</span>
              <span aria-hidden="true">›</span>
            </button>
          )}

          {(practiceDiagramId || structure.primaryPlateId) && (
            <div className="ar-card-actions-row">
              {practiceDiagramId && (
                <Link
                  href={`/practice?diagram=${encodeURIComponent(practiceDiagramId)}`}
                  className="ar-btn ar-btn-tint ar-btn-stack"
                >
                  <PracticeIcon size={16} />
                  <span className="ar-btn-stack-text">
                    <span>Practice identification</span>
                    <span className="ar-btn-sub">
                      {diagramsById.get(practiceDiagramId)?.shortTitle ??
                        "this view"}
                    </span>
                  </span>
                </Link>
              )}

              {structure.primaryPlateId && (
                <Link
                  href={`/parts?structure=${encodeURIComponent(structure.id)}`}
                  className="ar-btn ar-btn-secondary ar-btn-stack"
                  data-testid="open-4x-parts-btn"
                >
                  <span className="ar-btn-stack-text">
                    <span>
                      {structure.specificParts.length > 0
                        ? "4× landmark detail"
                        : "Inspect 2D vector specimen"}
                    </span>
                    {structure.specificParts.length > 0 && (
                      <span className="ar-btn-sub">
                        {structure.specificParts.length} parts
                      </span>
                    )}
                  </span>
                </Link>
              )}
            </div>
          )}
        </div>
      )}

      {!isMapped ? (
        <div
          className="ar-card-unmapped-box"
          role="status"
          data-testid="unmapped-notice"
        >
          <p className="ar-card-unmapped-title">Not marked on a 2D plate</p>
          <p className="ar-card-unmapped-body">
            Deep, internal, or small structure — pin coordinates are
            intentionally left unmapped rather than guessed.
          </p>
        </div>
      ) : (
        <div className="ar-card-section">
          <p className="ar-card-label">
            Shown on {uniqueMappedDiagramIds.length}{" "}
            {uniqueMappedDiagramIds.length === 1 ? "plate" : "plates"}
          </p>
          <div className="ar-plate-jump-list">
            {uniqueMappedDiagramIds.map((diagId) => {
              const diag = diagramsById.get(diagId);
              if (!diag) return null;
              const isCurrent = diagId === activeDiagramId;
              return (
                <button
                  key={diagId}
                  type="button"
                  className={`ar-view-jump-btn ${isCurrent ? "is-current" : ""}`}
                  onClick={() => onSelectDiagram(diagId, structure.id)}
                >
                  <span className="ar-view-jump-title">{diag.shortTitle}</span>
                  <span className="ar-view-jump-state">
                    {isCurrent ? "Active" : "↗"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {canine3dContext?.coverage && (
        <div
          className="ar-card-section ar-3d-review-box"
          data-testid="anatomy-card-3d-review"
        >
          <div className="ar-3d-review-head">
            <p className="ar-card-label" style={{ margin: 0 }}>
              3D Model &amp; Review Status
            </p>
            <span
              className={`ar-badge ${
                structure.isVeterinaryReviewed
                  ? "ar-badge-ok"
                  : "ar-badge-draft"
              }`}
            >
              <span className="ar-badge-dot" aria-hidden="true" />
              {reviewStatusLabel}
            </span>
          </div>
          <p className="ar-card-meta-line" style={{ margin: 0 }}>
            <strong>3D mesh status:</strong> {canine3dContext.coverage.status}
            {canine3dContext.coverage.representedSides.length > 0
              ? ` · Sides: ${canine3dContext.coverage.representedSides.join(", ")}`
              : ""}
          </p>
          {canine3dContext.coverage.scopeOrNeededEvidence && (
            <p className="ar-card-text" style={{ fontSize: "12px" }}>
              {canine3dContext.coverage.scopeOrNeededEvidence}
            </p>
          )}
          {canine3dContext.landmarkCandidates.length > 0 && (
            <div className="ar-3d-candidate-parts">
              <p className="ar-card-label" style={{ margin: "4px 0 2px" }}>
                3D candidate mesh parts (awaiting review · no 3D landmark pins)
              </p>
              <div className="ar-pill-list">
                {canine3dContext.landmarkCandidates.map((cand) => {
                  const isActive =
                    canine3dContext.activeCandidatePartId === cand.partId;
                  return (
                    <button
                      key={cand.partId}
                      type="button"
                      className={`ar-chip ar-chip-xs ${isActive ? "is-active" : ""}`}
                      onClick={() =>
                        canine3dContext.onHighlightCandidatePart?.(
                          cand.candidateObjects,
                          cand.partId
                        )
                      }
                      title={`${cand.status} — ${cand.evidenceNeeded}`}
                    >
                      {cand.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {canine3dContext.unverifiedLandmarkCount > 0 &&
            structure.specificParts.length > 0 && (
              <p className="ar-card-meta-line" style={{ margin: 0 }}>
                {canine3dContext.unverifiedLandmarkCount} specific{" "}
                {canine3dContext.unverifiedLandmarkCount === 1 ? "part has" : "parts have"}{" "}
                no verified 3D surface landmark pin yet — use{" "}
                <strong>Explore parts</strong> or{" "}
                <strong>4× landmark detail</strong> above for 2D landmark views.
              </p>
            )}
        </div>
      )}

      {structure.shortDefinition && (
        <div className="ar-card-section">
          <p className="ar-card-label">Definition</p>
          <p className="ar-card-text">{structure.shortDefinition}</p>
        </div>
      )}

      <div className="ar-card-section ar-card-location-box">
        <p className="ar-card-label">Location &amp; Region</p>
        <p className="ar-card-text">
          {structure.classification && (
            <>
              <strong>{structure.classification}</strong>
              {" · "}
            </>
          )}
          {structure.bodyRegion}
          {structure.skeletonDivision ? ` (${structure.skeletonDivision})` : ""}
        </p>
        {structure.group && (
          <p className="ar-card-meta-line">
            Group: {structure.group}
            {structure.laterality ? ` · ${structure.laterality}` : ""}
          </p>
        )}
      </div>

      {structure.functionText && (
        <div className="ar-card-section">
          <p className="ar-card-label">Biomechanics &amp; Function</p>
          <p className="ar-card-text">{structure.functionText}</p>
        </div>
      )}

      {structure.type === "muscle" && (
        <dl className="ar-muscle-grid" aria-label="Muscle attachments and action">
          <div className="ar-muscle-row">
            <dt>Origin</dt>
            <dd>{structure.origin ?? "Not specified in current source"}</dd>
          </div>
          <div className="ar-muscle-row">
            <dt>Insertion</dt>
            <dd>{structure.insertion ?? "Not specified in current source"}</dd>
          </div>
          {structure.action && (
            <div className="ar-muscle-row">
              <dt>Action</dt>
              <dd>{structure.action}</dd>
            </div>
          )}
          {structure.innervation && (
            <div className="ar-muscle-row">
              <dt>Innervation</dt>
              <dd>{structure.innervation}</dd>
            </div>
          )}
        </dl>
      )}

      {structure.articulatingBones.length > 0 && (
        <div className="ar-card-section">
          <p className="ar-card-label">Articulating Bones</p>
          <div className="ar-pill-list">
            {structure.articulatingBones.map((boneId) => {
              const target = structuresById.get(boneId);
              return (
                <button
                  key={boneId}
                  type="button"
                  className="ar-chip"
                  onClick={() => target && onSelectRelatedStructure(target.id)}
                  disabled={!target}
                >
                  {target ? target.name : boneId}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {structure.clinicalSignificance && (
        <div className="ar-card-section">
          <p className="ar-card-label">Clinical Relevance</p>
          <p className="ar-card-text">{structure.clinicalSignificance}</p>
        </div>
      )}

      {structure.subparts.length > 0 && (
        <div className="ar-card-section">
          <p className="ar-card-label">Divisions / Heads</p>
          <div className="ar-pill-list">
            {structure.subparts.map((part) => (
              <span key={part} className="ar-badge ar-badge-slate">
                {part}
              </span>
            ))}
          </div>
        </div>
      )}

      {structure.keyLandmarks.length > 0 && (
        <details className="ar-details-accordion">
          <summary>Key landmarks ({structure.keyLandmarks.length})</summary>
          <ul
            className="ar-flag-list"
            style={{
              marginTop: "8px",
              color: "var(--atlas-ink)",
              fontSize: "13px",
            }}
          >
            {structure.keyLandmarks.map((lm) => (
              <li key={lm}>{lm}</li>
            ))}
          </ul>
        </details>
      )}

      {structure.keyLigamentsAndFeatures.length > 0 && (
        <details className="ar-details-accordion">
          <summary>
            Ligaments &amp; joint features (
            {structure.keyLigamentsAndFeatures.length})
          </summary>
          <ul
            className="ar-flag-list"
            style={{
              marginTop: "8px",
              color: "var(--atlas-ink)",
              fontSize: "13px",
            }}
          >
            {structure.keyLigamentsAndFeatures.map((lig) => (
              <li key={lig}>{lig}</li>
            ))}
          </ul>
        </details>
      )}

      {structure.pdfAddedFacts.length > 0 && (
        <details className="ar-details-accordion">
          <summary>
            Additional course notes ({structure.pdfAddedFacts.length})
          </summary>
          <ul className="ar-subparts-list">
            {structure.pdfAddedFacts.map((item, i) => (
              <li key={i} className="ar-subpart-item">
                <div>{item.fact}</div>
                {item.deckTitle && (
                  <div
                    style={{
                      marginTop: "4px",
                      fontSize: "11px",
                      color: "var(--atlas-muted)",
                    }}
                  >
                    {item.deckTitle}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="ar-card-footer">
        <div className="ar-card-footer-row">
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={() => setReportOpen((o) => !o)}
          >
            {reportOpen ? "Cancel note" : "Report an error"}
          </button>
        </div>

        {reportSaved && (
          <p
            role="status"
            style={{
              margin: 0,
              fontSize: "12px",
              color: "var(--ok-ink)",
              fontWeight: 600,
            }}
          >
            Saved local note for {structure.id}.
          </p>
        )}

        {reportOpen && (
          <form
            onSubmit={handleReportSubmit}
            style={{ display: "flex", flexDirection: "column", gap: "8px" }}
          >
            <label style={{ fontSize: "12px", fontWeight: 600 }}>
              Correction note ({structure.id}):
              <textarea
                rows={3}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="Describe a wording, attachment, or marker-placement issue..."
                className="ar-note-textarea"
              />
            </label>
            <button type="submit" className="ar-btn ar-btn-tint ar-btn-sm">
              Save note locally
            </button>
          </form>
        )}
      </div>
    </article>
  );
});
