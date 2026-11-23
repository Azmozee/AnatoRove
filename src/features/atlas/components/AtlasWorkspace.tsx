"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type {
  AnatomyStructure,
  BodyRegionCategory,
  DiagramLayer,
  DiagramMarker,
  StructureType,
} from "@/domain/anatomy/types";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { ExplorePartsModal } from "@/features/specimens/components/ExplorePartsModal";
import { StructureSpecimenStage } from "@/features/specimens/components/StructureSpecimenStage";
import {
  diagramHasStructure,
  pickDiagramForLayer,
  preferredDiagramForStructure,
  resolveAtlasUrlState,
  selectionAfterDiagramChange,
  structureTypeForLayer,
} from "../atlasNavigation";
import { AnatomyCard } from "./AnatomyCard";
import { PanelLeftIcon, PracticeIcon, SearchIcon } from "./BrandIcons";
import { DiagramStage, type MissingMarkerNotice } from "./DiagramStage";
import { StructureIndex } from "./StructureIndex";

export function AtlasWorkspace() {
  const searchParams = useSearchParams();
  const { dataset, isOfflineMode, offlineDiagramIds } = useOfflineAtlas();

  const structuresById = useMemo(
    () => new Map(dataset.structures.map((s) => [s.id, s])),
    [dataset.structures]
  );
  const diagramsById = useMemo(
    () => new Map(dataset.diagrams.map((d) => [d.diagramId, d])),
    [dataset.diagrams]
  );

  const [initial] = useState(() =>
    resolveAtlasUrlState(
      searchParams,
      structuresById,
      diagramsById,
      dataset.diagrams,
      null
    )
  );

  const [activeDiagramId, setActiveDiagramId] = useState<string>(
    initial.diagramId
  );
  const [selectedStructureId, setSelectedStructureId] = useState<string | null>(
    initial.structureId
  );
  const [stageMode, setStageMode] = useState<"plate" | "specimen">(
    initial.stageMode
  );
  const [explorePartsState, setExplorePartsState] = useState<{
    open: boolean;
    initialPartId: string | null;
  }>({ open: false, initialPartId: null });
  const [hideLabels, setHideLabels] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [systemFilter, setSystemFilter] = useState<"all" | StructureType>(
    initial.systemFilter ?? "all"
  );
  const [regionFilter, setRegionFilter] = useState<BodyRegionCategory>("all");
  const [mappedOnly, setMappedOnly] = useState<boolean>(false);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState<boolean>(
    Boolean(initial.structureId)
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [tabletTab, setTabletTab] = useState<"details" | "list">("details");
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [focusRequestNonce, setFocusRequestNonce] = useState<number>(0);

  const lastAppliedParamsRef = useRef<string>(searchParams.toString());
  const lastDiagramByLayerRef = useRef<Partial<Record<DiagramLayer, string>>>(
    {}
  );
  const sidebarToggleRef = useRef<HTMLButtonElement | null>(null);
  const sidebarHideRef = useRef<HTMLButtonElement | null>(null);
  const desktopPanelRef = useRef<HTMLElement | null>(null);
  const tabletDetailsRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetBodyRef = useRef<HTMLDivElement | null>(null);

  // Sync URL query params only when query string actually changes (e.g. Quick Search or Home link)
  useEffect(() => {
    const serialized = searchParams.toString();
    if (serialized === lastAppliedParamsRef.current) return;
    lastAppliedParamsRef.current = serialized;

    const next = resolveAtlasUrlState(
      searchParams,
      structuresById,
      diagramsById,
      dataset.diagrams,
      activeDiagramId
    );

    if (next.diagramId) {
      setActiveDiagramId(next.diagramId);
    }
    if (next.systemFilter) {
      setSystemFilter(next.systemFilter);
    }
    if (next.structureId) {
      setSelectedStructureId(next.structureId);
      setMobileSheetExpanded(true);
      setTabletTab("details");
      setFocusRequestNonce((n) => n + 1);
    } else {
      const nextDiag = next.diagramId ? diagramsById.get(next.diagramId) : null;
      setSelectedStructureId((prev) =>
        selectionAfterDiagramChange(prev, nextDiag)
      );
    }
    setStageMode(next.stageMode);
  }, [
    searchParams,
    structuresById,
    diagramsById,
    dataset.diagrams,
    activeDiagramId,
  ]);

  // Ensure activeDiagramId stays valid when dataset switches to offline packs
  useEffect(() => {
    if (!diagramsById.has(activeDiagramId) && dataset.diagrams[0]) {
      setActiveDiagramId(dataset.diagrams[0].diagramId);
    }
  }, [activeDiagramId, diagramsById, dataset.diagrams]);

  const activeDiagram =
    diagramsById.get(activeDiagramId) ?? dataset.diagrams[0] ?? null;
  const selectedStructure = selectedStructureId
    ? structuresById.get(selectedStructureId) ?? null
    : null;

  const activeLayer: DiagramLayer = activeDiagram?.layer ?? "skeleton";

  // Remember the last visited diagram per anatomical layer
  useEffect(() => {
    if (activeDiagram) {
      lastDiagramByLayerRef.current[activeDiagram.layer] =
        activeDiagram.diagramId;
    }
  }, [activeDiagram]);

  // Reset detail panel scroll top when switching selected structure
  useEffect(() => {
    if (desktopPanelRef.current) desktopPanelRef.current.scrollTop = 0;
    if (tabletDetailsRef.current) tabletDetailsRef.current.scrollTop = 0;
    if (mobileSheetBodyRef.current) mobileSheetBodyRef.current.scrollTop = 0;
  }, [selectedStructureId]);

  const diagramsInLayer = useMemo(
    () => dataset.diagrams.filter((d) => d.layer === activeLayer),
    [dataset.diagrams, activeLayer]
  );

  const otherDiagrams = useMemo(
    () => dataset.diagrams.filter((d) => d.layer !== activeLayer),
    [dataset.diagrams, activeLayer]
  );

  const clearSelection = useCallback(() => {
    setSelectedStructureId(null);
    setExplorePartsState({ open: false, initialPartId: null });
    setStageMode("plate");
  }, []);

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
    requestAnimationFrame(() => {
      sidebarToggleRef.current?.focus();
    });
  }, []);

  const openSidebar = useCallback(() => {
    setSidebarOpen(true);
    requestAnimationFrame(() => {
      sidebarHideRef.current?.focus();
    });
  }, []);

  const toggleSidebar = useCallback(() => {
    if (sidebarOpen) {
      closeSidebar();
    } else {
      openSidebar();
    }
  }, [sidebarOpen, closeSidebar, openSidebar]);

  const handleLayerSwitch = useCallback(
    (layer: DiagramLayer) => {
      if (layer === activeLayer) return;
      const nextDiag = pickDiagramForLayer(
        layer,
        dataset.diagrams,
        lastDiagramByLayerRef.current,
        selectedStructureId
      );
      if (!nextDiag) return;

      setActiveDiagramId(nextDiag.diagramId);
      setStageMode("plate");
      if (!selectionAfterDiagramChange(selectedStructureId, nextDiag)) {
        clearSelection();
      }
      setSystemFilter((prev) =>
        prev === "all" ? prev : structureTypeForLayer(layer)
      );
    },
    [activeLayer, dataset.diagrams, selectedStructureId, clearSelection]
  );

  const handleViewSelectChange = useCallback(
    (nextId: string) => {
      if (!nextId || nextId === activeDiagramId) return;
      const nextDiag = diagramsById.get(nextId);
      if (!nextDiag) return;

      setActiveDiagramId(nextId);
      setStageMode("plate");
      if (!selectionAfterDiagramChange(selectedStructureId, nextDiag)) {
        clearSelection();
      }
    },
    [activeDiagramId, diagramsById, selectedStructureId, clearSelection]
  );

  const handleOpenExploreParts = useCallback(
    (initialPartId: string | null = null) => {
      setExplorePartsState({ open: true, initialPartId });
    },
    []
  );

  const handleSelectMarker = useCallback((marker: DiagramMarker) => {
    setSelectedStructureId(marker.structureId);
    setMobileSheetExpanded(true);
    setTabletTab("details");
  }, []);

  const handleSelectStructureFromList = useCallback(
    (structure: AnatomyStructure) => {
      setSelectedStructureId(structure.id);
      setMobileDrawerOpen(false);
      setMobileSheetExpanded(true);
      setTabletTab("details");

      const bestDiag = preferredDiagramForStructure(
        structure,
        activeDiagramId,
        diagramsById
      );
      if (bestDiag && bestDiag !== activeDiagramId) {
        setActiveDiagramId(bestDiag);
      }
      setFocusRequestNonce((n) => n + 1);
    },
    [activeDiagramId, diagramsById]
  );

  const handleJumpToDiagram = useCallback(
    (diagramId: string, structureId: string) => {
      if (diagramsById.has(diagramId)) {
        setActiveDiagramId(diagramId);
        setSelectedStructureId(structureId);
        setStageMode("plate");
        setFocusRequestNonce((n) => n + 1);
      }
    },
    [diagramsById]
  );

  const handleSelectRelatedStructure = useCallback(
    (structureId: string) => {
      const target = structuresById.get(structureId);
      if (target) {
        handleSelectStructureFromList(target);
      }
    },
    [structuresById, handleSelectStructureFromList]
  );

  const handleShowOnDiagram = useCallback(
    (diagramId: string) => {
      if (selectedStructureId) {
        handleJumpToDiagram(diagramId, selectedStructureId);
      }
    },
    [selectedStructureId, handleJumpToDiagram]
  );

  const toggleHideLabels = useCallback(() => {
    setHideLabels((prev) => !prev);
  }, []);

  const missingMarkerNotice = useMemo<MissingMarkerNotice | null>(() => {
    if (!selectedStructure || !activeDiagram) return null;
    if (diagramHasStructure(activeDiagram, selectedStructure.id)) return null;

    const altId = preferredDiagramForStructure(
      selectedStructure,
      activeDiagram.diagramId,
      diagramsById
    );
    const altDiag = altId ? diagramsById.get(altId) ?? null : null;

    return {
      structureName: selectedStructure.name,
      alternateDiagramId: altDiag?.diagramId ?? null,
      alternateDiagramTitle: altDiag?.shortTitle ?? null,
    };
  }, [selectedStructure, activeDiagram, diagramsById]);

  const indexProps = useMemo(
    () => ({
      structures: dataset.structures,
      selectedStructureId,
      searchQuery,
      onSearchQueryChange: setSearchQuery,
      systemFilter,
      onSystemFilterChange: setSystemFilter,
      regionFilter,
      onRegionFilterChange: setRegionFilter,
      mappedOnly,
      onMappedOnlyChange: setMappedOnly,
      onSelectStructure: handleSelectStructureFromList,
    }),
    [
      dataset.structures,
      selectedStructureId,
      searchQuery,
      systemFilter,
      regionFilter,
      mappedOnly,
      handleSelectStructureFromList,
    ]
  );

  return (
    <div
      className={`ar-atlas-shell ${sidebarOpen ? "" : "is-sidebar-closed"}`}
    >
      {/* Desktop Left Sidebar: Collapsible Searchable Structure Index */}
      <aside
        id="atlas-structures-sidebar"
        className="ar-atlas-sidebar ar-atlas-sidebar-desktop"
        aria-label="Canine structures index"
        {...(!sidebarOpen ? { inert: true } : {})}
      >
        <div className="ar-panel-header">
          <span className="ar-panel-header-title">
            Structures ({dataset.structures.length})
          </span>
          <button
            ref={sidebarHideRef}
            type="button"
            className="ar-panel-hide-btn"
            aria-label="Hide structures sidebar"
            title="Hide structures sidebar"
            onClick={closeSidebar}
            data-testid="sidebar-hide-btn"
          >
            <PanelLeftIcon size={15} />
            <span>Hide</span>
          </button>
        </div>
        <div className="ar-sidebar-body">
          <StructureIndex {...indexProps} scrollMemoryKey="desktop" />
        </div>
      </aside>

      {/* Center Stage: Layer Switcher + View Selector + Coordinate-Locked Diagram + Mobile Sheet */}
      <div className="ar-atlas-center">
        <div className="ar-toolbar">
          <div className="ar-toolbar-row">
            <div className="ar-toolbar-left-group">
              <button
                ref={sidebarToggleRef}
                type="button"
                className={`ar-btn ar-btn-sm ar-sidebar-toggle ${sidebarOpen ? "ar-btn-ghost" : "ar-btn-tint"}`}
                aria-expanded={sidebarOpen}
                aria-controls="atlas-structures-sidebar"
                aria-label={
                  sidebarOpen
                    ? "Hide structures sidebar"
                    : "Show structures sidebar"
                }
                onClick={toggleSidebar}
                data-testid="sidebar-toggle-btn"
              >
                <PanelLeftIcon size={15} />
                <span>{sidebarOpen ? "Hide list" : "Show list"}</span>
              </button>

              <div
                className="ar-layer-tabs"
                role="tablist"
                aria-label="Anatomical system views"
              >
                {(
                  [
                    ["skeleton", "Bones"],
                    ["joints", "Joints"],
                    ["muscles", "Muscles"],
                  ] as const
                ).map(([layerKey, label]) => {
                  const count = dataset.diagrams.filter(
                    (d) => d.layer === layerKey
                  ).length;
                  return (
                    <button
                      key={layerKey}
                      type="button"
                      role="tab"
                      aria-selected={activeLayer === layerKey}
                      className={`ar-layer-tab ${activeLayer === layerKey ? "is-active" : ""}`}
                      onClick={() => handleLayerSwitch(layerKey)}
                      disabled={count === 0}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ar-mobile-only-controls">
              <button
                type="button"
                className="ar-btn ar-btn-secondary ar-btn-sm"
                onClick={() => setMobileDrawerOpen(true)}
                data-testid="mobile-search-drawer-btn"
              >
                <SearchIcon size={14} />
                <span>Structures ({dataset.structures.length})</span>
              </button>
            </div>
          </div>

          <div className="ar-toolbar-row">
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                flex: "1 1 240px",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "var(--atlas-muted)",
                  whiteSpace: "nowrap",
                }}
              >
                View:
              </span>
              <select
                className="ar-view-select"
                value={activeDiagram?.diagramId ?? ""}
                onChange={(e) => handleViewSelectChange(e.target.value)}
                aria-label="Select active canine diagram view"
                data-testid="diagram-view-select"
              >
                <optgroup label={`Current system (${diagramsInLayer.length})`}>
                  {diagramsInLayer.map((d) => (
                    <option key={d.diagramId} value={d.diagramId}>
                      {d.shortTitle} · {d.markers.length} pins
                    </option>
                  ))}
                </optgroup>
                {otherDiagrams.length > 0 && (
                  <optgroup label={`Other systems (${otherDiagrams.length})`}>
                    {otherDiagrams.map((d) => (
                      <option key={`other-${d.diagramId}`} value={d.diagramId}>
                        [{d.layer.toUpperCase()}] {d.shortTitle} (
                        {d.markers.length} pins)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>

            {activeDiagram && (
              <div
                style={{
                  display: "flex",
                  gap: "6px",
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <div
                  className="sp-mode-toggle"
                  role="tablist"
                  aria-label="Center stage display mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={stageMode === "specimen"}
                    className={`sp-mode-pill ${stageMode === "specimen" ? "is-active" : ""}`}
                    onClick={() => {
                      if (selectedStructure) setStageMode("specimen");
                    }}
                    disabled={!selectedStructure}
                    title={
                      selectedStructure ? undefined : "Select a structure first"
                    }
                    data-testid="atlas-mode-specimen"
                  >
                    Specimen &amp; parts
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={stageMode === "plate"}
                    className={`sp-mode-pill ${stageMode === "plate" ? "is-active" : ""}`}
                    onClick={() => setStageMode("plate")}
                    data-testid="atlas-mode-plate"
                  >
                    Original plate
                  </button>
                </div>
                <Link href="/body-map" className="ar-btn ar-btn-tint ar-btn-sm">
                  Body map
                </Link>
                <Link
                  href={`/practice?diagram=${encodeURIComponent(activeDiagram.diagramId)}`}
                  className="ar-btn ar-btn-primary ar-btn-sm"
                >
                  <PracticeIcon size={15} />
                  <span>Practice view</span>
                </Link>
              </div>
            )}
          </div>
        </div>

        {stageMode === "specimen" && selectedStructure ? (
          <StructureSpecimenStage
            structure={selectedStructure}
            diagrams={dataset.diagrams}
            activeDiagram={activeDiagram}
            onOpenExploreParts={handleOpenExploreParts}
            onSwitchToOriginalPlate={() => setStageMode("plate")}
          />
        ) : activeDiagram ? (
          <DiagramStage
            diagram={activeDiagram}
            selectedStructureId={selectedStructureId}
            onSelectMarker={handleSelectMarker}
            hideLabels={hideLabels}
            onToggleHideLabels={toggleHideLabels}
            focusRequestNonce={focusRequestNonce}
            offlineUnavailable={
              isOfflineMode && !offlineDiagramIds.has(activeDiagram.diagramId)
            }
            compactMobile={Boolean(selectedStructure && mobileSheetExpanded)}
            missingMarkerNotice={missingMarkerNotice}
            onShowOnDiagram={handleShowOnDiagram}
          />
        ) : (
          <div className="ar-stage-card">
            <div className="ar-stage-error">
              <strong>No diagram available</strong>
              <p style={{ margin: 0, fontSize: "13px" }}>
                Download a study pack in Downloads before studying offline.
              </p>
            </div>
          </div>
        )}

        {/* Mobile Collapsible Information Card (ALWAYS sits BELOW diagram viewport so selected pin stays visible above!) */}
        <div className="ar-mobile-sheet" data-testid="mobile-anatomy-sheet">
          <div className="ar-mobile-sheet-bar">
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: "10.5px",
                  fontWeight: 700,
                  color: "var(--atlas-teal)",
                  textTransform: "uppercase",
                }}
              >
                {selectedStructure
                  ? `${selectedStructure.type} · ${selectedStructure.diagramMarkers.length > 0 ? "Mapped" : "Card only"}`
                  : "Anatomy Card"}
              </div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "15px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {selectedStructure
                  ? selectedStructure.name
                  : "Tap a marker or open Structures"}
              </div>
            </div>

            {selectedStructure ? (
              <button
                type="button"
                className="ar-btn ar-btn-tint ar-btn-sm"
                onClick={() => setMobileSheetExpanded((prev) => !prev)}
                aria-expanded={mobileSheetExpanded}
                aria-label={
                  mobileSheetExpanded ? "Collapse details" : "Expand details"
                }
              >
                {mobileSheetExpanded ? "Fold" : "Expand"}
              </button>
            ) : (
              <button
                type="button"
                className="ar-btn ar-btn-tint ar-btn-sm"
                onClick={() => setMobileDrawerOpen(true)}
              >
                Browse list
              </button>
            )}
          </div>

          {selectedStructure && mobileSheetExpanded && (
            <div className="ar-mobile-sheet-body" ref={mobileSheetBodyRef}>
              <AnatomyCard
                key={selectedStructureId ?? "none"}
                structure={selectedStructure}
                diagramsById={diagramsById}
                structuresById={structuresById}
                activeDiagramId={activeDiagram?.diagramId ?? ""}
                onSelectDiagram={handleJumpToDiagram}
                onSelectRelatedStructure={handleSelectRelatedStructure}
                onExploreParts={handleOpenExploreParts}
              />
            </div>
          )}
        </div>
      </div>

      {/* Tablet Side Panel (768–1119px): Toggle between Detail Card & Structure Index */}
      <aside
        className="ar-tablet-side-panel ar-atlas-panel"
        id="atlas-tablet-panel"
        aria-label="Structure details and list"
      >
        <div className="ar-tablet-panel-head">
          <div className="ar-tablet-tabs" role="tablist">
            <button
              id="tablet-tab-details"
              type="button"
              role="tab"
              aria-selected={tabletTab === "details"}
              aria-controls="tablet-tabpanel-details"
              className={`ar-tablet-tab ${tabletTab === "details" ? "is-active" : ""}`}
              onClick={() => setTabletTab("details")}
            >
              Anatomy Card
            </button>
            <button
              id="tablet-tab-list"
              type="button"
              role="tab"
              aria-selected={tabletTab === "list"}
              aria-controls="tablet-tabpanel-list"
              className={`ar-tablet-tab ${tabletTab === "list" ? "is-active" : ""}`}
              onClick={() => setTabletTab("list")}
            >
              Structures ({dataset.structures.length})
            </button>
          </div>
        </div>

        <div
          id="tablet-tabpanel-details"
          className="ar-tablet-tabpanel"
          role="tabpanel"
          aria-labelledby="tablet-tab-details"
          hidden={tabletTab !== "details"}
          ref={tabletDetailsRef}
        >
          <AnatomyCard
            key={selectedStructureId ?? "none"}
            structure={selectedStructure}
            diagramsById={diagramsById}
            structuresById={structuresById}
            activeDiagramId={activeDiagram?.diagramId ?? ""}
            onSelectDiagram={handleJumpToDiagram}
            onSelectRelatedStructure={handleSelectRelatedStructure}
            onExploreParts={handleOpenExploreParts}
          />
        </div>
        <div
          id="tablet-tabpanel-list"
          className="ar-tablet-tabpanel is-list"
          role="tabpanel"
          aria-labelledby="tablet-tab-list"
          hidden={tabletTab !== "list"}
        >
          <StructureIndex {...indexProps} scrollMemoryKey="tablet" />
        </div>
      </aside>

      {/* Desktop Right Panel: Always-visible Anatomy Card */}
      <aside
        className="ar-atlas-right-desktop ar-atlas-panel"
        id="atlas-details-panel"
        ref={desktopPanelRef}
        aria-label="Selected structure details"
      >
        <AnatomyCard
          key={selectedStructureId ?? "none"}
          structure={selectedStructure}
          diagramsById={diagramsById}
          structuresById={structuresById}
          activeDiagramId={activeDiagram?.diagramId ?? ""}
          onSelectDiagram={handleJumpToDiagram}
          onSelectRelatedStructure={handleSelectRelatedStructure}
          onExploreParts={handleOpenExploreParts}
        />
      </aside>

      {/* Mobile Searchable Structure List Drawer */}
      {mobileDrawerOpen && (
        <div
          className="ar-mobile-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Search canine structures"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileDrawerOpen(false);
          }}
        >
          <div className="ar-mobile-drawer">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 14px",
                borderBottom: "1px solid var(--atlas-line)",
              }}
            >
              <strong style={{ fontSize: "15px" }}>
                Canine Structures ({dataset.structures.length})
              </strong>
              <button
                type="button"
                className="ar-btn ar-btn-ghost ar-btn-sm"
                onClick={() => setMobileDrawerOpen(false)}
              >
                Close
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              <StructureIndex {...indexProps} scrollMemoryKey="drawer" />
            </div>
          </div>
        </div>
      )}

      {/* Figma Explore Parts & Specific Part Detail Modal (Preserved unchanged) */}
      {explorePartsState.open && selectedStructure && (
        <ExplorePartsModal
          structure={selectedStructure}
          diagrams={dataset.diagrams}
          initialPartId={explorePartsState.initialPartId}
          onClose={() =>
            setExplorePartsState({ open: false, initialPartId: null })
          }
        />
      )}
    </div>
  );
}
