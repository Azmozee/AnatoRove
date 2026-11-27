import type {
  AnatomyDiagram,
  AnatomyStructure,
  BodyRegionCategory,
  DiagramLayer,
  DiagramMarker,
  StructureType,
} from "@/domain/anatomy/types";

export const FULL_SKELETON_DIAGRAM_ID =
  "canis.diagram.skeleton.full.lateral-left.v1";

export function preferredDiagramForStructure(
  structure: AnatomyStructure,
  currentDiagramId: string,
  diagramsById: Map<string, AnatomyDiagram>
): string | null {
  if (structure.diagramMarkers.length === 0) return null;
  if (structure.diagramMarkers.some((m) => m.diagramId === currentDiagramId)) {
    return currentDiagramId;
  }
  // Prefer full skeleton over starter 5-bone unless only on starter
  const ids = structure.diagramMarkers
    .map((m) => m.diagramId)
    .filter((id) => diagramsById.has(id));
  if (ids.includes(FULL_SKELETON_DIAGRAM_ID)) {
    return FULL_SKELETON_DIAGRAM_ID;
  }
  return ids[0] ?? null;
}

export function diagramHasStructure(
  diagram: AnatomyDiagram | null | undefined,
  structureId: string | null | undefined
): boolean {
  if (!diagram || !structureId) return false;
  return diagram.markers.some((m) => m.structureId === structureId);
}

export function selectionAfterDiagramChange(
  selectedId: string | null,
  nextDiagram: AnatomyDiagram | null | undefined
): string | null {
  if (!selectedId) return null;
  return diagramHasStructure(nextDiagram, selectedId) ? selectedId : null;
}

export function structureTypeForLayer(layer: DiagramLayer): StructureType {
  if (layer === "skeleton") return "bone";
  if (layer === "joints") return "joint";
  return "muscle";
}

export function pickDiagramForLayer(
  layer: DiagramLayer,
  diagrams: AnatomyDiagram[],
  lastByLayer: Partial<Record<DiagramLayer, string>>,
  selectedStructureId: string | null
): AnatomyDiagram | null {
  const layerDiagrams = diagrams.filter((d) => d.layer === layer);
  if (layerDiagrams.length === 0) return null;

  const rememberedId = lastByLayer[layer];
  const remembered = rememberedId
    ? layerDiagrams.find((d) => d.diagramId === rememberedId) ?? null
    : null;

  if (selectedStructureId) {
    if (remembered && diagramHasStructure(remembered, selectedStructureId)) {
      return remembered;
    }
    const matching = layerDiagrams.find((d) =>
      diagramHasStructure(d, selectedStructureId)
    );
    if (matching) return matching;
  }

  return remembered ?? layerDiagrams[0];
}

export function findFocusMarker(
  diagram: AnatomyDiagram,
  structureId: string,
  preferredMarkerKey?: string | null
): DiagramMarker | null {
  if (preferredMarkerKey) {
    const preferred = diagram.markers.find(
      (m) => m.markerKey === preferredMarkerKey && m.structureId === structureId
    );
    if (preferred) return preferred;
  }
  return diagram.markers.find((m) => m.structureId === structureId) ?? null;
}

function parseLayerParam(raw: string | null): DiagramLayer | null {
  if (raw === "skeleton" || raw === "joints" || raw === "muscles") return raw;
  return null;
}

export type AtlasStageMode = "plate" | "specimen" | "3d";

export interface ResolvedAtlasUrlState {
  diagramId: string;
  structureId: string | null;
  stageMode: AtlasStageMode;
  systemFilter: StructureType | null;
}

export function resolveAtlasUrlState(
  params: { get(name: string): string | null },
  structuresById: Map<string, AnatomyStructure>,
  diagramsById: Map<string, AnatomyDiagram>,
  diagrams: AnatomyDiagram[],
  currentDiagramId: string | null
): ResolvedAtlasUrlState {
  const paramStructure = params.get("structure");
  const paramDiagram = params.get("diagram");
  const paramLayer = parseLayerParam(params.get("layer"));
  const paramView = params.get("view");

  const structure =
    paramStructure && structuresById.has(paramStructure)
      ? structuresById.get(paramStructure)!
      : null;
  const structureId = structure?.id ?? null;

  const layerDiagram = paramLayer
    ? diagrams.find((d) => d.layer === paramLayer) ?? null
    : null;
  const currentValid =
    currentDiagramId && diagramsById.has(currentDiagramId)
      ? currentDiagramId
      : null;

  let diagramId = "";
  if (paramDiagram && diagramsById.has(paramDiagram)) {
    diagramId = paramDiagram;
  } else if (structure) {
    const fallbackCurrent =
      layerDiagram?.diagramId ??
      currentValid ??
      diagrams[0]?.diagramId ??
      "";
    diagramId =
      preferredDiagramForStructure(structure, fallbackCurrent, diagramsById) ??
      fallbackCurrent;
  } else if (layerDiagram) {
    diagramId = layerDiagram.diagramId;
  } else if (currentValid) {
    diagramId = currentValid;
  } else {
    diagramId = diagrams[0]?.diagramId ?? "";
  }

  const stageMode: AtlasStageMode =
    paramView === "3d"
      ? "3d"
      : paramView === "specimen" && Boolean(structureId)
        ? "specimen"
        : "plate";
  const systemFilter = paramLayer ? structureTypeForLayer(paramLayer) : null;

  return {
    diagramId,
    structureId,
    stageMode,
    systemFilter,
  };
}

export interface StructureFilterOptions {
  query: string;
  systemFilter: "all" | StructureType;
  regionFilter: BodyRegionCategory;
  mappedOnly: boolean;
}

export function filterStructures(
  structures: AnatomyStructure[],
  { query, systemFilter, regionFilter, mappedOnly }: StructureFilterOptions
): AnatomyStructure[] {
  const q = query.trim().toLowerCase();
  return structures.filter((s) => {
    if (systemFilter !== "all" && s.type !== systemFilter) return false;
    if (regionFilter !== "all" && s.regionCategory !== regionFilter) return false;
    if (mappedOnly && s.diagramMarkers.length === 0) return false;
    if (!q) return true;
    const hay = `${s.name} ${s.commonName ?? ""} ${s.latinName ?? ""} ${s.bodyRegion} ${s.group ?? ""} ${s.id}`.toLowerCase();
    return hay.includes(q);
  });
}

export function countStructuresByType(structures: AnatomyStructure[]): {
  all: number;
  bone: number;
  joint: number;
  muscle: number;
} {
  let bone = 0;
  let joint = 0;
  let muscle = 0;
  for (const s of structures) {
    if (s.type === "bone") bone++;
    else if (s.type === "joint") joint++;
    else if (s.type === "muscle") muscle++;
  }
  return { all: structures.length, bone, joint, muscle };
}
