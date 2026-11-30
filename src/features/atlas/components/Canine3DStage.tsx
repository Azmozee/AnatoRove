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
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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
  build3DRailLayout,
  buildJointSetsByMeshIndex,
  format3DCalloutLabel,
  formatSideBadge,
  layerForStructureType,
  parseGlbNodeMetadata,
  preferredRegionForStructure,
  resolveMeshClickSelection,
  resolveZoomFilterMode,
  ZOOM_REGION_ENTER_RATIO,
  type ParsedGlbNodeMetadata,
  type RailAnchorInput,
  type RailLayoutResult,
  type SelectionCandidate,
} from "../canine3dLogic";
import {
  AlertTriangleIcon,
  EyeIcon,
  MaximizeIcon,
  MinimizeIcon,
  ResetIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "./BrandIcons";
import {
  Canine3DCalloutOverlay,
  type Canine3DCalloutOverlayHandle,
  type ImperativeConnectorItem,
} from "./Canine3DCalloutOverlay";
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
  isFocusedView?: boolean;
  onToggleFocusView?: () => void;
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
  /** Slightly inset bounding sphere used for fast non-triangle occlusion checks during drag */
  innerSphere: THREE.Sphere;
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
  meshSet: Set<THREE.Mesh>;
  worldBox: THREE.Box3;
  worldCenter: THREE.Vector3;
  worldRadius: number;
  samples: SurfaceSample[];
  isPrimaryForMeshes: boolean;
}

interface StaticBatchMeshes {
  group: THREE.Group;
  bonesBase: THREE.Mesh[];
  bonesDewclaw: THREE.Mesh[];
  musclesBase: THREE.Mesh[];
  musclesDewclaw: THREE.Mesh[];
}

interface LoadedRegionScene {
  regionId: Canine3DRegionId;
  root: THREE.Group;
  batch: StaticBatchMeshes | null;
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

interface PerfTracker {
  frameDeltas: number[];
  renderMs: number[];
  overlayMs: number[];
  lastFrameAt: number;
  lastFlushAt: number;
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
    const pt = new THREE.Vector3()
      .fromBufferAttribute(pos, idx)
      .applyMatrix4(matWorld);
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

/**
 * Converts untextured GLB PBR MeshStandardMaterials into fast MeshPhongMaterials
 * (3-4x faster fragment shader on mobile GPUs while keeping exact anatomical color & subtle sheen).
 */
function toFastAnatomicalMaterial(
  mat: THREE.Material,
  cache: Map<THREE.Material, THREE.Material>
): THREE.Material {
  const cached = cache.get(mat);
  if (cached) return cached;

  if (mat instanceof THREE.MeshStandardMaterial && !mat.map && !mat.normalMap) {
    const fast = new THREE.MeshPhongMaterial({
      name: mat.name,
      color: mat.color.clone(),
      specular: new THREE.Color(0x282c30),
      shininess: mat.name.toLowerCase().includes("teeth") ? 42 : 16,
      side: mat.side,
    });
    cache.set(mat, fast);
    return fast;
  }
  cache.set(mat, mat);
  return mat;
}

/**
 * Merges static GLB meshes by (layer, hind-dewclaw variant, material) into ~4–9 INDEXED
 * batched WebGL draw calls (preserving vertex sharing & GPU post-transform vertex cache!).
 * Cuts draw calls ~98.8% (931 -> 11, 338 -> 4) and cuts vertex shader load ~3-5x!
 */
function buildStaticMaterialBatches(
  descriptors: MeshDescriptor[],
  materialCache: Map<THREE.Material, THREE.Material>
): StaticBatchMeshes | null {
  try {
    const group = new THREE.Group();
    group.name = "__static_batches__";
    group.matrixAutoUpdate = false;

    type BucketKey =
      | "bonesBase"
      | "bonesDewclaw"
      | "musclesBase"
      | "musclesDewclaw";
    const buckets: Record<
      BucketKey,
      Map<THREE.Material, THREE.BufferGeometry[]>
    > = {
      bonesBase: new Map(),
      bonesDewclaw: new Map(),
      musclesBase: new Map(),
      musclesDewclaw: new Map(),
    };

    for (const desc of descriptors) {
      const rawMat = Array.isArray(desc.originalMaterial)
        ? desc.originalMaterial[0]
        : desc.originalMaterial;
      if (!rawMat) continue;
      const mat = toFastAnatomicalMaterial(rawMat, materialCache);

      const bucketKey: BucketKey =
        desc.meta.layer === "Muscles"
          ? desc.meta.isHindDewclawVariant
            ? "musclesDewclaw"
            : "musclesBase"
          : desc.meta.isHindDewclawVariant
            ? "bonesDewclaw"
            : "bonesBase";

      // Keep INDEXED geometry (NEVER toNonIndexed -> preserves 3-5x vertex cache sharing!)
      const geom = desc.mesh.geometry.clone();
      if (!geom.attributes.normal) {
        geom.computeVertexNormals();
      }
      for (const attrName of Object.keys(geom.attributes)) {
        if (attrName !== "position" && attrName !== "normal") {
          geom.deleteAttribute(attrName);
        }
      }
      if (!geom.index) {
        const count = geom.attributes.position.count;
        const idx =
          count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
        for (let i = 0; i < count; i++) idx[i] = i;
        geom.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      geom.applyMatrix4(desc.mesh.matrixWorld);

      const list = buckets[bucketKey].get(mat) ?? [];
      list.push(geom);
      buckets[bucketKey].set(mat, list);
    }

    const result: StaticBatchMeshes = {
      group,
      bonesBase: [],
      bonesDewclaw: [],
      musclesBase: [],
      musclesDewclaw: [],
    };

    (Object.keys(buckets) as BucketKey[]).forEach((bucketKey) => {
      for (const [mat, geoms] of buckets[bucketKey].entries()) {
        if (geoms.length === 0) continue;
        const merged = mergeGeometries(geoms, false);
        for (const g of geoms) g.dispose();
        if (!merged) continue;
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        group.add(mesh);
        result[bucketKey].push(mesh);
      }
    });

    return result;
  } catch {
    return null;
  }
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
  const sizeScratch = new THREE.Vector3();

  root.traverse((obj) => {
    // Freeze static GLB transforms so Three.js skips 931 matrix updates every frame!
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
    if (!(obj instanceof THREE.Mesh)) return;

    obj.geometry.computeBoundingBox();
    obj.geometry.computeBoundingSphere();
    const worldBox = new THREE.Box3().setFromObject(obj);
    if (worldBox.isEmpty()) return;

    const worldCenter = worldBox.getCenter(new THREE.Vector3());
    worldBox.getSize(sizeScratch);
    const worldRadius = sizeScratch.length() * 0.5;
    const minExtent = Math.min(sizeScratch.x, sizeScratch.y, sizeScratch.z);
    const innerRadius = Math.max(0.004, Math.min(worldRadius * 0.58, minExtent * 0.65));
    const innerSphere = new THREE.Sphere(worldCenter.clone(), innerRadius);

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
      innerSphere,
      worldCenter,
      worldRadius,
      samples,
    };
    descriptors.push(desc);
    descriptorsByName.set(obj.name, desc);
    sceneBounds.union(worldBox);
  });

  // Group ALL Bones & Muscles by (atlasId, side)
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
      meshSet: new Set(grp.meshes.map((m) => m.mesh)),
      worldBox: box,
      worldCenter: center,
      worldRadius: radius,
      samples,
      isPrimaryForMeshes: grp.isPrimary,
    };
    anchorGroups.push(anchor);
    anchorByKey.set(key, anchor);
  }

  // Add ALL Joint Sets from joint-sets.csv (preserving exact sidedness & participating meshes)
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
      meshSet: new Set(memberDescs.map((m) => m.mesh)),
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

  const fastMatCache = new Map<THREE.Material, THREE.Material>();
  // Upgrade individual meshes to fast Phong materials too (for Isolate mode)
  for (const desc of descriptors) {
    if (!Array.isArray(desc.originalMaterial)) {
      desc.originalMaterial = toFastAnatomicalMaterial(
        desc.originalMaterial,
        fastMatCache
      );
      desc.mesh.material = desc.originalMaterial;
    }
  }
  const batch = buildStaticMaterialBatches(descriptors, fastMatCache);

  return {
    regionId,
    root,
    batch,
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

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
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
  isFocusedView = false,
  onToggleFocusView,
}: Canine3DStageProps) {
  const { theme } = useTheme();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const overlayHandleRef = useRef<Canine3DCalloutOverlayHandle | null>(null);
  const zoomReadoutRef = useRef<HTMLSpanElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 640, height: 440 });
  const [loadingText, setLoadingText] = useState<string | null>(
    "Loading 3D canine catalog…"
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);
  const autoSpinRef = useRef(false);
  autoSpinRef.current = autoSpin;
  const [showDewclawVariant, setShowDewclawVariant] = useState(true);
  const [showAllOverviewLabels, setShowAllOverviewLabels] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [disambiguation, setDisambiguation] = useState<{
    meshName: string;
    candidates: SelectionCandidate[];
  } | null>(null);
  const [contextNotice, setContextNotice] = useState<string | null>(null);
  const [railLayout, setRailLayout] = useState<RailLayoutResult | null>(null);
  const [occlusionHint, setOcclusionHint] = useState<{
    structureName: string;
    side: Canine3DSide | null;
    blockedByMuscles: boolean;
  } | null>(null);
  const [sceneReadyNonce, setSceneReadyNonce] = useState(0);

  // Three.js imperative refs (ZERO per-mesh / per-frame React state!)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const lightsRef = useRef<{
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
  } | null>(null);
  const sharedMaterialsRef = useRef<{
    selectedBone: THREE.MeshPhongMaterial;
    selectedJoint: THREE.MeshPhongMaterial;
    selectedMuscle: THREE.MeshPhongMaterial;
    partCandidate: THREE.MeshPhongMaterial;
    hovered: THREE.MeshPhongMaterial;
  } | null>(null);
  const loadedRegionsRef = useRef<Map<Canine3DRegionId, LoadedRegionScene>>(
    new Map()
  );
  const activeLoadedRef = useRef<LoadedRegionScene | null>(null);
  const visibleDescriptorsRef = useRef<MeshDescriptor[]>([]);
  const visibleDescriptorSetRef = useRef<Set<MeshDescriptor>>(new Set());
  // Region-partitioned major occluders (~45-85 spheres in 8 AABB buckets -> 90x faster drag occlusion!)
  const occluderRegionsRef = useRef<
    Array<{ box: THREE.Box3; items: MeshDescriptor[] }>
  >([]);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const cameraAnimRef = useRef<CameraAnimation | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const inTickRef = useRef<boolean>(false);
  const connectorRafRef = useRef<number | null>(null);
  const dirtyRef = useRef<boolean>(false);
  const isMovingRef = useRef<boolean>(false);
  const settleTimerRef = useRef<number | null>(null);
  const activeDprRef = useRef<number>(1);
  const lastCamPosRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const lastCamTargetRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const lastPanCheckTargetRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const lastPanCheckTimeRef = useRef<number>(0);
  const baseDistanceRef = useRef<number>(1.55);
  const defaultCameraPoseRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    pos: new THREE.Vector3(-0.1, 0.44, -1.55),
    target: new THREE.Vector3(-0.1, 0.36, 0),
  });

  // Rail stability memory (locks L/R side across pure rotation so names never jump!)
  const railLayoutRef = useRef<RailLayoutResult | null>(null);
  const railSideMemoryRef = useRef<Map<string, "left" | "right">>(new Map());
  const railMemoryLayerRef = useRef<string>("");

  // Rolling lightweight profiler (imperative DOM dataset, zero React re-renders)
  const perfRef = useRef<PerfTracker>({
    frameDeltas: [],
    renderMs: [],
    overlayMs: [],
    lastFrameAt: 0,
    lastFlushAt: 0,
  });

  // Latest React state refs for imperative Three.js handlers
  const propsRef = useRef({
    activeLayer,
    activeRegionId,
    selectedStructureId,
    selectedSide,
    hideLabels,
    isolated,
    showDewclawVariant,
    showAllOverviewLabels,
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
    showAllOverviewLabels,
    hoveredKey,
    viewportSize,
    catalog,
    structuresById,
    highlightedPartObjectNames,
  };

  const jointSetsByMeshName = useMemo(
    () =>
      catalog
        ? buildJointSetsByMeshIndex(catalog.jointSets)
        : new Map<string, Canine3DJointSet[]>(),
    [catalog]
  );
  const jointSetsByMeshRef = useRef(jointSetsByMeshName);
  jointSetsByMeshRef.current = jointSetsByMeshName;

  // Scratch vectors for zero-GC per-frame projection
  const scratchRef = useRef({
    v1: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    hitPt: new THREE.Vector3(),
    corners: Array.from({ length: 8 }, () => new THREE.Vector3()),
  });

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

  // Flush lightweight profiling telemetry to viewport data-perf-* attributes (0 React renders)
  const flushPerfTelemetry = useCallback((connectorsCount: number) => {
    const vpEl = viewportRef.current;
    const renderer = rendererRef.current;
    if (!vpEl || !renderer) return;
    const p = perfRef.current;
    const deltas = p.frameDeltas;
    if (deltas.length > 0) {
      const sum = deltas.reduce((a, b) => a + b, 0);
      const avg = sum / deltas.length;
      const sorted = [...deltas].sort((a, b) => a - b);
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
      const max = sorted[sorted.length - 1];
      const fps = avg > 0 ? Math.min(120, 1000 / avg) : 60;
      vpEl.dataset.perfFps = fps.toFixed(1);
      vpEl.dataset.perfAvgMs = avg.toFixed(2);
      vpEl.dataset.perfP95Ms = p95.toFixed(2);
      vpEl.dataset.perfMaxMs = max.toFixed(2);
      vpEl.dataset.perfSamples = String(deltas.length);
    }
    if (p.renderMs.length > 0) {
      const avgR = p.renderMs.reduce((a, b) => a + b, 0) / p.renderMs.length;
      vpEl.dataset.perfRenderMs = avgR.toFixed(2);
    }
    if (p.overlayMs.length > 0) {
      const avgO = p.overlayMs.reduce((a, b) => a + b, 0) / p.overlayMs.length;
      vpEl.dataset.perfOverlayMs = avgO.toFixed(2);
    }
    vpEl.dataset.perfDpr = activeDprRef.current.toFixed(2);
    vpEl.dataset.perfDrawCalls = String(renderer.info.render.calls);
    vpEl.dataset.perfTriangles = String(renderer.info.render.triangles);
    vpEl.dataset.perfConnectors = String(connectorsCount);
  }, []);

  // Adaptive DPR: change pixelRatio ONLY at gesture start/end (NEVER mid-drag!)
  // so WebGL never reallocates its backbuffer mid-rotation!
  const applyAdaptiveDpr = useCallback((moving: boolean) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const nativeDpr = Math.min(window.devicePixelRatio || 1, 2);
    const isMobileViewport = propsRef.current.viewportSize.width < 768;

    let targetDpr = nativeDpr;
    if (moving) {
      targetDpr = isMobileViewport
        ? Math.min(1, Math.max(0.75, nativeDpr * 0.6))
        : Math.min(1.25, nativeDpr);
    }

    if (Math.abs(activeDprRef.current - targetDpr) > 0.05) {
      activeDprRef.current = targetDpr;
      renderer.setPixelRatio(targetDpr);
    }
  }, []);

  /**
   * Rebuilds the side rail membership (React state) ONLY when:
   * - layer, region GLB, isolate, hideLabels, or viewport size changes, OR
   * - zoom crosses overview <-> zoomed region hysteresis boundary, OR
   * - in zoomed mode, panning changes the visible regional structure set.
   * NEVER called on pure rotation in overview mode -> rail pills stay rock-steady!
   */
  const syncRailLayout = useCallback(
    (forceFreshSides = false) => {
      const loaded = activeLoadedRef.current;
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      const {
        activeLayer: layer,
        activeRegionId: regionId,
        selectedStructureId: selId,
        selectedSide: selSide,
        hideLabels: labelsHidden,
        isolated: isIsolated,
        viewportSize: vp,
      } = propsRef.current;

      if (!loaded || !camera || !controls || vp.width <= 0 || vp.height <= 0) {
        return;
      }

      if (labelsHidden) {
        if (railLayoutRef.current !== null) {
          railLayoutRef.current = null;
          setRailLayout(null);
        }
        overlayHandleRef.current?.clearConnectors();
        return;
      }

      camera.updateMatrixWorld();
      const camPos = camera.position;
      const target = controls.target;
      const currentDist = Math.max(0.05, camPos.distanceTo(target));
      const zoomRatio = baseDistanceRef.current / currentDist;
      const fovRad = THREE.MathUtils.degToRad(camera.fov);
      const focusRadius = currentDist * Math.tan(fovRad * 0.5) * 1.15;

      const selectedAnchor = resolveSelectedAnchorGroup(
        loaded,
        selId,
        selSide,
        camPos
      );

      const memoryKey = `${regionId}::${layer}::${isIsolated ? "iso" : "ctx"}`;
      if (forceFreshSides || railMemoryLayerRef.current !== memoryKey) {
        railSideMemoryRef.current.clear();
        railMemoryLayerRef.current = memoryKey;
      }

      const { v1, corners } = scratchRef.current;
      const marginEnter = 22;
      const marginStay = 58;
      const inputs: RailAnchorInput[] = [];
      const visibleSet = visibleDescriptorSetRef.current;

      for (const anchor of loaded.anchorGroups) {
        const isSelected = Boolean(
          selectedAnchor && anchor.key === selectedAnchor.key
        );
        if (anchor.layer !== layer && !isSelected) continue;
        if (!anchor.meshes.some((m) => visibleSet.has(m))) continue;

        // Project anchor center and box extents for viewport inclusion
        v1.copy(anchor.worldCenter).project(camera);
        const centerInFront = v1.z >= -1 && v1.z <= 1;
        const sx = (v1.x * 0.5 + 0.5) * vp.width;
        const sy = (-v1.y * 0.5 + 0.5) * vp.height;

        let inViewport =
          centerInFront &&
          sx >= -marginEnter &&
          sx <= vp.width + marginEnter &&
          sy >= -marginEnter &&
          sy <= vp.height + marginEnter;
        let inBufferedViewport =
          centerInFront &&
          sx >= -marginStay &&
          sx <= vp.width + marginStay &&
          sy >= -marginStay &&
          sy <= vp.height + marginStay;

        // For long bones (e.g. radius/ulna/humerus) whose center might be near an edge,
        // also check projected box corners when center isn't already inside
        if (!inViewport) {
          const min = anchor.worldBox.min;
          const max = anchor.worldBox.max;
          corners[0].set(min.x, min.y, min.z);
          corners[1].set(min.x, max.y, max.z);
          corners[2].set(max.x, min.y, max.z);
          corners[3].set(max.x, max.y, min.z);
          for (let c = 0; c < 4; c++) {
            v1.copy(corners[c]).project(camera);
            if (v1.z < -1 || v1.z > 1) continue;
            const csx = (v1.x * 0.5 + 0.5) * vp.width;
            const csy = (-v1.y * 0.5 + 0.5) * vp.height;
            if (
              csx >= -marginEnter &&
              csx <= vp.width + marginEnter &&
              csy >= -marginEnter &&
              csy <= vp.height + marginEnter
            ) {
              inViewport = true;
              inBufferedViewport = true;
              break;
            }
            if (
              csx >= -marginStay &&
              csx <= vp.width + marginStay &&
              csy >= -marginStay &&
              csy <= vp.height + marginStay
            ) {
              inBufferedViewport = true;
            }
          }
        }

        const distToTarget = anchor.worldBox.distanceToPoint(target);

        inputs.push({
          key: anchor.key,
          structureId: anchor.structureId,
          side: anchor.side,
          label: anchor.label,
          fullName: anchor.fullName,
          layer: anchor.layer,
          regionId: anchor.regionId,
          screenX: sx,
          screenY: sy,
          distToTarget,
          inViewport,
          inBufferedViewport,
          isSelected,
        });
      }

      const prevLayout = railLayoutRef.current;
      const wasZoomed = prevLayout?.mode === "zoomed";
      const totalLayerAnchors = inputs.length;

      // In full-body overview, keep labels contextual and uncluttered by showing major
      // regional landmarks + selected structure; zooming in or choosing a regional model
      // automatically reveals full local detail.
      const useContextualOverview =
        regionId === "overview" &&
        !isIsolated &&
        zoomRatio < ZOOM_REGION_ENTER_RATIO &&
        !propsRef.current.showAllOverviewLabels &&
        inputs.length > 14;

      let railInputs = inputs;
      if (useContextualOverview) {
        const preferredSide: Canine3DSide = camPos.z >= 0 ? "R" : "L";
        const byRegion = new Map<Canine3DRegionId, RailAnchorInput[]>();
        const selectedItems: RailAnchorInput[] = [];

        for (const item of inputs) {
          if (item.isSelected) {
            selectedItems.push(item);
            continue;
          }
          if (
            (item.side === "L" || item.side === "R") &&
            item.side !== preferredSide
          ) {
            continue;
          }
          const list = byRegion.get(item.regionId) ?? [];
          list.push(item);
          byRegion.set(item.regionId, list);
        }

        const picked: RailAnchorInput[] = [...selectedItems];
        const pickedKeys = new Set(selectedItems.map((s) => s.key));
        const maxPerRegion = vp.width < 520 ? 1 : 2;
        const maxTotal = vp.width < 520 ? 8 : 14;

        for (const list of byRegion.values()) {
          list.sort((a, b) => {
            const ra = loaded.anchorByKey.get(a.key)?.worldRadius ?? 0;
            const rb = loaded.anchorByKey.get(b.key)?.worldRadius ?? 0;
            return rb - ra;
          });
          let added = 0;
          for (const candidate of list) {
            if (picked.length >= maxTotal || added >= maxPerRegion) break;
            if (pickedKeys.has(candidate.key)) continue;
            picked.push(candidate);
            pickedKeys.add(candidate.key);
            added++;
          }
        }
        railInputs = picked;
      }

      const rawLayout = build3DRailLayout(railInputs, {
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        zoomRatio,
        focusRadius,
        wasZoomedMode: wasZoomed,
        isolated: isIsolated,
        focusTargetZ: target.z,
        previousActiveKeys: prevLayout?.activeKeys ?? null,
        previousRailSideByKey:
          railSideMemoryRef.current.size > 0 ? railSideMemoryRef.current : null,
      });
      const nextLayout: RailLayoutResult =
        useContextualOverview
          ? { ...rawLayout, totalActiveLayerCount: totalLayerAnchors }
          : rawLayout;

      // Remember assigned rail sides so rotating 360° never shuffles pills between left & right!
      if (railSideMemoryRef.current.size === 0 || forceFreshSides) {
        for (const item of nextLayout.left) {
          railSideMemoryRef.current.set(item.key, "left");
        }
        for (const item of nextLayout.right) {
          railSideMemoryRef.current.set(item.key, "right");
        }
      } else {
        for (const item of nextLayout.left) {
          if (!railSideMemoryRef.current.has(item.key)) {
            railSideMemoryRef.current.set(item.key, "left");
          }
        }
        for (const item of nextLayout.right) {
          if (!railSideMemoryRef.current.has(item.key)) {
            railSideMemoryRef.current.set(item.key, "right");
          }
        }
      }

      // Skip React state update if mode, scrollability, and active key set are identical!
      if (
        prevLayout &&
        !forceFreshSides &&
        prevLayout.mode === nextLayout.mode &&
        prevLayout.scrollable === nextLayout.scrollable &&
        setsEqual(prevLayout.activeKeys, nextLayout.activeKeys) &&
        prevLayout.left.length === nextLayout.left.length &&
        prevLayout.right.length === nextLayout.right.length
      ) {
        return;
      }

      railLayoutRef.current = nextLayout;
      setRailLayout(nextLayout);
      overlayHandleRef.current?.invalidateMetrics();
    },
    [resolveSelectedAnchorGroup]
  );

  /**
   * Imperatively updates SVG leader lines and surface pins ONLY for the rail rows
   * currently visible inside the scroll viewport.
   *
   * - `exactOcclusion = false` during active drag/rotation: fast bounding-sphere +
   *   front-hemisphere check (<0.3ms, 0 triangle raycasts, 0 React renders!).
   * - `exactOcclusion = true` when camera settles: exact triangle raycast ONLY on
   *   the ~12-22 visible rail rows (<1.5ms once on settle).
   */
  const updateConnectorsImperative = useCallback(
    (exactOcclusion: boolean) => {
      const overlay = overlayHandleRef.current;
      const loaded = activeLoadedRef.current;
      const camera = cameraRef.current;
      const {
        hideLabels: labelsHidden,
        isolated: isIsolated,
        hoveredKey: hovKey,
        viewportSize: vp,
        selectedStructureId: selId,
        selectedSide: selSide,
        activeLayer: layer,
      } = propsRef.current;

      if (!overlay || !loaded || !camera || labelsHidden || vp.width <= 0 || vp.height <= 0) {
        overlay?.clearConnectors();
        return 0;
      }

      const t0 = performance.now();
      camera.updateMatrixWorld();
      const camPos = camera.position;
      const raycaster = raycasterRef.current;
      const { v1, dir, hitPt } = scratchRef.current;
      const visibleDescs = visibleDescriptorsRef.current;

      const visibleRows = overlay.getVisibleRailRows();
      const connectors: ImperativeConnectorItem[] = [];
      const occludedKeys = new Set<string>();

      // Region-accelerated fast bounding-sphere occlusion (<0.3ms, zero allocations!)
      const regionBuckets = occluderRegionsRef.current;
      const isOccludedFast = (
        samplePoint: THREE.Vector3,
        ownSet: Set<THREE.Mesh>
      ): boolean => {
        dir.copy(samplePoint).sub(camPos);
        const dist = dir.length();
        if (dist < 0.015) return false;
        dir.divideScalar(dist);
        const maxDistSq = (dist - 0.012) * (dist - 0.012);
        raycaster.ray.set(camPos, dir);

        for (let b = 0; b < regionBuckets.length; b++) {
          const bucket = regionBuckets[b];
          if (!raycaster.ray.intersectsBox(bucket.box)) continue;
          const items = bucket.items;
          for (let i = 0; i < items.length; i++) {
            const d = items[i];
            if (ownSet.has(d.mesh)) continue;
            if (raycaster.ray.intersectSphere(d.innerSphere, hitPt)) {
              if (hitPt.distanceToSquared(camPos) < maxDistSq) {
                return true;
              }
            }
          }
        }
        return false;
      };

      // Exact triangle-level occlusion check used once when camera settles
      const isOccludedExact = (
        samplePoint: THREE.Vector3,
        ownSet: Set<THREE.Mesh>
      ): { occluded: boolean; blockerLayer: "Bones" | "Muscles" | null } => {
        dir.copy(samplePoint).sub(camPos);
        const dist = dir.length();
        if (dist < 0.01) return { occluded: false, blockerLayer: null };
        dir.divideScalar(dist);
        raycaster.ray.set(camPos, dir);
        raycaster.near = 0.005;
        raycaster.far = Math.max(0.01, dist - 0.008);

        const hitCandidates: MeshDescriptor[] = [];
        for (let i = 0; i < visibleDescs.length; i++) {
          const d = visibleDescs[i];
          if (ownSet.has(d.mesh)) continue;
          if (raycaster.ray.intersectsBox(d.worldBox)) {
            hitCandidates.push(d);
          }
        }
        if (hitCandidates.length === 0) {
          return { occluded: false, blockerLayer: null };
        }
        const meshes = hitCandidates.map((c) => c.mesh);
        const hits = raycaster.intersectObjects(meshes, false);
        if (hits.length === 0) {
          return { occluded: false, blockerLayer: null };
        }
        const firstMesh = hits[0].object as THREE.Mesh;
        const blocker = hitCandidates.find((c) => c.mesh === firstMesh);
        return {
          occluded: true,
          blockerLayer: blocker?.meta.layer ?? null,
        };
      };

      const selectedAnchor = resolveSelectedAnchorGroup(
        loaded,
        selId,
        selSide,
        camPos
      );
      let nextOcclusionHint: {
        structureName: string;
        side: Canine3DSide | null;
        blockedByMuscles: boolean;
      } | null = null;

      const visibleSet = visibleDescriptorSetRef.current;
      for (let r = 0; r < visibleRows.length; r++) {
        const row = visibleRows[r];
        const anchor = loaded.anchorByKey.get(row.key);
        if (!anchor || !anchor.meshes.some((m) => visibleSet.has(m))) {
          occludedKeys.add(row.key);
          continue;
        }

        // Zero-GC surface sample selection: during drag pick the single best front-facing
        // surface sample in O(k) without allocating or sorting arrays!
        let bestSample: SurfaceSample | null = null;
        let bestSx = 0;
        let bestSy = 0;
        let blockedByMuscles = false;

        const samples = anchor.samples;
        if (!exactOcclusion && samples.length > 0) {
          let topIdx = 0;
          let secondIdx = -1;
          let topDot = -2;
          let secondDot = -2;
          for (let s = 0; s < samples.length; s++) {
            const pt = samples[s].point;
            const dot = samples[s].normal.dot(dir.copy(camPos).sub(pt).normalize());
            if (dot > topDot) {
              secondDot = topDot;
              secondIdx = topIdx;
              topDot = dot;
              topIdx = s;
            } else if (dot > secondDot) {
              secondDot = dot;
              secondIdx = s;
            }
          }
          const tryIndices =
            row.isSelected && secondIdx >= 0 ? [topIdx, secondIdx] : [topIdx];
          for (let t = 0; t < tryIndices.length; t++) {
            const sample = samples[tryIndices[t]];
            v1.copy(sample.point).project(camera);
            if (v1.z < -1 || v1.z > 1) continue;
            const sx = Math.round((v1.x * 0.5 + 0.5) * vp.width * 10) / 10;
            const sy = Math.round((-v1.y * 0.5 + 0.5) * vp.height * 10) / 10;
            if (sx < 8 || sx > vp.width - 8 || sy < 8 || sy > vp.height - 8) {
              continue;
            }
            if (isIsolated || !isOccludedFast(sample.point, anchor.meshSet)) {
              bestSample = sample;
              bestSx = sx;
              bestSy = sy;
              break;
            }
          }
        } else {
          const maxTries = row.isSelected
            ? Math.min(8, samples.length)
            : Math.min(4, samples.length);
          const orderedSamples =
            samples.length <= 2
              ? samples
              : [...samples].sort((a, b) => {
                  const fa = a.normal.dot(
                    dir.copy(camPos).sub(a.point).normalize()
                  );
                  const fb = b.normal.dot(
                    dir.copy(camPos).sub(b.point).normalize()
                  );
                  return fb - fa;
                });

          for (let sIdx = 0; sIdx < maxTries; sIdx++) {
            const sample = orderedSamples[sIdx];
            v1.copy(sample.point).project(camera);
            if (v1.z < -1 || v1.z > 1) continue;
            const sx = Math.round((v1.x * 0.5 + 0.5) * vp.width * 10) / 10;
            const sy = Math.round((-v1.y * 0.5 + 0.5) * vp.height * 10) / 10;
            if (sx < 8 || sx > vp.width - 8 || sy < 8 || sy > vp.height - 8) {
              continue;
            }
            if (isIsolated) {
              bestSample = sample;
              bestSx = sx;
              bestSy = sy;
              break;
            }
            const occ = isOccludedExact(sample.point, anchor.meshSet);
            if (!occ.occluded) {
              bestSample = sample;
              bestSx = sx;
              bestSy = sy;
              break;
            } else if (occ.blockerLayer === "Muscles") {
              blockedByMuscles = true;
            }
          }
        }

        if (bestSample) {
          connectors.push({
            key: row.key,
            structureId: row.structureId,
            side: row.side,
            layer: row.layer,
            railSide: row.railSide,
            pinX: bestSx,
            pinY: bestSy,
            pillEdgeX: row.pillEdgeX,
            pillMidY: row.pillMidY,
            isSelected: row.isSelected,
            isHovered: row.isHovered,
          });
        } else {
          // Name remains in the rail, pin & leader line suppressed until surface is visible again!
          occludedKeys.add(row.key);
          if (row.isSelected && !isIsolated && exactOcclusion) {
            nextOcclusionHint = {
              structureName: anchor.fullName,
              side: anchor.side,
              blockedByMuscles,
            };
          }
        }
      }

      // Check selected structure occlusion when settled even if it's currently scrolled out of the rail view
      if (exactOcclusion && selectedAnchor && !isIsolated && !nextOcclusionHint) {
        const anyVisible = selectedAnchor.meshes.some((m) => visibleSet.has(m));
        if (!anyVisible) {
          nextOcclusionHint = {
            structureName: selectedAnchor.fullName,
            side: selectedAnchor.side,
            blockedByMuscles:
              selectedAnchor.layer === "muscles" && layer !== "muscles",
          };
        }
      }

      overlay.applyConnectors(connectors, occludedKeys, hovKey);

      if (exactOcclusion) {
        setOcclusionHint((prev) =>
          prev?.structureName === nextOcclusionHint?.structureName &&
          prev?.side === nextOcclusionHint?.side &&
          prev?.blockedByMuscles === nextOcclusionHint?.blockedByMuscles
            ? prev
            : nextOcclusionHint
        );
      }

      const elapsed = performance.now() - t0;
      if (!exactOcclusion) {
        const p = perfRef.current.overlayMs;
        p.push(elapsed);
        if (p.length > 60) p.shift();
      }

      return connectors.length;
    },
    [resolveSelectedAnchorGroup]
  );

  // Rail scroll handler: updates SVG connectors on next animation frame (0 WebGL render needed!)
  const handleRailScroll = useCallback(() => {
    if (connectorRafRef.current !== null) return;
    connectorRafRef.current = window.requestAnimationFrame(() => {
      connectorRafRef.current = null;
      const count = updateConnectorsImperative(!isMovingRef.current);
      flushPerfTelemetry(count);
    });
  }, [updateConnectorsImperative, flushPerfTelemetry]);

  // Demand-driven single-frame scheduler (ZERO rendering when idle, strictly 1 rAF at a time!)
  const requestRender = useCallback(
    (exactLabelsOnSettle = false) => {
      dirtyRef.current = true;
      // Guard against re-entrant controls.update() -> "change" -> requestRender() inside tick!
      if (inTickRef.current || rafIdRef.current !== null) return;

      const tick = (now: number) => {
        rafIdRef.current = null;
        inTickRef.current = true;
        try {
          const renderer = rendererRef.current;
          const scene = sceneRef.current;
          const camera = cameraRef.current;
          const controls = controlsRef.current;
          if (!renderer || !scene || !camera || !controls) return;

          // Track frame-to-frame delta during sustained motion
          const perf = perfRef.current;
          if (perf.lastFrameAt > 0) {
            const dt = now - perf.lastFrameAt;
            if (dt > 0 && dt < 250) {
              perf.frameDeltas.push(dt);
              if (perf.frameDeltas.length > 90) perf.frameDeltas.shift();
            }
          }
          perf.lastFrameAt = now;

          let needsMoreFrames = false;

          // Smooth 360-degree hands-free turntable spin when enabled by the student (zero GC)
          if (autoSpinRef.current) {
            const offset = scratchRef.current.dir
              .copy(camera.position)
              .sub(controls.target);
            const cosA = Math.cos(0.016);
            const sinA = Math.sin(0.016);
            const nx = offset.x * cosA - offset.z * sinA;
            const nz = offset.x * sinA + offset.z * cosA;
            offset.x = nx;
            offset.z = nz;
            camera.position.copy(controls.target).add(offset);
            needsMoreFrames = true;
          }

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

          const prevPos = lastCamPosRef.current;
          const prevTarget = lastCamTargetRef.current;
          // Clear dirty BEFORE controls.update() so re-entrant "change" from damping
          // does not keep dirtyRef permanently true after camera stops moving
          dirtyRef.current = false;
          controls.update();

          const camMoved =
            camera.position.distanceToSquared(prevPos) > 1e-9 ||
            controls.target.distanceToSquared(prevTarget) > 1e-9;

          if (camMoved) {
            prevPos.copy(camera.position);
            prevTarget.copy(controls.target);
            needsMoreFrames = true;
          }

          // Render 3D scene & measure GPU/CPU submission cost
          const rStart = performance.now();
          renderer.render(scene, camera);
          const rElapsed = performance.now() - rStart;
          perf.renderMs.push(rElapsed);
          if (perf.renderMs.length > 60) perf.renderMs.shift();
          dirtyRef.current = false;

          // Update zoom readout imperatively (ZERO React re-render during zoom/orbit!)
          const dist = Math.max(
            0.05,
            camera.position.distanceTo(controls.target)
          );
          const zoomRatio = baseDistanceRef.current / dist;
          const pct = Math.max(25, Math.min(999, Math.round(zoomRatio * 100)));
          if (zoomReadoutRef.current) {
            zoomReadoutRef.current.textContent = `${pct}%`;
          }

          // Check if zoom crossed overview <-> zoomed boundary or panned to a new zoomed region
          const curMode = railLayoutRef.current?.mode ?? "overview";
          const nextMode = resolveZoomFilterMode(
            zoomRatio,
            curMode === "zoomed",
            propsRef.current.isolated
          );
          const targetMovedSq = controls.target.distanceToSquared(
            lastPanCheckTargetRef.current
          );
          const shouldCheckRegionalPan =
            !propsRef.current.hideLabels &&
            (nextMode !== curMode ||
              (nextMode === "zoomed" &&
                targetMovedSq > 0.0004 &&
                now - lastPanCheckTimeRef.current > 110));

          if (shouldCheckRegionalPan) {
            lastPanCheckTimeRef.current = now;
            lastPanCheckTargetRef.current.copy(controls.target);
            syncRailLayout(false);
          }

          // Update visible rail connectors imperatively at most ONCE per animation frame!
          const settled =
            !needsMoreFrames && !isMovingRef.current && !autoSpinRef.current;
          const connectorCount = updateConnectorsImperative(
            settled || exactLabelsOnSettle
          );

          if (settled || now - perf.lastFlushAt > 200) {
            perf.lastFlushAt = now;
            flushPerfTelemetry(connectorCount);
          }

          if ((needsMoreFrames || dirtyRef.current) && rafIdRef.current === null) {
            rafIdRef.current = window.requestAnimationFrame(tick);
          } else if (!needsMoreFrames) {
            perf.lastFrameAt = 0;
          }
        } finally {
          inTickRef.current = false;
        }
      };

      rafIdRef.current = window.requestAnimationFrame(tick);
    },
    [syncRailLayout, updateConnectorsImperative, flushPerfTelemetry]
  );

  // Smoothly animate camera to target position & lookAt (instant if reduced motion)
  const animateCameraTo = useCallback(
    (endPos: THREE.Vector3, endTarget: THREE.Vector3, durationMs = 320) => {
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
        syncRailLayout(false);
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
      requestRender(false);
    },
    [syncRailLayout, requestRender]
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
      animateCameraTo(endPos, target, 320);
    },
    [animateCameraTo]
  );

  // Apply mesh visibility and anatomical highlight materials (0 per-mesh React state)
  const applyMeshVisualState = useCallback(
    (rebuildRails = true) => {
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
      const selectedMeshSet = selectedAnchor?.meshSet ?? null;
      const hoveredAnchor = hovKey ? loaded.anchorByKey.get(hovKey) ?? null : null;
      const hoveredMeshSet = hoveredAnchor?.meshSet ?? null;
      const partObjectSet =
        partObjects && partObjects.length > 0 ? new Set(partObjects) : null;

      const selectedLayerType = selectedAnchor?.layer ?? layer;
      const activeSelectMat =
        selectedLayerType === "joints"
          ? mats.selectedJoint
          : selectedLayerType === "muscles"
            ? mats.selectedMuscle
            : mats.selectedBone;

      const visList: MeshDescriptor[] = [];
      const useStaticBatch = Boolean(
        loaded.batch && !(isIsolated && selectedMeshSet && selectedMeshSet.size > 0)
      );

      // Toggle merged static batches (~4 draw calls Bones, ~9 draw calls Muscles)
      if (loaded.batch) {
        loaded.batch.group.visible = useStaticBatch;
        if (useStaticBatch) {
          const showMuscles = layer === "muscles";
          for (const m of loaded.batch.bonesBase) m.visible = true;
          for (const m of loaded.batch.bonesDewclaw) m.visible = showDewclaw;
          for (const m of loaded.batch.musclesBase) m.visible = showMuscles;
          for (const m of loaded.batch.musclesDewclaw) {
            m.visible = showMuscles && showDewclaw;
          }
        }
      }

      for (const desc of loaded.descriptors) {
        const isSelectedMesh = Boolean(
          selectedMeshSet && selectedMeshSet.has(desc.mesh)
        );
        const isHoveredMesh = Boolean(
          hoveredMeshSet && hoveredMeshSet.has(desc.mesh)
        );
        const isPartCandidateMesh = Boolean(
          partObjectSet && partObjectSet.has(desc.meta.nodeName)
        );

        let logicallyVisible = true;
        if (desc.meta.isHindDewclawVariant && !showDewclaw && !isSelectedMesh) {
          logicallyVisible = false;
        } else if (isIsolated && selectedMeshSet && selectedMeshSet.size > 0) {
          logicallyVisible = isSelectedMesh;
        } else if (layer === "skeleton" || layer === "joints") {
          logicallyVisible = desc.meta.layer === "Bones" || isSelectedMesh;
        } else {
          logicallyVisible = true;
        }

        if (logicallyVisible) visList.push(desc);

        // When merged static batch is active, only draw highlighted individual meshes on top!
        const isHighlighted =
          isPartCandidateMesh || isSelectedMesh || isHoveredMesh;
        desc.mesh.visible = useStaticBatch
          ? logicallyVisible && isHighlighted
          : logicallyVisible;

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

      visibleDescriptorsRef.current = visList;
      visibleDescriptorSetRef.current = new Set(visList);

      // Partition major visible occluders (radius >= 1.6cm) into 8 regional AABB buckets
      const byRegion = new Map<string, { box: THREE.Box3; items: MeshDescriptor[] }>();
      for (let i = 0; i < visList.length; i++) {
        const d = visList[i];
        if (d.worldRadius < 0.016) continue;
        const key = d.meta.regionId || "overview";
        let bucket = byRegion.get(key);
        if (!bucket) {
          bucket = { box: new THREE.Box3(), items: [] };
          byRegion.set(key, bucket);
        }
        bucket.box.union(d.worldBox);
        bucket.items.push(d);
      }
      occluderRegionsRef.current = Array.from(byRegion.values());

      if (rebuildRails) {
        syncRailLayout(false);
      }
      requestRender(true);
    },
    [resolveSelectedAnchorGroup, syncRailLayout, requestRender]
  );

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
      // Skip expensive 4x MSAA on high-DPR mobile screens where native pixel density is already sharp
      const useAntialias = (window.devicePixelRatio || 1) < 1.75;
      renderer = new THREE.WebGLRenderer({
        antialias: useAntialias,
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

    const initDpr = Math.min(window.devicePixelRatio || 1, 2);
    activeDprRef.current = initDpr;
    renderer.setPixelRatio(initDpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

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
    controls.zoomToCursor = true;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 1.05;
    controls.panSpeed = 0.85;
    controls.minDistance = 0.06;
    controls.maxDistance = 4.8;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.minPolarAngle = 0.04;
    controls.maxPolarAngle = Math.PI - 0.04;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x64748b, 1.15);
    const key = new THREE.DirectionalLight(0xffffff, 1.25);
    key.position.set(1.6, 2.4, -2.0);
    const fill = new THREE.DirectionalLight(0xe2e8f0, 0.72);
    fill.position.set(-1.8, 1.0, 2.2);
    scene.add(hemi, key, fill);

    const sharedMaterials = {
      selectedBone: new THREE.MeshPhongMaterial({
        color: new THREE.Color(0x4ca771),
        emissive: new THREE.Color(0x1f613b),
        emissiveIntensity: 0.52,
        shininess: 22,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      selectedJoint: new THREE.MeshPhongMaterial({
        color: new THREE.Color(0x63b3d1),
        emissive: new THREE.Color(0x1a536c),
        emissiveIntensity: 0.56,
        shininess: 24,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      selectedMuscle: new THREE.MeshPhongMaterial({
        color: new THREE.Color(0xdf8862),
        emissive: new THREE.Color(0x873a1d),
        emissiveIntensity: 0.5,
        shininess: 20,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      partCandidate: new THREE.MeshPhongMaterial({
        color: new THREE.Color(0xebc46b),
        emissive: new THREE.Color(0x95620d),
        emissiveIntensity: 0.52,
        shininess: 24,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
      hovered: new THREE.MeshPhongMaterial({
        color: new THREE.Color(0x7ac78e),
        emissive: new THREE.Color(0x2f7d4c),
        emissiveIntensity: 0.34,
        shininess: 20,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    };

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;
    lightsRef.current = { hemi, key, fill };
    sharedMaterialsRef.current = sharedMaterials;
    lastCamPosRef.current.copy(camera.position);
    lastCamTargetRef.current.copy(controls.target);

    const onControlsStart = () => {
      cameraAnimRef.current = null;
      if (autoSpinRef.current) setAutoSpin(false);
      isMovingRef.current = true;
      applyAdaptiveDpr(true);
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
    const onControlsChange = () => {
      requestRender(false);
    };
    const onControlsEnd = () => {
      isMovingRef.current = false;
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        applyAdaptiveDpr(false);
        syncRailLayout(false);
        requestRender(true);
      }, 220);
    };
    controls.addEventListener("start", onControlsStart);
    controls.addEventListener("change", onControlsChange);
    controls.addEventListener("end", onControlsEnd);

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

    // Drag vs tap guard so rotating/panning/pinching NEVER accidentally selects a mesh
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

      const visibleMeshes = visibleDescriptorsRef.current.map((d) => d.mesh);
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
      overlayHandleRef.current?.invalidateMetrics();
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
      if (connectorRafRef.current !== null) {
        window.cancelAnimationFrame(connectorRafRef.current);
        connectorRafRef.current = null;
      }
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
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
        if (entry.batch) disposeSceneObject(entry.batch.group);
      }
      regionsCache.clear();
      activeLoadedRef.current = null;
      visibleDescriptorsRef.current = [];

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync rail layout when user toggles overview label density
  useEffect(() => {
    if (!activeLoadedRef.current) return;
    syncRailLayout(true);
    requestRender(true);
  }, [showAllOverviewLabels, syncRailLayout, requestRender]);

  // 3. Synchronize lighting with Light / Dark mode (never reloads model or resets camera)
  useEffect(() => {
    const lights = lightsRef.current;
    if (!lights) return;
    if (theme === "dark") {
      lights.hemi.intensity = 1.28;
      lights.hemi.groundColor.setHex(0x16474a);
      lights.key.intensity = 1.38;
      lights.fill.intensity = 0.82;
    } else {
      lights.hemi.intensity = 1.15;
      lights.hemi.groundColor.setHex(0x88a89a);
      lights.key.intensity = 1.22;
      lights.fill.intensity = 0.72;
    }
    requestRender(false);
  }, [theme, requestRender]);

  // Kick off / stop continuous 360° turntable spin cleanly
  useEffect(() => {
    if (autoSpin) {
      perfRef.current = {
        frameDeltas: [],
        renderMs: [],
        overlayMs: [],
        lastFrameAt: 0,
        lastFlushAt: 0,
      };
      applyAdaptiveDpr(true);
      requestRender(false);
    } else {
      applyAdaptiveDpr(false);
      requestRender(true);
    }
  }, [autoSpin, applyAdaptiveDpr, requestRender]);

  // 4. Load active GLB (overview.glb or requested regional GLB) strictly on demand,
  //    never drawing duplicate overview and regional surfaces simultaneously!
  useEffect(() => {
    if (
      !catalog ||
      !sceneRef.current ||
      !cameraRef.current ||
      !controlsRef.current
    ) {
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
      // Remove any previously mounted model root & static batch so overview & regional NEVER duplicate
      for (const entry of loadedRegionsRef.current.values()) {
        if (entry !== loaded) {
          if (scene.children.includes(entry.root)) scene.remove(entry.root);
          if (entry.batch && scene.children.includes(entry.batch.group)) {
            scene.remove(entry.batch.group);
          }
        }
      }
      if (!scene.children.includes(loaded.root)) {
        scene.add(loaded.root);
      }
      if (loaded.batch && !scene.children.includes(loaded.batch.group)) {
        scene.add(loaded.batch.group);
      }
      activeLoadedRef.current = loaded;

      const cam = cameraRef.current!;
      const vFovRad = THREE.MathUtils.degToRad(cam.fov);
      const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * cam.aspect);
      const dogW = Math.max(0.08, loaded.bounds.max.x - loaded.bounds.min.x);
      const dogH = Math.max(0.08, loaded.bounds.max.y - loaded.bounds.min.y);
      const railSpanFraction = propsRef.current.viewportSize.width < 520 ? 0.72 : 0.6;
      const distForH = (dogH * 0.5) / (Math.tan(vFovRad * 0.5) * 0.78);
      const distForW =
        (dogW * 0.5) / (Math.tan(hFovRad * 0.5) * railSpanFraction);
      const fitDist = Math.max(0.26, distForH, distForW);
      if (controlsRef.current) {
        controlsRef.current.maxDistance = Math.max(4.5, fitDist * 2.2);
      }
      baseDistanceRef.current = fitDist;
      const defaultTarget = loaded.boundsCenter.clone();
      const defaultPos = defaultTarget
        .clone()
        .add(new THREE.Vector3(0.06 * fitDist, 0.1 * fitDist, -fitDist));
      defaultCameraPoseRef.current = { pos: defaultPos, target: defaultTarget };

      setLoadingText(null);
      setErrorMessage(null);
      applyMeshVisualState(false);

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
      syncRailLayout(true);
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
    syncRailLayout,
  ]);

  // Reset rolling telemetry when switching layer, hideLabels, or region so each scenario measures cleanly
  useEffect(() => {
    perfRef.current = {
      frameDeltas: [],
      renderMs: [],
      overlayMs: [],
      lastFrameAt: 0,
      lastFlushAt: 0,
    };
  }, [activeLayer, hideLabels, activeRegionId]);

  // 5. Sync materials & visibility on layer, selection, isolate, hover, or variant change
  useEffect(() => {
    applyMeshVisualState(true);
  }, [
    activeLayer,
    selectedStructureId,
    selectedSide,
    isolated,
    showDewclawVariant,
    hideLabels,
    highlightedPartObjectNames,
    sceneReadyNonce,
    viewportSize,
    applyMeshVisualState,
  ]);

  // Hover only updates mesh material + connector highlight (never rebuilds rail list!)
  useEffect(() => {
    applyMeshVisualState(false);
  }, [hoveredKey, applyMeshVisualState]);

  // After railLayout commits to DOM, refresh SVG connectors once so leaders match newly rendered rails
  useEffect(() => {
    if (!railLayout || hideLabels) {
      overlayHandleRef.current?.clearConnectors();
      return;
    }
    const id = window.requestAnimationFrame(() => {
      const count = updateConnectorsImperative(!isMovingRef.current);
      flushPerfTelemetry(count);
    });
    return () => window.cancelAnimationFrame(id);
  }, [railLayout, hideLabels, updateConnectorsImperative, flushPerfTelemetry]);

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
      onActiveRegionChange("overview");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequestNonce, selectedStructureId, selectedSide]);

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
      280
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

  const selectedKey = useMemo(() => {
    const loaded = activeLoadedRef.current;
    if (!loaded || !selectedStructureId) return null;
    const anchor = resolveSelectedAnchorGroup(
      loaded,
      selectedStructureId,
      selectedSide,
      cameraRef.current?.position
    );
    return anchor?.key ?? null;
    // sceneReadyNonce ensures recomputation once GLB is mounted
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStructureId, selectedSide, sceneReadyNonce, resolveSelectedAnchorGroup]);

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
            <span
              ref={zoomReadoutRef}
              className="ar-tabular ar-zoom-readout"
              data-testid="canine-3d-zoom-readout"
            >
              100%
            </span>{" "}
            zoom
            {!hideLabels && railLayout ? (
              <>
                {" "}
                ·{" "}
                <span data-testid="canine-3d-label-status">
                  {railLayout.mode === "zoomed"
                    ? `${railLayout.shownCount} of ${railLayout.totalActiveLayerCount} in view`
                    : railLayout.mode === "isolated"
                      ? `Isolated (${railLayout.shownCount})`
                      : `${railLayout.shownCount} labels`}
                </span>
              </>
            ) : null}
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
            className={`ar-btn ar-btn-sm ${autoSpin ? "ar-btn-primary" : "ar-btn-ghost"}`}
            onClick={() => setAutoSpin((s) => !s)}
            aria-pressed={autoSpin}
            aria-label={autoSpin ? "Stop 360 degree spin" : "Spin 360 degrees"}
            data-testid="canine-3d-spin-btn"
          >
            <span>{autoSpin ? "Stop spin" : "Spin 360°"}</span>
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

          {onToggleFocusView && (
            <button
              type="button"
              className={`ar-btn ar-btn-sm ar-focus-view-btn ${isFocusedView ? "ar-btn-primary" : "ar-btn-ghost"}`}
              onClick={onToggleFocusView}
              aria-pressed={isFocusedView}
              aria-label={isFocusedView ? "Exit focused view" : "Focused viewing mode"}
              title={isFocusedView ? "Restore side panels" : "Expand 3D viewer"}
              data-testid="canine-3d-focus-view-btn"
            >
              {isFocusedView ? <MinimizeIcon size={14} /> : <MaximizeIcon size={14} />}
              <span>{isFocusedView ? "Restore" : "Focus view"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Contextual subbar: bilateral L/R side switch, overview label density, regional detail loader, dewclaw variant */}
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
            {activeRegionId === "overview" &&
              !hideLabels &&
              railLayout?.mode === "overview" &&
              railLayout.totalActiveLayerCount > 14 && (
                <button
                  type="button"
                  className={`ar-btn ar-btn-xs ${showAllOverviewLabels ? "ar-btn-tint" : "ar-btn-ghost"}`}
                  onClick={() => setShowAllOverviewLabels((v) => !v)}
                  aria-pressed={showAllOverviewLabels}
                  data-testid="canine-3d-label-density-btn"
                >
                  {showAllOverviewLabels
                    ? "Key labels only"
                    : `Show all ${railLayout.totalActiveLayerCount} labels`}
                </button>
              )}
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
        data-rail-mode={railLayout?.mode ?? "none"}
      >
        <div ref={canvasHostRef} className="ar-3d-canvas-host" />

        {/* 2D-Style Scrollable Side Rails + Imperative 1:1 SVG Leader Lines & Pins */}
        {!loadingText && !errorMessage && !webglLost && (
          <Canine3DCalloutOverlay
            ref={overlayHandleRef}
            layout={railLayout}
            hideLabels={hideLabels}
            viewportWidth={viewportSize.width}
            viewportHeight={viewportSize.height}
            selectedKey={selectedKey}
            hoveredKey={hoveredKey}
            onSelectLabel={handleLabelSelect}
            onHoverKeyChange={setHoveredKey}
            onRailScroll={handleRailScroll}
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
              {webglLost
                ? "3D graphics context interrupted"
                : "3D model unavailable"}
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
