import type {
  Canine3DCatalog,
  Canine3DJointSet,
  Canine3DLayer,
  Canine3DRegionId,
  Canine3DSide,
} from "@/domain/anatomy/canine3dTypes";
import type {
  AnatomyStructure,
  DiagramLayer,
} from "@/domain/anatomy/types";
import {
  solveDiagramLabels,
  type DiagramLabelInput,
  type DiagramViewportRect,
  type SolvedDiagramLabel,
} from "./labelSolver";

export interface ParsedGlbNodeMetadata {
  nodeName: string;
  atlasIds: string[];
  primaryAtlasId: string | null;
  jointIds: string[];
  partId: string | null;
  side: Canine3DSide;
  region: string;
  regionId: Canine3DRegionId;
  layer: Canine3DLayer;
  review: string;
  reviewScope: string | null;
  sideEvidence: string | null;
  mirrorMatch: string | null;
  sourceElement: string | null;
  sourceCredit: string | null;
  variant: string | null;
  isHindDewclawVariant: boolean;
}

export interface SelectionCandidate {
  structureId: string;
  side: Canine3DSide;
  label: string;
  kind: "bone" | "joint" | "muscle";
  setName?: string;
}

export interface MeshClickResolution {
  primary: SelectionCandidate | null;
  alternatives: SelectionCandidate[];
  ambiguous: boolean;
  contextOnlyMessage: string | null;
}

export interface Projected3DLabelCandidate {
  key: string;
  structureId: string;
  side: Canine3DSide;
  label: string;
  fullName: string;
  layer: DiagramLayer;
  screenX: number;
  screenY: number;
  depth: number;
  screenExtentPx: number;
  isSelected: boolean;
  isHovered: boolean;
  isInActiveLayer: boolean;
  isInActiveRegion: boolean;
  occluded: boolean;
  inViewport: boolean;
  /** True when the structure is hidden because its layer is currently off or obscured by another layer */
  hiddenByOtherLayer?: boolean;
}

export interface Solved3DLabelItem {
  candidate: Projected3DLabelCandidate;
  solved: SolvedDiagramLabel;
}

const REGION_NAME_LOOKUP: Record<string, Canine3DRegionId> = {
  Head: "head",
  "Neck and back": "neck-and-back",
  Trunk: "trunk",
  Forelimbs: "forelimbs",
  Forepaws: "forepaws",
  Hindlimbs: "hindlimbs",
  Hindpaws: "hindpaws",
  Tail: "tail",
};

function splitPipeList(val: unknown): string[] {
  if (typeof val !== "string" || !val.trim()) return [];
  return val
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeSide(val: unknown): Canine3DSide {
  if (val === "L" || val === "R" || val === "axial" || val === "bilateral") {
    return val;
  }
  return "axial";
}

function normalizeLayer(val: unknown): Canine3DLayer {
  return val === "Muscles" ? "Muscles" : "Bones";
}

export function regionNameToId(regionName: string): Canine3DRegionId {
  return REGION_NAME_LOOKUP[regionName] ?? "overview";
}

/**
 * Parses custom properties exported in glTF node `extras` (exposed as `object.userData`
 * by Three.js GLTFLoader), optionally merged with objects.csv metadata.
 */
export function parseGlbNodeMetadata(
  nodeName: string,
  userData: Record<string, unknown> | undefined,
  catalog?: Canine3DCatalog | null
): ParsedGlbNodeMetadata {
  const ud = userData ?? {};
  const csvObj = catalog?.objectsByName[nodeName];

  const rawAtlasIds = splitPipeList(ud.atlas_ids);
  const atlasIds =
    rawAtlasIds.length > 0 ? rawAtlasIds : csvObj ? [...csvObj.atlasIds] : [];
  const explicitPrimary =
    typeof ud.atlas_id === "string" && ud.atlas_id.trim()
      ? ud.atlas_id.trim()
      : null;
  const primaryAtlasId = explicitPrimary ?? atlasIds[0] ?? null;

  const jointIds = splitPipeList(ud.joint_ids);
  const partId =
    typeof ud.part_id === "string" && ud.part_id.trim()
      ? ud.part_id.trim()
      : csvObj?.partId ?? null;

  const side = ud.side
    ? normalizeSide(ud.side)
    : csvObj?.side ?? "axial";
  const region =
    typeof ud.region === "string" && ud.region.trim()
      ? ud.region.trim()
      : csvObj?.region ?? "";
  const regionId = regionNameToId(region);
  const layer = ud.layer
    ? normalizeLayer(ud.layer)
    : csvObj?.layer ?? "Bones";
  const variant =
    typeof ud.variant === "string" && ud.variant.trim()
      ? ud.variant.trim()
      : null;
  const isHindDewclawVariant =
    Boolean(variant && variant.toLowerCase().includes("hind digit")) ||
    nodeName.toLowerCase().includes("hind dewclaw variant");

  return {
    nodeName,
    atlasIds,
    primaryAtlasId,
    jointIds,
    partId,
    side,
    region,
    regionId,
    layer,
    review:
      typeof ud.review === "string" && ud.review.trim()
        ? ud.review.trim()
        : csvObj?.review ?? "awaiting anatomical review",
    reviewScope:
      typeof ud.review_scope === "string" && ud.review_scope.trim()
        ? ud.review_scope.trim()
        : csvObj?.scope ?? null,
    sideEvidence:
      typeof ud.side_evidence === "string" && ud.side_evidence.trim()
        ? ud.side_evidence.trim()
        : csvObj?.sideEvidence ?? null,
    mirrorMatch:
      typeof ud.mirror_match === "string" && ud.mirror_match.trim()
        ? ud.mirror_match.trim()
        : csvObj?.mirrorMatch ?? null,
    sourceElement:
      typeof ud.source_element === "string" && ud.source_element.trim()
        ? ud.source_element.trim()
        : csvObj?.source ?? null,
    sourceCredit:
      typeof ud.source_credit === "string" && ud.source_credit.trim()
        ? ud.source_credit.trim()
        : null,
    variant,
    isHindDewclawVariant,
  };
}

/**
 * Formats a concise, readable 3D callout label while strictly preserving L/R sidedness.
 */
export function format3DCalloutLabel(
  structureName: string,
  side: Canine3DSide
): string {
  // Trim verbose parenthetical synonyms for crisp callout pills (full name remains in tooltip & card)
  let base = structureName.trim();
  if (base.length > 26) {
    const parenIdx = base.indexOf(" (");
    if (parenIdx >= 6) {
      base = base.slice(0, parenIdx).trim();
    }
  }
  if (side === "L" || side === "R") {
    return `${base} (${side})`;
  }
  return base;
}

export function formatSideBadge(side: Canine3DSide | null): string | null {
  if (side === "L") return "Left (L)";
  if (side === "R") return "Right (R)";
  if (side === "axial") return "Axial (Midline)";
  if (side === "bilateral") return "Bilateral";
  return null;
}

export function layerForStructureType(
  type: "bone" | "joint" | "muscle"
): DiagramLayer {
  if (type === "joint") return "joints";
  if (type === "muscle") return "muscles";
  return "skeleton";
}

/**
 * Builds an index from mesh node name -> participating joint sets from joint-sets.csv.
 */
export function buildJointSetsByMeshIndex(
  jointSets: Canine3DJointSet[]
): Map<string, Canine3DJointSet[]> {
  const map = new Map<string, Canine3DJointSet[]>();
  for (const js of jointSets) {
    for (const member of js.members) {
      const list = map.get(member) ?? [];
      list.push(js);
      map.set(member, list);
    }
  }
  return map;
}

/**
 * Resolves a click on a 3D mesh into an anatomically meaningful selection,
 * honoring active layer, current selection, joint-sets.csv membership/sidedness,
 * and surfacing a disambiguation list whenever a mesh maps to multiple IDs.
 */
export function resolveMeshClickSelection(
  meta: ParsedGlbNodeMetadata,
  options: {
    activeLayer: DiagramLayer;
    selectedStructureId: string | null;
    selectedSide: Canine3DSide | null;
    structuresById: Map<string, AnatomyStructure>;
    jointSetsByMeshName: Map<string, Canine3DJointSet[]>;
    /** Optional 3D distance from hit point to each joint center, keyed by `${atlasId}::${side}` */
    jointDistanceByKey?: Map<string, number>;
  }
): MeshClickResolution {
  const {
    activeLayer,
    selectedStructureId,
    selectedSide,
    structuresById,
    jointSetsByMeshName,
    jointDistanceByKey,
  } = options;

  // 1. Valid direct atlas IDs on this mesh
  const directCandidates: SelectionCandidate[] = [];
  for (const id of meta.atlasIds) {
    const st = structuresById.get(id);
    if (!st) continue;
    directCandidates.push({
      structureId: st.id,
      side: meta.side,
      label: format3DCalloutLabel(st.name, meta.side),
      kind: st.type,
    });
  }

  // 2. Valid joint-set matches from joint-sets.csv (preserving sidedness!)
  const rawJointSets = jointSetsByMeshName.get(meta.nodeName) ?? [];
  const matchingJointSets = rawJointSets.filter((js) => {
    if (!structuresById.has(js.atlasId)) return false;
    if (meta.side === "L" || meta.side === "R") {
      return js.side === meta.side || js.side === "axial";
    }
    return true;
  });

  // Sort joints: prefer closest to hit point if provided; de-prioritize broad aggregate sets
  const sortedJointSets = [...matchingJointSets].sort((a, b) => {
    const ka = `${a.atlasId}::${a.side}`;
    const kb = `${b.atlasId}::${b.side}`;
    const da = jointDistanceByKey?.get(ka);
    const db = jointDistanceByKey?.get(kb);
    if (da !== undefined && db !== undefined && Math.abs(da - db) > 0.005) {
      return da - db;
    }
    // Prefer specific joints over huge multi-bone groups like skull_sutures or intervertebral
    const broadA =
      a.atlasId === "canis.joint.skull_sutures_and_gomphosis" ||
      a.atlasId === "canis.joint.intervertebral"
        ? 1
        : 0;
    const broadB =
      b.atlasId === "canis.joint.skull_sutures_and_gomphosis" ||
      b.atlasId === "canis.joint.intervertebral"
        ? 1
        : 0;
    if (broadA !== broadB) return broadA - broadB;
    return a.members.length - b.members.length;
  });

  const jointCandidates: SelectionCandidate[] = sortedJointSets.map((js) => {
    const st = structuresById.get(js.atlasId)!;
    return {
      structureId: st.id,
      side: js.side,
      label: format3DCalloutLabel(st.name, js.side),
      kind: "joint",
      setName: js.setName,
    };
  });

  // Case A: Joints layer active and this bone participates in one or more joints
  if (activeLayer === "joints" && jointCandidates.length > 0) {
    // If one of the matching joints is already selected on this side, keep it unless hit is clearly closer to another
    const primary = jointCandidates[0];
    const alternatives = [...jointCandidates, ...directCandidates];
    return {
      primary,
      alternatives,
      ambiguous: jointCandidates.length > 1 || directCandidates.length > 0,
      contextOnlyMessage: null,
    };
  }

  // Case B: Context-only mesh (no direct atlas_ids, e.g. Cranium fused surface or extra tail muscle)
  if (directCandidates.length === 0) {
    if (jointCandidates.length > 0) {
      return {
        primary: null,
        alternatives: jointCandidates,
        ambiguous: true,
        contextOnlyMessage: `${meta.nodeName} is a context surface without a single bone ID. Choose an associated joint or click a cranial territory patch.`,
      };
    }
    return {
      primary: null,
      alternatives: [],
      ambiguous: false,
      contextOnlyMessage: `${meta.nodeName} is a context-only mesh retained for anatomical framing (no catalog parent record).`,
    };
  }

  // Case C: Single direct atlas ID
  if (directCandidates.length === 1) {
    return {
      primary: directCandidates[0],
      alternatives: directCandidates,
      ambiguous: false,
      contextOnlyMessage: null,
    };
  }

  // Case D: Multi-ID mesh (e.g. C1 = Atlas + Cervical vertebrae, Carpal 3 = Carpal 3 + Carpus)
  // Resolve using current selection first, otherwise primaryAtlasId, and expose all matches for student choice
  const currentlySelectedMatch = directCandidates.find(
    (c) =>
      c.structureId === selectedStructureId &&
      (!selectedSide || selectedSide === c.side)
  );
  const primaryMatch =
    currentlySelectedMatch ??
    directCandidates.find((c) => c.structureId === meta.primaryAtlasId) ??
    directCandidates[0];

  const orderedAlternatives = [
    primaryMatch,
    ...directCandidates.filter(
      (c) => c.structureId !== primaryMatch.structureId
    ),
  ];

  return {
    primary: primaryMatch,
    alternatives: orderedAlternatives,
    ambiguous: true,
    contextOnlyMessage: null,
  };
}

/**
 * Picks the best regional GLB for a given structure (from coverage.csv regions).
 */
export function preferredRegionForStructure(
  structureId: string,
  catalog: Canine3DCatalog | null
): Canine3DRegionId {
  if (!catalog) return "overview";
  const cov = catalog.coverageById[structureId];
  if (!cov || cov.regions.length === 0) return "overview";
  if (cov.regions.length === 1) return cov.regions[0];
  // Prefer specific extremity/head regions when a structure spans multiple regions
  const priority: Canine3DRegionId[] = [
    "head",
    "forepaws",
    "hindpaws",
    "forelimbs",
    "hindlimbs",
    "neck-and-back",
    "trunk",
    "tail",
  ];
  for (const r of priority) {
    if (cov.regions.includes(r)) return r;
  }
  return cov.regions[0];
}

function boxesOverlapSimple(
  a: SolvedDiagramLabel,
  b: SolvedDiagramLabel,
  margin = 2
): boolean {
  return !(
    a.pillX + a.pillWidth + margin <= b.pillX ||
    b.pillX + b.pillWidth + margin <= a.pillX ||
    a.pillY + a.pillHeight + margin <= b.pillY ||
    b.pillY + b.pillHeight + margin <= a.pillY
  );
}

/**
 * Prioritizes visible, unoccluded 3D callout anchors and runs them through the
 * exact 2D `solveDiagramLabels` screen-space collision-free layout solver.
 *
 * Guarantees:
 * - Offscreen and occluded labels are suppressed.
 * - The selected structure (when visible & unoccluded) is always prioritized first.
 * - Secondary labels that cannot fit without overlapping another pill are cleanly suppressed.
 */
export function selectAndSolve3DLabels(
  candidates: Projected3DLabelCandidate[],
  viewportRect: DiagramViewportRect,
  options: {
    hideLabels: boolean;
    maxLabels?: number;
    isRegionalOrZoomed?: boolean;
  }
): {
  items: Solved3DLabelItem[];
  suppressedCount: number;
  selectedOccluded: boolean;
} {
  const selectedCand = candidates.find((c) => c.isSelected) ?? null;
  const selectedOccluded = Boolean(selectedCand && selectedCand.occluded);

  if (options.hideLabels || viewportRect.width <= 0 || viewportRect.height <= 0) {
    return { items: [], suppressedCount: 0, selectedOccluded };
  }

  const visible = candidates.filter((c) => c.inViewport && !c.occluded);
  if (visible.length === 0) {
    return { items: [], suppressedCount: candidates.length, selectedOccluded };
  }

  const isNarrow = viewportRect.width < 520;
  const maxBudget =
    options.maxLabels ??
    (isNarrow
      ? options.isRegionalOrZoomed
        ? 10
        : 8
      : options.isRegionalOrZoomed
        ? 20
        : 16);
  const minPinSpacing = isNarrow ? 30 : 22;

  // Priority: selected -> active layer & active region -> largest on-screen extent -> closest depth
  const ranked = [...visible].sort((a, b) => {
    if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
    if (a.isInActiveLayer !== b.isInActiveLayer) {
      return a.isInActiveLayer ? -1 : 1;
    }
    if (a.isInActiveRegion !== b.isInActiveRegion) {
      return a.isInActiveRegion ? -1 : 1;
    }
    // Prefer structures with meaningful screen presence, then closer to camera
    const scoreA = a.screenExtentPx * 1.4 - a.depth * 14;
    const scoreB = b.screenExtentPx * 1.4 - b.depth * 14;
    if (Math.abs(scoreA - scoreB) > 0.25) return scoreB - scoreA;
    return a.key.localeCompare(b.key);
  });

  const chosen: Projected3DLabelCandidate[] = [];
  for (const cand of ranked) {
    if (chosen.length >= maxBudget) break;
    if (!cand.isSelected) {
      // Skip non-active-layer labels unless we have room and no active-layer candidates conflict
      if (!cand.isInActiveLayer) continue;
      // Avoid crowding multiple pins onto the exact same screen pixels
      const tooClose = chosen.some(
        (existing) =>
          Math.hypot(
            existing.screenX - cand.screenX,
            existing.screenY - cand.screenY
          ) < minPinSpacing
      );
      if (tooClose) continue;
    }
    chosen.push(cand);
  }

  if (chosen.length === 0) {
    return {
      items: [],
      suppressedCount: visible.length,
      selectedOccluded,
    };
  }

  const byKey = new Map(chosen.map((c) => [c.key, c]));
  const solverInputs: DiagramLabelInput[] = chosen.map((c) => ({
    id: c.key,
    x: c.screenX,
    y: c.screenY,
    label: c.label,
    isSelected: c.isSelected,
    isHovered: c.isHovered,
  }));

  const solvedList = solveDiagramLabels(solverInputs, viewportRect);

  // Enforce strict non-overlap on desktop & mobile alike (prioritizing selected & higher-ranked)
  const solvedById = new Map(solvedList.map((s) => [s.id, s]));
  const accepted: Solved3DLabelItem[] = [];
  for (const cand of chosen) {
    const solved = solvedById.get(cand.key);
    if (!solved) continue;
    if (
      !cand.isSelected &&
      accepted.some((a) => boxesOverlapSimple(a.solved, solved, 2))
    ) {
      continue;
    }
    const matched = byKey.get(cand.key);
    if (matched) {
      accepted.push({ candidate: matched, solved });
    }
  }

  return {
    items: accepted,
    suppressedCount: Math.max(0, visible.length - accepted.length),
    selectedOccluded,
  };
}
