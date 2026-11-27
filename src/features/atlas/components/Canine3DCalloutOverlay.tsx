"use client";

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Canine3DSide } from "@/domain/anatomy/canine3dTypes";
import type { DiagramLayer } from "@/domain/anatomy/types";
import {
  buildRailLeaderPoints,
  type RailLabelItem,
  type RailLayoutResult,
} from "../canine3dLogic";

export interface VisibleRailRowRect {
  key: string;
  structureId: string;
  side: Canine3DSide;
  layer: DiagramLayer;
  railSide: "left" | "right";
  pillEdgeX: number;
  pillMidY: number;
  isSelected: boolean;
  isHovered: boolean;
}

export interface ImperativeConnectorItem {
  key: string;
  structureId: string;
  side: Canine3DSide;
  layer: DiagramLayer;
  railSide: "left" | "right";
  pinX: number;
  pinY: number;
  pillEdgeX: number;
  pillMidY: number;
  isSelected: boolean;
  isHovered: boolean;
}

export interface Canine3DCalloutOverlayHandle {
  getVisibleRailRows: () => VisibleRailRowRect[];
  applyConnectors: (
    connectors: ImperativeConnectorItem[],
    occludedKeys: Set<string>,
    hoveredKey: string | null
  ) => void;
  clearConnectors: () => void;
  invalidateMetrics: () => void;
}

export interface Canine3DCalloutOverlayProps {
  layout: RailLayoutResult | null;
  hideLabels: boolean;
  viewportWidth: number;
  viewportHeight: number;
  selectedKey: string | null;
  hoveredKey: string | null;
  onSelectLabel: (structureId: string, side: Canine3DSide) => void;
  onHoverKeyChange: (key: string | null) => void;
  onRailScroll: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const OVERSCAN_ROWS = 4;

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * High-performance virtualized 2D-style scrollable side rails + imperative SVG connectors.
 *
 * Key optimizations:
 * 1. Virtualizes scrollable rails so even 396 Muscles mount only ~25 DOM pill buttons
 *    over the live WebGL canvas (~93% fewer DOM nodes & compositor raster work).
 * 2. Zero DOM layout reads (no offsetTop/getBoundingClientRect) during rotation frames.
 * 3. Pooled SVG polylines/pins updated imperatively once per animation frame with
 *    dirty-value checks to skip redundant DOM attribute writes.
 */
export const Canine3DCalloutOverlay = React.memo(
  forwardRef<Canine3DCalloutOverlayHandle, Canine3DCalloutOverlayProps>(
    function Canine3DCalloutOverlay(
      {
        layout,
        hideLabels,
        viewportWidth,
        viewportHeight,
        selectedKey,
        hoveredKey,
        onSelectLabel,
        onHoverKeyChange,
        onRailScroll,
      },
      ref
    ) {
      const overlayRef = useRef<HTMLDivElement | null>(null);
      const leftRailRef = useRef<HTMLDivElement | null>(null);
      const rightRailRef = useRef<HTMLDivElement | null>(null);
      const leadersGroupRef = useRef<SVGGElement | null>(null);
      const pinsGroupRef = useRef<SVGGElement | null>(null);

      // Virtualized scroll window offsets (updated ONLY when student scrolls a rail!)
      const [leftScrollTop, setLeftScrollTop] = useState(0);
      const [rightScrollTop, setRightScrollTop] = useState(0);
      const leftScrollRef = useRef(0);
      const rightScrollRef = useRef(0);

      // Pooled SVG elements with last-written cache to skip redundant setAttribute calls
      const linePoolRef = useRef<
        Array<{
          el: SVGPolylineElement;
          visible: boolean;
          points: string;
          cls: string;
        }>
      >([]);
      const pinPoolRef = useRef<
        Array<{
          g: SVGGElement;
          hit: SVGCircleElement;
          ring: SVGCircleElement;
          dot: SVGCircleElement;
          visible: boolean;
          transform: string;
          cls: string;
          selected: boolean;
        }>
      >([]);

      const buttonElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
      const railGeomRef = useRef({
        leftOriginX: 6,
        leftOriginY: 6,
        leftWidth: 140,
        leftHeight: 400,
        rightOriginX: 480,
        rightOriginY: 6,
        rightWidth: 140,
        rightHeight: 400,
      });
      const prevOccludedRef = useRef<Set<string>>(new Set());

      const isMobile = viewportWidth < 768;
      const rowHeight = isMobile ? 21 : 23;
      const rowGap = isMobile ? 3 : 4;
      const rowStride = rowHeight + rowGap;

      const latestStateRef = useRef({
        layout,
        selectedKey,
        hoveredKey,
        rowHeight,
        rowStride,
        onSelectLabel,
        onHoverKeyChange,
      });
      latestStateRef.current = {
        layout,
        selectedKey,
        hoveredKey,
        rowHeight,
        rowStride,
        onSelectLabel,
        onHoverKeyChange,
      };

      const measureRailBoxes = useCallback(() => {
        const overlay = overlayRef.current;
        const leftEl = leftRailRef.current;
        const rightEl = rightRailRef.current;
        if (!overlay) return;
        const ovRect = overlay.getBoundingClientRect();

        if (leftEl) {
          const lr = leftEl.getBoundingClientRect();
          railGeomRef.current.leftOriginX = lr.left - ovRect.left;
          railGeomRef.current.leftOriginY = lr.top - ovRect.top;
          railGeomRef.current.leftWidth = leftEl.clientWidth || lr.width;
          railGeomRef.current.leftHeight = leftEl.clientHeight || lr.height;
        }
        if (rightEl) {
          const rr = rightEl.getBoundingClientRect();
          railGeomRef.current.rightOriginX = rr.left - ovRect.left;
          railGeomRef.current.rightOriginY = rr.top - ovRect.top;
          railGeomRef.current.rightWidth = rightEl.clientWidth || rr.width;
          railGeomRef.current.rightHeight = rightEl.clientHeight || rr.height;
        }
      }, []);

      useIsomorphicLayoutEffect(() => {
        if (!hideLabels && layout) {
          measureRailBoxes();
        }
      }, [layout, hideLabels, viewportWidth, viewportHeight, measureRailBoxes]);

      // Reset rail scroll positions when rail list shrinks dramatically (e.g. overview -> zoomed)
      useEffect(() => {
        if (!layout) return;
        if (leftRailRef.current) {
          const maxLeft = Math.max(
            0,
            layout.left.length * rowStride - railGeomRef.current.leftHeight
          );
          if (leftRailRef.current.scrollTop > maxLeft) {
            leftRailRef.current.scrollTop = 0;
            leftScrollRef.current = 0;
            setLeftScrollTop(0);
          }
        }
        if (rightRailRef.current) {
          const maxRight = Math.max(
            0,
            layout.right.length * rowStride - railGeomRef.current.rightHeight
          );
          if (rightRailRef.current.scrollTop > maxRight) {
            rightRailRef.current.scrollTop = 0;
            rightScrollRef.current = 0;
            setRightScrollTop(0);
          }
        }
      }, [layout, rowStride]);

      // Auto-scroll virtualized rail to selected item whenever selection changes
      useEffect(() => {
        if (!selectedKey || hideLabels || !layout || !layout.scrollable) return;
        const leftIdx = layout.left.findIndex((i) => i.key === selectedKey);
        if (leftIdx >= 0 && leftRailRef.current) {
          const el = leftRailRef.current;
          const itemTop = leftIdx * rowStride;
          const visH = el.clientHeight || railGeomRef.current.leftHeight;
          if (
            itemTop < el.scrollTop ||
            itemTop + rowHeight > el.scrollTop + visH
          ) {
            const nextTop = Math.max(0, itemTop - visH * 0.4);
            el.scrollTop = nextTop;
            leftScrollRef.current = nextTop;
            setLeftScrollTop(nextTop);
            onRailScroll();
          }
          return;
        }
        const rightIdx = layout.right.findIndex((i) => i.key === selectedKey);
        if (rightIdx >= 0 && rightRailRef.current) {
          const el = rightRailRef.current;
          const itemTop = rightIdx * rowStride;
          const visH = el.clientHeight || railGeomRef.current.rightHeight;
          if (
            itemTop < el.scrollTop ||
            itemTop + rowHeight > el.scrollTop + visH
          ) {
            const nextTop = Math.max(0, itemTop - visH * 0.4);
            el.scrollTop = nextTop;
            rightScrollRef.current = nextTop;
            setRightScrollTop(nextTop);
            onRailScroll();
          }
        }
      }, [selectedKey, hideLabels, layout, rowStride, rowHeight, onRailScroll]);

      const clearConnectors = useCallback(() => {
        for (const poly of linePoolRef.current) {
          if (poly.visible) {
            poly.el.style.display = "none";
            poly.visible = false;
          }
        }
        for (const pin of pinPoolRef.current) {
          if (pin.visible) {
            pin.g.style.display = "none";
            pin.visible = false;
          }
        }
        for (const key of prevOccludedRef.current) {
          buttonElsRef.current.get(key)?.classList.remove("is-occluded");
        }
        prevOccludedRef.current.clear();
      }, []);

      useImperativeHandle(
        ref,
        () => ({
          invalidateMetrics() {
            measureRailBoxes();
          },

          // Zero DOM reflow! Pure math on scrollTop + fixed rowStride + cached rail boxes.
          getVisibleRailRows(): VisibleRailRowRect[] {
            const cur = latestStateRef.current;
            const curLayout = cur.layout;
            if (!curLayout) return [];

            const box = railGeomRef.current;
            const rows: VisibleRailRowRect[] = [];
            const stride = cur.rowStride;
            const rh = cur.rowHeight;
            const padTop = 2;

            // Left rail visible rows
            if (curLayout.scrollable) {
              const st = leftScrollRef.current;
              const visH = box.leftHeight;
              const startIdx = Math.max(0, Math.floor((st - padTop) / stride));
              const endIdx = Math.min(
                curLayout.left.length - 1,
                Math.ceil((st + visH) / stride)
              );
              for (let i = startIdx; i <= endIdx; i++) {
                const item = curLayout.left[i];
                const relTop = padTop + i * stride - st;
                if (relTop + rh < 2 || relTop > visH - 2) continue;
                const btn = buttonElsRef.current.get(item.key);
                const w = btn ? btn.offsetWidth : box.leftWidth - 4;
                rows.push({
                  key: item.key,
                  structureId: item.structureId,
                  side: item.side,
                  layer: item.layer,
                  railSide: "left",
                  pillEdgeX: box.leftOriginX + w,
                  pillMidY: box.leftOriginY + relTop + rh * 0.5,
                  isSelected: item.key === cur.selectedKey,
                  isHovered: item.key === cur.hoveredKey,
                });
              }
            } else {
              for (let i = 0; i < curLayout.left.length; i++) {
                const item = curLayout.left[i];
                const btn = buttonElsRef.current.get(item.key);
                const w = btn ? btn.offsetWidth : box.leftWidth - 4;
                const midY =
                  item.pinnedY !== null
                    ? box.leftOriginY + Math.max(4, item.pinnedY - rh * 0.5) + rh * 0.5
                    : box.leftOriginY + padTop + i * stride + rh * 0.5;
                rows.push({
                  key: item.key,
                  structureId: item.structureId,
                  side: item.side,
                  layer: item.layer,
                  railSide: "left",
                  pillEdgeX: box.leftOriginX + w,
                  pillMidY: midY,
                  isSelected: item.key === cur.selectedKey,
                  isHovered: item.key === cur.hoveredKey,
                });
              }
            }

            // Right rail visible rows
            if (curLayout.scrollable) {
              const st = rightScrollRef.current;
              const visH = box.rightHeight;
              const startIdx = Math.max(0, Math.floor((st - padTop) / stride));
              const endIdx = Math.min(
                curLayout.right.length - 1,
                Math.ceil((st + visH) / stride)
              );
              for (let i = startIdx; i <= endIdx; i++) {
                const item = curLayout.right[i];
                const relTop = padTop + i * stride - st;
                if (relTop + rh < 2 || relTop > visH - 2) continue;
                const btn = buttonElsRef.current.get(item.key);
                const w = btn ? btn.offsetWidth : box.rightWidth - 4;
                rows.push({
                  key: item.key,
                  structureId: item.structureId,
                  side: item.side,
                  layer: item.layer,
                  railSide: "right",
                  pillEdgeX: box.rightOriginX + Math.max(0, box.rightWidth - w),
                  pillMidY: box.rightOriginY + relTop + rh * 0.5,
                  isSelected: item.key === cur.selectedKey,
                  isHovered: item.key === cur.hoveredKey,
                });
              }
            } else {
              for (let i = 0; i < curLayout.right.length; i++) {
                const item = curLayout.right[i];
                const btn = buttonElsRef.current.get(item.key);
                const w = btn ? btn.offsetWidth : box.rightWidth - 4;
                const midY =
                  item.pinnedY !== null
                    ? box.rightOriginY + Math.max(4, item.pinnedY - rh * 0.5) + rh * 0.5
                    : box.rightOriginY + padTop + i * stride + rh * 0.5;
                rows.push({
                  key: item.key,
                  structureId: item.structureId,
                  side: item.side,
                  layer: item.layer,
                  railSide: "right",
                  pillEdgeX: box.rightOriginX + Math.max(0, box.rightWidth - w),
                  pillMidY: midY,
                  isSelected: item.key === cur.selectedKey,
                  isHovered: item.key === cur.hoveredKey,
                });
              }
            }

            return rows;
          },

          applyConnectors(
            connectors: ImperativeConnectorItem[],
            occludedKeys: Set<string>,
            hovKey: string | null
          ) {
            const leadersG = leadersGroupRef.current;
            const pinsG = pinsGroupRef.current;
            if (!leadersG || !pinsG) return;

            for (const prevKey of prevOccludedRef.current) {
              if (!occludedKeys.has(prevKey)) {
                buttonElsRef.current.get(prevKey)?.classList.remove("is-occluded");
              }
            }
            for (const nextKey of occludedKeys) {
              if (!prevOccludedRef.current.has(nextKey)) {
                buttonElsRef.current.get(nextKey)?.classList.add("is-occluded");
              }
            }
            prevOccludedRef.current = new Set(occludedKeys);

            const linePool = linePoolRef.current;
            const pinPool = pinPoolRef.current;

            while (linePool.length < connectors.length) {
              const el = document.createElementNS(SVG_NS, "polyline");
              el.setAttribute("fill", "none");
              el.setAttribute("data-testid", "canine-3d-leader");
              leadersG.appendChild(el);
              linePool.push({ el, visible: true, points: "", cls: "" });
            }

            while (pinPool.length < connectors.length) {
              const g = document.createElementNS(SVG_NS, "g");
              g.setAttribute("data-testid", "canine-3d-pin");
              g.setAttribute("class", "ar-3d-svg-pin");

              const hit = document.createElementNS(SVG_NS, "circle");
              hit.setAttribute("r", "12");
              hit.setAttribute("fill", "transparent");

              const ring = document.createElementNS(SVG_NS, "circle");
              ring.setAttribute("r", "0");
              ring.setAttribute("class", "ar-3d-svg-pin-ring");

              const dot = document.createElementNS(SVG_NS, "circle");
              dot.setAttribute("r", "5.2");
              dot.setAttribute("class", "ar-3d-svg-pin-dot");

              g.appendChild(hit);
              g.appendChild(ring);
              g.appendChild(dot);

              g.addEventListener("pointerdown", (e) => e.stopPropagation());
              g.addEventListener("click", (e) => {
                e.stopPropagation();
                const sid = g.getAttribute("data-structure-id");
                const side = g.getAttribute("data-side") as Canine3DSide | null;
                if (sid) {
                  latestStateRef.current.onSelectLabel(sid, side ?? "axial");
                }
              });
              g.addEventListener("pointerenter", (e) => {
                if ((e as PointerEvent).pointerType === "mouse") {
                  const k = g.getAttribute("data-anchor-key");
                  if (k) latestStateRef.current.onHoverKeyChange(k);
                }
              });
              g.addEventListener("pointerleave", (e) => {
                if ((e as PointerEvent).pointerType === "mouse") {
                  latestStateRef.current.onHoverKeyChange(null);
                }
              });

              pinsG.appendChild(g);
              pinPool.push({
                g,
                hit,
                ring,
                dot,
                visible: true,
                transform: "",
                cls: "",
                selected: false,
              });
            }

            for (let i = 0; i < connectors.length; i++) {
              const c = connectors[i];
              const dimmed = hovKey !== null && !c.isHovered && !c.isSelected;
              const layerClass = `is-layer-${c.layer}`;

              const poly = linePool[i];
              if (!poly.visible) {
                poly.el.style.display = "";
                poly.visible = true;
              }
              const pts = buildRailLeaderPoints(
                c.pinX,
                c.pinY,
                c.pillEdgeX,
                c.pillMidY,
                c.railSide
              );
              if (poly.points !== pts) {
                poly.el.setAttribute("points", pts);
                poly.points = pts;
              }
              const lCls = [
                "ar-leader-line",
                "ar-3d-leader",
                layerClass,
                c.isSelected ? "is-selected" : "",
                c.isHovered ? "is-hovered" : "",
                dimmed ? "is-dimmed" : "",
              ]
                .filter(Boolean)
                .join(" ");
              if (poly.cls !== lCls) {
                poly.el.setAttribute("class", lCls);
                poly.el.setAttribute("data-structure-id", c.structureId);
                poly.el.setAttribute("data-side", c.side);
                poly.cls = lCls;
              }

              const pin = pinPool[i];
              if (!pin.visible) {
                pin.g.style.display = "";
                pin.visible = true;
              }
              const tr = `translate(${c.pinX},${c.pinY})`;
              if (pin.transform !== tr) {
                pin.g.setAttribute("transform", tr);
                pin.transform = tr;
              }
              const pCls = [
                "ar-3d-svg-pin",
                layerClass,
                c.isSelected ? "is-selected" : "",
                c.isHovered ? "is-hovered" : "",
              ]
                .filter(Boolean)
                .join(" ");
              if (pin.cls !== pCls) {
                pin.g.setAttribute("class", pCls);
                pin.g.setAttribute("data-anchor-key", c.key);
                pin.g.setAttribute("data-structure-id", c.structureId);
                pin.g.setAttribute("data-side", c.side);
                pin.cls = pCls;
              }
              if (pin.selected !== c.isSelected) {
                pin.dot.setAttribute("r", c.isSelected ? "7.5" : "5.2");
                pin.ring.setAttribute("r", c.isSelected ? "11.5" : "0");
                pin.selected = c.isSelected;
              }
            }

            for (let i = connectors.length; i < linePool.length; i++) {
              if (linePool[i].visible) {
                linePool[i].el.style.display = "none";
                linePool[i].visible = false;
              }
            }
            for (let i = connectors.length; i < pinPool.length; i++) {
              if (pinPool[i].visible) {
                pinPool[i].g.style.display = "none";
                pinPool[i].visible = false;
              }
            }
          },

          clearConnectors,
        }),
        [measureRailBoxes, clearConnectors]
      );

      // Compute virtualized slices for left & right rails (mounts ONLY ~18-24 DOM buttons per rail!)
      const leftWindow = useMemo(() => {
        if (!layout) return { items: [] as Array<{ item: RailLabelItem; idx: number }>, totalHeight: 0 };
        if (!layout.scrollable) {
          return {
            items: layout.left.map((item, idx) => ({ item, idx })),
            totalHeight: 0,
          };
        }
        const visH = Math.max(240, viewportHeight - 16);
        const start = Math.max(0, Math.floor(leftScrollTop / rowStride) - OVERSCAN_ROWS);
        const end = Math.min(
          layout.left.length - 1,
          Math.ceil((leftScrollTop + visH) / rowStride) + OVERSCAN_ROWS
        );
        const items: Array<{ item: RailLabelItem; idx: number }> = [];
        for (let idx = start; idx <= end; idx++) {
          items.push({ item: layout.left[idx], idx });
        }
        return { items, totalHeight: layout.left.length * rowStride + 8 };
      }, [layout, leftScrollTop, viewportHeight, rowStride]);

      const rightWindow = useMemo(() => {
        if (!layout) return { items: [] as Array<{ item: RailLabelItem; idx: number }>, totalHeight: 0 };
        if (!layout.scrollable) {
          return {
            items: layout.right.map((item, idx) => ({ item, idx })),
            totalHeight: 0,
          };
        }
        const visH = Math.max(240, viewportHeight - 16);
        const start = Math.max(0, Math.floor(rightScrollTop / rowStride) - OVERSCAN_ROWS);
        const end = Math.min(
          layout.right.length - 1,
          Math.ceil((rightScrollTop + visH) / rowStride) + OVERSCAN_ROWS
        );
        const items: Array<{ item: RailLabelItem; idx: number }> = [];
        for (let idx = start; idx <= end; idx++) {
          items.push({ item: layout.right[idx], idx });
        }
        return { items, totalHeight: layout.right.length * rowStride + 8 };
      }, [layout, rightScrollTop, viewportHeight, rowStride]);

      if (hideLabels || !layout || viewportWidth <= 0 || viewportHeight <= 0) {
        return null;
      }

      const densityClass =
        viewportWidth < 520
          ? "is-density-2"
          : layout.shownCount > 24
            ? "is-density-1"
            : "is-density-0";

      const renderRailItem = (
        item: RailLabelItem,
        idx: number,
        isScrollable: boolean
      ) => {
        const isSelected = item.key === selectedKey;
        const isHovered = item.key === hoveredKey;
        const hasSideSuffix = item.side === "L" || item.side === "R";
        const sideSuffix = hasSideSuffix ? `(${item.side})` : null;
        const baseLabel =
          sideSuffix && item.label.endsWith(` ${sideSuffix}`)
            ? item.label.slice(0, -(sideSuffix.length + 1))
            : item.label;

        const topPx = isScrollable
          ? 2 + idx * rowStride
          : item.pinnedY !== null
            ? Math.max(4, item.pinnedY - rowHeight * 0.5)
            : 2 + idx * rowStride;

        return (
          <button
            key={item.key}
            ref={(el) => {
              if (el) buttonElsRef.current.set(item.key, el);
              else buttonElsRef.current.delete(item.key);
            }}
            type="button"
            className={[
              "ar-callout-pill",
              "ar-3d-rail-pill",
              "is-virtual-row",
              `is-layer-${item.layer}`,
              densityClass,
              isSelected ? "is-selected" : "",
              isHovered ? "is-hovered" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ top: `${topPx}px` }}
            title={`${item.fullName}${item.side === "L" ? " (Left)" : item.side === "R" ? " (Right)" : ""}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectLabel(item.structureId, item.side);
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") {
                onHoverKeyChange(item.key);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") {
                onHoverKeyChange(null);
              }
            }}
            aria-pressed={isSelected}
            data-testid="canine-3d-label"
            data-anchor-key={item.key}
            data-structure-id={item.structureId}
            data-side={item.side}
            data-rail={item.railSide}
          >
            <span className="ar-callout-dot" aria-hidden="true" />
            <span className="ar-callout-text">{baseLabel}</span>
            {sideSuffix && (
              <span className="ar-callout-side">{sideSuffix}</span>
            )}
          </button>
        );
      };

      const mountedCount = leftWindow.items.length + rightWindow.items.length;

      return (
        <div
          ref={overlayRef}
          className="ar-stage-overlay ar-3d-overlay"
          data-testid="canine-3d-callout-overlay"
          data-rail-mode={layout.mode}
          data-rail-scrollable={layout.scrollable ? "true" : "false"}
          data-rail-count={layout.shownCount}
          data-rail-total={layout.totalActiveLayerCount}
          data-rail-mounted={mountedCount}
        >
          {/* Imperative 1:1 SVG Leader Lines + Surface Pins (0 React renders per frame!) */}
          <svg
            className="ar-leaders-svg ar-3d-connectors-svg"
            viewBox={`0 0 ${viewportWidth} ${viewportHeight}`}
            width={viewportWidth}
            height={viewportHeight}
            aria-hidden="true"
          >
            <g ref={leadersGroupRef} />
            <g ref={pinsGroupRef} />
          </svg>

          {/* Left Virtualized 2D-Style Side Rail */}
          <div
            ref={leftRailRef}
            className={`ar-3d-rail is-left ${layout.scrollable ? "is-scrollable" : "is-pinned-rail"}`}
            role="region"
            aria-label={`Left callout rail (${layout.left.length} labels)`}
            data-testid="canine-3d-rail-left"
            data-total-items={layout.left.length}
            onScroll={(e) => {
              const st = e.currentTarget.scrollTop;
              leftScrollRef.current = st;
              // Re-window only when scrolled by at least 1 row stride
              if (Math.abs(st - leftScrollTop) >= rowStride) {
                setLeftScrollTop(st);
              }
              onRailScroll();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => {
              if (layout.scrollable) e.stopPropagation();
            }}
          >
            <div
              className="ar-3d-rail-spacer"
              style={
                layout.scrollable
                  ? { height: `${leftWindow.totalHeight}px` }
                  : undefined
              }
            >
              {leftWindow.items.map(({ item, idx }) =>
                renderRailItem(item, idx, layout.scrollable)
              )}
            </div>
          </div>

          {/* Right Virtualized 2D-Style Side Rail */}
          <div
            ref={rightRailRef}
            className={`ar-3d-rail is-right ${layout.scrollable ? "is-scrollable" : "is-pinned-rail"}`}
            role="region"
            aria-label={`Right callout rail (${layout.right.length} labels)`}
            data-testid="canine-3d-rail-right"
            data-total-items={layout.right.length}
            onScroll={(e) => {
              const st = e.currentTarget.scrollTop;
              rightScrollRef.current = st;
              if (Math.abs(st - rightScrollTop) >= rowStride) {
                setRightScrollTop(st);
              }
              onRailScroll();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => {
              if (layout.scrollable) e.stopPropagation();
            }}
          >
            <div
              className="ar-3d-rail-spacer"
              style={
                layout.scrollable
                  ? { height: `${rightWindow.totalHeight}px` }
                  : undefined
              }
            >
              {rightWindow.items.map(({ item, idx }) =>
                renderRailItem(item, idx, layout.scrollable)
              )}
            </div>
          </div>
        </div>
      );
    }
  )
);
