"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type {
  Canine3DCatalog,
  Canine3DRegionId,
} from "@/domain/anatomy/canine3dTypes";
import type { AnatomyStructure } from "@/domain/anatomy/types";
import type { Exam3DRef } from "@/domain/practice/types";
import {
  buildJointSetsByMeshIndex,
  layerForStructureType,
  parseGlbNodeMetadata,
  resolveMeshClickSelection,
  type ParsedGlbNodeMetadata,
} from "@/features/atlas/canine3dLogic";
import {
  AlertTriangleIcon,
  AtlasIcon,
  Cube3DIcon,
  ResetIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/features/atlas/components/BrandIcons";
import { useTheme } from "@/features/theme/ThemeProvider";

export interface Practice3DFeedback {
  correct: boolean;
  selectedStructureId: string | null;
}

export interface Practice3DStageProps {
  model3dRef: Exam3DRef;
  catalog: Canine3DCatalog | null;
  structuresById: Map<string, AnatomyStructure>;
  /** "highlight": target is highlighted for MCQ/exam/review. "locate": blank model where student clicks the target mesh. */
  interactionMode: "highlight" | "locate";
  interactiveDisabled?: boolean;
  feedback?: Practice3DFeedback | null;
  revealedLabel?: string;
  compact?: boolean;
  canSwitchTo2D?: boolean;
  onSwitchTo2D?: () => void;
  onSelectStructure?: (structureId: string, structureName: string) => void;
}

interface ParsedMeshEntry {
  mesh: THREE.Mesh;
  meta: ParsedGlbNodeMetadata;
  originalMaterial: THREE.Material | THREE.Material[];
}

// Module-level GLB cache so navigating between questions in the same region is instant
const glbCache = new Map<string, Promise<THREE.Group>>();

function loadGlbTemplate(url: string): Promise<THREE.Group> {
  let cached = glbCache.get(url);
  if (!cached) {
    const loader = new GLTFLoader();
    cached = new Promise<THREE.Group>((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          gltf.scene.updateMatrixWorld(true);
          resolve(gltf.scene);
        },
        undefined,
        (err) => {
          glbCache.delete(url);
          reject(err instanceof Error ? err : new Error("Failed to load 3D model."));
        }
      );
    });
    glbCache.set(url, cached);
  }
  return cached;
}

function getModelUrl(
  regionId: Canine3DRegionId,
  catalog: Canine3DCatalog | null
): string | null {
  if (!catalog) return null;
  const match =
    catalog.models.find((m) => m.id === regionId) ??
    catalog.models.find((m) => m.id === "overview") ??
    catalog.models[0];
  return match?.url ?? null;
}

function computeCameraPoseForBox(
  box: THREE.Box3,
  fovDeg: number,
  aspect: number,
  paddingMultiplier: number
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() * 0.5, 0.04);
  const vFov = THREE.MathUtils.degToRad(fovDeg);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(aspect, 0.5));
  const limitingFov = Math.min(vFov, hFov);
  const distance = (radius / Math.sin(limitingFov / 2)) * paddingMultiplier;

  // Slightly elevated 3/4 lateral camera view for clear veterinary orientation
  const dir = new THREE.Vector3(0.28, 0.24, -0.93).normalize();
  const position = center.clone().addScaledVector(dir, distance);
  return { position, target: center };
}

export function Practice3DStage({
  model3dRef,
  catalog,
  structuresById,
  interactionMode,
  interactiveDisabled = false,
  feedback = null,
  revealedLabel,
  compact = false,
  canSwitchTo2D = false,
  onSwitchTo2D,
  onSelectStructure,
}: Practice3DStageProps) {
  const { theme: resolvedTheme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isolated, setIsolated] = useState<boolean>(false);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const entriesRef = useRef<ParsedMeshEntry[]>([]);
  const fullBoundsRef = useRef<THREE.Box3 | null>(null);
  const targetBoundsRef = useRef<THREE.Box3 | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const materialsToDisposeRef = useRef<THREE.Material[]>([]);

  const jointSetsByMeshName = useMemo(
    () => buildJointSetsByMeshIndex(catalog?.jointSets ?? []),
    [catalog]
  );

  // Set of mesh names belonging to a target joint set (when target is a joint)
  const targetJointMembers = useMemo(() => {
    const members = new Set<string>();
    if (!catalog || model3dRef.layer !== "joint") return members;
    for (const js of catalog.jointSets) {
      if (js.atlasId === model3dRef.structureId) {
        if (!model3dRef.side || js.side === model3dRef.side || js.side === "axial") {
          for (const m of js.members) members.add(m);
        }
      }
    }
    if (members.size === 0) {
      for (const js of catalog.jointSets) {
        if (js.atlasId === model3dRef.structureId) {
          for (const m of js.members) members.add(m);
        }
      }
    }
    return members;
  }, [catalog, model3dRef.layer, model3dRef.structureId, model3dRef.side]);

  const modelUrl = useMemo(
    () => getModelUrl(model3dRef.regionId, catalog),
    [model3dRef.regionId, catalog]
  );

  // Reset isolate toggle whenever question changes
  useEffect(() => {
    setIsolated(false);
  }, [model3dRef.structureId, model3dRef.regionId]);

  // 1. Initialize Three.js WebGL context once per mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      setStatus("error");
      setErrorMessage("WebGL is unavailable in this browser.");
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const width = Math.max(container.clientWidth, 260);
    const height = Math.max(container.clientHeight, compact ? 230 : 320);
    renderer.setSize(width, height, false);
    renderer.domElement.className = "ar-practice-3d-canvas";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.01, 50);
    camera.position.set(0.5, 0.35, -1.2);

    const hemiLight = new THREE.HemisphereLight(0xf7fcf5, 0x3b4d4a, 1.15);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(2.4, 3.2, -2.5);
    const fillLight = new THREE.DirectionalLight(0xd9f0e2, 0.65);
    fillLight.position.set(-2.2, 1.6, 2.2);
    scene.add(hemiLight, keyLight, fillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.78;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.65;
    controls.minDistance = 0.08;
    controls.maxDistance = 6.0;

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;

    let rafId: number | null = null;
    const renderFrame = () => {
      rafId = null;
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;
      controls.update();
      renderer.render(scene, camera);
    };

    const scheduleRender = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    renderOnceRef.current = scheduleRender;

    controls.addEventListener("change", scheduleRender);

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            const w = Math.max(container.clientWidth, 240);
            const h = Math.max(container.clientHeight, compact ? 220 : 280);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
            scheduleRender();
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      controls.removeEventListener("change", scheduleRender);
      controls.dispose();
      for (const mat of materialsToDisposeRef.current) {
        mat.dispose();
      }
      materialsToDisposeRef.current = [];
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      entriesRef.current = [];
      renderOnceRef.current = null;
    };
  }, [compact]);

  // 2. Sync background color with Light/Dark theme without reloading GLB
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.background = new THREE.Color(
      resolvedTheme === "dark" ? "#0B2230" : "#F2FAF0"
    );
    renderOnceRef.current?.();
  }, [resolvedTheme]);

  // 3. Load and mount the regional GLB whenever modelUrl changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !modelUrl) {
      if (!catalog) {
        setStatus("loading");
      } else {
        setStatus("error");
        setErrorMessage("3D model catalog is unavailable.");
      }
      return;
    }

    let cancelled = false;
    setStatus("loading");
    setErrorMessage(null);

    // Clear previous model group
    const prevGroup = scene.getObjectByName("ar-practice-3d-root");
    if (prevGroup) {
      scene.remove(prevGroup);
    }

    loadGlbTemplate(modelUrl)
      .then((template) => {
        if (cancelled || !sceneRef.current) return;

        const cloned = template.clone(true);
        cloned.name = "ar-practice-3d-root";
        cloned.updateMatrixWorld(true);

        const entries: ParsedMeshEntry[] = [];
        const fullBox = new THREE.Box3();

        cloned.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const meta = parseGlbNodeMetadata(
            obj.name,
            obj.userData as Record<string, unknown>,
            catalog
          );
          if (meta.isHindDewclawVariant) {
            obj.visible = false;
            return;
          }
          entries.push({
            mesh: obj,
            meta,
            originalMaterial: obj.material,
          });
          fullBox.expandByObject(obj);
        });

        sceneRef.current.add(cloned);
        entriesRef.current = entries;
        fullBoundsRef.current = fullBox.isEmpty() ? null : fullBox;
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus("error");
        setErrorMessage(
          err instanceof Error ? err.message : "Unable to load 3D model."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [modelUrl, catalog]);

  // 4. Apply layer visibility, highlight materials, and auto-frame camera
  useEffect(() => {
    if (status !== "ready") return;
    const entries = entriesRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls || entries.length === 0) return;

    // Dispose previously generated highlight materials
    for (const mat of materialsToDisposeRef.current) {
      mat.dispose();
    }
    materialsToDisposeRef.current = [];

    const isDark = resolvedTheme === "dark";
    const highlightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(isDark ? "#6DD175" : "#2FA35E"),
      emissive: new THREE.Color(isDark ? "#2F7F38" : "#1D6B3C"),
      emissiveIntensity: 0.68,
      roughness: 0.36,
      metalness: 0.04,
    });
    const wrongMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(isDark ? "#F08080" : "#B93838"),
      emissive: new THREE.Color(isDark ? "#6E2323" : "#6B1919"),
      emissiveIntensity: 0.5,
      roughness: 0.44,
      metalness: 0.04,
    });
    const mutedBoneMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(isDark ? "#94AEAC" : "#C5D2C9"),
      roughness: 0.72,
      metalness: 0.02,
      transparent: true,
      opacity: model3dRef.layer === "muscle" ? 0.42 : 0.22,
      depthWrite: false,
    });
    const mutedMuscleMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(isDark ? "#7C5B55" : "#C79C91"),
      roughness: 0.75,
      metalness: 0.02,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    materialsToDisposeRef.current.push(
      highlightMat,
      wrongMat,
      mutedBoneMat,
      mutedMuscleMat
    );

    const isTargetMesh = (entry: ParsedMeshEntry): boolean => {
      if (model3dRef.layer === "joint") {
        return targetJointMembers.has(entry.meta.nodeName);
      }
      if (!entry.meta.atlasIds.includes(model3dRef.structureId)) return false;
      if (model3dRef.side === "L" || model3dRef.side === "R") {
        // Prefer matching side if present, else highlight both
        return entry.meta.side === model3dRef.side || entry.meta.side === "axial" || entry.meta.side === "bilateral";
      }
      return true;
    };

    const hasSideMatch = entries.some(isTargetMesh);
    const matchesTarget = (entry: ParsedMeshEntry): boolean => {
      if (hasSideMatch) return isTargetMesh(entry);
      if (model3dRef.layer === "joint") {
        return targetJointMembers.has(entry.meta.nodeName);
      }
      return entry.meta.atlasIds.includes(model3dRef.structureId);
    };

    const matchesSelectedWrong = (entry: ParsedMeshEntry): boolean => {
      if (!feedback || feedback.correct || !feedback.selectedStructureId) {
        return false;
      }
      return entry.meta.atlasIds.includes(feedback.selectedStructureId);
    };

    const showTargetHighlight =
      interactionMode === "highlight" || Boolean(feedback);

    const targetBox = new THREE.Box3();
    const visibleBox = new THREE.Box3();

    for (const entry of entries) {
      const isMuscle = entry.meta.layer === "Muscles";
      // Hide muscles when inspecting bones/joints so skeletal targets are 100% unobstructed
      const baseVisible =
        model3dRef.layer === "muscle" ? true : !isMuscle;

      const isTarget = matchesTarget(entry);
      const isWrong = matchesSelectedWrong(entry);

      if (!baseVisible) {
        entry.mesh.visible = false;
        continue;
      }

      if (isolated && showTargetHighlight && !isTarget && !isWrong) {
        entry.mesh.visible = false;
        continue;
      }

      entry.mesh.visible = true;
      visibleBox.expandByObject(entry.mesh);

      if (isTarget) {
        targetBox.expandByObject(entry.mesh);
      }

      if (showTargetHighlight) {
        if (isTarget) {
          entry.mesh.material = highlightMat;
        } else if (isWrong) {
          entry.mesh.material = wrongMat;
        } else {
          entry.mesh.material = isMuscle ? mutedMuscleMat : mutedBoneMat;
        }
      } else {
        // Locate mode before answer: natural anatomical look with zero spoilers
        entry.mesh.material =
          model3dRef.layer === "muscle" && !isMuscle
            ? mutedBoneMat
            : entry.originalMaterial;
      }
    }

    targetBoundsRef.current = targetBox.isEmpty() ? null : targetBox;

    // Frame camera proportionally onto target (tight enough for small skull/pelvic bones while retaining regional context)
    const targetSize = targetBox.isEmpty()
      ? 0.05
      : targetBox.getSize(new THREE.Vector3()).length() * 0.5;
    const contextPad = Math.min(0.045, Math.max(targetSize * 0.9, 0.016));

    const focusBox =
      showTargetHighlight && !targetBox.isEmpty()
        ? isolated
          ? targetBox
          : new THREE.Box3(
              targetBox.min.clone().subScalar(contextPad),
              targetBox.max.clone().addScalar(contextPad)
            )
        : !visibleBox.isEmpty()
          ? visibleBox
          : fullBoundsRef.current;

    if (focusBox && !focusBox.isEmpty()) {
      const pose = computeCameraPoseForBox(
        focusBox,
        camera.fov,
        camera.aspect,
        isolated ? 1.45 : showTargetHighlight ? 1.65 : 1.4
      );
      camera.position.copy(pose.position);
      controls.target.copy(pose.target);
      controls.update();
    }

    renderOnceRef.current?.();
  }, [
    status,
    model3dRef,
    interactionMode,
    feedback,
    isolated,
    resolvedTheme,
    targetJointMembers,
  ]);

  // 5. Raycast click-to-select in Locate mode
  useEffect(() => {
    const renderer = rendererRef.current;
    if (
      !renderer ||
      status !== "ready" ||
      interactionMode !== "locate" ||
      interactiveDisabled ||
      !onSelectStructure
    ) {
      return;
    }

    const dom = renderer.domElement;
    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const camera = cameraRef.current;
      if (!camera) return;

      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);

      const clickableMeshes = entriesRef.current
        .filter((en) => en.mesh.visible)
        .map((en) => en.mesh);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length === 0) return;

      const hitMesh = hits[0].object as THREE.Mesh;
      const entry = entriesRef.current.find((en) => en.mesh === hitMesh);
      if (!entry) return;

      const resolution = resolveMeshClickSelection(entry.meta, {
        activeLayer: layerForStructureType(model3dRef.layer),
        selectedStructureId: null,
        selectedSide: null,
        structuresById,
        jointSetsByMeshName,
      });

      const chosen = resolution.primary ?? resolution.alternatives[0] ?? null;
      if (!chosen) return;
      const st = structuresById.get(chosen.structureId);
      onSelectStructure(chosen.structureId, st?.name ?? chosen.label);
    };

    dom.addEventListener("pointerdown", handlePointerDown);
    dom.addEventListener("pointerup", handlePointerUp);
    return () => {
      dom.removeEventListener("pointerdown", handlePointerDown);
      dom.removeEventListener("pointerup", handlePointerUp);
    };
  }, [
    status,
    interactionMode,
    interactiveDisabled,
    onSelectStructure,
    model3dRef.layer,
    structuresById,
    jointSetsByMeshName,
  ]);

  const handleZoom = (factor: number) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const offset = camera.position.clone().sub(controls.target);
    offset.multiplyScalar(factor);
    const len = offset.length();
    if (len >= controls.minDistance && len <= controls.maxDistance) {
      camera.position.copy(controls.target).add(offset);
      controls.update();
      renderOnceRef.current?.();
    }
  };

  const handleReset = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const box =
      (interactionMode === "highlight" || Boolean(feedback)) &&
      targetBoundsRef.current
        ? targetBoundsRef.current
        : fullBoundsRef.current;
    if (!camera || !controls || !box) return;
    const pose = computeCameraPoseForBox(
      box,
      camera.fov,
      camera.aspect,
      interactionMode === "highlight" ? 1.85 : 1.45
    );
    camera.position.copy(pose.position);
    controls.target.copy(pose.target);
    controls.update();
    renderOnceRef.current?.();
  };

  return (
    <figure
      className={`ar-practice-3d-card ${compact ? "is-compact" : ""}`}
      aria-label={
        revealedLabel
          ? `Interactive 3D ${model3dRef.regionLabel} model showing ${revealedLabel}`
          : `Interactive 3D ${model3dRef.regionLabel} model`
      }
      data-testid="practice-3d-stage"
    >
      <div className="ar-practice-3d-toolbar">
        <div className="ar-practice-3d-title">
          <Cube3DIcon size={15} />
          <span>3D · {model3dRef.regionLabel}</span>
          {revealedLabel && (
            <span className="ar-practice-3d-revealed">{revealedLabel}</span>
          )}
        </div>
        <div className="ar-practice-3d-controls">
          {canSwitchTo2D && onSwitchTo2D && (
            <div
              className="ar-modality-switch"
              role="group"
              aria-label="Switch viewer between 2D diagram and 3D model"
            >
              <button
                type="button"
                className="ar-modality-btn"
                aria-pressed={false}
                onClick={onSwitchTo2D}
                data-testid="switch-to-2d-btn"
              >
                <AtlasIcon size={13} />
                <span>2D</span>
              </button>
              <button
                type="button"
                className="ar-modality-btn is-active"
                aria-pressed={true}
              >
                <Cube3DIcon size={13} />
                <span>3D</span>
              </button>
            </div>
          )}
          {(interactionMode === "highlight" || Boolean(feedback)) && (
            <button
              type="button"
              className={`ar-btn ar-btn-sm ${isolated ? "ar-btn-primary" : "ar-btn-ghost"}`}
              onClick={() => setIsolated((v) => !v)}
              aria-pressed={isolated}
            >
              {isolated ? "Show context" : "Isolate"}
            </button>
          )}
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={() => handleZoom(1.25)}
            aria-label="Zoom out 3D model"
            title="Zoom out"
          >
            <ZoomOutIcon size={14} />
          </button>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={() => handleZoom(0.8)}
            aria-label="Zoom in 3D model"
            title="Zoom in"
          >
            <ZoomInIcon size={14} />
          </button>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={handleReset}
            aria-label="Reset 3D view"
            title="Reset view"
          >
            <ResetIcon size={14} />
          </button>
        </div>
      </div>

      <div
        className={`ar-practice-3d-viewport ${interactionMode === "locate" && !interactiveDisabled ? "is-selectable" : ""}`}
      >
        <div ref={containerRef} className="ar-practice-3d-canvas-host" />

        {status === "loading" && (
          <div className="ar-3d-status-overlay" role="status">
            <span className="ar-3d-spinner" aria-hidden="true" />
            <span>Loading 3D {model3dRef.regionLabel.toLowerCase()} model…</span>
          </div>
        )}

        {status === "error" && (
          <div className="ar-stage-error" role="alert">
            <AlertTriangleIcon size={24} />
            <strong>3D model unavailable</strong>
            <p style={{ margin: 0, fontSize: "13px" }}>
              {errorMessage ??
                "Could not load the 3D canine model. Switch to 2D mode in Practice settings if offline."}
            </p>
          </div>
        )}
      </div>

      <figcaption className="ar-practice-3d-caption">
        {interactionMode === "locate" && !feedback
          ? "Drag to rotate · Scroll/pinch to zoom · Click directly on the target structure"
          : "Drag to rotate · Scroll/pinch to zoom · Highlighted structure in green"}
      </figcaption>
    </figure>
  );
}
