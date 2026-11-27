"use client";

import React, { useEffect } from "react";
import type { Canine3DCatalog } from "@/domain/anatomy/canine3dTypes";
import { CloseIcon } from "./BrandIcons";

interface Canine3DCreditsModalProps {
  catalog: Canine3DCatalog;
  onClose: () => void;
}

export function Canine3DCreditsModal({
  catalog,
  onClose,
}: Canine3DCreditsModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="ar-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="canine-3d-credits-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="canine-3d-credits-modal"
    >
      <div className="ar-modal ar-3d-credits-modal">
        <div className="ar-modal-head">
          <div>
            <span className="ar-badge ar-badge-teal">3D Asset Provenance</span>
            <h2 id="canine-3d-credits-title" className="ar-modal-title">
              Canine 3D Model Credits &amp; Review Scope
            </h2>
          </div>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={onClose}
            aria-label="Close credits dialog"
          >
            <CloseIcon size={15} />
            <span>Close</span>
          </button>
        </div>

        <div className="ar-modal-body ar-3d-credits-body">
          <div className="ar-3d-credits-summary-strip">
            <span>
              <strong>{catalog.summary.totalMeshes}</strong> selectable meshes
            </span>
            <span>
              <strong>{catalog.summary.totalParents}</strong> parent records (
              {catalog.summary.awaitingReviewParents} awaiting anatomical review)
            </span>
            <span>
              <strong>{catalog.summary.jointSets}</strong> sided joint sets
            </span>
            <span>
              <strong>{catalog.summary.candidateParts}</strong>/{catalog.summary.totalParts} parts with candidate mesh bindings (0 verified 3D pins)
            </span>
          </div>

          <ul className="ar-3d-credits-list">
            {catalog.credits.map((entry) => (
              <li key={entry.title} className="ar-3d-credit-item">
                <div className="ar-3d-credit-head">
                  <strong>{entry.title}</strong>
                  <span className="ar-badge ar-badge-slate">{entry.license}</span>
                </div>
                <p className="ar-3d-credit-author">{entry.author}</p>
                <p className="ar-3d-credit-notes">{entry.notes}</p>
                {(entry.sourceUrl || entry.licenseUrl) && (
                  <div className="ar-3d-credit-links">
                    {entry.sourceUrl && (
                      <a
                        href={entry.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ar-credit-link"
                      >
                        Source dataset ↗
                      </a>
                    )}
                    {entry.licenseUrl && (
                      <a
                        href={entry.licenseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ar-credit-link"
                      >
                        License terms ↗
                      </a>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
