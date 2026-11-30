"use client";

import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AnatomyDiagram, DiagramMarker } from "@/domain/anatomy/types";
import { findFocusMarker } from "../atlasNavigation";
import {
  solveDiagramLabels,
  type DiagramLabelInput,
  type SolvedDiagramLabel,
} from "../labelSolver";
import {
  clampPan,
  computeFittedBox,
  computeStagePadding,
  FOCUS_MIN_ZOOM,
  focusView,
  INITIAL_VIEW,
  MAX_ZOOM,
  MIN_ZOOM,
  rescaleViewForResize,
  zoomBy,
  zoomTo,
  type Size,
  type ViewState,
} from "../viewportMath";
import {
  AlertTriangleIcon,
  EyeIcon,
  MaximizeIcon,
  MinimizeIcon,
  ResetIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "./BrandIcons";

export interface PracticePinStatus {
  kind: "correct" | "wrong" | "target" | "highlight";
  label?: string;
}

export interface MissingMarkerNotice {
  structureName: string;
  alternateDiagramId: string | null;
  alternateDiagramTitle: string | null;
}

interface DiagramStageProps {
  diagram: AnatomyDiagram;
  selectedStructureId: string | null;
  onSelectMarker: (marker: DiagramMarker) => void;
  hideLabels: boolean;
  onToggleHideLabels?: () => void;
  practiceMode?: boolean;
  practicePinStatuses?: Record<string, PracticePinStatus>;
  practiceInteractiveDisabled?: boolean;
  focusRequestNonce?: number;
  offlineUnavailable?: boolean;
  compactMobile?: boolean;
  missingMarkerNotice?: MissingMarkerNotice | null;
  onShowOnDiagram?: (diagramId: string) => void;
  isFocusedView?: boolean;
  onToggleFocusView?: () => void;
}

const EMPTY_PIN_STATUSES: Record<string, PracticePinStatus> = Object.freeze(
  {}
) as Record<string, PracticePinStatus>;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export const DiagramStage = React.memo(function DiagramStage({
  diagram,
  selectedStructureId,
  onSelectMarker,
  hideLabels,
  onToggleHideLabels,
  practiceMode = false,
  practicePinStatuses = EMPTY_PIN_STATUSES,
  practiceInteractiveDisabled = false,
  focusRequestNonce = 0,
  offlineUnavailable = false,
  compactMobile = false,
  missingMarkerNotice = null,
  onShowOnDiagram,
  isFocusedView = false,
  onToggleFocusView,
}: DiagramStageProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<Size>({
    width: 640,
    height: 440,
  });
  const [view, setView] = useState<ViewState>(INITIAL_VIEW);
  const zoom = view.zoom;
  const pan = { x: view.x, y: view.y };

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [imageFailed, setImageFailed] = useState<boolean>(false);
  const [nearbyMarkers, setNearbyMarkers] = useState<DiagramMarker[]>([]);
  const [hoveredMarkerKey, setHoveredMarkerKey] = useState<string | null>(null);

  // Pointer tracking for smooth drag-to-pan and two-finger pinch zoom
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragOriginRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const pinchOriginRef = useRef<{
    dist: number;
    startZoom: number;
  } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const preferredMarkerKeyRef = useRef<string | null>(null);
  const prevDiagramIdRef = useRef<string | null>(null);

  // Compute exact fitted image box dimensions inside viewport, reserving clean left/right
  // callout rails in Explore mode so landscape muscle & skull plates match the skeleton layout
  const reserveLabelRails = !practiceMode && diagram.markers.length > 0;
  const fittedBox = useMemo(() => {
    const { padX, padY } = computeStagePadding(viewportSize, reserveLabelRails);
    return computeFittedBox(
      viewportSize,
      diagram.widthPx,
      diagram.heightPx,
      padX,
      padY
    );
  }, [viewportSize, diagram.widthPx, diagram.heightPx, reserveLabelRails]);

  const viewRef = useRef<ViewState>(view);
  const geomRef = useRef<{ fitted: Size; viewport: Size }>({
    fitted: fittedBox,
    viewport: viewportSize,
  });
  useIsomorphicLayoutEffect(() => {
    viewRef.current = view;
    geomRef.current = { fitted: fittedBox, viewport: viewportSize };
  });

  // 1. Measure viewport via ResizeObserver to compute exact aspect-ratio-locked image box
  useIsomorphicLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize((prev) =>
          prev.width === rect.width && prev.height === rect.height
            ? prev
            : { width: rect.width, height: rect.height }
        );
      }
    };
    updateSize();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // 2. Rescale pan proportionally when viewport/fitted box resizes
  const prevFittedRef = useRef<Size>(fittedBox);
  useIsomorphicLayoutEffect(() => {
    const prev = prevFittedRef.current;
    prevFittedRef.current = fittedBox;
    setView((v) => rescaleViewForResize(v, prev, fittedBox, viewportSize));
  }, [fittedBox, viewportSize]);

  // 3. Synchronize diagram switches & auto-focus before paint
  useIsomorphicLayoutEffect(() => {
    const isMount = prevDiagramIdRef.current === null;
    const diagramChanged =
      !isMount && prevDiagramIdRef.current !== diagram.diagramId;
    prevDiagramIdRef.current = diagram.diagramId;

    if (diagramChanged) {
      setImageFailed(false);
      setNearbyMarkers([]);
      preferredMarkerKeyRef.current = null;
    }
    setHoveredMarkerKey(null);
    setNearbyMarkers((prev) =>
      prev.length &&
      selectedStructureId &&
      prev.some((m) => m.structureId === selectedStructureId)
        ? prev
        : prev.length
          ? []
          : prev
    );

    const target =
      !practiceMode && selectedStructureId
        ? findFocusMarker(
            diagram,
            selectedStructureId,
            preferredMarkerKeyRef.current
          )
        : null;

    if (target) {
      const targetMinZoom = viewportSize.width < 520 ? 2.6 : FOCUS_MIN_ZOOM;
      setView((v) =>
        focusView(
          target.x,
          target.y,
          diagramChanged ? 1 : v.zoom,
          targetMinZoom,
          fittedBox,
          viewportSize
        )
      );
    } else if (diagramChanged) {
      setView(INITIAL_VIEW);
    }
    // Intentionally omit fittedBox/viewportSize/diagram.markers to avoid fighting manual pan/zoom
  }, [diagram.diagramId, selectedStructureId, focusRequestNonce, practiceMode]);

  // Native non-passive wheel listener so zooming does not scroll the parent container
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      const currentZoom = viewRef.current.zoom;
      if (
        (e.deltaY > 0 && currentZoom <= MIN_ZOOM) ||
        (e.deltaY < 0 && currentZoom >= MAX_ZOOM)
      ) {
        return;
      }
      e.preventDefault();
      setView((v) =>
        zoomBy(v, factor, geomRef.current.fitted, geomRef.current.viewport)
      );
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const handleZoomIn = () => {
    setView((v) => zoomBy(v, 1.35, fittedBox, viewportSize));
  };

  const handleZoomOut = () => {
    setView((v) => zoomBy(v, 1 / 1.35, fittedBox, viewportSize));
  };

  const handleResetView = () => {
    setView(INITIAL_VIEW);
    setNearbyMarkers([]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (e.pointerType === "mouse") {
      pointersRef.current.clear();
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchOriginRef.current = {
        dist: Math.max(dist, 1),
        startZoom: viewRef.current.zoom,
      };
      dragOriginRef.current = null;
      return;
    }

    dragOriginRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: viewRef.current.x,
      startPanY: viewRef.current.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchOriginRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const { dist: originDist, startZoom } = pinchOriginRef.current;
      const ratio = dist / originDist;
      setView((v) =>
        zoomTo(v, startZoom * ratio, fittedBox, viewportSize)
      );
      suppressNextClickRef.current = true;
      return;
    }

    const drag = dragOriginRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
      setIsDragging(true);
      suppressNextClickRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is not supported
      }
    }
    if (drag.moved && viewRef.current.zoom > 1.01) {
      setView((v) => ({
        ...v,
        ...clampPan(
          drag.startPanX + dx,
          drag.startPanY + dy,
          v.zoom,
          fittedBox,
          viewportSize
        ),
      }));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchOriginRef.current = null;
    }
    if (dragOriginRef.current?.pointerId === e.pointerId) {
      dragOriginRef.current = null;
      setIsDragging(false);
    }
    if (suppressNextClickRef.current) {
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);
    }
  };

  const handlePinClick = (marker: DiagramMarker, e: React.MouseEvent) => {
    e.stopPropagation();
    if (suppressNextClickRef.current || practiceInteractiveDisabled) return;

    // Detect close neighbor markers in Explore mode so dense clusters are easy to disambiguate
    if (!practiceMode) {
      const currentZoom = viewRef.current.zoom;
      const closeNeighbors = diagram.markers.filter((other) => {
        if (other.markerKey === marker.markerKey) return false;
        const dxPx = (other.x - marker.x) * fittedBox.width * currentZoom;
        const dyPx = (other.y - marker.y) * fittedBox.height * currentZoom;
        return Math.hypot(dxPx, dyPx) < 28;
      });
      setNearbyMarkers(
        closeNeighbors.length > 0 ? [marker, ...closeNeighbors] : []
      );
      preferredMarkerKeyRef.current = marker.markerKey;
      const targetMinZoom = viewportSize.width < 520 ? 2.6 : FOCUS_MIN_ZOOM;
      setView((v) =>
        focusView(
          marker.x,
          marker.y,
          v.zoom,
          targetMinZoom,
          fittedBox,
          viewportSize
        )
      );
    }

    onSelectMarker(marker);
  };

  // Swap to exact-dimension quiz-clean retouched image whenever Hide Labels or Practice Mode is active
  const activeImageUrl =
    (hideLabels || practiceMode) && diagram.quizCleanImageUrl
      ? diagram.quizCleanImageUrl
      : diagram.imageUrl;

  // Render image at actual zoomed CSS pixel dimensions (NO CSS scale() -> razor sharp at any zoom!)
  const zoomedWidth = Math.round(fittedBox.width * zoom * 100) / 100;
  const zoomedHeight = Math.round(fittedBox.height * zoom * 100) / 100;
  const plateLeft = viewportSize.width / 2 + pan.x - zoomedWidth / 2;
  const plateTop = viewportSize.height / 2 + pan.y - zoomedHeight / 2;
  const plateRight = plateLeft + zoomedWidth;
  const plateBottom = plateTop + zoomedHeight;

  // Compute exact 1:1 screen-space pixel positions for every marker
  const projectedMarkers = useMemo(() => {
    return diagram.markers.map((marker, index) => {
      const screenX = Math.round((plateLeft + marker.x * zoomedWidth) * 10) / 10;
      const screenY = Math.round((plateTop + marker.y * zoomedHeight) * 10) / 10;
      const inViewport =
        screenX >= -18 &&
        screenX <= viewportSize.width + 18 &&
        screenY >= -18 &&
        screenY <= viewportSize.height + 18;
      return { marker, index, screenX, screenY, inViewport };
    });
  }, [
    diagram.markers,
    plateLeft,
    plateTop,
    zoomedWidth,
    zoomedHeight,
    viewportSize.width,
    viewportSize.height,
  ]);

  // Solve collision-free 1:1 screen-space callout placements for ALL visible labeled markers
  const solvedLabelsMap = useMemo(() => {
    const labelInputs: DiagramLabelInput[] = [];
    for (const item of projectedMarkers) {
      if (!item.inViewport) continue;
      const isSelected =
        !practiceMode && item.marker.structureId === selectedStructureId;
      const pStatus = practicePinStatuses[item.marker.structureId];
      const showExploreLabel = !hideLabels && !practiceMode;
      const showPracticeRevealLabel = practiceMode && Boolean(pStatus?.label);

      if (showExploreLabel || showPracticeRevealLabel) {
        labelInputs.push({
          id: item.marker.markerKey,
          x: item.screenX,
          y: item.screenY,
          label: showPracticeRevealLabel ? pStatus!.label! : item.marker.label,
          isSelected: isSelected || Boolean(pStatus),
        });
      }
    }

    if (labelInputs.length === 0) return new Map<string, SolvedDiagramLabel>();

    const solved = solveDiagramLabels(labelInputs, {
      width: viewportSize.width,
      height: viewportSize.height,
      plateLeft,
      plateRight,
      plateTop,
      plateBottom,
    });
    return new Map(solved.map((s) => [s.id, s]));
  }, [
    projectedMarkers,
    practiceMode,
    selectedStructureId,
    practicePinStatuses,
    hideLabels,
    viewportSize.width,
    viewportSize.height,
    plateLeft,
    plateRight,
    plateTop,
    plateBottom,
  ]);

  return (
    <section
      className="ar-stage-card"
      aria-label={`${diagram.shortTitle} interactive diagram`}
    >
      <div className="ar-stage-header">
        <div className="ar-stage-heading-group">
          <h2 className="ar-stage-title">{diagram.shortTitle}</h2>
          <p className="ar-stage-subtitle">
            {diagram.viewingAngle} · {diagram.markers.length} interactive{" "}
            {diagram.markers.length === 1 ? "marker" : "markers"} ·{" "}
            <span className="ar-tabular ar-zoom-readout">
              {Math.round(zoom * 100)}%
            </span>{" "}
            zoom
          </p>
        </div>

        <div
          className="ar-stage-controls"
          role="toolbar"
          aria-label="Diagram controls"
        >
          <div className="ar-zoom-group" role="group" aria-label="Zoom controls">
            <button
              type="button"
              className="ar-btn ar-btn-ghost ar-btn-sm ar-zoom-btn"
              onClick={handleZoomOut}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOutIcon size={15} />
              <span>−</span>
            </button>
            <button
              type="button"
              className="ar-btn ar-btn-ghost ar-btn-sm ar-zoom-btn"
              onClick={handleZoomIn}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              title="Zoom in"
            >
              <ZoomInIcon size={15} />
              <span>+</span>
            </button>
          </div>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={handleResetView}
            aria-label="Fit and reset view"
            title="Fit to screen and reset view"
          >
            <ResetIcon size={14} />
            <span>Fit / Reset</span>
          </button>
          {!practiceMode && onToggleHideLabels && (
            <button
              type="button"
              className={`ar-btn ar-btn-sm ${hideLabels ? "ar-btn-primary" : "ar-btn-tint"}`}
              onClick={onToggleHideLabels}
              aria-pressed={hideLabels}
            >
              <EyeIcon off={hideLabels} size={15} />
              <span>{hideLabels ? "Show labels" : "Hide labels"}</span>
            </button>
          )}
          {!practiceMode && onToggleFocusView && (
            <button
              type="button"
              className={`ar-btn ar-btn-sm ar-focus-view-btn ${isFocusedView ? "ar-btn-primary" : "ar-btn-ghost"}`}
              onClick={onToggleFocusView}
              aria-pressed={isFocusedView}
              aria-label={isFocusedView ? "Exit focused view" : "Focused viewing mode"}
              title={isFocusedView ? "Restore side panels" : "Expand canvas"}
              data-testid="stage-focus-btn"
            >
              {isFocusedView ? <MinimizeIcon size={14} /> : <MaximizeIcon size={14} />}
              <span>{isFocusedView ? "Restore" : "Focus"}</span>
            </button>
          )}
        </div>
      </div>

      <div
        ref={viewportRef}
        className={`ar-stage-viewport ${isDragging ? "is-dragging" : ""} ${compactMobile ? "is-compact-mobile" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onLostPointerCapture={handlePointerUpOrCancel}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") {
            setHoveredMarkerKey(null);
          }
        }}
        data-testid="diagram-viewport"
        data-zoom={zoom.toFixed(2)}
        data-diagram-id={diagram.diagramId}
      >
        {imageFailed || offlineUnavailable ? (
          <div className="ar-stage-error" role="alert">
            <AlertTriangleIcon size={28} />
            <strong>Diagram image unavailable</strong>
            <p style={{ margin: 0, fontSize: "13px" }}>
              {offlineUnavailable
                ? "This plate is not saved in a downloaded offline study pack. Reconnect or open one of your downloaded packs."
                : "Could not load the diagram illustration. You can still browse structure cards in the list."}
            </p>
            <button
              type="button"
              className="ar-btn ar-btn-secondary ar-btn-sm"
              onClick={() => setImageFailed(false)}
            >
              Retry image
            </button>
          </div>
        ) : (
          <>
            {/* Layer 1: Full-resolution anatomical engraving sized directly at zoomed CSS pixels (ZERO scale() blur!) */}
            <div
              className="ar-stage-transform"
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
              }}
            >
              <div
                className="ar-stage-coordinate-box"
                style={{
                  width: `${zoomedWidth}px`,
                  height: `${zoomedHeight}px`,
                }}
                data-testid="diagram-coordinate-box"
                data-native-width={diagram.widthPx}
                data-native-height={diagram.heightPx}
              >
                <img
                  key={activeImageUrl}
                  src={activeImageUrl}
                  alt={`${diagram.title} — ${diagram.viewingAngle}`}
                  className="ar-stage-image"
                  width={diagram.widthPx}
                  height={diagram.heightPx}
                  draggable={false}
                  onError={() => setImageFailed(true)}
                />
              </div>
            </div>

            {/* Layer 2: Crisp 1:1 Screen-Space Overlay (Leader Lines + Pins + Collision-Free Callout Pills) */}
            <div className="ar-stage-overlay">
              {/* Crisp 1:1 SVG Leader Lines */}
              {solvedLabelsMap.size > 0 && (
                <svg
                  className="ar-leaders-svg"
                  viewBox={`0 0 ${viewportSize.width} ${viewportSize.height}`}
                  width={viewportSize.width}
                  height={viewportSize.height}
                  aria-hidden="true"
                >
                  {projectedMarkers.map(({ marker }) => {
                    const solved = solvedLabelsMap.get(marker.markerKey);
                    if (!solved || !solved.needsLeader) return null;
                    const isSelected =
                      !practiceMode &&
                      marker.structureId === selectedStructureId;
                    const isHovered = hoveredMarkerKey === marker.markerKey;
                    const pStatus = practicePinStatuses[marker.structureId];
                    const pointsAttr = solved.leaderPoints
                      .map((pt) => `${pt.x},${pt.y}`)
                      .join(" ");
                    const dimmed =
                      hoveredMarkerKey !== null && !isHovered && !isSelected;

                    return (
                      <polyline
                        key={`ldr-${marker.markerKey}`}
                        points={pointsAttr}
                        fill="none"
                        className={[
                          "ar-leader-line",
                          `is-layer-${diagram.layer}`,
                          isSelected ? "is-selected" : "",
                          isHovered ? "is-hovered" : "",
                          dimmed ? "is-dimmed" : "",
                          pStatus ? `is-practice-${pStatus.kind}` : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      />
                    );
                  })}
                </svg>
              )}

              {/* Crisp 1:1 Screen-Space Marker Pins */}
              {projectedMarkers.map(
                ({ marker, index, screenX, screenY, inViewport }) => {
                  if (!inViewport) return null;
                  const isSelected =
                    !practiceMode && marker.structureId === selectedStructureId;
                  const isHovered = hoveredMarkerKey === marker.markerKey;
                  const pStatus = practicePinStatuses[marker.structureId];

                  // In practice mode, NEVER leak the structure name in aria-label before answer reveal!
                  const accessibleLabel = practiceMode
                    ? pStatus?.label
                      ? `${pStatus.label} (${pStatus.kind})`
                      : `Diagram marker ${index + 1} of ${diagram.markers.length}`
                    : `${marker.label}${marker.side ? ` (${marker.side})` : ""}`;

                  return (
                    <button
                      key={marker.markerKey}
                      type="button"
                      className={[
                        "ar-pin-btn",
                        `is-layer-${diagram.layer}`,
                        isSelected ? "is-selected" : "",
                        isHovered ? "is-hovered" : "",
                        pStatus ? `is-practice-${pStatus.kind}` : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={{
                        left: `${screenX}px`,
                        top: `${screenY}px`,
                      }}
                      onClick={(e) => handlePinClick(marker, e)}
                      onPointerEnter={(e) => {
                        if (e.pointerType === "mouse" && !isDragging) {
                          setHoveredMarkerKey(marker.markerKey);
                        }
                      }}
                      onPointerLeave={(e) => {
                        if (e.pointerType === "mouse") {
                          setHoveredMarkerKey((cur) =>
                            cur === marker.markerKey ? null : cur
                          );
                        }
                      }}
                      aria-label={accessibleLabel}
                      aria-pressed={isSelected}
                      data-testid="diagram-pin"
                      data-structure-id={
                        practiceMode && (!pStatus || pStatus.kind === "highlight")
                          ? undefined
                          : marker.structureId
                      }
                      data-norm-x={marker.x}
                      data-norm-y={marker.y}
                    >
                      <span className="ar-pin-dot" aria-hidden="true">
                        {pStatus?.kind === "correct"
                          ? "✓"
                          : pStatus?.kind === "wrong"
                            ? "✕"
                            : pStatus?.kind === "target"
                              ? "★"
                              : pStatus?.kind === "highlight"
                                ? "?"
                                : ""}
                      </span>
                    </button>
                  );
                }
              )}

              {/* Crisp 1:1 Collision-Free Callout Label Pills */}
              {projectedMarkers.map(({ marker, inViewport }) => {
                if (!inViewport) return null;
                const solved = solvedLabelsMap.get(marker.markerKey);
                if (!solved) return null;

                const isSelected =
                  !practiceMode && marker.structureId === selectedStructureId;
                const isHovered = hoveredMarkerKey === marker.markerKey;
                const pStatus = practicePinStatuses[marker.structureId];
                const labelText =
                  practiceMode && pStatus?.label ? pStatus.label : marker.label;

                const maxSafeWidth = Math.max(
                  solved.maxWidth,
                  Math.floor(viewportSize.width - solved.pillX - 6)
                );

                return (
                  <button
                    key={`lbl-${marker.markerKey}`}
                    type="button"
                    className={[
                      "ar-callout-pill",
                      `is-layer-${diagram.layer}`,
                      `is-density-${solved.compactLevel}`,
                      isSelected ? "is-selected" : "",
                      isHovered ? "is-hovered" : "",
                      pStatus ? `is-practice-${pStatus.kind}` : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={{
                      left: `${solved.pillX}px`,
                      top: `${solved.pillY}px`,
                      height: `${solved.pillHeight}px`,
                      maxWidth: `${isSelected || isHovered ? maxSafeWidth : solved.maxWidth}px`,
                    }}
                    title={labelText}
                    onClick={(e) => handlePinClick(marker, e)}
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse" && !isDragging) {
                        setHoveredMarkerKey(marker.markerKey);
                      }
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType === "mouse") {
                        setHoveredMarkerKey((cur) =>
                          cur === marker.markerKey ? null : cur
                        );
                      }
                    }}
                    aria-hidden={practiceMode ? true : undefined}
                    tabIndex={-1}
                    data-testid="diagram-pin-label"
                  >
                    <span className="ar-callout-dot" aria-hidden="true" />
                    <span className="ar-callout-text">{labelText}</span>
                  </button>
                );
              })}
            </div>

            {(hideLabels || practiceMode) &&
              !diagram.quizCleanImageUrl &&
              !diagram.naturallyTextFree && (
                <span className="ar-badge ar-badge-slate ar-stage-viewport-badge">
                  Interactive labels hidden · Historical plate keys remain on scan
                </span>
              )}
          </>
        )}

        {!practiceMode && missingMarkerNotice && (
          <div
            className="ar-stage-notice"
            role="status"
            data-testid="missing-marker-notice"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span>
              <strong>{missingMarkerNotice.structureName}</strong> has no marker
              on this plate.
            </span>
            {missingMarkerNotice.alternateDiagramId ? (
              <button
                type="button"
                className="ar-btn ar-btn-tint ar-btn-sm"
                onClick={() =>
                  onShowOnDiagram?.(missingMarkerNotice.alternateDiagramId!)
                }
              >
                Show on {missingMarkerNotice.alternateDiagramTitle}
              </button>
            ) : (
              <span> Not mapped on any 2D plate yet.</span>
            )}
          </div>
        )}

        {!practiceMode && nearbyMarkers.length > 1 && (
          <div
            className="ar-dense-popover"
            role="region"
            aria-label="Nearby anatomy markers"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <p className="ar-dense-popover-title">
              Nearby markers — pick exact structure:
            </p>
            <div className="ar-dense-popover-list">
              {nearbyMarkers.map((m) => (
                <button
                  key={m.markerKey}
                  type="button"
                  className={`ar-btn ar-btn-sm ${
                    m.structureId === selectedStructureId
                      ? "ar-btn-primary"
                      : "ar-btn-secondary"
                  }`}
                  onClick={() => {
                    preferredMarkerKeyRef.current = m.markerKey;
                    setView((v) =>
                      focusView(
                        m.x,
                        m.y,
                        Math.max(v.zoom, 2.5),
                        2.5,
                        fittedBox,
                        viewportSize
                      )
                    );
                    onSelectMarker(m);
                  }}
                >
                  {m.label}
                </button>
              ))}
              <button
                type="button"
                className="ar-btn ar-btn-ghost ar-btn-sm"
                onClick={() => setNearbyMarkers([])}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="ar-stage-footer">
        <div className="ar-credit-text">
          <strong>{diagram.attribution.status}</strong> ·{" "}
          {diagram.attribution.creditText}
          {diagram.attribution.licenseUrl && (
            <>
              {" "}
              <a
                href={diagram.attribution.licenseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ar-credit-link"
              >
                License
              </a>
            </>
          )}
          {diagram.attribution.doi && (
            <>
              {" "}
              <a
                href={diagram.attribution.doi}
                target="_blank"
                rel="noopener noreferrer"
                className="ar-credit-link"
              >
                DOI
              </a>
            </>
          )}
        </div>
      </div>
    </section>
  );
});
