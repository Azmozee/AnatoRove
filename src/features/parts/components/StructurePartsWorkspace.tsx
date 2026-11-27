"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BODY_MAP_REGIONS } from "@/features/bodymap/regionsConfig";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { AlertTriangleIcon, PracticeIcon } from "@/features/atlas/components/BrandIcons";
import { ExplorePartsModal } from "@/features/specimens/components/ExplorePartsModal";

type ZoomViewMode = "landmark" | "structure" | "plate";

function parseViewBox(vb: string | null | undefined, fallbackW = 1600, fallbackH = 1100): string {
  if (!vb) return `0 0 ${fallbackW} ${fallbackH}`;
  const nums = vb.trim().split(/\s+/).map(Number);
  if (nums.length === 4 && !nums.some(Number.isNaN) && nums[2] > 0 && nums[3] > 0) {
    return nums.join(" ");
  }
  return `0 0 ${fallbackW} ${fallbackH}`;
}

export function StructurePartsWorkspace() {
  const searchParams = useSearchParams();
  const { dataset } = useOfflineAtlas();

  const structuresById = useMemo(
    () => new Map(dataset.structures.map((s) => [s.id, s])),
    [dataset.structures]
  );
  const platesById = useMemo(
    () => new Map(dataset.millerPlates.map((p) => [p.plateId, p])),
    [dataset.millerPlates]
  );
  const diagramsById = useMemo(
    () => new Map(dataset.diagrams.map((d) => [d.diagramId, d])),
    [dataset.diagrams]
  );

  const paramStructure = searchParams.get("structure") || "canis.bone.humerus";
  const paramRegion = searchParams.get("region");

  const structure =
    structuresById.get(paramStructure) ??
    structuresById.get("canis.bone.humerus") ??
    dataset.structures[0];

  const [selectedPartId, setSelectedPartId] = useState<string | null>(
    structure?.specificParts[0]?.partId ?? null
  );
  const [zoomMode, setZoomMode] = useState<ZoomViewMode>(
    structure?.specificParts.length ? "structure" : "structure"
  );
  const [rawSvg, setRawSvg] = useState<string | null>(null);
  const [svgLoading, setSvgLoading] = useState<boolean>(false);
  const [modalPartId, setModalPartId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    setSelectedPartId(structure?.specificParts[0]?.partId ?? null);
    setZoomMode("structure");
  }, [structure]);

  const activePlate = structure?.primaryPlateId
    ? platesById.get(structure.primaryPlateId) ?? null
    : null;

  const activePart = useMemo(() => {
    if (!structure || structure.specificParts.length === 0) return null;
    return (
      structure.specificParts.find((p) => p.partId === selectedPartId) ??
      structure.specificParts[0]
    );
  }, [structure, selectedPartId]);

  // Sibling structures (including small bones!) on the same Miller vector plate
  const plateSiblings = useMemo(() => {
    if (!activePlate) return [];
    return dataset.structures
      .filter((s) => s.primaryPlateId === activePlate.plateId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [activePlate, dataset.structures]);

  // Fetch the interactive Miller 2D SVG plate & strip embedded <script> for safe React rendering
  useEffect(() => {
    if (!activePlate) {
      setRawSvg(null);
      return;
    }
    let cancelled = false;
    setSvgLoading(true);
    fetch(activePlate.svgUrl)
      .then((res) => (res.ok ? res.text() : null))
      .then((text) => {
        if (cancelled) return;
        if (text) {
          // Strip XML declaration and inline script tag; keep full crisp vector artwork!
          const cleaned = text
            .replace(/<\?xml[\s\S]*?\?>/gi, "")
            .replace(/<script[\s\S]*?<\/script>/gi, "");
          setRawSvg(cleaned);
        } else {
          setRawSvg(null);
        }
      })
      .catch(() => {
        if (!cancelled) setRawSvg(null);
      })
      .finally(() => {
        if (!cancelled) setSvgLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePlate]);

  // Dynamically apply the exact camera viewBox (4× landmark, 2.5× structure/small-bone, or 1× full plate)
  const activeViewBox = useMemo(() => {
    const fullW = activePlate?.width ?? 1600;
    const fullH = activePlate?.height ?? 1100;
    if (zoomMode === "plate") return `0 0 ${fullW} ${fullH}`;
    if (zoomMode === "landmark" && activePart?.viewBox) {
      return parseViewBox(activePart.viewBox, fullW, fullH);
    }
    if (structure?.millerViewBox) {
      return parseViewBox(structure.millerViewBox, fullW, fullH);
    }
    if (activePart?.viewBox) {
      return parseViewBox(activePart.viewBox, fullW, fullH);
    }
    return `0 0 ${fullW} ${fullH}`;
  }, [zoomMode, activePlate, activePart, structure]);

  const renderedSvgMarkup = useMemo(() => {
    if (!rawSvg) return null;
    // Replace root <svg ... viewBox="..."> with our active dynamic camera viewBox and responsive width/height
    return rawSvg.replace(
      /<svg\b([^>]*)>/i,
      (_match, attrs: string) => {
        const stripped = attrs
          .replace(/\bviewBox="[^"]*"/i, "")
          .replace(/\bwidth="[^"]*"/i, "")
          .replace(/\bheight="[^"]*"/i, "");
        return `<svg${stripped} viewBox="${activeViewBox}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">`;
      }
    );
  }, [rawSvg, activeViewBox]);

  const mappedDiagram = structure?.diagramMarkers[0]
    ? diagramsById.get(structure.diagramMarkers[0].diagramId) ?? null
    : null;
  const mappedMarker = structure?.diagramMarkers[0] ?? null;

  const regionObj = paramRegion
    ? BODY_MAP_REGIONS.find((r) => r.id === paramRegion) ?? null
    : null;

  const zoomPercentLabel =
    zoomMode === "landmark" ? "400%" : zoomMode === "structure" ? "250%" : "100%";

  if (!structure) return null;

  return (
    <div className="bm-shell">
      {/* LEFT SIDEBAR: Structure Summary & Mini Mapped Locator (exact Figma 133:54896) */}
      <aside className="bm-sidebar">
        <div className="bm-sidebar-top">
          <Link
            href={
              regionObj
                ? `/body-map?layer=${regionObj.layer}&region=${encodeURIComponent(regionObj.id)}`
                : `/atlas?structure=${encodeURIComponent(structure.id)}`
            }
            className="bm-overview-pill"
            style={{ textAlign: "center" }}
          >
            ← {regionObj ? `${regionObj.title} (${regionObj.zoom}×)` : "Back to Atlas"}
          </Link>

          <p className="bm-kicker" style={{ marginTop: "12px" }}>
            {structure.bodyRegion.toUpperCase()}
            {structure.classification ? ` · ${structure.classification.toUpperCase()}` : ""}
          </p>
          <h1 className="bm-sidebar-title" style={{ fontSize: "24px" }}>
            {structure.name}
          </h1>
          <span className="ar-mono-id">
            {structure.id}
            {activePlate ? ` · Plate ${activePlate.code}` : ""}
          </span>

          {/* Mini Mapped Location preview box (matching Figma 133:54896!) */}
          <div className="parts-mini-card">
            <div className="parts-mini-label">Mapped location</div>
            {mappedDiagram && mappedMarker ? (
              <div className="parts-mini-img-wrap">
                <img
                  src={mappedDiagram.imageUrl}
                  alt={mappedDiagram.shortTitle}
                  className="parts-mini-img"
                />
                <span
                  className="parts-mini-dot"
                  style={{
                    left: `${mappedMarker.x * 100}%`,
                    top: `${mappedMarker.y * 100}%`,
                  }}
                />
              </div>
            ) : (
              <p style={{ margin: "4px 0", fontSize: "11.5px", color: "var(--atlas-muted)" }}>
                Historical lateral plate pin unavailable — shown on Miller 2D Vector Plate{" "}
                {activePlate?.code ?? ""}.
              </p>
            )}
            <div style={{ fontSize: "11.5px", color: "var(--atlas-ink)", marginTop: "6px" }}>
              {structure.bodyRegion}
            </div>
          </div>

          <p style={{ margin: "10px 0 0", fontSize: "13px", lineHeight: 1.5, color: "var(--atlas-body)" }}>
            {structure.shortDefinition}
          </p>

          {plateSiblings.length > 1 && (
            <div className="parts-siblings-block">
              <div className="bm-kicker-row" style={{ marginBottom: "6px" }}>
                <p className="bm-inspector-kicker" style={{ margin: 0 }}>
                  PLATE {activePlate?.code} SIBLING STRUCTURES
                </p>
                <span className="bm-kicker-count">
                  {String(plateSiblings.length).padStart(2, "0")}
                </span>
              </div>
              <div className="parts-siblings-list">
                {plateSiblings.map((sib) => {
                  const isCurrent = sib.id === structure.id;
                  return (
                    <Link
                      key={sib.id}
                      href={`/parts?structure=${encodeURIComponent(sib.id)}${regionObj ? `&region=${encodeURIComponent(regionObj.id)}` : ""}`}
                      className={`parts-sibling-row ${isCurrent ? "is-active" : ""}`}
                    >
                      <span className="parts-sibling-name">
                        {isCurrent && <span className="bm-status-dot" aria-hidden="true" />}
                        <span>{sib.name}</span>
                      </span>
                      <span className="ar-mono-meta">
                        {isCurrent ? "SELECTED" : activePlate?.code ?? ""}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="bm-sidebar-footer">
          {mappedDiagram && (
            <Link
              href={`/practice?diagram=${encodeURIComponent(mappedDiagram.diagramId)}`}
              className="ar-btn ar-btn-primary"
              style={{ width: "100%" }}
            >
              <PracticeIcon size={15} />
              <span>Practice identification</span>
            </Link>
          )}
          <Link
            href={`/atlas?structure=${encodeURIComponent(structure.id)}&view=specimen`}
            className="bm-footer-btn"
          >
            Open Specimen Card &amp; Parts
          </Link>
        </div>
      </aside>

      {/* CENTER STAGE: 4× Miller 2D Vector Specimen Canvas (matches Figma 133:54896!) */}
      <section className="bm-stage" aria-label={`4x Vector Specimen for ${structure.name}`}>
        <div className="bm-stage-topbar">
          <div className="bm-float-pill">
            <span className="parts-zoom-badge">{zoomPercentLabel}</span>
            <span>
              {regionObj ? `${regionObj.title} › ` : ""}
              <strong>{structure.name}</strong>
              {activePart ? ` › ${activePart.name}` : ""}
            </span>
          </div>

          <div className="bm-layer-switcher" role="group" aria-label="Specimen zoom focus">
            <button
              type="button"
              className={`bm-layer-pill ${zoomMode === "landmark" ? "is-active" : ""}`}
              onClick={() => setZoomMode("landmark")}
              disabled={!activePart?.viewBox}
            >
              4× Part
            </button>
            <button
              type="button"
              className={`bm-layer-pill ${zoomMode === "structure" ? "is-active" : ""}`}
              onClick={() => setZoomMode("structure")}
            >
              Structure
            </button>
            <button
              type="button"
              className={`bm-layer-pill ${zoomMode === "plate" ? "is-active" : ""}`}
              onClick={() => setZoomMode("plate")}
            >
              Full Plate {activePlate?.code ?? ""}
            </button>
          </div>
        </div>

        <div className="parts-vector-stage" data-testid="parts-vector-stage">
          {svgLoading ? (
            <p style={{ color: "var(--atlas-muted)", fontSize: "14px" }}>
              Loading Miller 2D vector plate…
            </p>
          ) : renderedSvgMarkup ? (
            <div
              className="parts-svg-frame"
              dangerouslySetInnerHTML={{ __html: renderedSvgMarkup }}
            />
          ) : (
            <div className="ar-stage-error">
              <AlertTriangleIcon size={24} />
              <strong>Vector plate unavailable offline</strong>
              <p style={{ margin: 0, fontSize: "13px" }}>
                Reconnect to load Miller vector plate {activePlate?.code ?? ""} or view the
                anatomy card in Atlas.
              </p>
            </div>
          )}
        </div>

        <div className="bm-bottom-bar">
          <div className="bm-floating-dock">
            <Link
              href={
                regionObj
                  ? `/body-map?layer=${regionObj.layer}&region=${encodeURIComponent(regionObj.id)}`
                  : "/body-map"
              }
              className="bm-dock-fit-btn"
            >
              ← {regionObj ? `${regionObj.zoom}× Region` : "Body Map"}
            </Link>
            <Link href="/body-map" className="bm-dock-fit-btn">
              1× Full dog
            </Link>
            <Link
              href={`/atlas?structure=${encodeURIComponent(structure.id)}`}
              className="bm-dock-cta"
            >
              Original plate
            </Link>
          </div>
        </div>
      </section>

      {/* RIGHT PANEL: Active Landmark Detail & Numbered Landmarks List (exact Figma 133:54896!) */}
      <aside className="bm-inspector" aria-label="Named landmarks and subparts">
        <div className="bm-inspector-body">
          {activePart ? (
            <>
              <p className="bm-kicker">
                ACTIVE LANDMARK · {activePart.index ?? 1} OF {structure.specificParts.length}
              </p>
              <h2 className="bm-inspector-title" style={{ marginBottom: "2px" }}>
                {activePart.name}
              </h2>
              {activePart.latinName && (
                <p style={{ margin: "0 0 12px", fontSize: "13px", color: "var(--atlas-muted)", fontStyle: "italic" }}>
                  {activePart.latinName}
                </p>
              )}

              <div className="parts-highlight-callout">
                <div style={{ fontWeight: 700, fontSize: "12px", color: "var(--atlas-teal)", marginBottom: "4px" }}>
                  Anatomical detail &amp; attachments
                </div>
                {activePart.description && (
                  <p style={{ margin: 0, fontSize: "13px", lineHeight: 1.5, color: "var(--atlas-ink)" }}>
                    {activePart.description}
                  </p>
                )}
                {activePart.attachmentsOrContents && (
                  <p style={{ margin: "6px 0 0", fontSize: "12.5px", color: "var(--atlas-teal-dark)", fontWeight: 500 }}>
                    {activePart.attachmentsOrContents}
                  </p>
                )}
                <button
                  type="button"
                  className="ar-btn ar-btn-primary ar-btn-sm"
                  style={{ marginTop: "10px", width: "100%" }}
                  onClick={() => setModalPartId(activePart.partId)}
                >
                  Open Specific Part Diagram ›
                </button>
              </div>

              <div className="bm-kicker-row" style={{ marginTop: "16px", marginBottom: "8px" }}>
                <p className="bm-inspector-kicker" style={{ margin: 0 }}>
                  ALL {structure.specificParts.length} {structure.name.toUpperCase()} LANDMARKS
                </p>
                <span className="ar-badge ar-badge-slate ar-tabular">
                  {structure.specificParts.length} TOTAL
                </span>
              </div>

              <div className="bm-quick-list">
                {structure.specificParts.map((part, i) => {
                  const isActive = part.partId === activePart.partId;
                  return (
                    <button
                      key={part.partId}
                      type="button"
                      className={`bm-region-card ${isActive ? "is-active" : ""}`}
                      onClick={() => {
                        setSelectedPartId(part.partId);
                        setZoomMode("landmark");
                      }}
                    >
                      <span className="bm-region-num">{part.index ?? i + 1}</span>
                      <span className="bm-region-body">
                        <span className="bm-region-title">{part.name}</span>
                        <span className="bm-region-sub">
                          {part.attachmentsOrContents || part.description || part.latinName || "Named subpart"}
                        </span>
                      </span>
                      {isActive && <span className="ar-badge ar-badge-teal">ACTIVE</span>}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <p className="bm-kicker">SPECIMEN OVERVIEW</p>
              <h2 className="bm-inspector-title">{structure.name}</h2>
              <p className="bm-inspector-desc">{structure.shortDefinition}</p>
              {structure.type === "muscle" && (
                <dl className="ar-muscle-grid">
                  <div className="ar-muscle-row">
                    <dt>Origin</dt>
                    <dd>{structure.origin ?? "Not specified"}</dd>
                  </div>
                  <div className="ar-muscle-row">
                    <dt>Insertion</dt>
                    <dd>{structure.insertion ?? "Not specified"}</dd>
                  </div>
                  {structure.action && (
                    <div className="ar-muscle-row">
                      <dt>Action</dt>
                      <dd>{structure.action}</dd>
                    </div>
                  )}
                </dl>
              )}
            </>
          )}
        </div>
      </aside>

      {modalPartId !== undefined && (
        <ExplorePartsModal
          structure={structure}
          diagrams={dataset.diagrams}
          initialPartId={modalPartId}
          onClose={() => setModalPartId(undefined)}
        />
      )}
    </div>
  );
}
