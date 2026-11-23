"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { AnatomyDiagram, AnatomyStructure } from "@/domain/anatomy/types";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { PracticeIcon } from "./BrandIcons";

interface AnatomyCardProps {
  structure: AnatomyStructure | null;
  diagramsById: Map<string, AnatomyDiagram>;
  structuresById: Map<string, AnatomyStructure>;
  activeDiagramId: string;
  onSelectDiagram: (diagramId: string, structureId: string) => void;
  onSelectRelatedStructure: (structureId: string) => void;
  onExploreParts?: (initialPartId?: string | null) => void;
}

export const AnatomyCard = React.memo(function AnatomyCard({
  structure,
  diagramsById,
  structuresById,
  activeDiagramId,
  onSelectDiagram,
  onSelectRelatedStructure,
  onExploreParts,
}: AnatomyCardProps) {
  const { submitLocalIssueReport } = useOfflineAtlas();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState("");
  const [reportSaved, setReportSaved] = useState(false);

  if (!structure) {
    return (
      <div className="ar-card-empty" data-testid="anatomy-card-empty">
        <span className="ar-badge ar-badge-teal">Canine 2D Atlas</span>
        <h2 className="ar-card-title" style={{ fontSize: "22px" }}>
          Select a structure to inspect
        </h2>
        <p className="ar-card-text">
          Tap any marker on the anatomical illustration or search the structure
          index to read its classification, location, definition, and function
          or attachments.
        </p>
        <p style={{ margin: 0, fontSize: "12.5px", color: "var(--atlas-muted)" }}>
          Tip: You can zoom in on dense areas like the ulna, carpus, or head
          muscles, or switch between all {diagramsById.size} active plates above.
        </p>
      </div>
    );
  }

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
        <div className="ar-card-badges">
          <span className={`ar-type-tag is-${structure.type}`}>
            {structure.type}
          </span>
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
          <div className="ar-pill-list">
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
                  {diag.shortTitle}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {structure.shortDefinition && (
        <div className="ar-card-section">
          <p className="ar-card-label">Definition</p>
          <p className="ar-card-text">{structure.shortDefinition}</p>
        </div>
      )}

      <div className="ar-card-section">
        <p className="ar-card-label">Location</p>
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
          <p
            style={{
              margin: 0,
              fontSize: "12.5px",
              color: "var(--atlas-muted)",
            }}
          >
            Group: {structure.group}
            {structure.laterality ? ` · ${structure.laterality}` : ""}
          </p>
        )}
      </div>

      {structure.functionText && (
        <div className="ar-card-section">
          <p className="ar-card-label">Function</p>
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
