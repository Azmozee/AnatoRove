"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { AnatomyStructure } from "@/domain/anatomy/types";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import {
  BODY_MAP_LAYERS,
  BODY_MAP_REGIONS,
  type BodyMapLayer,
  type BodyMapRegion,
} from "../regionsConfig";
import { solveCalloutPlacements, type CalloutPinInput } from "../labelLayout";

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function BodyMapWorkspace() {
  const searchParams = useSearchParams();
  const { dataset } = useOfflineAtlas();

  const initialLayer = (searchParams.get("layer") as BodyMapLayer) || "bones";
  const initialRegionId = searchParams.get("region");

  const [layer, setLayer] = useState<BodyMapLayer>(
    initialLayer === "joints" || initialLayer === "muscles" ? initialLayer : "bones"
  );
  const [activeRegionId, setActiveRegionId] = useState<string | null>(
    initialRegionId && BODY_MAP_REGIONS.some((r) => r.id === initialRegionId)
      ? initialRegionId
      : null
  );
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 720,
    height: 560,
  });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const layerConfig = BODY_MAP_LAYERS[layer];
  const regions = useMemo(
    () => BODY_MAP_REGIONS.filter((r) => r.layer === layer),
    [layer]
  );
  const activeRegion: BodyMapRegion | null = useMemo(
    () => regions.find((r) => r.id === activeRegionId) ?? null,
    [regions, activeRegionId]
  );

  const diagramsById = useMemo(
    () => new Map(dataset.diagrams.map((d) => [d.diagramId, d])),
    [dataset.diagrams]
  );
  const structuresById = useMemo(
    () => new Map(dataset.structures.map((s) => [s.id, s])),
    [dataset.structures]
  );

  // When a zoomed region has a dedicated high-detail plate (e.g. Head & skull lateral plate with 10 verified skull pins), display it cleanly!
  const usingDedicatedRegionalPlate = Boolean(
    activeRegion?.usePrimaryDiagramWhenZoomed &&
      diagramsById.has(activeRegion.primaryDiagramId)
  );

  const activeDiagram = useMemo(() => {
    if (usingDedicatedRegionalPlate && activeRegion) {
      return diagramsById.get(activeRegion.primaryDiagramId) ?? null;
    }
    return diagramsById.get(layerConfig.plateDiagramId) ?? dataset.diagrams[0] ?? null;
  }, [
    usingDedicatedRegionalPlate,
    activeRegion,
    diagramsById,
    layerConfig.plateDiagramId,
    dataset.diagrams,
  ]);

  // Measure center canvas for exact aspect-ratio coordinate lock & collision-free label solving
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setViewportSize({ width: r.width, height: r.height });
      }
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const obs = new ResizeObserver(measure);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const fittedBox = useMemo(() => {
    if (!activeDiagram) return { width: 600, height: 480 };
    const padX = 40;
    const padY = 128; // clear top & bottom floating pills
    const availW = Math.max(200, viewportSize.width - padX);
    const availH = Math.max(200, viewportSize.height - padY);
    const aspect = activeDiagram.widthPx / Math.max(activeDiagram.heightPx, 1);
    let width = availW;
    let height = width / aspect;
    if (height > availH) {
      height = availH;
      width = height * aspect;
    }
    return {
      width: Math.round(width * 100) / 100,
      height: Math.round(height * 100) / 100,
    };
  }, [activeDiagram, viewportSize.width, viewportSize.height]);

  const computeFocusPan = useCallback(
    (nx: number, ny: number, targetZoom: number) => {
      if (targetZoom <= 1.01) return { x: 0, y: 0 };
      const dx = (nx - 0.5) * fittedBox.width;
      const dy = (ny - 0.5) * fittedBox.height;
      return {
        x: Math.round(-dx * targetZoom),
        y: Math.round(-dy * targetZoom),
      };
    },
    [fittedBox.width, fittedBox.height]
  );

  // Sync zoom & pan whenever activeRegion changes
  useEffect(() => {
    if (!activeRegion) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    if (activeRegion.usePrimaryDiagramWhenZoomed) {
      // Dedicated close-up engraving fills the stage cleanly at 1.0×
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    setZoom(activeRegion.zoom);
    setPan(computeFocusPan(activeRegion.x, activeRegion.y, activeRegion.zoom));
  }, [activeRegion, computeFocusPan]);

  const handleLayerSwitch = (nextLayer: BodyMapLayer) => {
    setLayer(nextLayer);
    setActiveRegionId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleSelectRegion = (region: BodyMapRegion) => {
    setActiveRegionId(region.id);
  };

  const handleResetOverview = () => {
    setActiveRegionId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleStepZoom = (delta: number) => {
    setZoom((prev) => {
      const next = clamp(Math.round((prev + delta) * 100) / 100, 1, 4.2);
      if (next <= 1.01) {
        setPan({ x: 0, y: 0 });
      } else {
        setPan((p) => ({
          x: Math.round(p.x * (next / prev)),
          y: Math.round(p.y * (next / prev)),
        }));
      }
      return next;
    });
  };

  // Structures belonging to the active zoomed region (including ALL small/unmapped bones & muscles!)
  const regionStructures = useMemo<AnatomyStructure[]>(() => {
    if (!activeRegion) return [];
    const matched = dataset.structures.filter((s) => activeRegion.matchesStructure(s));
    const priority = new Map(
      activeRegion.highlightedStructureIds.map((id, idx) => [id, idx])
    );
    return matched.sort((a, b) => {
      const pa = priority.has(a.id) ? priority.get(a.id)! : 999;
      const pb = priority.has(b.id) ? priority.get(b.id)! : 999;
      if (pa !== pb) return pa - pb;
      const ma = a.diagramMarkers.length > 0 ? 0 : 1;
      const mb = b.diagramMarkers.length > 0 ? 0 : 1;
      if (ma !== mb) return ma - mb;
      return a.name.localeCompare(b.name);
    });
  }, [activeRegion, dataset.structures]);

  // Numbered pins rendered ON the zoomed plate (using real verified coordinates!)
  const zoomedPins = useMemo(() => {
    if (!activeRegion || !activeDiagram) return [];
    const jointsDiag = diagramsById.get("canis.diagram.joints.full.lateral-left.v1");
    const pins: Array<{
      index: number;
      structureId: string;
      label: string;
      x: number;
      y: number;
      preferredSide: "left" | "right";
    }> = [];
    const seen = new Set<string>();

    const candidateIds = [
      ...activeRegion.highlightedStructureIds,
      ...regionStructures.map((s) => s.id),
    ];
    const maxPins = usingDedicatedRegionalPlate ? 10 : 8;

    for (const id of candidateIds) {
      if (seen.has(id) || pins.length >= maxPins) continue;
      let marker = activeDiagram.markers.find((m) => m.structureId === id);
      if (!marker && !usingDedicatedRegionalPlate && layer === "bones" && jointsDiag) {
        marker = jointsDiag.markers.find((m) => m.structureId === id);
      }
      if (!marker) continue;

      if (!usingDedicatedRegionalPlate) {
        const dist = Math.hypot(marker.x - activeRegion.x, marker.y - activeRegion.y);
        if (dist > 0.28 && !activeRegion.highlightedStructureIds.includes(id)) continue;
      }

      seen.add(id);
      const refCenterX = usingDedicatedRegionalPlate ? 0.5 : activeRegion.x;
      pins.push({
        index: pins.length + 1,
        structureId: id,
        label: marker.label,
        x: marker.x,
        y: marker.y,
        preferredSide: marker.x >= refCenterX ? "right" : "left",
      });
    }
    return pins;
  }, [
    activeRegion,
    activeDiagram,
    diagramsById,
    layer,
    regionStructures,
    usingDedicatedRegionalPlate,
  ]);

  // Convert normalized image coordinates [0..1] into exact viewport screen pixels
  const toScreenPos = useCallback(
    (nx: number, ny: number) => ({
      x: viewportSize.width / 2 + pan.x + (nx - 0.5) * fittedBox.width * zoom,
      y: viewportSize.height / 2 + pan.y + (ny - 0.5) * fittedBox.height * zoom,
    }),
    [viewportSize.width, viewportSize.height, pan.x, pan.y, fittedBox.width, fittedBox.height, zoom]
  );

  // Solve 100% collision-free callout positions in screen pixels (ZERO text overlap, ZERO covered pins!)
  const solvedOverviewCallouts = useMemo(() => {
    if (activeRegion || !activeDiagram) return new Map();
    const inputs: CalloutPinInput[] = regions.map((reg) => {
      const pos = toScreenPos(reg.x, reg.y);
      return {
        id: reg.id,
        x: pos.x,
        y: pos.y,
        label: reg.title,
        preferredSide: reg.labelSide,
      };
    });
    const solved = solveCalloutPlacements(inputs, {
      width: viewportSize.width,
      height: viewportSize.height,
      padLeft: 10,
      padRight: 10,
      padTop: 58,
      padBottom: 70,
    });
    return new Map(solved.map((s) => [s.id, s]));
  }, [activeRegion, activeDiagram, regions, toScreenPos, viewportSize.width, viewportSize.height]);

  const solvedZoomedCallouts = useMemo(() => {
    if (!activeRegion || !activeDiagram) return new Map();
    const inputs: CalloutPinInput[] = zoomedPins
      .map((pin) => {
        const pos = toScreenPos(pin.x, pin.y);
        return {
          id: pin.structureId,
          x: pos.x,
          y: pos.y,
          label: pin.label,
          preferredSide: pin.preferredSide,
        };
      })
      .filter(
        (p) =>
          p.x >= -24 &&
          p.x <= viewportSize.width + 24 &&
          p.y >= 32 &&
          p.y <= viewportSize.height - 32
      );
    const solved = solveCalloutPlacements(inputs, {
      width: viewportSize.width,
      height: viewportSize.height,
      padLeft: 10,
      padRight: 10,
      padTop: 58,
      padBottom: 70,
    });
    return new Map(solved.map((s) => [s.id, s]));
  }, [activeRegion, activeDiagram, zoomedPins, toScreenPos, viewportSize.width, viewportSize.height]);

  const featuredRegionObj =
    regions.find((r) => r.id === layerConfig.primaryFeaturedRegionId) ?? regions[0];
  const featuredStructureForZoom = activeRegion
    ? structuresById.get(activeRegion.featuredStructureId) ?? regionStructures[0] ?? null
    : null;

  const focusRingPos =
    activeRegion && !usingDedicatedRegionalPlate
      ? toScreenPos(activeRegion.x, activeRegion.y)
      : null;

  return (
    <div className="bm-shell">
      {/* LEFT SIDEBAR: Topographic Body Regions Index */}
      <aside className="bm-sidebar" aria-label="Anatomical body regions">
        <div className="bm-sidebar-top">
          <div className="bm-kicker-row">
            <p className="bm-kicker">{layerConfig.sidebarKicker}</p>
            <span className="bm-kicker-count">{regions.length} INDEXED</span>
          </div>
          <h1 className="bm-sidebar-title">{layerConfig.sidebarTitle}</h1>

          <button
            type="button"
            className={`bm-overview-pill ${!activeRegion ? "is-active" : ""}`}
            onClick={handleResetOverview}
          >
            <span className="bm-overview-left">
              {!activeRegion && <span className="bm-status-dot" aria-hidden="true" />}
              <span>
                {activeRegion
                  ? `← ${layerConfig.overviewPill.replace(/\s*\(1\.0×\)$/, "")}`
                  : layerConfig.overviewPill.replace(/\s*\(1\.0×\)$/, "")}
              </span>
            </span>
            <span className="bm-mono-zoom">1.0×</span>
          </button>
        </div>

        <div className="bm-region-list">
          {regions.map((reg) => {
            const isActive = activeRegion?.id === reg.id;
            const paddedNum = String(reg.number).padStart(2, "0");
            return (
              <button
                key={reg.id}
                type="button"
                className={`bm-region-card ${isActive ? "is-active" : ""}`}
                onClick={() => handleSelectRegion(reg)}
                aria-pressed={isActive}
                data-testid={`bm-region-${reg.id}`}
              >
                <span className="bm-region-num">{paddedNum}</span>
                <span className="bm-region-body">
                  <span className="bm-region-title">{reg.title}</span>
                  <span className="bm-region-sub">{reg.subtitle}</span>
                </span>
                <span className="bm-region-zoom ar-tabular">{reg.zoom}×</span>
              </button>
            );
          })}
        </div>

        <div className="bm-sidebar-footer">
          {layer === "bones" ? (
            <Link href="/atlas" className="bm-footer-btn">
              <span>Browse {dataset.inventory.totalUniqueStructures} structures</span>
              <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <>
              <button
                type="button"
                className="bm-footer-btn"
                onClick={() => handleLayerSwitch("bones")}
              >
                <span>Switch to Bones Body Map</span>
                <span aria-hidden="true">→</span>
              </button>
              <Link
                href={`/atlas?diagram=${encodeURIComponent(layerConfig.plateDiagramId)}`}
                className="bm-footer-btn is-tint"
              >
                <span>
                  {layer === "joints" ? "Open Full Joints 2D Plate" : "Open 8 Muscle 2D Plates"}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </>
          )}
        </div>
      </aside>

      {/* CENTER STAGE: Interactive Plate with Collision-Free Numbered Pins & Floating Pills */}
      <section className="bm-stage" aria-label="Interactive canine body map viewer">
        {/* Top Floating Pills */}
        <div className="bm-stage-topbar">
          <div className="bm-float-pill">
            {activeRegion ? (
              <>
                <span style={{ color: "var(--atlas-muted)" }}>Body map ›</span>{" "}
                <strong>{activeRegion.title}</strong>{" "}
                <span style={{ color: "var(--atlas-teal)", fontWeight: 700 }}>
                  · {usingDedicatedRegionalPlate ? "Regional Plate" : `${zoom.toFixed(1)}×`}
                </span>
              </>
            ) : (
              <span>{layerConfig.stageHint}</span>
            )}
          </div>

          {activeRegion ? (
            <button
              type="button"
              className="bm-float-pill bm-reset-pill"
              onClick={handleResetOverview}
            >
              ← Reset 1.0×
            </button>
          ) : (
            <div className="bm-layer-switcher" role="tablist" aria-label="Body map system">
              {(["bones", "joints", "muscles"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={layer === key}
                  className={`bm-layer-pill ${layer === key ? "is-active" : ""}`}
                  onClick={() => handleLayerSwitch(key)}
                >
                  {BODY_MAP_LAYERS[key].tabLabel}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Interactive Zoom/Pan Canvas */}
        <div
          ref={viewportRef}
          className="bm-canvas-viewport"
          onWheel={(e) => {
            e.preventDefault();
            handleStepZoom(e.deltaY < 0 ? 0.35 : -0.35);
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || zoom <= 1.01) return;
            dragRef.current = {
              id: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              startPanX: pan.x,
              startPanY: pan.y,
            };
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d || d.id !== e.pointerId) return;
            setPan({
              x: d.startPanX + (e.clientX - d.startX),
              y: d.startPanY + (e.clientY - d.startY),
            });
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
          data-testid="bodymap-viewport"
        >
          {activeDiagram && (
            <>
              {/* Layer 1: Zoomed/panned anatomical engraving rendered at exact zoomed pixels (ZERO blur!) */}
              <div
                className="bm-transform-layer"
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
                }}
              >
                <div
                  className="bm-coord-box"
                  style={{
                    width: `${Math.round(fittedBox.width * zoom * 100) / 100}px`,
                    height: `${Math.round(fittedBox.height * zoom * 100) / 100}px`,
                  }}
                >
                  <img
                    key={activeDiagram.imageUrl}
                    src={activeDiagram.imageUrl}
                    alt={activeDiagram.title}
                    width={activeDiagram.widthPx}
                    height={activeDiagram.heightPx}
                    className="bm-plate-img"
                    draggable={false}
                  />
                </div>
              </div>

              {/* Layer 2: Crisp 1:1 Screen-Space Overlay (Focus Ring + Leader Lines + Collision-Free Pins & Labels) */}
              <div className="bm-screen-overlay" aria-hidden={false}>
                {focusRingPos && (
                  <div
                    className="bm-focus-ring"
                    style={{
                      left: `${focusRingPos.x}px`,
                      top: `${focusRingPos.y}px`,
                    }}
                    aria-hidden="true"
                  />
                )}

                {/* Leader lines for any shifted callout pills */}
                <svg
                  className="bm-leaders-svg"
                  viewBox={`0 0 ${viewportSize.width} ${viewportSize.height}`}
                  width={viewportSize.width}
                  height={viewportSize.height}
                  aria-hidden="true"
                >
                  {!activeRegion &&
                    regions.map((reg) => {
                      const solved = solvedOverviewCallouts.get(reg.id);
                      if (!solved || !solved.needsLeader) return null;
                      return (
                        <line
                          key={`ldr-${reg.id}`}
                          x1={solved.pinX}
                          y1={solved.pinY}
                          x2={solved.leaderEndX}
                          y2={solved.leaderEndY}
                          stroke="var(--atlas-teal)"
                          strokeWidth="1.4"
                          strokeDasharray="3 2"
                          opacity="0.72"
                        />
                      );
                    })}
                  {activeRegion &&
                    zoomedPins.map((pin) => {
                      const solved = solvedZoomedCallouts.get(pin.structureId);
                      if (!solved || !solved.needsLeader) return null;
                      return (
                        <line
                          key={`ldr-${pin.structureId}`}
                          x1={solved.pinX}
                          y1={solved.pinY}
                          x2={solved.leaderEndX}
                          y2={solved.leaderEndY}
                          stroke="var(--atlas-teal)"
                          strokeWidth="1.4"
                          opacity="0.75"
                        />
                      );
                    })}
                </svg>

                {/* Overview Region Pins & Collision-Free Callout Pills (1..8 or 1..4) */}
                {!activeRegion &&
                  regions.map((reg) => {
                    const solved = solvedOverviewCallouts.get(reg.id);
                    if (!solved) return null;
                    return (
                      <React.Fragment key={reg.id}>
                        <button
                          type="button"
                          className="bm-pin-dot-btn"
                          style={{
                            left: `${solved.pinX}px`,
                            top: `${solved.pinY}px`,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectRegion(reg);
                          }}
                          aria-label={`Zoom to ${reg.title} (${reg.zoom}x)`}
                          data-testid={`bm-overview-pin-${reg.number}`}
                        >
                          {reg.number}
                        </button>
                        <button
                          type="button"
                          className="bm-callout-pill-btn"
                          style={{
                            left: `${solved.pillX}px`,
                            top: `${solved.pillY}px`,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectRegion(reg);
                          }}
                          data-testid={`bm-overview-label-${reg.number}`}
                        >
                          {reg.title}
                        </button>
                      </React.Fragment>
                    );
                  })}

                {/* Zoomed Structure Pins & Collision-Free Callout Pills (click to open Specimen Card & Specific Parts!) */}
                {activeRegion &&
                  zoomedPins.map((pin) => {
                    const solved = solvedZoomedCallouts.get(pin.structureId);
                    if (!solved) return null;
                    const targetHref = `/atlas?structure=${encodeURIComponent(pin.structureId)}&view=specimen&region=${encodeURIComponent(activeRegion.id)}`;
                    return (
                      <React.Fragment key={pin.structureId}>
                        <Link
                          href={targetHref}
                          className="bm-pin-dot-btn is-detail"
                          style={{
                            left: `${solved.pinX}px`,
                            top: `${solved.pinY}px`,
                          }}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Inspect ${pin.label}`}
                          data-testid={`bm-zoom-pin-${pin.index}`}
                        >
                          {pin.index}
                        </Link>
                        <Link
                          href={targetHref}
                          className="bm-callout-pill-btn is-detail"
                          style={{
                            left: `${solved.pillX}px`,
                            top: `${solved.pillY}px`,
                          }}
                          onClick={(e) => e.stopPropagation()}
                          data-testid={`bm-zoom-label-${pin.index}`}
                        >
                          {pin.label}
                        </Link>
                      </React.Fragment>
                    );
                  })}
              </div>
            </>
          )}
        </div>

        {/* Bottom Floating Pill Control Bar (matches Figma screenshot!) */}
        <div className="bm-bottom-bar">
          <div className="bm-floating-dock" role="toolbar" aria-label="Zoom controls">
            <button
              type="button"
              className="bm-dock-icon-btn"
              onClick={() => handleStepZoom(-0.4)}
              disabled={zoom <= 1}
              aria-label="Zoom out"
            >
              −
            </button>
            <span className="bm-dock-zoom-readout">{zoom.toFixed(1)}×</span>
            <button
              type="button"
              className="bm-dock-icon-btn"
              onClick={() => handleStepZoom(0.4)}
              disabled={zoom >= 4.2}
              aria-label="Zoom in"
            >
              +
            </button>
            <button
              type="button"
              className="bm-dock-fit-btn"
              onClick={handleResetOverview}
            >
              Fit
            </button>
            {activeRegion ? (
              <button
                type="button"
                className="bm-dock-cta"
                onClick={handleResetOverview}
              >
                ← All {regions.length} regions
              </button>
            ) : (
              <Link
                href={`/atlas?diagram=${encodeURIComponent(layerConfig.plateDiagramId)}`}
                className="bm-dock-cta"
              >
                {layerConfig.openPlateLabel}
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* RIGHT INSPECTOR PANEL: Overview Featured Regions OR Zoomed Structures & Small Bones */}
      <aside className="bm-inspector" aria-label="Region details and structures">
        {!activeRegion ? (
          <>
            <div className="bm-inspector-body">
              <div className="bm-inspector-top-meta">
                <span className="ar-badge ar-badge-teal bm-taxon-badge">
                  Canis lupus familiaris
                </span>
                <span className="ar-mono-meta">NOMINA VET.</span>
              </div>
              <h2 className="bm-inspector-title">{layerConfig.rightTitle}</h2>
              <p className="bm-inspector-desc">{layerConfig.rightDescription}</p>

              <div className="bm-kicker-row" style={{ marginBottom: "8px" }}>
                <p className="bm-inspector-kicker" style={{ margin: 0 }}>
                  {layer === "bones"
                    ? "QUICK-JUMP REGIONS"
                    : `ALL ${regions.length} REGIONS`}
                </p>
                <span className="bm-kicker-count">MAGNIFICATION</span>
              </div>

              <div className="bm-quick-list">
                {regions
                  .filter((r) => (layer === "bones" ? r.featured : true))
                  .map((reg) => (
                    <button
                      key={reg.id}
                      type="button"
                      className="bm-quick-card"
                      onClick={() => handleSelectRegion(reg)}
                    >
                      <div className="bm-quick-card-text">
                        <span className="bm-quick-card-title">
                          {reg.number} · {reg.title}
                        </span>
                        <span className="bm-quick-card-sub">{reg.subtitle}</span>
                      </div>
                      <span className="bm-quick-zoom ar-tabular" aria-hidden="true">
                        {reg.zoom}× →
                      </span>
                    </button>
                  ))}
              </div>
            </div>

            <div className="bm-inspector-actions">
              {featuredRegionObj && (
                <button
                  type="button"
                  className="ar-btn ar-btn-primary"
                  style={{ width: "100%" }}
                  onClick={() => handleSelectRegion(featuredRegionObj)}
                >
                  {layerConfig.primaryFeaturedCta}
                </button>
              )}
              <Link
                href={`/atlas?diagram=${encodeURIComponent(layerConfig.plateDiagramId)}`}
                className="ar-btn ar-btn-secondary"
                style={{ width: "100%" }}
              >
                {layer === "bones"
                  ? "Open 2D Skeleton Plate →"
                  : layer === "joints"
                    ? "Open 2D Joints Plate →"
                    : "Open 2D Superficial Muscles Plate →"}
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="bm-inspector-body">
              <span className="ar-badge ar-badge-teal">
                REGION {activeRegion.number} ·{" "}
                {usingDedicatedRegionalPlate ? "REGIONAL PLATE" : `${activeRegion.zoom}× ZOOM`}
              </span>
              <h2 className="bm-inspector-title">{activeRegion.title}</h2>
              <p className="bm-inspector-desc">{activeRegion.description}</p>

              {/* Dedicated regional 2D plates (e.g. Skull lateral/dorsal/ventral, Carpus, Tarsus, Head/Forelimb muscles) */}
              {(activeRegion.primaryDiagramId !== layerConfig.plateDiagramId ||
                (activeRegion.extraDiagramIds?.length ?? 0) > 0) && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "14px" }}>
                  {[
                    activeRegion.primaryDiagramId,
                    ...(activeRegion.extraDiagramIds ?? []),
                  ]
                    .filter((id, i, arr) => arr.indexOf(id) === i)
                    .map((diagId) => {
                      const d = diagramsById.get(diagId);
                      if (!d) return null;
                      return (
                        <Link
                          key={diagId}
                          href={`/atlas?diagram=${encodeURIComponent(diagId)}`}
                          className="ar-view-jump-btn"
                        >
                          {d.shortTitle} →
                        </Link>
                      );
                    })}
                </div>
              )}

              <p className="bm-inspector-kicker">
                ALL STRUCTURES &amp; SMALL PARTS IN THIS REGION ({regionStructures.length})
              </p>

              <div className="bm-quick-list">
                {regionStructures.map((struct) => (
                  <Link
                    key={struct.id}
                    href={`/atlas?structure=${encodeURIComponent(struct.id)}&view=specimen&region=${encodeURIComponent(activeRegion.id)}`}
                    className="bm-quick-card"
                    data-testid="bm-region-structure-item"
                  >
                    <div className="bm-quick-card-text">
                      <span className="bm-quick-card-title">
                        {struct.name}
                        {struct.classification ? ` (${struct.classification})` : ""}
                      </span>
                      <span className="bm-quick-card-sub">
                        {struct.commonName ? `${struct.commonName} · ` : ""}
                        {struct.specificParts.length > 0
                          ? `${struct.specificParts.length} specific parts · Specimen & diagrams`
                          : struct.diagramMarkers.length > 0
                            ? "Mapped on 2D plate"
                            : "2D Vector specimen"}
                      </span>
                    </div>
                    <span className="bm-chevron" aria-hidden="true">
                      ›
                    </span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="bm-inspector-actions">
              {featuredStructureForZoom && (
                <Link
                  href={`/atlas?structure=${encodeURIComponent(featuredStructureForZoom.id)}&view=specimen&region=${encodeURIComponent(activeRegion.id)}`}
                  className="ar-btn ar-btn-primary"
                  style={{ width: "100%" }}
                >
                  Inspect {featuredStructureForZoom.name} &amp; Parts (
                  {featuredStructureForZoom.specificParts.length}) →
                </Link>
              )}
              <button
                type="button"
                className="ar-btn ar-btn-secondary"
                style={{ width: "100%" }}
                onClick={handleResetOverview}
              >
                ← Back to Whole Dog Body Map
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
