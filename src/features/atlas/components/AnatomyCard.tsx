"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type {
  Canine3DCoverageRecord,
  Canine3DLandmarkCandidate,
  Canine3DSide,
} from "@/domain/anatomy/canine3dTypes";
import type { AnatomyDiagram, AnatomyStructure } from "@/domain/anatomy/types";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { formatSideBadge } from "../canine3dLogic";
import { ArrowRightIcon, PracticeIcon } from "./BrandIcons";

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

  const relatedStructures = useMemo(() => {
    if (!structure) return [];
    const seen = new Set<string>([structure.id]);
    const list: AnatomyStructure[] = [];

    const addById = (id: string | null | undefined) => {
      if (!id || seen.has(id)) return;
      const target = structuresById.get(id);
      if (target) {
        seen.add(id);
        list.push(target);
      }
    };

    for (const id of structure.articulatingBones) addById(id);
    for (const art of structure.articulations) addById(art.structureId);
    for (const id of structure.relatedBoneIds) addById(id);

    return list;
  }, [structure, structuresById]);

  if (!structure) {
    const in3D = Boolean(canine3dContext?.activeIn3D);
    return (
      <div className="ar-card-empty" data-testid="anatomy-card-empty">
        <span className="ar-badge ar-badge-teal">
          {in3D ? "3D Anatomy Viewer" : "2D Anatomy Atlas"}
        </span>
        <h2 className="ar-card-empty-title">Select a structure to inspect</h2>
        <p className="ar-card-text">
          {in3D
            ? "Click any mesh or callout label on the 3D canine model, or search the structure list to inspect its anatomy."
            : "Select any marker on the anatomical illustration or search the structure list to view its classification, location, description, and function."}
        </p>
        <p className="ar-card-supporting">
          {in3D
            ? "Drag to rotate, scroll or pinch to zoom into a region to reveal detailed local labels, or isolate a selected structure."
            : `Zoom in on dense areas or switch between all ${diagramsById.size} anatomical plates in the toolbar.`}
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

  const totalReferencesCount =
    structure.sources.length +
    structure.sourceCitations.length +
    structure.sourceDisagreements.length;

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
      aria-label={`Anatomy details for ${structure.name}`}
      data-testid="anatomy-card"
      data-structure-id={structure.id}
    >
      <header className="ar-card-header">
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

        <h2 className="ar-card-title">{structure.name}</h2>
        {structure.latinName && (
          <p className="ar-card-latin">{structure.latinName}</p>
        )}
        {structure.commonName && (
          <p className="ar-card-common">Common name: {structure.commonName}</p>
        )}
      </header>

      {/* Primary Study Actions — Explore & Practice always easily accessible */}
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
              <ArrowRightIcon size={15} />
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
                        "This view"}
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
                        : "2D vector specimen"}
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

      {/* Classification & Location */}
      <div className="ar-card-section ar-card-location-box">
        <p className="ar-card-label">Classification &amp; Location</p>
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
        {(structure.group || structure.jointClass) && (
          <p className="ar-card-meta-line">
            {structure.group ? `Group: ${structure.group}` : ""}
            {structure.group && structure.jointClass ? " · " : ""}
            {structure.jointClass ? `Joint class: ${structure.jointClass}` : ""}
            {structure.laterality ? ` · ${structure.laterality}` : ""}
          </p>
        )}
      </div>

      {/* Description */}
      {structure.shortDefinition && (
        <div className="ar-card-section">
          <p className="ar-card-label">Description</p>
          <p className="ar-card-text">{structure.shortDefinition}</p>
        </div>
      )}

      {/* Function */}
      {structure.functionText && (
        <div className="ar-card-section">
          <p className="ar-card-label">Function</p>
          <p className="ar-card-text">{structure.functionText}</p>
        </div>
      )}

      {/* Muscle Attachments & Action */}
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

      {/* Clinical Relevance */}
      {structure.clinicalSignificance && (
        <div className="ar-card-section">
          <p className="ar-card-label">Clinical Relevance</p>
          <p className="ar-card-text">{structure.clinicalSignificance}</p>
        </div>
      )}

      {/* Explore Related Structures */}
      {relatedStructures.length > 0 && (
        <div className="ar-card-section">
          <p className="ar-card-label">Explore Related Structures</p>
          <div className="ar-pill-list">
            {relatedStructures.map((target) => (
              <button
                key={target.id}
                type="button"
                className="ar-chip"
                onClick={() => onSelectRelatedStructure(target.id)}
              >
                {target.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Diagram Plate Locations */}
      {!isMapped ? (
        <div
          className="ar-card-unmapped-box"
          role="status"
          data-testid="unmapped-notice"
        >
          <p className="ar-card-unmapped-title">Not marked on a 2D plate</p>
          <p className="ar-card-unmapped-body">
            Deep, internal, or small structure — pin coordinates are
            intentionally left unmapped rather than estimated.
          </p>
        </div>
      ) : (
        <div className="ar-card-section">
          <p className="ar-card-label">
            Available on {uniqueMappedDiagramIds.length}{" "}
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
                    {isCurrent ? "Active" : "View"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3D Model Representation & Candidate Parts */}
      {canine3dContext?.coverage && (
        <div
          className="ar-card-section ar-3d-review-box"
          data-testid="anatomy-card-3d-review"
        >
          <div className="ar-3d-review-head">
            <p className="ar-card-label" style={{ margin: 0 }}>
              3D Representation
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
            <strong>Mesh status:</strong> {canine3dContext.coverage.status}
            {canine3dContext.coverage.representedSides.length > 0
              ? ` · Sides: ${canine3dContext.coverage.representedSides.join(", ")}`
              : ""}
          </p>
          {canine3dContext.coverage.scopeOrNeededEvidence && (
            <p className="ar-card-supporting" style={{ margin: 0 }}>
              {canine3dContext.coverage.scopeOrNeededEvidence}
            </p>
          )}
          {canine3dContext.landmarkCandidates.length > 0 && (
            <div className="ar-3d-candidate-parts">
              <p className="ar-card-label" style={{ margin: "4px 0 2px" }}>
                3D candidate mesh parts (awaiting review)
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
              <p className="ar-card-supporting" style={{ margin: 0 }}>
                {canine3dContext.unverifiedLandmarkCount} specific{" "}
                {canine3dContext.unverifiedLandmarkCount === 1
                  ? "part has"
                  : "parts have"}{" "}
                no verified 3D landmark pin yet — use{" "}
                <strong>Explore parts</strong> or{" "}
                <strong>4× landmark detail</strong> for 2D landmark views.
              </p>
            )}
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

      {/* Expandable Landmarks, Ligaments, Course Notes & Source References */}
      {structure.keyLandmarks.length > 0 && (
        <details className="ar-details-accordion">
          <summary>Key landmarks ({structure.keyLandmarks.length})</summary>
          <ul className="ar-flag-list ar-accordion-list">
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
          <ul className="ar-flag-list ar-accordion-list">
            {structure.keyLigamentsAndFeatures.map((lig) => (
              <li key={lig}>{lig}</li>
            ))}
          </ul>
        </details>
      )}

      {structure.pdfAddedFacts.length > 0 && (
        <details className="ar-details-accordion">
          <summary>
            Additional notes ({structure.pdfAddedFacts.length})
          </summary>
          <ul className="ar-subparts-list">
            {structure.pdfAddedFacts.map((item, i) => (
              <li key={i} className="ar-subpart-item">
                <div>{item.fact}</div>
                {item.deckTitle && (
                  <div className="ar-subpart-source">{item.deckTitle}</div>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Compact Expandable Source References & Record Metadata */}
      <details
        className="ar-details-accordion ar-card-references"
        data-testid="card-source-references"
      >
        <summary>
          Source references
          {totalReferencesCount > 0 ? ` (${totalReferencesCount})` : ""}
        </summary>
        <div className="ar-references-body">
          <div className="ar-references-meta">
            <span className="ar-mono-id">{structure.id}</span>
            <span
              className={`ar-badge ${
                structure.isVeterinaryReviewed
                  ? "ar-badge-ok"
                  : "ar-badge-draft"
              }`}
            >
              {reviewStatusLabel}
            </span>
          </div>

          {structure.sources.length > 0 && (
            <ul className="ar-citation-list">
              {structure.sources.map((src, idx) => (
                <li key={`web-${idx}`} className="ar-citation-item">
                  <div className="ar-citation-title">
                    {src.title || src.sourceName || "Anatomical reference"}
                  </div>
                  {src.notes && <div>{src.notes}</div>}
                  {src.url && (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ar-citation-link"
                    >
                      {src.sourceName || src.url}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}

          {structure.sourceCitations.length > 0 && (
            <ul className="ar-citation-list">
              {structure.sourceCitations.map((cit, idx) => (
                <li key={`cit-${idx}`} className="ar-citation-item">
                  <div className="ar-citation-title">
                    {cit.title ||
                      cit.deckTitle ||
                      cit.pdfFilename ||
                      "Reference citation"}
                  </div>
                  {cit.author && <div>{cit.author}</div>}
                  {cit.pdfPages && cit.pdfPages.length > 0 && (
                    <div>Pages: {cit.pdfPages.join(", ")}</div>
                  )}
                  {cit.notes && <div>{cit.notes}</div>}
                  {cit.url && (
                    <a
                      href={cit.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ar-citation-link"
                    >
                      View source
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}

          {structure.sourceDisagreements.length > 0 && (
            <div className="ar-flag-box">
              <div className="ar-flag-box-title">Source notes</div>
              <ul className="ar-flag-list">
                {structure.sourceDisagreements.map((d, idx) => (
                  <li key={idx}>
                    <strong>{d.topic}:</strong> {d.details}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {totalReferencesCount === 0 && (
            <p className="ar-card-supporting" style={{ margin: 0 }}>
              Record file: {structure.sourceFile}
            </p>
          )}
        </div>
      </details>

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
          <p role="status" className="ar-report-saved">
            Saved local note for {structure.id}.
          </p>
        )}

        {reportOpen && (
          <form onSubmit={handleReportSubmit} className="ar-report-form">
            <label className="ar-field-label">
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
