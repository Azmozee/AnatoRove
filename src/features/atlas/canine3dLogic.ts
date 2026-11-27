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
  hiddenByOtherLayer?: boolean;
}

export interface Solved3DLabelItem {
  candidate: Projected3DLabelCandidate;
  solved: SolvedDiagramLabel;
}

/** Input item for scrollable 2D-style 3D side rails */
export interface RailAnchorInput {
  key: string;
  structureId: string;
  side: Canine3DSide;
  label: string;
  fullName: string;
  layer: DiagramLayer;
  regionId: Canine3DRegionId;
  /** Projected screen X at layout time */
  screenX: number;
  /** Projected screen Y at layout time */
  screenY: number;
  /** Distance from anchor's world bounding box to camera orbit target */
  distToTarget: number;
  /** True when the anchor's screen bounds intersect the viewport */
  inViewport: boolean;
  /** True when inside the slightly expanded hysteresis viewport buffer */
  inBufferedViewport: boolean;
  isSelected: boolean;
}

export interface RailLabelItem {
  key: string;
  structureId: string;
  side: Canine3DSide;
  label: string;
  fullName: string;
  layer: DiagramLayer;
  regionId: Canine3DRegionId;
  railSide: "left" | "right";
  /** Optional absolute Y center when all items fit cleanly without scrolling */
  pinnedY: number | null;
}

export interface RailLayoutResult {
  mode: "overview" | "zoomed" | "isolated";
  left: RailLabelItem[];
  right: RailLabelItem[];
  scrollable: boolean;
  totalActiveLayerCount: number;
  shownCount: number;
  activeKeys: Set<string>;
}

export const ZOOM_REGION_ENTER_RATIO = 1.48;
export const ZOOM_REGION_EXIT_RATIO = 1.3;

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

  const rawJointSets = jointSetsByMeshName.get(meta.nodeName) ?? [];
  const matchingJointSets = rawJointSets.filter((js) => {
    if (!structuresById.has(js.atlasId)) return false;
    if (meta.side === "L" || meta.side === "R") {
      return js.side === meta.side || js.side === "axial";
    }
    return true;
  });

  const sortedJointSets = [...matchingJointSets].sort((a, b) => {
    const ka = `${a.atlasId}::${a.side}`;
    const kb = `${b.atlasId}::${b.side}`;
    const da = jointDistanceByKey?.get(ka);
    const db = jointDistanceByKey?.get(kb);
    if (da !== undefined && db !== undefined && Math.abs(da - db) > 0.005) {
      return da - db;
    }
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

  if (activeLayer === "joints" && jointCandidates.length > 0) {
    const primary = jointCandidates[0];
    const alternatives = [...jointCandidates, ...directCandidates];
    return {
      primary,
      alternatives,
      ambiguous: jointCandidates.length > 1 || directCandidates.length > 0,
      contextOnlyMessage: null,
    };
  }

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

  if (directCandidates.length === 1) {
    return {
      primary: directCandidates[0],
      alternatives: directCandidates,
      ambiguous: false,
      contextOnlyMessage: null,
    };
  }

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

/**
 * Determines whether the camera is in Zoomed Region filtering mode using hysteresis
 * to prevent flickering around the overview <-> zoomed boundary.
 */
export function resolveZoomFilterMode(
  zoomRatio: number,
  wasZoomedMode: boolean,
  isolated: boolean
): "overview" | "zoomed" | "isolated" {
  if (isolated) return "isolated";
  if (wasZoomedMode) {
    return zoomRatio > ZOOM_REGION_EXIT_RATIO ? "zoomed" : "overview";
  }
  return zoomRatio >= ZOOM_REGION_ENTER_RATIO ? "zoomed" : "overview";
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Isotonic vertical spreading identical in spirit to labelSolver.ts's spreadColumnY:
 * keeps non-scrolling rail pills as close as possible to their natural pin Y with zero overlap.
 */
function spreadRailY(
  targets: number[],
  minY: number,
  maxY: number,
  step: number
): number[] {
  const n = targets.length;
  if (n === 0) return [];
  if (n === 1) return [clamp(targets[0], minY, maxY)];

  const avail = Math.max(0, maxY - minY);
  const effStep = Math.min(step, avail / Math.max(n - 1, 1));
  const ys = targets.map((t) => clamp(t, minY, maxY));

  for (let pass = 0; pass < 14; pass++) {
    for (let i = 1; i < n; i++) {
      if (ys[i] - ys[i - 1] < effStep) {
        const mid = (ys[i] + ys[i - 1]) / 2;
        ys[i - 1] = mid - effStep / 2;
        ys[i] = mid + effStep / 2;
      }
    }
    if (ys[0] < minY) {
      ys[0] = minY;
      for (let i = 1; i < n; i++) {
        if (ys[i] < ys[i - 1] + effStep) ys[i] = ys[i - 1] + effStep;
      }
    }
    if (ys[n - 1] > maxY) {
      ys[n - 1] = maxY;
      for (let i = n - 2; i >= 0; i--) {
        if (ys[i] > ys[i + 1] - effStep) ys[i] = ys[i + 1] - effStep;
      }
    }
  }
  return ys.map((y) => Math.round(y * 10) / 10);
}

/**
 * Builds the 2D-style Left & Right side rail layout for 3D anatomy labels.
 *
 * Rules:
 * - Overview mode: includes EVERY mapped structure for the active layer (Bones / Joints / Muscles),
 *   grouped by structure & L/R side. Never drops names due to a hard count cap; rails scroll when
 *   labels exceed the viewport height.
 * - Zoomed Region mode: automatically filters to structures inside the viewport and within the
 *   camera focus radius (with hysteresis against previousActiveKeys to avoid pan/zoom flicker).
 * - Isolated mode: shows only the isolated selected structure(s).
 * - Preserves previous left/right rail assignment when `preserveRailSides` is provided so labels
 *   remain visually stable while reading or panning.
 */
export function build3DRailLayout(
  anchors: RailAnchorInput[],
  options: {
    viewportWidth: number;
    viewportHeight: number;
    zoomRatio: number;
    focusRadius: number;
    wasZoomedMode: boolean;
    isolated: boolean;
    /** Optional camera orbit target Z coordinate in glTF space (-Z = dog's Left, +Z = dog's Right) */
    focusTargetZ?: number;
    previousActiveKeys?: Set<string> | null;
    previousRailSideByKey?: Map<string, "left" | "right"> | null;
  }
): RailLayoutResult {
  const mode = resolveZoomFilterMode(
    options.zoomRatio,
    options.wasZoomedMode,
    options.isolated
  );
  const totalActiveLayerCount = anchors.length;

  let included: RailAnchorInput[];
  if (mode === "isolated") {
    included = anchors.filter((a) => a.isSelected);
    if (included.length === 0) included = anchors.slice(0, 1);
  } else if (mode === "zoomed") {
    const enterRadius = Math.max(0.06, options.focusRadius * 1.12);
    const keepRadius = Math.max(0.08, options.focusRadius * 1.38);
    const prev = options.previousActiveKeys ?? null;
    const focusZ = options.focusTargetZ ?? 0;
    // When focused clearly on one lateral side (-Z = Left, +Z = Right), exclude contralateral limb structures
    const focusedLateralSide: "L" | "R" | null =
      focusZ < -0.025 ? "L" : focusZ > 0.025 ? "R" : null;

    included = anchors.filter((a) => {
      if (a.isSelected && a.inBufferedViewport) return true;
      if (
        focusedLateralSide &&
        (a.side === "L" || a.side === "R") &&
        a.side !== focusedLateralSide
      ) {
        return false;
      }
      const wasActive = Boolean(prev && prev.has(a.key));
      if (wasActive) {
        return a.inBufferedViewport && a.distToTarget <= keepRadius;
      }
      return a.inViewport && a.distToTarget <= enterRadius;
    });

    // If camera is zoomed tightly on empty space or a large bone whose center is just outside enterRadius,
    // gracefully fall back to any structure whose geometry is in the viewport closest to the focus target.
    if (included.length === 0) {
      included = [...anchors]
        .filter((a) => a.inBufferedViewport)
        .sort((a, b) => a.distToTarget - b.distToTarget)
        .slice(0, 16);
    }
  } else {
    // Overview mode: ALL mapped structures for the active layer!
    included = [...anchors];
  }

  const centerX = options.viewportWidth * 0.5;
  const prevSides = options.previousRailSideByKey ?? null;
  const leftRaw: RailAnchorInput[] = [];
  const rightRaw: RailAnchorInput[] = [];

  for (const item of included) {
    const remembered = prevSides?.get(item.key);
    if (remembered === "left") {
      leftRaw.push(item);
    } else if (remembered === "right") {
      rightRaw.push(item);
    } else if (item.screenX < centerX) {
      leftRaw.push(item);
    } else {
      rightRaw.push(item);
    }
  }

  // Rebalance heavily skewed rails only when building a fresh side assignment
  // (keeps both rails balanced like 2D DiagramStage margin rails)
  if (!prevSides || prevSides.size === 0) {
    const maxDiff = Math.max(2, Math.ceil(included.length * 0.14));
    while (leftRaw.length - rightRaw.length > maxDiff) {
      leftRaw.sort((a, b) => b.screenX - a.screenX || a.screenY - b.screenY);
      rightRaw.push(leftRaw.shift()!);
    }
    while (rightRaw.length - leftRaw.length > maxDiff) {
      rightRaw.sort((a, b) => a.screenX - b.screenX || a.screenY - b.screenY);
      leftRaw.push(rightRaw.shift()!);
    }
  }

  // Sort top-to-bottom by screenY (tie-break alphabetically for deterministic stability)
  leftRaw.sort(
    (a, b) =>
      Math.round(a.screenY / 4) - Math.round(b.screenY / 4) ||
      a.label.localeCompare(b.label)
  );
  rightRaw.sort(
    (a, b) =>
      Math.round(a.screenY / 4) - Math.round(b.screenY / 4) ||
      a.label.localeCompare(b.label)
  );

  const isNarrow = options.viewportWidth < 520;
  const pillH = isNarrow ? 21 : 23;
  const rowGap = isNarrow ? 3 : 4;
  const stepY = pillH + rowGap;
  const padY = 8;
  const maxFitPerRail = Math.max(
    1,
    Math.floor((Math.max(120, options.viewportHeight) - padY * 2 + rowGap) / stepY)
  );
  const scrollable =
    leftRaw.length > maxFitPerRail || rightRaw.length > maxFitPerRail;

  let leftPinned: number[] | null = null;
  let rightPinned: number[] | null = null;
  if (!scrollable) {
    const minY = padY + pillH / 2;
    const maxY = Math.max(minY, options.viewportHeight - padY - pillH / 2);
    leftPinned = spreadRailY(
      leftRaw.map((i) => i.screenY),
      minY,
      maxY,
      stepY
    );
    rightPinned = spreadRailY(
      rightRaw.map((i) => i.screenY),
      minY,
      maxY,
      stepY
    );
  }

  const left: RailLabelItem[] = leftRaw.map((item, idx) => ({
    key: item.key,
    structureId: item.structureId,
    side: item.side,
    label: item.label,
    fullName: item.fullName,
    layer: item.layer,
    regionId: item.regionId,
    railSide: "left",
    pinnedY: leftPinned ? leftPinned[idx] : null,
  }));

  const right: RailLabelItem[] = rightRaw.map((item, idx) => ({
    key: item.key,
    structureId: item.structureId,
    side: item.side,
    label: item.label,
    fullName: item.fullName,
    layer: item.layer,
    regionId: item.regionId,
    railSide: "right",
    pinnedY: rightPinned ? rightPinned[idx] : null,
  }));

  return {
    mode,
    left,
    right,
    scrollable,
    totalActiveLayerCount,
    shownCount: included.length,
    activeKeys: new Set(included.map((i) => i.key)),
  };
}

/**
 * Builds crisp 2D-style angled elbow SVG polyline points connecting a projected 3D surface pin
 * to the inner edge of its rail callout pill (matches labelSolver.ts).
 */
export function buildRailLeaderPoints(
  pinX: number,
  pinY: number,
  pillEdgeX: number,
  pillMidY: number,
  railSide: "left" | "right"
): string {
  const dx = pillEdgeX - pinX;
  const dy = pillMidY - pinY;
  const rx1 = Math.round(pinX * 10) / 10;
  const ry1 = Math.round(pinY * 10) / 10;
  const rx2 = Math.round(pillEdgeX * 10) / 10;
  const ry2 = Math.round(pillMidY * 10) / 10;

  if (Math.abs(dy) < 5 || Math.abs(dx) < 16) {
    return `${rx1},${ry1} ${rx2},${ry2}`;
  }
  const stub = Math.min(14, Math.abs(dx) * 0.35);
  const kneeX =
    railSide === "left"
      ? Math.round((pillEdgeX + stub) * 10) / 10
      : Math.round((pillEdgeX - stub) * 10) / 10;
  return `${rx1},${ry1} ${kneeX},${ry2} ${rx2},${ry2}`;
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
 * Legacy helper retained for compatibility with direct collision-solving tests.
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

  const ranked = [...visible].sort((a, b) => {
    if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
    if (a.isInActiveLayer !== b.isInActiveLayer) {
      return a.isInActiveLayer ? -1 : 1;
    }
    if (a.isInActiveRegion !== b.isInActiveRegion) {
      return a.isInActiveRegion ? -1 : 1;
    }
    const scoreA = a.screenExtentPx * 1.4 - a.depth * 14;
    const scoreB = b.screenExtentPx * 1.4 - b.depth * 14;
    if (Math.abs(scoreA - scoreB) > 0.25) return scoreB - scoreA;
    return a.key.localeCompare(b.key);
  });

  const chosen: Projected3DLabelCandidate[] = [];
  for (const cand of ranked) {
    if (chosen.length >= maxBudget) break;
    if (!cand.isSelected) {
      if (!cand.isInActiveLayer) continue;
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
