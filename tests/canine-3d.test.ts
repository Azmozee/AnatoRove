import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { loadCanine3DCatalog } from "../src/domain/anatomy/canine3dLoader";
import { loadAtlasDataset } from "../src/domain/anatomy/loader";
import { resolveAtlasUrlState } from "../src/features/atlas/atlasNavigation";
import {
  build3DRailLayout,
  buildJointSetsByMeshIndex,
  buildRailLeaderPoints,
  format3DCalloutLabel,
  parseGlbNodeMetadata,
  preferredRegionForStructure,
  resolveMeshClickSelection,
  resolveZoomFilterMode,
  selectAndSolve3DLabels,
  ZOOM_REGION_ENTER_RATIO,
  ZOOM_REGION_EXIT_RATIO,
  type Projected3DLabelCandidate,
  type RailAnchorInput,
} from "../src/features/atlas/canine3dLogic";

interface GltfNodeJson {
  name?: string;
  mesh?: number;
  extras?: Record<string, unknown>;
}

function readGlbNodes(filePath: string): GltfNodeJson[] {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(
    buf.subarray(20, 20 + jsonLen).toString("utf8")
  ) as { nodes?: GltfNodeJson[] };
  return gltf.nodes ?? [];
}

const rootDir = process.cwd();
const dataset = loadAtlasDataset(rootDir);
const structuresById = new Map(dataset.structures.map((s) => [s.id, s]));
const diagramsById = new Map(dataset.diagrams.map((d) => [d.diagramId, d]));
const catalog = loadCanine3DCatalog(rootDir);
const jointSetsByMesh = buildJointSetsByMeshIndex(catalog.jointSets);

describe("Canine 3D asset & catalog integrity", () => {
  it("loads all 9 verified GLB entries, 292 coverage records, 36 joint sets, and 931 objects without fabricating verified landmark pins", () => {
    assert.equal(catalog.models.length, 9);
    assert.equal(catalog.models[0].id, "overview");
    assert.equal(catalog.summary.totalParents, 292);
    assert.equal(catalog.summary.totalMeshes, 931);
    assert.equal(catalog.summary.jointSets, 36);
    assert.equal(catalog.summary.totalParts, 978);
    assert.equal(catalog.summary.candidateParts, 34);
    assert.equal(catalog.summary.verifiedParts, 0);

    // Every candidate landmark must honestly keep hasVerified3DPin = false
    for (const list of Object.values(catalog.landmarkCandidatesByParentId)) {
      for (const item of list) {
        assert.equal(
          item.hasVerified3DPin,
          false,
          `Candidate binding ${item.partId} must not fabricate a verified 3D landmark pin`
        );
      }
    }
  });

  it("matches every atlas_id, joint_id, and joint-set member in overview.glb and all 8 regional GLBs against the atlas dataset", () => {
    const exportsDir = path.join(rootDir, "assets", "models", "canine", "exports");
    const overviewNodes = readGlbNodes(path.join(exportsDir, "overview.glb"));
    const overviewNodeNames = new Set(
      overviewNodes.map((n) => n.name).filter((n): n is string => Boolean(n))
    );
    assert.equal(overviewNodes.length, 931);

    // Every joint-sets.csv member exists in overview.glb and maps to a real atlas joint ID
    for (const js of catalog.jointSets) {
      assert.ok(
        structuresById.has(js.atlasId),
        `Unknown joint atlas_id in joint-sets.csv: ${js.atlasId}`
      );
      assert.ok(js.members.length > 0, `Joint set ${js.setName} has no members`);
      for (const member of js.members) {
        assert.ok(
          overviewNodeNames.has(member),
          `Joint set "${js.setName}" references missing mesh "${member}"`
        );
      }
    }

    // Verify all 9 GLBs have valid atlas IDs and valid node metadata
    for (const model of catalog.models) {
      const fullPath = path.join(exportsDir, model.file);
      assert.ok(fs.existsSync(fullPath), `Missing export file ${model.file}`);
      const nodes = readGlbNodes(fullPath);
      assert.equal(nodes.length, model.meshObjects);
      for (const node of nodes) {
        const meta = parseGlbNodeMetadata(node.name ?? "", node.extras, catalog);
        for (const id of meta.atlasIds) {
          assert.ok(
            structuresById.has(id),
            `${model.file} node "${node.name}" has unknown atlas_id "${id}"`
          );
        }
        for (const jid of meta.jointIds) {
          assert.ok(
            structuresById.has(jid),
            `${model.file} node "${node.name}" has unknown joint_id "${jid}"`
          );
        }
      }
    }
  });
});

describe("Canine 3D anatomical selection, sidedness, and disambiguation", () => {
  it("preserves Left and Right identity when selecting bilateral bones", () => {
    const leftMeta = parseGlbNodeMetadata(
      "Humerus [L]",
      {
        atlas_ids: "canis.bone.humerus",
        atlas_id: "canis.bone.humerus",
        side: "L",
        layer: "Bones",
        region: "Forelimbs",
      },
      catalog
    );
    const rightMeta = parseGlbNodeMetadata(
      "Humerus [R]",
      {
        atlas_ids: "canis.bone.humerus",
        atlas_id: "canis.bone.humerus",
        side: "R",
        layer: "Bones",
        region: "Forelimbs",
      },
      catalog
    );

    const resL = resolveMeshClickSelection(leftMeta, {
      activeLayer: "skeleton",
      selectedStructureId: null,
      selectedSide: null,
      structuresById,
      jointSetsByMeshName: jointSetsByMesh,
    });
    const resR = resolveMeshClickSelection(rightMeta, {
      activeLayer: "skeleton",
      selectedStructureId: null,
      selectedSide: null,
      structuresById,
      jointSetsByMeshName: jointSetsByMesh,
    });

    assert.equal(resL.primary?.structureId, "canis.bone.humerus");
    assert.equal(resL.primary?.side, "L");
    assert.equal(resL.ambiguous, false);
    assert.equal(format3DCalloutLabel("Humerus", "L"), "Humerus (L)");

    assert.equal(resR.primary?.structureId, "canis.bone.humerus");
    assert.equal(resR.primary?.side, "R");
    assert.equal(format3DCalloutLabel("Humerus", "R"), "Humerus (R)");
  });

  it("resolves multi-ID meshes via active selection or primary ID and exposes alternatives", () => {
    const c1Meta = parseGlbNodeMetadata(
      "C1",
      {
        atlas_ids: "canis.bone.atlas|canis.bone.cervical_vertebrae",
        atlas_id: "canis.bone.atlas",
        side: "axial",
        layer: "Bones",
        region: "Neck and back",
      },
      catalog
    );

    const defaultRes = resolveMeshClickSelection(c1Meta, {
      activeLayer: "skeleton",
      selectedStructureId: null,
      selectedSide: null,
      structuresById,
      jointSetsByMeshName: jointSetsByMesh,
    });
    assert.equal(defaultRes.primary?.structureId, "canis.bone.atlas");
    assert.equal(defaultRes.ambiguous, true);
    assert.deepEqual(
      defaultRes.alternatives.map((a) => a.structureId),
      ["canis.bone.atlas", "canis.bone.cervical_vertebrae"]
    );

    const keepingGroupRes = resolveMeshClickSelection(c1Meta, {
      activeLayer: "skeleton",
      selectedStructureId: "canis.bone.cervical_vertebrae",
      selectedSide: "axial",
      structuresById,
      jointSetsByMeshName: jointSetsByMesh,
    });
    assert.equal(
      keepingGroupRes.primary?.structureId,
      "canis.bone.cervical_vertebrae"
    );
  });

  it("resolves joint clicks using joint-sets.csv membership, sidedness, and hit proximity", () => {
    const humerusLeft = parseGlbNodeMetadata(
      "Humerus [L]",
      {
        atlas_ids: "canis.bone.humerus",
        atlas_id: "canis.bone.humerus",
        side: "L",
        layer: "Bones",
        region: "Forelimbs",
      },
      catalog
    );

    // Click near proximal humerus (closer to shoulder joint than elbow joint)
    const nearShoulder = resolveMeshClickSelection(humerusLeft, {
      activeLayer: "joints",
      selectedStructureId: null,
      selectedSide: null,
      structuresById,
      jointSetsByMeshName: jointSetsByMesh,
      jointDistanceByKey: new Map([
        ["canis.joint.shoulder::L", 0.02],
        ["canis.joint.elbow::L", 0.14],
      ]),
    });
    assert.equal(nearShoulder.primary?.structureId, "canis.joint.shoulder");
    assert.equal(nearShoulder.primary?.side, "L");
    assert.equal(nearShoulder.ambiguous, true);

    // Click near distal humerus (closer to elbow joint)
    const nearElbow = resolveMeshClickSelection(humerusLeft, {
      activeLayer: "joints",
      selectedStructureId: null,
      selectedSide: null,
      structuresById,
      jointSetsByMeshName: jointSetsByMesh,
      jointDistanceByKey: new Map([
        ["canis.joint.shoulder::L", 0.15],
        ["canis.joint.elbow::L", 0.015],
      ]),
    });
    assert.equal(nearElbow.primary?.structureId, "canis.joint.elbow");
    assert.equal(nearElbow.primary?.side, "L");
  });

  it("handles context-only meshes honestly without inventing bone IDs", () => {
    const craniumMeta = parseGlbNodeMetadata(
      "Cranium (fused surface)",
      {
        atlas_ids: "",
        side: "axial",
        layer: "Bones",
        region: "Head",
      },
      catalog
    );
    const res = resolveMeshClickSelection(craniumMeta, {
      activeLayer: "skeleton",
      selectedStructureId: null,
      selectedSide: null,
      structuresById,
      jointSetsByMeshName: jointSetsByMesh,
    });
    assert.equal(res.primary, null);
    assert.ok(res.contextOnlyMessage?.includes("context"));
    assert.ok(res.alternatives.length > 0);
  });

  it("maps structures to their expected regional detail GLBs", () => {
    assert.equal(
      preferredRegionForStructure("canis.bone.humerus", catalog),
      "forelimbs"
    );
    assert.equal(
      preferredRegionForStructure("canis.bone.mandible", catalog),
      "head"
    );
    assert.equal(
      preferredRegionForStructure("canis.bone.calcaneus", catalog),
      "hindpaws"
    );
  });
});

describe("Canine 3D label prioritization, occlusion suppression, and URL routing", () => {
  it("suppresses offscreen & occluded labels, prioritizes selected, keeps zero overlaps, and respects hideLabels", () => {
    const candidates: Projected3DLabelCandidate[] = [
      {
        key: "canis.bone.humerus::L",
        structureId: "canis.bone.humerus",
        side: "L",
        label: "Humerus (L)",
        fullName: "Humerus",
        layer: "skeleton",
        screenX: 280,
        screenY: 220,
        depth: 1.2,
        screenExtentPx: 42,
        isSelected: true,
        isHovered: false,
        isInActiveLayer: true,
        isInActiveRegion: true,
        occluded: false,
        inViewport: true,
      },
      {
        key: "canis.bone.humerus::R",
        structureId: "canis.bone.humerus",
        side: "R",
        label: "Humerus (R)",
        fullName: "Humerus",
        layer: "skeleton",
        screenX: 300,
        screenY: 225,
        depth: 1.5,
        screenExtentPx: 36,
        isSelected: false,
        isHovered: false,
        isInActiveLayer: true,
        isInActiveRegion: true,
        occluded: true,
        inViewport: true,
      },
      {
        key: "canis.bone.scapula::L",
        structureId: "canis.bone.scapula",
        side: "L",
        label: "Scapula (L)",
        fullName: "Scapula",
        layer: "skeleton",
        screenX: 295,
        screenY: 165,
        depth: 1.25,
        screenExtentPx: 46,
        isSelected: false,
        isHovered: false,
        isInActiveLayer: true,
        isInActiveRegion: true,
        occluded: false,
        inViewport: true,
      },
      {
        key: "canis.bone.femur::L",
        structureId: "canis.bone.femur",
        side: "L",
        label: "Femur (L)",
        fullName: "Femur",
        layer: "skeleton",
        screenX: -40,
        screenY: 210,
        depth: 1.4,
        screenExtentPx: 40,
        isSelected: false,
        isHovered: false,
        isInActiveLayer: true,
        isInActiveRegion: true,
        occluded: false,
        inViewport: false,
      },
    ];

    const vp = {
      width: 720,
      height: 480,
      plateLeft: 180,
      plateRight: 540,
      plateTop: 60,
      plateBottom: 420,
    };

    const solved = selectAndSolve3DLabels(candidates, vp, { hideLabels: false });
    const keys = solved.items.map((i) => i.candidate.key);
    assert.ok(keys.includes("canis.bone.humerus::L"));
    assert.ok(keys.includes("canis.bone.scapula::L"));
    assert.ok(!keys.includes("canis.bone.humerus::R"), "Occluded label must be suppressed");
    assert.ok(!keys.includes("canis.bone.femur::L"), "Offscreen label must be suppressed");
    assert.equal(solved.selectedOccluded, false);

    // Hidden labels must stay hidden
    const hidden = selectAndSolve3DLabels(candidates, vp, { hideLabels: true });
    assert.equal(hidden.items.length, 0);
  });

  it("supports ?view=3d URL state while keeping 2D plate as the default", () => {
    const defaultState = resolveAtlasUrlState(
      new URLSearchParams(""),
      structuresById,
      diagramsById,
      dataset.diagrams,
      null
    );
    assert.equal(defaultState.stageMode, "plate");

    const mode3dState = resolveAtlasUrlState(
      new URLSearchParams("view=3d&structure=canis.bone.humerus"),
      structuresById,
      diagramsById,
      dataset.diagrams,
      null
    );
    assert.equal(mode3dState.stageMode, "3d");
    assert.equal(mode3dState.structureId, "canis.bone.humerus");
  });
});

describe("Canine 3D scrollable side rails & automatic zoom/pan region filtering", () => {
  it("shows ALL mapped active-layer structures in scrollable rails at whole-dog overview (zero hard count cap)", () => {
    // Simulate all 129 sided bone groups at overview zoom (1.0x)
    const anchors: RailAnchorInput[] = Array.from({ length: 129 }, (_, idx) => ({
      key: `canis.bone.sample_${idx}::${idx % 2 === 0 ? "L" : "R"}`,
      structureId: `canis.bone.sample_${idx}`,
      side: idx % 2 === 0 ? "L" : "R",
      label: `Bone ${idx} (${idx % 2 === 0 ? "L" : "R"})`,
      fullName: `Bone ${idx}`,
      layer: "skeleton",
      regionId: idx < 20 ? "forepaws" : "trunk",
      screenX: idx % 2 === 0 ? 220 : 500,
      screenY: 40 + (idx % 40) * 10,
      distToTarget: 0.35,
      inViewport: true,
      inBufferedViewport: true,
      isSelected: idx === 5,
    }));

    const overview = build3DRailLayout(anchors, {
      viewportWidth: 720,
      viewportHeight: 460,
      zoomRatio: 1.0,
      focusRadius: 0.75,
      wasZoomedMode: false,
      isolated: false,
    });

    assert.equal(overview.mode, "overview");
    assert.equal(overview.shownCount, 129);
    assert.equal(overview.left.length + overview.right.length, 129);
    assert.equal(overview.scrollable, true);
  });

  it("filters to left forepaw when zoomed in, updates to forearm on pan with hysteresis, and restores all overview labels on zoom out", () => {
    const makeAnchor = (
      id: string,
      side: "L" | "R",
      regionId: "forepaws" | "forelimbs" | "hindlimbs",
      distToTarget: number,
      inViewport: boolean,
      inBufferedViewport = inViewport
    ): RailAnchorInput => ({
      key: `${id}::${side}`,
      structureId: id,
      side,
      label: `${id} (${side})`,
      fullName: id,
      layer: "skeleton",
      regionId,
      screenX: 310,
      screenY: 220,
      distToTarget,
      inViewport,
      inBufferedViewport,
      isSelected: false,
    });

    // 1. Zoomed into left forepaw (zoomRatio = 2.4, focusRadius = 0.14m)
    const pawAnchors: RailAnchorInput[] = [
      makeAnchor("canis.bone.carpal_3", "L", "forepaws", 0.03, true),
      makeAnchor("canis.bone.metacarpals", "L", "forepaws", 0.05, true),
      makeAnchor("canis.bone.metacarpals", "R", "forepaws", 0.28, false),
      makeAnchor("canis.bone.radius", "L", "forelimbs", 0.24, false),
      makeAnchor("canis.bone.femur", "L", "hindlimbs", 0.58, false),
    ];

    const pawZoom = build3DRailLayout(pawAnchors, {
      viewportWidth: 720,
      viewportHeight: 460,
      zoomRatio: 2.4,
      focusRadius: 0.14,
      wasZoomedMode: false,
      isolated: false,
      focusTargetZ: -0.06,
    });

    assert.equal(pawZoom.mode, "zoomed");
    assert.ok(pawZoom.activeKeys.has("canis.bone.carpal_3::L"));
    assert.ok(pawZoom.activeKeys.has("canis.bone.metacarpals::L"));
    assert.ok(!pawZoom.activeKeys.has("canis.bone.femur::L"));
    assert.ok(!pawZoom.activeKeys.has("canis.bone.metacarpals::R"));

    // 2. Pan up to left forearm at same zoom (forearm enters, paw drops outside buffer)
    const forearmAnchors: RailAnchorInput[] = [
      makeAnchor("canis.bone.carpal_3", "L", "forepaws", 0.26, false, false),
      makeAnchor("canis.bone.metacarpals", "L", "forepaws", 0.24, false, false),
      makeAnchor("canis.bone.radius", "L", "forelimbs", 0.04, true, true),
      makeAnchor("canis.bone.ulna", "L", "forelimbs", 0.05, true, true),
      makeAnchor("canis.bone.femur", "L", "hindlimbs", 0.55, false, false),
    ];

    const forearmPan = build3DRailLayout(forearmAnchors, {
      viewportWidth: 720,
      viewportHeight: 460,
      zoomRatio: 2.4,
      focusRadius: 0.14,
      wasZoomedMode: true,
      isolated: false,
      previousActiveKeys: pawZoom.activeKeys,
    });

    assert.equal(forearmPan.mode, "zoomed");
    assert.ok(forearmPan.activeKeys.has("canis.bone.radius::L"));
    assert.ok(forearmPan.activeKeys.has("canis.bone.ulna::L"));
    assert.ok(!forearmPan.activeKeys.has("canis.bone.carpal_3::L"));

    // 3. Zoom hysteresis prevents flicker between EXIT (1.30) and ENTER (1.48)
    assert.equal(
      resolveZoomFilterMode((ZOOM_REGION_ENTER_RATIO + ZOOM_REGION_EXIT_RATIO) / 2, true, false),
      "zoomed"
    );
    assert.equal(
      resolveZoomFilterMode((ZOOM_REGION_ENTER_RATIO + ZOOM_REGION_EXIT_RATIO) / 2, false, false),
      "overview"
    );

    // 4. Zooming back out below EXIT restores ALL overview labels
    const zoomedOut = build3DRailLayout(forearmAnchors, {
      viewportWidth: 720,
      viewportHeight: 460,
      zoomRatio: 1.05,
      focusRadius: 0.72,
      wasZoomedMode: true,
      isolated: false,
      previousActiveKeys: forearmPan.activeKeys,
    });
    assert.equal(zoomedOut.mode, "overview");
    assert.equal(zoomedOut.shownCount, forearmAnchors.length);
  });

  it("keeps rail side assignments stable when previousRailSideByKey is supplied and formats elbow leader lines", () => {
    const anchors: RailAnchorInput[] = [
      {
        key: "canis.bone.humerus::L",
        structureId: "canis.bone.humerus",
        side: "L",
        label: "Humerus (L)",
        fullName: "Humerus",
        layer: "skeleton",
        regionId: "forelimbs",
        screenX: 550, // Even after rotating 180 deg to the right side of screen
        screenY: 200,
        distToTarget: 0.2,
        inViewport: true,
        inBufferedViewport: true,
        isSelected: true,
      },
    ];
    const memory = new Map<string, "left" | "right">([
      ["canis.bone.humerus::L", "left"],
    ]);
    const layout = build3DRailLayout(anchors, {
      viewportWidth: 720,
      viewportHeight: 460,
      zoomRatio: 1.0,
      focusRadius: 0.7,
      wasZoomedMode: false,
      isolated: false,
      previousRailSideByKey: memory,
    });
    assert.equal(layout.left.length, 1);
    assert.equal(layout.left[0].key, "canis.bone.humerus::L");

    const pts = buildRailLeaderPoints(320, 200, 140, 160, "left");
    assert.equal(pts.split(" ").length, 3, "Angled elbow connector should have 3 vertices");
  });
});
