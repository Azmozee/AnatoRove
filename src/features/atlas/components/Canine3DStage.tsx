"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type {
  Canine3DCatalog,
  Canine3DJointSet,
  Canine3DRegionId,
  Canine3DSide,
} from "@/domain/anatomy/canine3dTypes";
import type {
  AnatomyStructure,
  DiagramLayer,
} from "@/domain/anatomy/types";
import { useTheme } from "@/features/theme/ThemeProvider";
import {
  buildJointSetsByMeshIndex,
  format3DCalloutLabel,
  formatSideBadge,
  layerForStructureType,
  parseGlbNodeMetadata,
  preferredRegionForStructure,
  resolveMeshClickSelection,
  selectAndSolve3DLabels,
  type ParsedGlbNodeMetadata,
  type Projected3DLabelCandidate,
  type SelectionCandidate,
  type Solved3DLabelItem,
} from "../canine3dLogic";
import {
  AlertTriangleIcon,
  EyeIcon,
  ResetIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "./BrandIcons";
import { Canine3DCalloutOverlay } from "./Canine3DCalloutOverlay";
import { Canine3DCreditsModal } from "./Canine3DCreditsModal";

export interface Canine3DStageProps {
  activeLayer: DiagramLayer;
  activeRegionId: Canine3DRegionId;
  onActiveRegionChange: (regionId: Canine3DRegionId) => void;
  selectedStructureId: string | null;
  selectedSide: Canine3DSide | null;
  onSelectStructure: (
    structureId: string,
    side: Canine3DSide | null,
    fromCanvasOrLabel?: boolean
  ) => void;
  onLayerChange: (layer: DiagramLayer) => void;
  onSwitchTo2D: () => void;
  structuresById: Map<string, AnatomyStructure>;
  hideLabels: boolean;
  onToggleHideLabels: () => void;
  focusRequestNonce: number;
  compactMobile?: boolean;
  catalog: Canine3DCatalog | null;
  onCatalogLoaded: (catalog: Canine3DCatalog) => void;
  highlightedPartObjectNames?: string[] | null;
}

interface SurfaceSample {
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

interface MeshDescriptor {
  mesh: THREE.Mesh;
  meta: ParsedGlbNodeMetadata;
  originalMaterial: THREE.Material | THREE.Material[];
  worldBox: THREE.Box3;
  worldCenter: THREE.Vector3;
  worldRadius: number;
  samples: SurfaceSample[];
}

interface AnchorGroup {
  key: string;
  structureId: string;
  side: Canine3DSide;
  label: string;
  fullName: string;
  layer: DiagramLayer;
  regionId: Canine3DRegionId;
  meshes: MeshDescriptor[];
  worldBox: THREE.Box3;
  worldCenter: THREE.Vector3;
  worldRadius: number;
  samples: SurfaceSample[];
  isPrimaryForMeshes: boolean;
}

interface LoadedRegionScene {
  regionId: Canine3DRegionId;
  root: THREE.Group;
  descriptors: MeshDescriptor[];
  descriptorsByName: Map<string, MeshDescriptor>;
  anchorGroups: AnchorGroup[];
  anchorByKey: Map<string, AnchorGroup>;
  bounds: THREE.Box3;
  boundsCenter: THREE.Vector3;
  boundsRadius: number;
}

interface CameraAnimation {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startTime: number;
  durationMs: number;
}

let cachedCatalogPromise: Promise<Canine3DCatalog> | null = null;

function fetchCanine3DCatalog(): Promise<Canine3DCatalog> {
  if (!cachedCatalogPromise) {
    cachedCatalogPromise = fetch("/api/models/canine")
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Catalog request failed (${res.status})`);
        }
        return res.json() as Promise<Canine3DCatalog>;
      })
      .catch((err) => {
        cachedCatalogPromise = null;
        throw err;
      });
  }
  return cachedCatalogPromise;
}

/**
 * Extracts up to 9 real surface vertices (with world normals) directly from a mesh's
 * BufferGeometry so every 3D callout pin sits strictly on the actual 3D mesh surface.
 */
function sampleMeshSurfacePoints(
  mesh: THREE.Mesh,
  worldBox: THREE.Box3
): SurfaceSample[] {
  const geom = mesh.geometry;
  const pos = geom.attributes.position;
  if (!pos || pos.count === 0) {
    const fallbackCenter = worldBox.getCenter(new THREE.Vector3());
    return [{ point: fallbackCenter, normal: new THREE.Vector3(0, 1, 0) }];
  }

  if (!geom.attributes.normal) {
    geom.computeVertexNormals();
  }
  const norm = geom.attributes.normal;
  const center = worldBox.getCenter(new THREE.Vector3());

  const matWorld = mesh.matrixWorld;
  const normalMat = new THREE.Matrix3().getNormalMatrix(matWorld);
  const v = new THREE.Vector3();

  const stride = Math.max(1, Math.floor(pos.count / 240));

  let closestIdx = 0;
  let closestDistSq = Number.POSITIVE_INFINITY;
  let minXIdx = 0,
    maxXIdx = 0,
    minYIdx = 0,
    maxYIdx = 0,
    minZIdx = 0,
    maxZIdx = 0;
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;

  for (let i = 0; i < pos.count; i += stride) {
    v.fromBufferAttribute(pos, i).applyMatrix4(matWorld);
    const dSq = v.distanceToSquared(center);
    if (dSq < closestDistSq) {
      closestDistSq = dSq;
      closestIdx = i;
    }
    if (v.x < minX) {
      minX = v.x;
      minXIdx = i;
    }
    if (v.x > maxX) {
      maxX = v.x;
      maxXIdx = i;
    }
    if (v.y < minY) {
      minY = v.y;
      minYIdx = i;
    }
    if (v.y > maxY) {
      maxY = v.y;
      maxYIdx = i;
    }
    if (v.z < minZ) {
      minZ = v.z;
      minZIdx = i;
    }
    if (v.z > maxZ) {
      maxZ = v.z;
      maxZIdx = i;
    }
  }

  const pickIndices = Array.from(
    new Set([
      closestIdx,
      minZIdx,
      maxZIdx,
      maxYIdx,
      minYIdx,
      maxXIdx,
      minXIdx,
      Math.floor(pos.count * 0.33),
      Math.floor(pos.count * 0.67),
    ])
  ).filter((idx) => idx >= 0 && idx < pos.count);

  const samples: SurfaceSample[] = [];
  for (const idx of pickIndices) {
    const pt = new THREE.Vector3().fromBufferAttribute(pos, idx).applyMatrix4(matWorld);
    const nv = norm
      ? new THREE.Vector3()
          .fromBufferAttribute(norm, idx)
          .applyMatrix3(normalMat)
          .normalize()
      : pt.clone().sub(center).normalize();
    if (nv.lengthSq() < 1e-6) nv.set(0, 1, 0);
    samples.push({ point: pt, normal: nv });
  }

  return samples;
}

/**
 * Computes surface anchor samples right at the articulating interface of a joint set.
 */
function sampleJointInterfacePoints(members: MeshDescriptor[]): SurfaceSample[] {
  if (members.length === 0) return [];
  if (members.length === 1) return members[0].samples.slice(0, 5);

  // Pick the pair of member meshes whose centers are closest (or first two distinct meshes)
  let bestA = members[0];
  let bestB = members[1];
  let bestPairDist = bestA.worldCenter.distanceTo(bestB.worldCenter);

  const limit = Math.min(members.length, 10);
  for (let i = 0; i < limit; i++) {
    for (let j = i + 1; j < limit; j++) {
      const d = members[i].worldCenter.distanceTo(members[j].worldCenter);
      if (d > 0.002 && d < bestPairDist) {
        bestPairDist = d;
        bestA = members[i];
        bestB = members[j];
      }
    }
  }

  // Collect surface points from A closest to B's center and from B closest to A's center
  const aSorted = [...bestA.samples].sort(
    (s1, s2) =>
      s1.point.distanceToSquared(bestB.worldCenter) -
      s2.point.distanceToSquared(bestB.worldCenter)
  );
  const bSorted = [...bestB.samples].sort(
    (s1, s2) =>
      s1.point.distanceToSquared(bestA.worldCenter) -
      s2.point.distanceToSquared(bestA.worldCenter)
  );

  const combined: SurfaceSample[] = [];
  for (let i = 0; i < 3; i++) {
    if (aSorted[i]) combined.push(aSorted[i]);
    if (bSorted[i]) combined.push(bSorted[i]);
  }
  return combined.length > 0 ? combined : members[0].samples.slice(0, 5);
}

function buildLoadedRegionScene(
  regionId: Canine3DRegionId,
  root: THREE.Group,
  catalog: Canine3DCatalog,
  structuresById: Map<string, AnatomyStructure>
): LoadedRegionScene {
  root.updateMatrixWorld(true);

  const descriptors: MeshDescriptor[] = [];
  const descriptorsByName = new Map<string, MeshDescriptor>();
  const sceneBounds = new THREE.Box3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry.computeBoundingBox();
    obj.geometry.computeBoundingSphere();
    const worldBox = new THREE.Box3().setFromObject(obj);
    if (worldBox.isEmpty()) return;

    const worldCenter = worldBox.getCenter(new THREE.Vector3());
    const worldRadius = worldBox.getSize(new THREE.Vector3()).length() * 0.5;
    const meta = parseGlbNodeMetadata(
      obj.name,
      obj.userData as Record<string, unknown>,
      catalog
    );
    const samples = sampleMeshSurfacePoints(obj, worldBox);

    const desc: MeshDescriptor = {
      mesh: obj,
      meta,
      originalMaterial: obj.material,
      worldBox,
      worldCenter,
      worldRadius,
      samples,
    };
    descriptors.push(desc);
    descriptorsByName.set(obj.name, desc);
    sceneBounds.union(worldBox);
  });

  // Group Bones & Muscles by (structureId, side)
  const rawGroups = new Map<
    string,
    {
      structureId: string;
      side: Canine3DSide;
      meshes: MeshDescriptor[];
      isPrimary: boolean;
    }
  >();

  for (const desc of descriptors) {
    for (const atlasId of desc.meta.atlasIds) {
      if (!structuresById.has(atlasId)) continue;
      const key = `${atlasId}::${desc.meta.side}`;
      const existing = rawGroups.get(key);
      const isPrimaryHere = desc.meta.primaryAtlasId === atlasId;
      if (existing) {
        existing.meshes.push(desc);
        if (isPrimaryHere) existing.isPrimary = true;
      } else {
        rawGroups.set(key, {
          structureId: atlasId,
          side: desc.meta.side,
          meshes: [desc],
          isPrimary: isPrimaryHere,
        });
      }
    }
  }

  const anchorGroups: AnchorGroup[] = [];
  const anchorByKey = new Map<string, AnchorGroup>();

  for (const [key, grp] of rawGroups.entries()) {
    const st = structuresById.get(grp.structureId);
    if (!st) continue;
    const box = new THREE.Box3();
    for (const m of grp.meshes) box.union(m.worldBox);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() * 0.5;

    // Pick representative surface samples from the mesh closest to the group's center
    // plus lateral/dorsal extremes for reliable unoccluded surface anchoring
    const sortedMeshes = [...grp.meshes].sort(
      (a, b) =>
        a.worldCenter.distanceToSquared(center) -
        b.worldCenter.distanceToSquared(center)
    );
    const primaryMesh = sortedMeshes[0];
    const samples: SurfaceSample[] = [...primaryMesh.samples.slice(0, 6)];
    if (sortedMeshes.length > 1) {
      samples.push(sortedMeshes[1].samples[0]);
      const lastMesh = sortedMeshes[sortedMeshes.length - 1];
      if (lastMesh !== sortedMeshes[1]) {
        samples.push(lastMesh.samples[0]);
      }
    }

    const anchor: AnchorGroup = {
      key,
      structureId: st.id,
      side: grp.side,
      label: format3DCalloutLabel(st.name, grp.side),
      fullName: st.name,
      layer: layerForStructureType(st.type),
      regionId: primaryMesh.meta.regionId,
      meshes: grp.meshes,
      worldBox: box,
      worldCenter: center,
      worldRadius: radius,
      samples,
      isPrimaryForMeshes: grp.isPrimary,
    };
    anchorGroups.push(anchor);
    anchorByKey.set(key, anchor);
  }

  // Add Joint Sets from joint-sets.csv (preserving exact sidedness & participating meshes)
  for (const js of catalog.jointSets) {
    const st = structuresById.get(js.atlasId);
    if (!st) continue;
    const memberDescs: MeshDescriptor[] = [];
    for (const memberName of js.members) {
      const desc = descriptorsByName.get(memberName);
      if (desc) memberDescs.push(desc);
    }
    if (memberDescs.length === 0) continue;

    const key = `${js.atlasId}::${js.side}`;
    const box = new THREE.Box3();
    for (const m of memberDescs) box.union(m.worldBox);
    const samples = sampleJointInterfacePoints(memberDescs);
    const anchorCenter =
      samples[0]?.point.clone() ?? box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() * 0.5;

    const anchor: AnchorGroup = {
      key,
      structureId: st.id,
      side: js.side,
      label: format3DCalloutLabel(st.name, js.side),
      fullName: st.name,
      layer: "joints",
      regionId: js.regionId,
      meshes: memberDescs,
      worldBox: box,
      worldCenter: anchorCenter,
      worldRadius: radius,
      samples,
      isPrimaryForMeshes: true,
    };
    anchorGroups.push(anchor);
    anchorByKey.set(key, anchor);
  }

  const boundsCenter = sceneBounds.isEmpty()
    ? new THREE.Vector3(-0.1, 0.36, 0)
    : sceneBounds.getCenter(new THREE.Vector3());
  const boundsRadius = sceneBounds.isEmpty()
    ? 0.72
    : sceneBounds.getSize(new THREE.Vector3()).length() * 0.5;

  return {
    regionId,
    root,
    descriptors,
    descriptorsByName,
    anchorGroups,
    anchorByKey,
    bounds: sceneBounds,
    boundsCenter,
    boundsRadius,
  };
}

function disposeSceneObject(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m?.dispose();
      }
    }
  });
}

export function Canine3DStage({
  activeLayer,
  activeRegionId,
  onActiveRegionChange,
  selectedStructureId,
  selectedSide,
  onSelectStructure,
  onLayerChange,
  onSwitchTo2D,
  structuresById,
  hideLabels,
  onToggleHideLabels,
  focusRequestNonce,
  compactMobile = false,
  catalog,
  onCatalogLoaded,
  highlightedPartObjectNames = null,
}: Canine3DStageProps) {
  const { theme } = useTheme();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 640, height: 440 });
  const [loadingText, setLoadingText] = useState<string | null>(
    "Loading 3D canine catalog…"
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [showDewclawVariant, setShowDewclawVariant] = useState(true);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [disambiguation, setDisambiguation] = useState<{
    meshName: string;
    candidates: SelectionCandidate[];
  } | null>(null);
  const [contextNotice, setContextNotice] = useState<string | null>(null);
  const [solvedLabels, setSolvedLabels] = useState<Solved3DLabelItem[]>([]);
  const [occlusionHint, setOcclusionHint] = useState<{
    structureName: string;
    side: Canine3DSide | null;
    blockedByMuscles: boolean;
  } | null>(null);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [sceneReadyNonce, setSceneReadyNonce] = useState(0);

  // Three.js imperative refs (never trigger per-mesh React renders!)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const lightsRef = useRef<{
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
  } | null>(null);
  const sharedMaterialsRef = useRef<{
    selectedBone: THREE.MeshStandardMaterial;
    selectedJoint: THREE.MeshStandardMaterial;
    selectedMuscle: THREE.MeshStandardMaterial;
    partCandidate: THREE.MeshStandardMaterial;
    hovered: THREE.MeshStandardMaterial;
  } | null>(null);
  const loadedRegionsRef = useRef<Map<Canine3DRegionId, LoadedRegionScene>>(
    new Map()
  );
  const activeLoadedRef = useRef<LoadedRegionScene | null>(null);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const cameraAnimRef = useRef<CameraAnimation | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const dirtyRef = useRef<boolean>(false);
  const lastCamPosRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const lastCamTargetRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const baseDistanceRef = useRef<number>(1.55);
  const defaultCameraPoseRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    pos: new THREE.Vector3(-0.1, 0.44, -1.55),
    target: new THREE.Vector3(-0.1, 0.36, 0),
  });
  const labelTimerRef = useRef<number>(0);

  // Latest React state refs for imperative Three.js handlers
  const propsRef = useRef({
    activeLayer,
    activeRegionId,
    selectedStructureId,
    selectedSide,
    hideLabels,
    isolated,
    showDewclawVariant,
    hoveredKey,
    viewportSize,
    catalog,
    structuresById,
    highlightedPartObjectNames,
  });
  propsRef.current = {
    activeLayer,
    activeRegionId,
    selectedStructureId,
    selectedSide,
    hideLabels,
    isolated,
    showDewclawVariant,
    hoveredKey,
    viewportSize,
    catalog,
    structuresById,
    highlightedPartObjectNames,
  };

  const jointSetsByMeshName = useMemo(
    () =>
      catalog ? buildJointSetsByMeshIndex(catalog.jointSets) : new Map<string, Canine3DJointSet[]>(),
    [catalog]
  );
  const jointSetsByMeshRef = useRef(jointSetsByMeshName);
  jointSetsByMeshRef.current = jointSetsByMeshName;

  // Reusable scratch vectors for zero-GC projection loop
  const scratchVecRef = useRef({
    v1: new THREE.Vector3(),
    v2: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    corners: Array.from({ length: 8 }, () => new THREE.Vector3()),
  });

  // Compute which AnchorGroup matches the current selection (honoring L/R side!)
  const resolveSelectedAnchorGroup = useCallback(
    (
      loaded: LoadedRegionScene | null,
      structureId: string | null,
      side: Canine3DSide | null,
      cameraPos?: THREE.Vector3
    ): AnchorGroup | null => {
      if (!loaded || !structureId) return null;
      if (side) {
        const exact = loaded.anchorByKey.get(`${structureId}::${side}`);
        if (exact) return exact;
      }
      const matches = loaded.anchorGroups.filter(
        (g) => g.structureId === structureId
      );
      if (matches.length === 0) return null;
      if (matches.length === 1) return matches[0];
      // Bilateral structure with no explicit side: prefer side closest to camera (default L on left-lateral)
      if (cameraPos) {
        return [...matches].sort(
          (a, b) =>
            a.worldCenter.distanceToSquared(cameraPos) -
            b.worldCenter.distanceToSquared(cameraPos)
        )[0];
      }
      return matches.find((m) => m.side === "L") ?? matches[0];
    },
    []
  );

  // Project visible surface anchors -> raycast occlusion -> solveDiagramLabels()
  const recomputeProjectedLabels = useCallback(() => {
    const loaded = activeLoadedRef.current;
    const camera = cameraRef.current;
    const {
      activeLayer: layer,
      activeRegionId: regionId,
      selectedStructureId: selId,
      selectedSide: selSide,
      hideLabels: labelsHidden,
      isolated: isIsolated,
      hoveredKey: hovKey,
      viewportSize: vp,
      structuresById: byId,
    } = propsRef.current;

    if (!loaded || !camera || vp.width <= 0 || vp.height <= 0) {
      setSolvedLabels((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    camera.updateMatrixWorld();
    const camPos = camera.position;
    const raycaster = raycasterRef.current;
    const { v1, dir, corners } = scratchVecRef.current;

    // Collect currently visible meshes for occlusion checks and compute tight visible dog screen box
    const visibleDescriptors: MeshDescriptor[] = [];
    const visibleBounds = new THREE.Box3();
    for (const d of loaded.descriptors) {
      if (d.mesh.visible) {
        visibleDescriptors.push(d);
        visibleBounds.union(d.worldBox);
      }
    }

    let plateLeft = vp.width * 0.18;
    let plateRight = vp.width * 0.82;
    let plateTop = vp.height * 0.1;
    let plateBottom = vp.height * 0.9;

    if (!visibleBounds.isEmpty()) {
      const min = visibleBounds.min;
      const max = visibleBounds.max;
      corners[0].set(min.x, min.y, min.z);
      corners[1].set(min.x, min.y, max.z);
      corners[2].set(min.x, max.y, min.z);
      corners[3].set(min.x, max.y, max.z);
      corners[4].set(max.x, min.y, min.z);
      corners[5].set(max.x, min.y, max.z);
      corners[6].set(max.x, max.y, min.z);
      corners[7].set(max.x, max.y, max.z);

      let minSx = vp.width;
      let maxSx = 0;
      let minSy = vp.height;
      let maxSy = 0;
      let anyInFront = false;
      for (let i = 0; i < 8; i++) {
        v1.copy(corners[i]).project(camera);
        if (v1.z <= 1) {
          anyInFront = true;
          const sx = (v1.x * 0.5 + 0.5) * vp.width;
          const sy = (-v1.y * 0.5 + 0.5) * vp.height;
          if (sx < minSx) minSx = sx;
          if (sx > maxSx) maxSx = sx;
          if (sy < minSy) minSy = sy;
          if (sy > maxSy) maxSy = sy;
        }
      }
      if (anyInFront && maxSx > minSx && maxSy > minSy) {
        plateLeft = Math.max(0, minSx);
        plateRight = Math.min(vp.width, maxSx);
        plateTop = Math.max(0, minSy);
        plateBottom = Math.min(vp.height, maxSy);
      }
    }

    // Determine exact selected anchor group(s)
    const selectedAnchor = resolveSelectedAnchorGroup(
      loaded,
      selId,
      selSide,
      camPos
    );

    // Helper: fast occlusion test for a single 3D surface point against visible meshes not in ownSet
    const testSurfaceOcclusion = (
      samplePoint: THREE.Vector3,
      ownMeshes: Set<THREE.Mesh>
    ): { occluded: boolean; blockerLayer: "Bones" | "Muscles" | null } => {
      dir.copy(samplePoint).sub(camPos);
      const dist = dir.length();
      if (dist < 0.01) return { occluded: false, blockerLayer: null };
      dir.divideScalar(dist);

      raycaster.ray.set(camPos, dir);
      raycaster.near = 0.005;
      raycaster.far = Math.max(0.01, dist - 0.008);

      // Bounding-box pre-filter keeps raycasting blazing fast (<1 ms!)
      const candidates: MeshDescriptor[] = [];
      for (let i = 0; i < visibleDescriptors.length; i++) {
        const d = visibleDescriptors[i];
        if (ownMeshes.has(d.mesh)) continue;
        if (raycaster.ray.intersectsBox(d.worldBox)) {
          candidates.push(d);
        }
      }
      if (candidates.length === 0) {
        return { occluded: false, blockerLayer: null };
      }

      const meshes = candidates.map((c) => c.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length === 0) {
        return { occluded: false, blockerLayer: null };
      }

      const firstHitMesh = hits[0].object as THREE.Mesh;
      const blocker = candidates.find((c) => c.mesh === firstHitMesh);
      return {
        occluded: true,
        blockerLayer: blocker?.meta.layer ?? null,
      };
    };

    // Check if selected structure is hidden behind another layer or occluded
    let nextOcclusionHint: {
      structureName: string;
      side: Canine3DSide | null;
      blockedByMuscles: boolean;
    } | null = null;

    if (selectedAnchor) {
      const anyMeshVisible = selectedAnchor.meshes.some((m) => m.mesh.visible);
      const st = byId.get(selectedAnchor.structureId);
      if (!anyMeshVisible && st) {
        nextOcclusionHint = {
          structureName: st.name,
          side: selectedAnchor.side,
          blockedByMuscles: st.type === "muscle" && layer !== "muscles",
        };
      }
    }

    // If labels are hidden, only compute selected occlusion hint (keep all pills/leaders hidden!)
    if (labelsHidden) {
      if (selectedAnchor && !nextOcclusionHint) {
        const ownSet = new Set(selectedAnchor.meshes.map((m) => m.mesh));
        let anyClear = false;
        let blockedByMuscles = false;
        for (const s of selectedAnchor.samples.slice(0, 6)) {
          const res = testSurfaceOcclusion(s.point, ownSet);
          if (!res.occluded) {
            anyClear = true;
            break;
          }
          if (res.blockerLayer === "Muscles") blockedByMuscles = true;
        }
        if (!anyClear && !isIsolated) {
          nextOcclusionHint = {
            structureName: selectedAnchor.fullName,
            side: selectedAnchor.side,
            blockedByMuscles,
          };
        }
      }
      setOcclusionHint((prev) =>
        prev?.structureName === nextOcclusionHint?.structureName &&
        prev?.side === nextOcclusionHint?.side &&
        prev?.blockedByMuscles === nextOcclusionHint?.blockedByMuscles
          ? prev
          : nextOcclusionHint
      );
      setSolvedLabels((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    // Pre-filter anchor groups before raycasting so we never raycast hundreds of distant/hidden structures
    const fovFactor =
      vp.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));

    interface PreCandidate {
      anchor: AnchorGroup;
      isSelected: boolean;
      isHovered: boolean;
      isInActiveLayer: boolean;
      isInActiveRegion: boolean;
      depth: number;
      screenExtentPx: number;
    }

    const preList: PreCandidate[] = [];
    for (const anchor of loaded.anchorGroups) {
      const isSelected = Boolean(
        selectedAnchor && anchor.key === selectedAnchor.key
      );
      const isHovered = hovKey === anchor.key;
      const isInActiveLayer = anchor.layer === layer;

      // Skip secondary aggregate group labels (like Carpus/Tarsus/Cervical vertebrae) unless selected
      if (!isSelected && !anchor.isPrimaryForMeshes) continue;
      // Only consider active layer (plus selected/hovered structure)
      if (!isInActiveLayer && !isSelected && !isHovered) continue;
      // Must have at least one visible mesh in the scene
      if (!anchor.meshes.some((m) => m.mesh.visible)) continue;

      const depth = anchor.worldCenter.distanceTo(camPos);
      if (depth < 0.02) continue;

      // Quick frustum check on center
      v1.copy(anchor.worldCenter).project(camera);
      if (v1.z < -1 || v1.z > 1) continue;
      const sx = (v1.x * 0.5 + 0.5) * vp.width;
      const sy = (-v1.y * 0.5 + 0.5) * vp.height;
      const pad = 60;
      if (
        sx < -pad ||
        sx > vp.width + pad ||
        sy < -pad ||
        sy > vp.height + pad
      ) {
        continue;
      }

      const screenExtentPx = (anchor.worldRadius / Math.max(depth, 0.05)) * fovFactor;
      preList.push({
        anchor,
        isSelected,
        isHovered,
        isInActiveLayer,
        isInActiveRegion:
          regionId === "overview" || anchor.regionId === regionId,
        depth,
        screenExtentPx,
      });
    }

    // Rank pre-candidates and occlusion-test ONLY the top ~34 so frame times stay <2ms!
    preList.sort((a, b) => {
      if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
      if (a.isHovered !== b.isHovered) return a.isHovered ? -1 : 1;
      const scoreA = a.screenExtentPx * 1.4 - a.depth * 14;
      const scoreB = b.screenExtentPx * 1.4 - b.depth * 14;
      return scoreB - scoreA;
    });

    const maxToRaycast = isIsolated ? 8 : 34;
    const projectedCandidates: Projected3DLabelCandidate[] = [];

    for (const item of preList.slice(0, maxToRaycast)) {
      const { anchor } = item;
      const ownSet = new Set(anchor.meshes.map((m) => m.mesh));

      // Order surface samples: prefer front-facing vertices toward the camera
      const rankedSamples = anchor.samples
        .map((s) => {
          dir.copy(camPos).sub(s.point).normalize();
          const facing = s.normal.dot(dir);
          const dist = s.point.distanceTo(camPos);
          return { sample: s, facing, dist };
        })
        .sort((a, b) => b.facing - a.facing || a.dist - b.dist);

      let chosenScreenX = 0;
      let chosenScreenY = 0;
      let chosenDepth = item.depth;
      let inViewport = false;
      let occluded = true;
      let blockedByMuscles = false;

      const maxSampleTries = item.isSelected ? Math.min(8, rankedSamples.length) : Math.min(3, rankedSamples.length);

      for (let i = 0; i < maxSampleTries; i++) {
        const s = rankedSamples[i].sample;
        v1.copy(s.point).project(camera);
        if (v1.z < -1 || v1.z > 1) continue;
        const sx = Math.round(((v1.x * 0.5 + 0.5) * vp.width) * 10) / 10;
        const sy = Math.round(((-v1.y * 0.5 + 0.5) * vp.height) * 10) / 10;
        const inside =
          sx >= 10 &&
          sx <= vp.width - 10 &&
          sy >= 10 &&
          sy <= vp.height - 10;
        if (!inside) continue;

        if (!inViewport) {
          inViewport = true;
          chosenScreenX = sx;
          chosenScreenY = sy;
          chosenDepth = rankedSamples[i].dist;
        }

        const occ = isIsolated
          ? { occluded: false, blockerLayer: null }
          : testSurfaceOcclusion(s.point, ownSet);
        if (!occ.occluded) {
          chosenScreenX = sx;
          chosenScreenY = sy;
          chosenDepth = rankedSamples[i].dist;
          occluded = false;
          break;
        } else if (occ.blockerLayer === "Muscles") {
          blockedByMuscles = true;
        }
      }

      if (item.isSelected && occluded && !isIsolated) {
        nextOcclusionHint = {
          structureName: anchor.fullName,
          side: anchor.side,
          blockedByMuscles,
        };
      }

      projectedCandidates.push({
        key: anchor.key,
        structureId: anchor.structureId,
        side: anchor.side,
        label: anchor.label,
        fullName: anchor.fullName,
        layer: anchor.layer,
        screenX: chosenScreenX,
        screenY: chosenScreenY,
        depth: chosenDepth,
        screenExtentPx: item.screenExtentPx,
        isSelected: item.isSelected,
        isHovered: item.isHovered,
        isInActiveLayer: item.isInActiveLayer,
        isInActiveRegion: item.isInActiveRegion,
        occluded,
        inViewport,
      });
    }

    const currentDist = camera.position.distanceTo(
      controlsRef.current?.target ?? loaded.boundsCenter
    );
    const isZoomedOrRegional =
      regionId !== "overview" || currentDist < baseDistanceRef.current * 0.72;

    const solved = selectAndSolve3DLabels(
      projectedCandidates,
      {
        width: vp.width,
        height: vp.height,
        plateLeft,
        plateRight,
        plateTop,
        plateBottom,
      },
      {
        hideLabels: labelsHidden,
        isRegionalOrZoomed: isZoomedOrRegional,
      }
    );

    setOcclusionHint((prev) =>
      prev?.structureName === nextOcclusionHint?.structureName &&
      prev?.side === nextOcclusionHint?.side &&
      prev?.blockedByMuscles === nextOcclusionHint?.blockedByMuscles
        ? prev
        : nextOcclusionHint
    );
    setSolvedLabels(solved.items);
  }, [resolveSelectedAnchorGroup]);

  // Demand-driven single-frame scheduler (ZERO rendering when idle!)
  const requestRender = useCallback(
    (immediateLabels = false) => {
      dirtyRef.current = true;
      if (rafIdRef.current !== null) return;

      const tick = (now: number) => {
        rafIdRef.current = null;
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        const controls = controlsRef.current;
        if (!renderer || !scene || !camera || !controls) return;

        let needsMoreFrames = false;

        // Advance active camera framing animation
        const anim = cameraAnimRef.current;
        if (anim) {
          const t = Math.min(1, (now - anim.startTime) / anim.durationMs);
          const ease = 1 - Math.pow(1 - t, 3);
          camera.position.lerpVectors(anim.startPos, anim.endPos, ease);
          controls.target.lerpVectors(anim.startTarget, anim.endTarget, ease);
          if (t >= 1) {
            cameraAnimRef.current = null;
          } else {
            needsMoreFrames = true;
          }
        }

        // Track damping motion so we stop scheduling frames once camera settles!
        const prevPos = lastCamPosRef.current;
        const prevTarget = lastCamTargetRef.current;
        controls.update();

        const camMoved =
          camera.position.distanceToSquared(prevPos) > 1e-9 ||
          controls.target.distanceToSquared(prevTarget) > 1e-9;

        if (camMoved) {
          prevPos.copy(camera.position);
          prevTarget.copy(controls.target);
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);
        dirtyRef.current = false;

        // Update zoom readout cleanly
        const dist = camera.position.distanceTo(controls.target);
        const pct = Math.max(
          25,
          Math.min(
            999,
            Math.round((baseDistanceRef.current / Math.max(dist, 0.05)) * 100)
          )
        );
        setZoomPercent((prev) => (Math.abs(prev - pct) >= 2 ? pct : prev));

        // Re-project labels (throttled lightly while spinning fast, immediate on settle/click)
        if (immediateLabels || !needsMoreFrames || now - labelTimerRef.current >= 32) {
          labelTimerRef.current = now;
          recomputeProjectedLabels();
        }

        if (needsMoreFrames || dirtyRef.current) {
          rafIdRef.current = window.requestAnimationFrame(tick);
        }
      };

      rafIdRef.current = window.requestAnimationFrame(tick);
    },
    [recomputeProjectedLabels]
  );

  // Smoothly animate camera to target position & lookAt (instant if reduced motion)
  const animateCameraTo = useCallback(
    (endPos: THREE.Vector3, endTarget: THREE.Vector3, durationMs = 340) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      if (prefersReduced || durationMs <= 0) {
        cameraAnimRef.current = null;
        camera.position.copy(endPos);
        controls.target.copy(endTarget);
        controls.update();
        requestRender(true);
        return;
      }

      cameraAnimRef.current = {
        startPos: camera.position.clone(),
        endPos: endPos.clone(),
        startTarget: controls.target.clone(),
        endTarget: endTarget.clone(),
        startTime: performance.now(),
        durationMs,
      };
      requestRender(true);
    },
    [requestRender]
  );

  // Frame an AnchorGroup in context (or tightly when isolated)
  const frameAnchorGroup = useCallback(
    (anchor: AnchorGroup, tight = false) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;

      const target = anchor.worldCenter.clone();
      const radius = Math.max(anchor.worldRadius, 0.035);
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const multiplier = tight ? 1.55 : 2.35;
      const dist = Math.max(
        0.16,
        Math.min(1.65, (radius / Math.sin(fovRad * 0.5)) * multiplier)
      );

      // Keep current viewing direction, except flip Z side if viewing from completely opposite side of a sided structure
      const viewDir = camera.position.clone().sub(controls.target);
      if (viewDir.lengthSq() < 1e-6) {
        viewDir.set(0.08, 0.14, -1).normalize();
      } else {
        viewDir.normalize();
      }

      if (anchor.side === "L" && viewDir.z > 0.25) {
        viewDir.z = -Math.abs(viewDir.z);
      } else if (anchor.side === "R" && viewDir.z < -0.25) {
        viewDir.z = Math.abs(viewDir.z);
      }
      viewDir.normalize();

      const endPos = target.clone().addScaledVector(viewDir, dist);
      animateCameraTo(endPos, target, 340);
    },
    [animateCameraTo]
  );

  // Apply mesh visibility and anatomical highlight materials (zero React per-mesh state!)
  const applyMeshVisualState = useCallback(() => {
    const loaded = activeLoadedRef.current;
    const mats = sharedMaterialsRef.current;
    if (!loaded || !mats) return;

    const {
      activeLayer: layer,
      selectedStructureId: selId,
      selectedSide: selSide,
      isolated: isIsolated,
      showDewclawVariant: showDewclaw,
      hoveredKey: hovKey,
      highlightedPartObjectNames: partObjects,
    } = propsRef.current;

    const selectedAnchor = resolveSelectedAnchorGroup(
      loaded,
      selId,
      selSide,
      cameraRef.current?.position
    );
    const selectedMeshSet = new Set<THREE.Mesh>(
      selectedAnchor ? selectedAnchor.meshes.map((m) => m.mesh) : []
    );
    const hoveredAnchor = hovKey ? loaded.anchorByKey.get(hovKey) ?? null : null;
    const hoveredMeshSet = new Set<THREE.Mesh>(
      hoveredAnchor ? hoveredAnchor.meshes.map((m) => m.mesh) : []
    );
    const partObjectSet =
      partObjects && partObjects.length > 0 ? new Set(partObjects) : null;

    const selectedLayerType =
      selectedAnchor?.layer ?? layer;
    const activeSelectMat =
      selectedLayerType === "joints"
        ? mats.selectedJoint
        : selectedLayerType === "muscles"
          ? mats.selectedMuscle
          : mats.selectedBone;

    for (const desc of loaded.descriptors) {
      const isSelectedMesh = selectedMeshSet.has(desc.mesh);
      const isHoveredMesh = hoveredMeshSet.has(desc.mesh);
      const isPartCandidateMesh = Boolean(
        partObjectSet && partObjectSet.has(desc.meta.nodeName)
      );

      // Visibility
      let visible = true;
      if (desc.meta.isHindDewclawVariant && !showDewclaw && !isSelectedMesh) {
        visible = false;
      } else if (isIsolated && selectedMeshSet.size > 0) {
        visible = isSelectedMesh;
      } else if (layer === "skeleton" || layer === "joints") {
        // Show skeleton; keep a selected muscle visible if user explicitly picked one while on Bones
        visible = desc.meta.layer === "Bones" || isSelectedMesh;
      } else {
        // Muscles layer: show both muscles and bones for authentic anatomical context
        visible = true;
      }

      desc.mesh.visible = visible;

      // Material assignment
      if (isPartCandidateMesh) {
        desc.mesh.material = mats.partCandidate;
      } else if (isSelectedMesh) {
        desc.mesh.material = activeSelectMat;
      } else if (isHoveredMesh) {
        desc.mesh.material = mats.hovered;
      } else {
        desc.mesh.material = desc.originalMaterial;
      }
    }

    requestRender(true);
  }, [resolveSelectedAnchorGroup, requestRender]);

  // 1. Fetch 3D catalog metadata lazily when 3D view opens
  useEffect(() => {
    if (catalog) return;
    let cancelled = false;
    setLoadingText("Loading 3D canine metadata…");
    fetchCanine3DCatalog()
      .then((loadedCatalog) => {
        if (cancelled) return;
        onCatalogLoaded(loadedCatalog);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not load 3D canine catalog."
        );
        setLoadingText(null);
      });
    return () => {
      cancelled = true;
    };
  }, [catalog, onCatalogLoaded]);

  // 2. Initialize Three.js WebGLRenderer, Lights, Camera & OrbitControls once
  useEffect(() => {
    const host = canvasHostRef.current;
    const viewport = viewportRef.current;
    if (!host || !viewport) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setErrorMessage(
        "WebGL is unavailable in this browser. Switch back to Original plate to continue studying in 2D."
      );
      setLoadingText(null);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const rect = viewport.getBoundingClientRect();
    const initW = Math.max(1, Math.round(rect.width || 640));
    const initH = Math.max(1, Math.round(rect.height || 440));
    renderer.setSize(initW, initH, false);
    renderer.domElement.className = "ar-3d-canvas";
    renderer.domElement.setAttribute("data-testid", "canine-3d-canvas");
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.015, 25);
    camera.position.copy(defaultCameraPoseRef.current.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultCameraPoseRef.current.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.enableRotate = true;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 1.05;
    controls.panSpeed = 0.85;
    controls.minDistance = 0.06;
    controls.maxDistance = 3.8;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.minPolarAngle = 0.04;
    controls.maxPolarAngle = Math.PI - 0.04;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();

    // Three-point clinical studio lighting (calibrated for both light and dark modes)
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 1.05);
    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(1.6, 2.4, -2.0);
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fill.position.set(-1.8, 1.0, 2.2);
    const rim = new THREE.DirectionalLight(0xfef3c7, 0.52);
    rim.position.set(-0.6, -1.2, -1.6);
    scene.add(hemi, key, fill, rim);

    const sharedMaterials = {
      selectedBone: new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x14b8a6),
        emissive: new THREE.Color(0x0f5b54),
        emissiveIntensity: 0.55,
        roughness: 0.42,
        metalness: 0.04,
      }),
      selectedJoint: new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x38bdf8),
        emissive: new THREE.Color(0x0369a1),
        emissiveIntensity: 0.58,
        roughness: 0.4,
        metalness: 0.05,
      }),
      selectedMuscle: new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xfb923c),
        emissive: new THREE.Color(0x9a3412),
        emissiveIntensity: 0.52,
        roughness: 0.45,
        metalness: 0.04,
      }),
      partCandidate: new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xfbbf24),
        emissive: new THREE.Color(0x92400e),
        emissiveIntensity: 0.55,
        roughness: 0.4,
        metalness: 0.06,
      }),
      hovered: new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x5eead4),
        emissive: new THREE.Color(0x0f766e),
        emissiveIntensity: 0.35,
        roughness: 0.46,
        metalness: 0.03,
      }),
    };

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;
    lightsRef.current = { hemi, key, fill, rim };
    sharedMaterialsRef.current = sharedMaterials;
    lastCamPosRef.current.copy(camera.position);
    lastCamTargetRef.current.copy(controls.target);

    const onControlsStart = () => {
      // Cancel framing animation as soon as the student grabs the camera
      cameraAnimRef.current = null;
    };
    const onControlsChange = () => {
      requestRender(false);
    };
    const onControlsEnd = () => {
      requestRender(true);
    };
    controls.addEventListener("start", onControlsStart);
    controls.addEventListener("change", onControlsChange);
    controls.addEventListener("end", onControlsEnd);

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => {
      setWebglLost(false);
      requestRender(true);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener(
      "webglcontextrestored",
      onContextRestored
    );

    // Pointer tracking to distinguish tap/click selection from drag-orbit or pinch-zoom
    const activePointers = new Set<number>();
    let downState: {
      pointerId: number;
      x: number;
      y: number;
      moved: boolean;
      multiTouch: boolean;
    } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        if (downState) downState.multiTouch = true;
        return;
      }
      if (e.pointerType === "mouse" && e.button !== 0) return;
      downState = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        multiTouch: false,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (downState && downState.pointerId === e.pointerId) {
        if (Math.hypot(e.clientX - downState.x, e.clientY - downState.y) > 6) {
          downState.moved = true;
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      const ds = downState;
      if (!ds || ds.pointerId !== e.pointerId) return;
      downState = null;

      // Drag-to-orbit or pinch-zoom must NEVER accidentally select a mesh!
      if (ds.moved || ds.multiTouch) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;

      const loaded = activeLoadedRef.current;
      if (!loaded) return;

      const boundsRect = renderer.domElement.getBoundingClientRect();
      if (boundsRect.width <= 0 || boundsRect.height <= 0) return;

      const ndcX = ((e.clientX - boundsRect.left) / boundsRect.width) * 2 - 1;
      const ndcY = -((e.clientY - boundsRect.top) / boundsRect.height) * 2 + 1;

      const raycaster = raycasterRef.current;
      raycaster.near = 0.005;
      raycaster.far = 25;
      raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);

      const visibleMeshes = loaded.descriptors
        .filter((d) => d.mesh.visible)
        .map((d) => d.mesh);
      const hits = raycaster.intersectObjects(visibleMeshes, false);

      if (hits.length === 0) {
        setDisambiguation(null);
        setContextNotice(null);
        return;
      }

      const firstHit = hits[0];
      const hitMesh = firstHit.object as THREE.Mesh;
      const desc = loaded.descriptorsByName.get(hitMesh.name);
      if (!desc) return;

      // Compute hit distances to any joint sets containing this mesh
      const jointDistMap = new Map<string, number>();
      const candidateJoints =
        jointSetsByMeshRef.current.get(desc.meta.nodeName) ?? [];
      for (const js of candidateJoints) {
        const key = `${js.atlasId}::${js.side}`;
        const jAnchor = loaded.anchorByKey.get(key);
        if (jAnchor) {
          jointDistMap.set(key, firstHit.point.distanceTo(jAnchor.worldCenter));
        }
      }

      const cur = propsRef.current;
      const resolution = resolveMeshClickSelection(desc.meta, {
        activeLayer: cur.activeLayer,
        selectedStructureId: cur.selectedStructureId,
        selectedSide: cur.selectedSide,
        structuresById: cur.structuresById,
        jointSetsByMeshName: jointSetsByMeshRef.current,
        jointDistanceByKey: jointDistMap,
      });

      setContextNotice(resolution.contextOnlyMessage);

      if (resolution.primary) {
        onSelectStructure(
          resolution.primary.structureId,
          resolution.primary.side,
          true
        );
        if (resolution.ambiguous && resolution.alternatives.length > 1) {
          setDisambiguation({
            meshName: desc.meta.nodeName,
            candidates: resolution.alternatives,
          });
        } else {
          setDisambiguation(null);
        }
      } else if (resolution.alternatives.length > 0) {
        setDisambiguation({
          meshName: desc.meta.nodeName,
          candidates: resolution.alternatives,
        });
      } else {
        setDisambiguation(null);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (downState?.pointerId === e.pointerId) downState = null;
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerCancel);

    // ResizeObserver keeps WebGL canvas and projected callouts 1:1 on resize/sidebar toggle
    const updateSize = () => {
      const r = viewport.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      setViewportSize((prev) =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h }
      );
      requestRender(true);
    };

    updateSize();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateSize)
        : null;
    ro?.observe(viewport);
    window.addEventListener("resize", updateSize);

    const regionsCache = loadedRegionsRef.current;

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      ro?.disconnect();
      window.removeEventListener("resize", updateSize);
      controls.removeEventListener("start", onControlsStart);
      controls.removeEventListener("change", onControlsChange);
      controls.removeEventListener("end", onControlsEnd);
      renderer.domElement.removeEventListener(
        "webglcontextlost",
        onContextLost
      );
      renderer.domElement.removeEventListener(
        "webglcontextrestored",
        onContextRestored
      );
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerCancel);

      controls.dispose();
      for (const entry of regionsCache.values()) {
        disposeSceneObject(entry.root);
      }
      regionsCache.clear();
      activeLoadedRef.current = null;

      Object.values(sharedMaterials).forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
    // Intentionally run once on mount; state updates flow through refs & dedicated effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 3. Synchronize lighting with Light / Dark mode
  useEffect(() => {
    const lights = lightsRef.current;
    const renderer = rendererRef.current;
    if (!lights || !renderer) return;
    if (theme === "dark") {
      lights.hemi.intensity = 1.15;
      lights.hemi.groundColor.setHex(0x1e293b);
      lights.key.intensity = 1.45;
      lights.fill.intensity = 0.82;
      lights.rim.intensity = 0.68;
      renderer.toneMappingExposure = 1.12;
    } else {
      lights.hemi.intensity = 1.05;
      lights.hemi.groundColor.setHex(0x94a3b8);
      lights.key.intensity = 1.32;
      lights.fill.intensity = 0.68;
      lights.rim.intensity = 0.48;
      renderer.toneMappingExposure = 1.04;
    }
    requestRender(false);
  }, [theme, requestRender]);

  // 4. Load active GLB (overview.glb or requested regional GLB) strictly on demand
  useEffect(() => {
    if (!catalog || !sceneRef.current || !cameraRef.current || !controlsRef.current) {
      return;
    }

    const scene = sceneRef.current;
    const modelInfo =
      catalog.models.find((m) => m.id === activeRegionId) ??
      catalog.models.find((m) => m.id === "overview");
    if (!modelInfo) return;

    let cancelled = false;

    const activateRegion = (loaded: LoadedRegionScene) => {
      if (cancelled) return;
      if (activeLoadedRef.current && activeLoadedRef.current !== loaded) {
        scene.remove(activeLoadedRef.current.root);
      }
      if (!scene.children.includes(loaded.root)) {
        scene.add(loaded.root);
      }
      activeLoadedRef.current = loaded;

      // Update default framing pose for this model (overview or regional)
      const fovRad = THREE.MathUtils.degToRad(cameraRef.current!.fov);
      const fitDist = Math.max(
        0.26,
        (loaded.boundsRadius / Math.sin(fovRad * 0.5)) * 1.12
      );
      baseDistanceRef.current = fitDist;
      const defaultTarget = loaded.boundsCenter.clone();
      const defaultPos = defaultTarget
        .clone()
        .add(new THREE.Vector3(0.06 * fitDist, 0.1 * fitDist, -fitDist));
      defaultCameraPoseRef.current = { pos: defaultPos, target: defaultTarget };

      setLoadingText(null);
      setErrorMessage(null);
      applyMeshVisualState();

      // Frame selected structure if present in this GLB, otherwise frame the whole region/dog
      const selAnchor = resolveSelectedAnchorGroup(
        loaded,
        propsRef.current.selectedStructureId,
        propsRef.current.selectedSide,
        defaultPos
      );
      if (selAnchor) {
        frameAnchorGroup(selAnchor, propsRef.current.isolated);
      } else {
        animateCameraTo(defaultPos, defaultTarget, 0);
      }
      setSceneReadyNonce((n) => n + 1);
    };

    const existing = loadedRegionsRef.current.get(modelInfo.id);
    if (existing) {
      activateRegion(existing);
      return;
    }

    const mb = (modelInfo.bytes / (1024 * 1024)).toFixed(1);
    setLoadingText(`Loading ${modelInfo.label} (${mb} MB)…`);
    setErrorMessage(null);

    const loader = new GLTFLoader();
    loader.load(
      modelInfo.url,
      (gltf) => {
        if (cancelled) {
          disposeSceneObject(gltf.scene);
          return;
        }
        const loaded = buildLoadedRegionScene(
          modelInfo.id,
          gltf.scene,
          catalog,
          structuresById
        );
        loadedRegionsRef.current.set(modelInfo.id, loaded);
        activateRegion(loaded);
      },
      undefined,
      (err) => {
        if (cancelled) return;
        setLoadingText(null);
        setErrorMessage(
          `Could not load ${modelInfo.file}: ${err instanceof Error ? err.message : "Network or decode error"}. You can switch back to Original plate to continue studying.`
        );
      }
    );

    return () => {
      cancelled = true;
    };
  }, [
    catalog,
    activeRegionId,
    structuresById,
    applyMeshVisualState,
    frameAnchorGroup,
    animateCameraTo,
    resolveSelectedAnchorGroup,
  ]);

  // 5. Sync materials & visibility whenever selection, layer, isolation, hover, or variant changes
  useEffect(() => {
    applyMeshVisualState();
  }, [
    activeLayer,
    selectedStructureId,
    selectedSide,
    isolated,
    showDewclawVariant,
    hoveredKey,
    hideLabels,
    highlightedPartObjectNames,
    sceneReadyNonce,
    applyMeshVisualState,
  ]);

  // 6. Frame selected structure when focus is requested from 2D switch or StructureIndex click
  useEffect(() => {
    if (focusRequestNonce === 0) return;
    const loaded = activeLoadedRef.current;
    if (!loaded || !selectedStructureId) return;

    const anchor = resolveSelectedAnchorGroup(
      loaded,
      selectedStructureId,
      selectedSide,
      cameraRef.current?.position
    );
    if (anchor) {
      frameAnchorGroup(anchor, isolated);
    } else if (activeRegionId !== "overview") {
      // Structure is outside the currently loaded regional GLB -> return to overview so it's visible!
      onActiveRegionChange("overview");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequestNonce, selectedStructureId, selectedSide]);

  // Exit isolation automatically if selection is cleared
  useEffect(() => {
    if (!selectedStructureId && isolated) {
      setIsolated(false);
    }
  }, [selectedStructureId, isolated]);

  // Stage control handlers
  const handleZoomStep = useCallback(
    (factor: number) => {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(
        offset.length() * factor,
        controls.minDistance,
        controls.maxDistance
      );
      offset.setLength(nextLen);
      animateCameraTo(
        controls.target.clone().add(offset),
        controls.target.clone(),
        180
      );
    },
    [animateCameraTo]
  );

  const handleResetView = useCallback(() => {
    setIsolated(false);
    setDisambiguation(null);
    setContextNotice(null);
    animateCameraTo(
      defaultCameraPoseRef.current.pos,
      defaultCameraPoseRef.current.target,
      300
    );
  }, [animateCameraTo]);

  const handleFocusSelected = useCallback(() => {
    const loaded = activeLoadedRef.current;
    if (!loaded || !selectedStructureId) return;
    const anchor = resolveSelectedAnchorGroup(
      loaded,
      selectedStructureId,
      selectedSide,
      cameraRef.current?.position
    );
    if (anchor) {
      frameAnchorGroup(anchor, isolated);
    }
  }, [
    selectedStructureId,
    selectedSide,
    isolated,
    resolveSelectedAnchorGroup,
    frameAnchorGroup,
  ]);

  const handleToggleIsolate = useCallback(() => {
    if (!selectedStructureId) return;
    setIsolated((prev) => {
      const next = !prev;
      const loaded = activeLoadedRef.current;
      if (loaded) {
        const anchor = resolveSelectedAnchorGroup(
          loaded,
          selectedStructureId,
          selectedSide,
          cameraRef.current?.position
        );
        if (anchor) {
          frameAnchorGroup(anchor, next);
        }
      }
      return next;
    });
  }, [
    selectedStructureId,
    selectedSide,
    resolveSelectedAnchorGroup,
    frameAnchorGroup,
  ]);

  const handleLabelSelect = useCallback(
    (structureId: string, side: Canine3DSide) => {
      setDisambiguation(null);
      setContextNotice(null);
      onSelectStructure(structureId, side, true);
    },
    [onSelectStructure]
  );

  // Derived UI info for header, bilateral side switch, and regional detail shortcut
  const activeModelInfo = useMemo(
    () =>
      catalog?.models.find((m) => m.id === activeRegionId) ??
      catalog?.models.find((m) => m.id === "overview") ??
      null,
    [catalog, activeRegionId]
  );

  const selectedCoverage =
    selectedStructureId && catalog
      ? catalog.coverageById[selectedStructureId] ?? null
      : null;
  const isBilateralSelection = Boolean(
    selectedCoverage &&
      selectedCoverage.representedSides.includes("L") &&
      selectedCoverage.representedSides.includes("R")
  );
  const suggestedDetailRegion = useMemo(() => {
    if (!selectedStructureId || !catalog || activeRegionId !== "overview") {
      return null;
    }
    const r = preferredRegionForStructure(selectedStructureId, catalog);
    if (r === "overview") return null;
    return catalog.models.find((m) => m.id === r) ?? null;
  }, [selectedStructureId, catalog, activeRegionId]);

  const sideBadgeText = formatSideBadge(selectedSide);

  return (
    <section
      className="ar-stage-card ar-3d-stage-card"
      aria-label="Interactive 3D canine anatomy viewer"
      data-testid="canine-3d-stage"
    >
      <div className="ar-stage-header">
        <div className="ar-stage-heading-group">
          <h2 className="ar-stage-title">
            {activeModelInfo?.label ?? "Canine 3D Model"}
          </h2>
          <p className="ar-stage-subtitle">
            360° orbit ·{" "}
            {activeModelInfo
              ? `${activeModelInfo.meshObjects} meshes`
              : "Loading"}{" "}
            ·{" "}
            <span className="ar-tabular ar-zoom-readout">{zoomPercent}%</span>{" "}
            zoom
            {sideBadgeText && selectedStructureId ? (
              <>
                {" "}
                · <strong>{sideBadgeText}</strong>
              </>
            ) : null}
          </p>
        </div>

        <div
          className="ar-stage-controls"
          role="toolbar"
          aria-label="3D viewer controls"
        >
          <div className="ar-zoom-group" role="group" aria-label="Zoom controls">
            <button
              type="button"
              className="ar-btn ar-btn-ghost ar-btn-sm ar-zoom-btn"
              onClick={() => handleZoomStep(1.28)}
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOutIcon size={15} />
              <span>−</span>
            </button>
            <button
              type="button"
              className="ar-btn ar-btn-ghost ar-btn-sm ar-zoom-btn"
              onClick={() => handleZoomStep(0.78)}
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
            aria-label="Reset 3D view"
            data-testid="canine-3d-reset-btn"
          >
            <ResetIcon size={14} />
            <span>Reset</span>
          </button>

          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={handleFocusSelected}
            disabled={!selectedStructureId}
            aria-label="Focus selected structure"
            data-testid="canine-3d-focus-btn"
          >
            <span>Focus</span>
          </button>

          <button
            type="button"
            className={`ar-btn ar-btn-sm ${isolated ? "ar-btn-primary" : "ar-btn-ghost"}`}
            onClick={handleToggleIsolate}
            disabled={!selectedStructureId}
            aria-pressed={isolated}
            aria-label={isolated ? "Exit isolation" : "Isolate selected structure"}
            data-testid="canine-3d-isolate-btn"
          >
            <span>{isolated ? "Exit isolate" : "Isolate"}</span>
          </button>

          <button
            type="button"
            className={`ar-btn ar-btn-sm ${hideLabels ? "ar-btn-primary" : "ar-btn-tint"}`}
            onClick={onToggleHideLabels}
            aria-pressed={hideLabels}
            data-testid="canine-3d-toggle-labels-btn"
          >
            <EyeIcon off={hideLabels} size={15} />
            <span>{hideLabels ? "Show labels" : "Hide labels"}</span>
          </button>
        </div>
      </div>

      {/* Compact contextual subbar for bilateral L/R switch, regional detail, and dewclaw variant */}
      {(isBilateralSelection ||
        Boolean(suggestedDetailRegion) ||
        activeRegionId !== "overview" ||
        Boolean(catalog)) && (
        <div className="ar-3d-subbar" data-testid="canine-3d-subbar">
          {isBilateralSelection && selectedStructureId && (
            <div
              className="ar-3d-side-switch"
              role="group"
              aria-label="Select anatomical side"
            >
              <span className="ar-3d-subbar-label">Side:</span>
              <button
                type="button"
                className={`ar-chip ar-chip-xs ${selectedSide === "L" ? "is-active" : ""}`}
                onClick={() => onSelectStructure(selectedStructureId, "L", false)}
                data-testid="canine-3d-side-L"
              >
                Left (L)
              </button>
              <button
                type="button"
                className={`ar-chip ar-chip-xs ${selectedSide === "R" ? "is-active" : ""}`}
                onClick={() => onSelectStructure(selectedStructureId, "R", false)}
                data-testid="canine-3d-side-R"
              >
                Right (R)
              </button>
            </div>
          )}

          <div className="ar-3d-subbar-actions">
            {suggestedDetailRegion && (
              <button
                type="button"
                className="ar-btn ar-btn-tint ar-btn-xs"
                onClick={() => onActiveRegionChange(suggestedDetailRegion.id)}
                data-testid="canine-3d-load-region-btn"
              >
                Load {suggestedDetailRegion.regionName} detail (
                {(suggestedDetailRegion.bytes / (1024 * 1024)).toFixed(1)} MB)
              </button>
            )}
            {activeRegionId !== "overview" && (
              <button
                type="button"
                className="ar-btn ar-btn-ghost ar-btn-xs"
                onClick={() => onActiveRegionChange("overview")}
                data-testid="canine-3d-back-overview-btn"
              >
                Whole dog overview
              </button>
            )}
            {(activeRegionId === "overview" || activeRegionId === "hindpaws") && (
              <label className="ar-3d-variant-toggle">
                <input
                  type="checkbox"
                  checked={showDewclawVariant}
                  onChange={(e) => setShowDewclawVariant(e.target.checked)}
                />
                <span>Hind dewclaw variant</span>
              </label>
            )}
          </div>
        </div>
      )}

      <div
        ref={viewportRef}
        className={`ar-stage-viewport ar-3d-viewport ${compactMobile ? "is-compact-mobile" : ""}`}
        data-testid="canine-3d-viewport"
        data-region={activeRegionId}
        data-layer={activeLayer}
        data-isolated={isolated ? "true" : "false"}
      >
        <div ref={canvasHostRef} className="ar-3d-canvas-host" />

        {/* Surface-anchored 1:1 Screen-Space Callout Overlay (matching 2D DiagramStage) */}
        {!loadingText && !errorMessage && !webglLost && (
          <Canine3DCalloutOverlay
            items={solvedLabels}
            viewportWidth={viewportSize.width}
            viewportHeight={viewportSize.height}
            hoveredKey={hoveredKey}
            onSelectLabel={handleLabelSelect}
            onHoverKeyChange={setHoveredKey}
          />
        )}

        {/* Loading indicator */}
        {loadingText && !errorMessage && (
          <div className="ar-3d-status-overlay" role="status">
            <span className="ar-3d-spinner" aria-hidden="true" />
            <span>{loadingText}</span>
          </div>
        )}

        {/* Error / WebGL fallback */}
        {(errorMessage || webglLost) && (
          <div className="ar-stage-error ar-3d-error-overlay" role="alert">
            <AlertTriangleIcon size={26} />
            <strong>
              {webglLost ? "3D graphics context interrupted" : "3D model unavailable"}
            </strong>
            <p style={{ margin: 0, fontSize: "13px" }}>
              {webglLost
                ? "Your device reset the WebGL context. Reload 3D or continue studying on the 2D plate."
                : errorMessage}
            </p>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="ar-btn ar-btn-primary ar-btn-sm"
                onClick={onSwitchTo2D}
              >
                Return to 2D plate
              </button>
            </div>
          </div>
        )}

        {/* Occlusion / hidden-behind-layer reveal prompt */}
        {!loadingText && !errorMessage && occlusionHint && !isolated && (
          <div
            className="ar-stage-notice ar-3d-occlusion-notice"
            role="status"
            data-testid="canine-3d-occlusion-notice"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span>
              <strong>
                {occlusionHint.structureName}
                {occlusionHint.side === "L"
                  ? " (L)"
                  : occlusionHint.side === "R"
                    ? " (R)"
                    : ""}
              </strong>{" "}
              is currently obscured
              {occlusionHint.blockedByMuscles
                ? " by superficial layers"
                : " from this angle"}
              .
            </span>
            <div className="ar-3d-notice-actions">
              <button
                type="button"
                className="ar-btn ar-btn-primary ar-btn-xs"
                onClick={handleToggleIsolate}
              >
                Isolate
              </button>
              <button
                type="button"
                className="ar-btn ar-btn-tint ar-btn-xs"
                onClick={handleFocusSelected}
              >
                Focus
              </button>
              {occlusionHint.blockedByMuscles && activeLayer === "muscles" && (
                <button
                  type="button"
                  className="ar-btn ar-btn-secondary ar-btn-xs"
                  onClick={() => onLayerChange("skeleton")}
                >
                  Show bones
                </button>
              )}
            </div>
          </div>
        )}

        {/* Multi-ID or Joint Disambiguation Chooser */}
        {disambiguation && disambiguation.candidates.length > 0 && (
          <div
            className="ar-3d-disambiguation"
            role="region"
            aria-label="Choose matching anatomical structure"
            data-testid="canine-3d-disambiguation"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="ar-3d-disambiguation-head">
              <span>
                Matches on <strong>{disambiguation.meshName}</strong>:
              </span>
              <button
                type="button"
                className="ar-btn ar-btn-ghost ar-btn-xs"
                onClick={() => setDisambiguation(null)}
                aria-label="Dismiss chooser"
              >
                ×
              </button>
            </div>
            <div className="ar-3d-disambiguation-chips">
              {disambiguation.candidates.map((cand) => {
                const isSel =
                  cand.structureId === selectedStructureId &&
                  cand.side === selectedSide;
                return (
                  <button
                    key={`${cand.structureId}::${cand.side}`}
                    type="button"
                    className={`ar-chip ar-chip-xs ${isSel ? "is-active" : ""}`}
                    onClick={() => {
                      onSelectStructure(cand.structureId, cand.side, true);
                      setContextNotice(null);
                    }}
                  >
                    <span className={`ar-type-tag is-${cand.kind}`}>
                      {cand.kind}
                    </span>
                    <span>{cand.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Context-only surface notice */}
        {contextNotice && !disambiguation && (
          <div
            className="ar-stage-notice ar-3d-context-notice"
            role="status"
            data-testid="canine-3d-context-notice"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <span>{contextNotice}</span>
            <button
              type="button"
              className="ar-btn ar-btn-ghost ar-btn-xs"
              onClick={() => setContextNotice(null)}
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Stage Footer with preserved 3D credits & anatomical review notice */}
      <div className="ar-stage-footer">
        <span className="ar-credit-text">
          {catalog?.creditsSummary ??
            "Pharaoh Dog by leo3Dmodels / DeepMind (Apache-2.0) · AnatoRove canine 3D assembly (awaiting anatomical review)."}
        </span>
        {catalog && (
          <button
            type="button"
            className="ar-credit-link ar-3d-credits-btn"
            onClick={() => setCreditsOpen(true)}
            data-testid="canine-3d-credits-btn"
          >
            3D model credits &amp; licenses
          </button>
        )}
      </div>

      {creditsOpen && catalog && (
        <Canine3DCreditsModal
          catalog={catalog}
          onClose={() => setCreditsOpen(false)}
        />
      )}
    </section>
  );
}
