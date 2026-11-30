"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import type {
  Canine3DCatalog,
  Canine3DRegionId,
  Canine3DSide,
} from "@/domain/anatomy/canine3dTypes";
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
  type AtlasStageMode,
} from "../atlasNavigation";
import {
  formatSideBadge,
  layerForStructureType,
} from "../canine3dLogic";
import { AnatomyCard, type AnatomyCard3DContext } from "./AnatomyCard";
import {
  CloseIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PracticeIcon,
  SearchIcon,
} from "./BrandIcons";
import { DiagramStage, type MissingMarkerNotice } from "./DiagramStage";
import { StructureIndex } from "./StructureIndex";

// Strictly lazy-loaded ONLY when the student switches to "3D model" (zero 3D JS or GLBs in 2D!)
const LazyCanine3DStage = dynamic(
  () => import("./Canine3DStage").then((m) => m.Canine3DStage),
  {
    ssr: false,
    loading: () => (
      <section className="ar-stage-card ar-3d-stage-card" aria-label="Loading 3D viewer">
        <div className="ar-stage-viewport ar-3d-viewport">
          <div className="ar-3d-status-overlay" role="status">
            <span className="ar-3d-spinner" aria-hidden="true" />
            <span>Initializing 3D canine viewer…</span>
          </div>
        </div>
      </section>
    ),
  }
);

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
  const [stageMode, setStageMode] = useState<AtlasStageMode>(
    initial.stageMode
  );
  const [canine3dCatalog, setCanine3dCatalog] =
    useState<Canine3DCatalog | null>(null);
  const [active3DRegionId, setActive3DRegionId] =
    useState<Canine3DRegionId>("overview");
  const [selectedSide, setSelectedSide] = useState<Canine3DSide | null>(null);
  const [highlighted3DPart, setHighlighted3DPart] = useState<{
    partId: string;
    objectNames: string[];
  } | null>(null);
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
  const [detailsOpen, setDetailsOpen] = useState<boolean>(true);
  const [focusRequestNonce, setFocusRequestNonce] = useState<number>(0);

  const lastAppliedParamsRef = useRef<string>(searchParams.toString());
  const lastDiagramByLayerRef = useRef<Partial<Record<DiagramLayer, string>>>(
    {}
  );
  const sidebarToggleRef = useRef<HTMLButtonElement | null>(null);
  const sidebarHideRef = useRef<HTMLButtonElement | null>(null);
  const detailsToggleRef = useRef<HTMLButtonElement | null>(null);
  const detailsCloseRef = useRef<HTMLButtonElement | null>(null);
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

  // Reset detail panel scroll top and transient 3D part highlight when switching selected structure
  useEffect(() => {
    if (desktopPanelRef.current) desktopPanelRef.current.scrollTop = 0;
    if (tabletDetailsRef.current) tabletDetailsRef.current.scrollTop = 0;
    if (mobileSheetBodyRef.current) mobileSheetBodyRef.current.scrollTop = 0;
    setHighlighted3DPart(null);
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
    setSelectedSide(null);
    setHighlighted3DPart(null);
    setExplorePartsState({ open: false, initialPartId: null });
    setStageMode((prev) => (prev === "specimen" ? "plate" : prev));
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

  const closeDetailsPanel = useCallback(() => {
    setDetailsOpen(false);
    requestAnimationFrame(() => {
      detailsToggleRef.current?.focus();
    });
  }, []);

  const openDetailsPanel = useCallback(() => {
    setDetailsOpen(true);
    requestAnimationFrame(() => {
      detailsCloseRef.current?.focus();
    });
  }, []);

  const toggleDetailsPanel = useCallback(() => {
    if (detailsOpen) {
      closeDetailsPanel();
    } else {
      openDetailsPanel();
    }
  }, [detailsOpen, closeDetailsPanel, openDetailsPanel]);

  const isFocusedView = !sidebarOpen && !detailsOpen;
  const toggleFocusedView = useCallback(() => {
    if (isFocusedView) {
      setSidebarOpen(true);
      setDetailsOpen(true);
    } else {
      setSidebarOpen(false);
      setDetailsOpen(false);
    }
  }, [isFocusedView]);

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
      if (stageMode !== "3d") {
        setStageMode("plate");
        if (!selectionAfterDiagramChange(selectedStructureId, nextDiag)) {
          clearSelection();
        }
      }
      setSystemFilter((prev) =>
        prev === "all" ? prev : structureTypeForLayer(layer)
      );
    },
    [activeLayer, dataset.diagrams, selectedStructureId, stageMode, clearSelection]
  );

  const handleViewSelectChange = useCallback(
    (nextId: string) => {
      if (!nextId) return;
      if (stageMode === "3d") {
        setActive3DRegionId(nextId as Canine3DRegionId);
        return;
      }
      if (nextId === activeDiagramId) return;
      const nextDiag = diagramsById.get(nextId);
      if (!nextDiag) return;

      setActiveDiagramId(nextId);
      setStageMode("plate");
      if (!selectionAfterDiagramChange(selectedStructureId, nextDiag)) {
        clearSelection();
      }
    },
    [stageMode, activeDiagramId, diagramsById, selectedStructureId, clearSelection]
  );

  const inferSideFrom2DContext = useCallback(
    (structure: AnatomyStructure | null): Canine3DSide | null => {
      if (!structure) return null;
      if (structure.paired === false) return "axial";
      const markerOnActive = activeDiagram?.markers.find(
        (m) => m.structureId === structure.id
      );
      const rawSide = (markerOnActive?.side ?? "").toLowerCase();
      if (rawSide.includes("right")) return "R";
      if (rawSide.includes("left")) return "L";
      const angle = (activeDiagram?.viewingAngle ?? "").toLowerCase();
      if (angle.includes("right")) return "R";
      if (structure.paired === true) return "L";
      return null;
    },
    [activeDiagram]
  );

  const handleSwitchTo3D = useCallback(() => {
    if (selectedStructure) {
      const targetLayer = layerForStructureType(selectedStructure.type);
      if (targetLayer !== activeLayer) {
        const layerDiag = pickDiagramForLayer(
          targetLayer,
          dataset.diagrams,
          lastDiagramByLayerRef.current,
          selectedStructure.id
        );
        if (layerDiag) setActiveDiagramId(layerDiag.diagramId);
      }
      setSelectedSide((prev) => prev ?? inferSideFrom2DContext(selectedStructure));
      setFocusRequestNonce((n) => n + 1);
    }
    setStageMode("3d");
  }, [selectedStructure, activeLayer, dataset.diagrams, inferSideFrom2DContext]);

  const handleSwitchToPlate = useCallback(() => {
    if (selectedStructure) {
      const bestDiag = preferredDiagramForStructure(
        selectedStructure,
        activeDiagramId,
        diagramsById
      );
      if (bestDiag && bestDiag !== activeDiagramId) {
        setActiveDiagramId(bestDiag);
      } else if (!bestDiag) {
        const targetLayer = layerForStructureType(selectedStructure.type);
        const layerDiag = pickDiagramForLayer(
          targetLayer,
          dataset.diagrams,
          lastDiagramByLayerRef.current,
          selectedStructure.id
        );
        if (layerDiag && layerDiag.diagramId !== activeDiagramId) {
          setActiveDiagramId(layerDiag.diagramId);
        }
      }
      setFocusRequestNonce((n) => n + 1);
    }
    setStageMode("plate");
  }, [selectedStructure, activeDiagramId, diagramsById, dataset.diagrams]);

  const handleSelect3DStructure = useCallback(
    (
      structureId: string,
      side: Canine3DSide | null,
      fromCanvasOrLabel = false
    ) => {
      const st = structuresById.get(structureId);
      setSelectedStructureId(structureId);
      setSelectedSide(side);
      setDetailsOpen(true);
      setMobileSheetExpanded(true);
      setTabletTab("details");
      setHighlighted3DPart(null);

      if (st) {
        const bestDiag = preferredDiagramForStructure(
          st,
          activeDiagramId,
          diagramsById
        );
        if (bestDiag && bestDiag !== activeDiagramId) {
          setActiveDiagramId(bestDiag);
        } else if (!bestDiag) {
          const targetLayer = layerForStructureType(st.type);
          const layerDiag = pickDiagramForLayer(
            targetLayer,
            dataset.diagrams,
            lastDiagramByLayerRef.current,
            st.id
          );
          if (layerDiag && layerDiag.diagramId !== activeDiagramId) {
            setActiveDiagramId(layerDiag.diagramId);
          }
        }
      }

      if (!fromCanvasOrLabel) {
        setFocusRequestNonce((n) => n + 1);
      }
    },
    [structuresById, activeDiagramId, diagramsById, dataset.diagrams]
  );

  const handleHighlightCandidatePart = useCallback(
    (objectNames: string[] | null, partId: string | null) => {
      if (!objectNames || objectNames.length === 0 || !partId) {
        setHighlighted3DPart(null);
        return;
      }
      setHighlighted3DPart((prev) =>
        prev?.partId === partId ? null : { partId, objectNames }
      );
    },
    []
  );

  const handleOpenExploreParts = useCallback(
    (initialPartId: string | null = null) => {
      setExplorePartsState({ open: true, initialPartId });
    },
    []
  );

  const handleSelectMarker = useCallback((marker: DiagramMarker) => {
    setSelectedStructureId(marker.structureId);
    const rawSide = (marker.side ?? "").toLowerCase();
    if (rawSide.includes("right")) setSelectedSide("R");
    else if (rawSide.includes("left")) setSelectedSide("L");
    else setSelectedSide(null);
    setDetailsOpen(true);
    setMobileSheetExpanded(true);
    setTabletTab("details");
  }, []);

  const handleSelectStructureFromList = useCallback(
    (structure: AnatomyStructure) => {
      setSelectedStructureId(structure.id);
      setDetailsOpen(true);
      setMobileDrawerOpen(false);
      setMobileSheetExpanded(true);
      setTabletTab("details");
      setHighlighted3DPart(null);

      if (stageMode === "3d") {
        const cov = canine3dCatalog?.coverageById[structure.id];
        if (cov && cov.representedSides.length === 1) {
          setSelectedSide(cov.representedSides[0]);
        } else if (structure.paired === false) {
          setSelectedSide("axial");
        } else {
          setSelectedSide((prev) =>
            prev === "L" || prev === "R" ? prev : "L"
          );
        }
        // Keep active 3D layer synced to structure type so bones/joints/muscles are immediately visible
        const targetLayer = layerForStructureType(structure.type);
        const bestDiag = preferredDiagramForStructure(
          structure,
          activeDiagramId,
          diagramsById
        );
        if (bestDiag && diagramsById.get(bestDiag)?.layer === targetLayer) {
          if (bestDiag !== activeDiagramId) setActiveDiagramId(bestDiag);
        } else {
          const layerDiag = pickDiagramForLayer(
            targetLayer,
            dataset.diagrams,
            lastDiagramByLayerRef.current,
            structure.id
          );
          if (layerDiag && layerDiag.diagramId !== activeDiagramId) {
            setActiveDiagramId(layerDiag.diagramId);
          }
        }
        setFocusRequestNonce((n) => n + 1);
        return;
      }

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
    [stageMode, canine3dCatalog, activeDiagramId, diagramsById, dataset.diagrams]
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

  const canine3dContext = useMemo<AnatomyCard3DContext | undefined>(() => {
    if (!canine3dCatalog && stageMode !== "3d") return undefined;
    const coverage =
      selectedStructureId && canine3dCatalog
        ? canine3dCatalog.coverageById[selectedStructureId] ?? null
        : null;
    const landmarkCandidates =
      selectedStructureId && canine3dCatalog
        ? canine3dCatalog.landmarkCandidatesByParentId[selectedStructureId] ?? []
        : [];
    const unverifiedLandmarkCount =
      selectedStructureId && canine3dCatalog
        ? canine3dCatalog.unverifiedLandmarkCountsByParentId[
            selectedStructureId
          ] ?? 0
        : 0;
    return {
      activeIn3D: stageMode === "3d",
      selectedSide,
      coverage,
      landmarkCandidates,
      unverifiedLandmarkCount,
      activeCandidatePartId: highlighted3DPart?.partId ?? null,
      onHighlightCandidatePart: handleHighlightCandidatePart,
      onOpenIn3D: handleSwitchTo3D,
    };
  }, [
    canine3dCatalog,
    stageMode,
    selectedStructureId,
    selectedSide,
    highlighted3DPart,
    handleHighlightCandidatePart,
    handleSwitchTo3D,
  ]);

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
      className={[
        "ar-atlas-shell",
        sidebarOpen ? "" : "is-sidebar-closed",
        detailsOpen ? "" : "is-details-closed",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Desktop Left Sidebar: Collapsible Searchable Structure Index */}
      <aside
        id="atlas-structures-sidebar"
        className="ar-atlas-sidebar ar-atlas-sidebar-desktop"
        aria-label="Canine structures index"
        {...(!sidebarOpen ? { inert: true } : {})}
      >
        <div className="ar-panel-header">
          <div className="ar-panel-header-group">
            <span className="ar-panel-header-title">Structures</span>
            <span className="ar-panel-count ar-tabular">
              {dataset.structures.length}
            </span>
          </div>
          <button
            ref={sidebarHideRef}
            type="button"
            className="ar-panel-hide-btn"
            aria-label="Hide structures sidebar"
            title="Hide structures sidebar"
            onClick={closeSidebar}
            data-testid="sidebar-hide-btn"
          >
            <PanelLeftIcon size={14} />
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

            <div className="ar-toolbar-right-group">
              <button
                ref={detailsToggleRef}
                type="button"
                className={`ar-btn ar-btn-sm ar-details-toggle ${detailsOpen ? "ar-btn-ghost" : "ar-btn-tint"}`}
                aria-expanded={detailsOpen}
                aria-controls="atlas-details-panel"
                aria-label={
                  detailsOpen
                    ? "Hide details panel"
                    : "Show details panel"
                }
                onClick={toggleDetailsPanel}
                data-testid="details-toggle-btn"
              >
                <PanelRightIcon size={15} />
                <span>{detailsOpen ? "Hide details" : "Show details"}</span>
              </button>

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
                {stageMode === "3d" ? "3D Model:" : "View:"}
              </span>
              {stageMode === "3d" ? (
                <select
                  className="ar-view-select"
                  value={active3DRegionId}
                  onChange={(e) => handleViewSelectChange(e.target.value)}
                  aria-label="Select 3D canine overview or regional detail model"
                  data-testid="canine-3d-region-select"
                >
                  {(
                    canine3dCatalog?.models ?? [
                      {
                        id: "overview" as Canine3DRegionId,
                        label: "Whole Dog (Overview)",
                        meshObjects: 931,
                        bytes: 6051528,
                      },
                    ]
                  ).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} · {m.meshObjects} meshes (
                      {(m.bytes / (1024 * 1024)).toFixed(1)} MB)
                    </option>
                  ))}
                </select>
              ) : (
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
              )}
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
                    onClick={handleSwitchToPlate}
                    data-testid="atlas-mode-plate"
                  >
                    Original plate
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={stageMode === "3d"}
                    className={`sp-mode-pill ${stageMode === "3d" ? "is-active" : ""}`}
                    onClick={handleSwitchTo3D}
                    data-testid="atlas-mode-3d"
                  >
                    3D model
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

        {stageMode === "3d" ? (
          <LazyCanine3DStage
            activeLayer={activeLayer}
            activeRegionId={active3DRegionId}
            onActiveRegionChange={setActive3DRegionId}
            selectedStructureId={selectedStructureId}
            selectedSide={selectedSide}
            onSelectStructure={handleSelect3DStructure}
            onLayerChange={handleLayerSwitch}
            onSwitchTo2D={handleSwitchToPlate}
            structuresById={structuresById}
            hideLabels={hideLabels}
            onToggleHideLabels={toggleHideLabels}
            focusRequestNonce={focusRequestNonce}
            compactMobile={Boolean(selectedStructure && mobileSheetExpanded)}
            catalog={canine3dCatalog}
            onCatalogLoaded={setCanine3dCatalog}
            highlightedPartObjectNames={highlighted3DPart?.objectNames ?? null}
            isFocusedView={isFocusedView}
            onToggleFocusView={toggleFocusedView}
          />
        ) : stageMode === "specimen" && selectedStructure ? (
          <StructureSpecimenStage
            structure={selectedStructure}
            diagrams={dataset.diagrams}
            activeDiagram={activeDiagram}
            onOpenExploreParts={handleOpenExploreParts}
            onSwitchToOriginalPlate={handleSwitchToPlate}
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
            isFocusedView={isFocusedView}
            onToggleFocusView={toggleFocusedView}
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
                  ? `${selectedStructure.type}${stageMode === "3d" && formatSideBadge(selectedSide) ? ` · ${formatSideBadge(selectedSide)}` : ` · ${selectedStructure.diagramMarkers.length > 0 ? "Mapped" : "Card only"}`}`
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
                canine3dContext={canine3dContext}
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
            canine3dContext={canine3dContext}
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

      {/* Desktop Right Panel: Independently Collapsible Anatomy Card */}
      <aside
        className="ar-atlas-right-desktop ar-atlas-panel"
        id="atlas-details-panel"
        ref={desktopPanelRef}
        aria-label="Selected structure details"
        {...(!detailsOpen ? { inert: true } : {})}
      >
        <div className="ar-panel-header">
          <div className="ar-panel-header-group">
            <span className="ar-panel-header-title">Structure Details</span>
          </div>
          <button
            ref={detailsCloseRef}
            type="button"
            className="ar-panel-hide-btn"
            aria-label="Close structure details panel"
            title="Close details panel"
            onClick={closeDetailsPanel}
            data-testid="details-close-btn"
          >
            <CloseIcon size={14} />
            <span>Close</span>
          </button>
        </div>
        <div className="ar-details-body">
          <AnatomyCard
            key={selectedStructureId ?? "none"}
            structure={selectedStructure}
            diagramsById={diagramsById}
            structuresById={structuresById}
            activeDiagramId={activeDiagram?.diagramId ?? ""}
            onSelectDiagram={handleJumpToDiagram}
            onSelectRelatedStructure={handleSelectRelatedStructure}
            onExploreParts={handleOpenExploreParts}
            canine3dContext={canine3dContext}
          />
        </div>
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
