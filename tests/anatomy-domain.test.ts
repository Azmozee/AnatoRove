import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { loadAtlasDataset, loadStudyPackPayload } from "../src/domain/anatomy/loader";
import { buildPracticePool } from "../src/domain/anatomy/practice";
import { getSpecimenBundle } from "../src/domain/anatomy/specimenArt";
import { BODY_MAP_REGIONS } from "../src/features/bodymap/regionsConfig";
import { solveCalloutPlacements } from "../src/features/bodymap/labelLayout";
import { solveDiagramLabels } from "../src/features/atlas/labelSolver";

describe("Gate 1: Shared anatomy data loader & integrity checks", () => {
  it("loads the full canine dataset with accurate unique structure counts and separate marker placements", () => {
    const dataset = loadAtlasDataset(process.cwd());

    assert.equal(dataset.validation.passed, true, "Dataset validation should have 0 errors");
    assert.equal(dataset.validation.errorCount, 0);
    assert.equal(dataset.inventory.totalUniqueStructures, 292);
    assert.equal(dataset.inventory.bonesCount, 73);
    assert.equal(dataset.inventory.jointsCount, 20);
    assert.equal(dataset.inventory.musclesCount, 199);
    assert.equal(dataset.inventory.activeDiagramViewsCount, 16);
    assert.equal(dataset.inventory.totalMarkerPlacements, 229);
    assert.equal(dataset.inventory.mappedUniqueStructures, 146);
    assert.equal(dataset.inventory.unmappedStructuresCount, 146);
    assert.equal(dataset.inventory.draftPendingReviewCount, 292);
    assert.equal(dataset.inventory.reviewedCount, 0);

    // Verify Milestone 1 five-bone starter view is preserved alongside the full atlas
    const starter = dataset.diagrams.find(
      (d) => d.diagramId === "canis.diagram.skeleton.lateral-left.v1"
    );
    assert.ok(starter, "Milestone 1 five-bone diagram must be loaded");
    assert.equal(starter.markers.length, 5);
    assert.ok(starter.quizCleanImageUrl, "Starter diagram must link its quiz-clean plate");
  });

  it("preserves mandatory CC BY 4.0 attribution on DBCLS SVGs and honest unmapped records", () => {
    const dataset = loadAtlasDataset(process.cwd());
    const dbclsLateral = dataset.diagrams.find(
      (d) => d.diagramId === "canis.diagram.muscles.forelimb.lateral-right.v1"
    );
    const dbclsFrontal = dataset.diagrams.find(
      (d) => d.diagramId === "canis.diagram.muscles.forelimb.frontal-right.v1"
    );
    assert.ok(dbclsLateral && dbclsFrontal);
    assert.equal(dbclsLateral.attribution.attributionLegallyRequired, true);
    assert.match(dbclsLateral.attribution.creditText, /DBCLS/);
    assert.equal(dbclsFrontal.attribution.doi, "https://doi.org/10.7875/togopic.2024.228");

    // Deep/internal bone (ethmoid) must remain honestly unmapped
    const ethmoid = dataset.structures.find((s) => s.id === "canis.bone.ethmoid");
    assert.ok(ethmoid);
    assert.equal(ethmoid.diagramMarkers.length, 0);
  });

  it("reports duplicate IDs, missing assets, invalid coordinates, and unknown structure refs", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "anatorove-loader-test-"));
    try {
      fs.mkdirSync(path.join(tmpRoot, "content", "structures"), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, "content", "diagrams"), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, "assets", "diagrams"), { recursive: true });

      fs.writeFileSync(
        path.join(tmpRoot, "content", "structures", "a.json"),
        JSON.stringify({
          structures: [
            {
              id: "canis.bone.test_one",
              name: "Test Bone One",
              bodyRegion: "Thoracic limb",
              shortDefinition: "Test definition.",
              reviewStatus: "draft_pending_veterinary_review",
              sourceCitations: [{ deckTitle: "Test Deck", pdfPages: [1] }],
            },
            {
              id: "canis.bone.test_one", // duplicate ID
              name: "Duplicate Bone",
              bodyRegion: "Thoracic limb",
              shortDefinition: "Duplicate.",
              reviewStatus: "draft_pending_veterinary_review",
              sourceCitations: [{ deckTitle: "Test Deck", pdfPages: [2] }],
            },
          ],
        })
      );

      fs.writeFileSync(
        path.join(tmpRoot, "content", "diagrams", "bad-diagram.json"),
        JSON.stringify({
          diagramId: "canis.diagram.bad.v1",
          title: "Bad Diagram",
          layer: "skeleton",
          asset: {
            localPath: "assets/diagrams/does-not-exist.jpg",
            mimeType: "image/jpeg",
            widthPx: 1000,
            heightPx: 800,
          },
          viewingAngle: { primary: "Left lateral" },
          markers: [
            { structureId: "canis.bone.test_one", label: "Out of bounds", x: 1.4, y: 0.5 },
            { structureId: "canis.bone.ghost_unknown", label: "Ghost", x: 0.5, y: 0.5 },
          ],
        })
      );

      const result = loadAtlasDataset(tmpRoot);
      const codes = new Set(result.validation.issues.map((i) => i.code));
      assert.equal(result.validation.passed, false);
      assert.ok(codes.has("DUPLICATE_STRUCTURE_ID"), "Must report DUPLICATE_STRUCTURE_ID");
      assert.ok(codes.has("MISSING_ASSET"), "Must report MISSING_ASSET");
      assert.ok(codes.has("INVALID_COORDINATE"), "Must report INVALID_COORDINATE");
      assert.ok(codes.has("UNKNOWN_STRUCTURE_REF"), "Must report UNKNOWN_STRUCTURE_REF");
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe("Gate 3 & Gate 5: Practice eligibility & Study pack assembly", () => {
  it("excludes structures with disputed source claims from automated practice prompts", () => {
    const dataset = loadAtlasDataset(process.cwd());
    const byId = new Map(dataset.structures.map((s) => [s.id, s]));

    // Masseter has a flagged origin/insertion swap error in lecture slide p. 25
    const masseter = byId.get("canis.muscle.masseter");
    assert.ok(masseter);
    assert.equal(masseter.hasDisputedClaims, true);

    const headMuscles = dataset.diagrams.find(
      (d) => d.diagramId === "canis.diagram.muscles.head.lateral-left.v1"
    );
    assert.ok(headMuscles);

    const pool = buildPracticePool(headMuscles, byId);
    assert.equal(
      pool.eligibleDraftCandidates.some((c) => c.structure.id === "canis.muscle.masseter"),
      false,
      "Disputed structure (masseter) must be excluded from quiz prompts"
    );
    assert.ok(
      pool.excludedFromDraft.some((e) => e.structureId === "canis.muscle.masseter"),
      "Excluded disputed structure must be transparently reported"
    );
    assert.equal(pool.eligibleVerifiedCandidates.length, 0);
  });

  it("builds valid downloadable study packs with exact non-zero asset sizes and content hashes", () => {
    const dataset = loadAtlasDataset(process.cwd());
    assert.equal(dataset.packs.length, 4);

    for (const summary of dataset.packs) {
      assert.ok(summary.totalBytes > 0);
      assert.ok(summary.contentHash.length >= 8);
      assert.ok(summary.requiredAssets.length > 0);

      const payload = loadStudyPackPayload(summary.packId, process.cwd());
      assert.ok(payload);
      assert.equal(payload.diagrams.length, summary.diagramIds.length);
      assert.equal(payload.structures.length, summary.structureCount);
    }
  });
});

describe("Figma Body Map, Isolated Specimen Vectors & Collision-Free Callouts", () => {
  it("maps every single bone, joint, and muscle to its accurate Body Map region with zero missed structures", () => {
    const dataset = loadAtlasDataset(process.cwd());
    const byId = new Map(dataset.structures.map((s) => [s.id, s]));

    // Verify skull bones with "caudal" in their region strings are never misclassified into pelvis_tail
    for (const skullId of [
      "canis.bone.occipital",
      "canis.bone.ethmoid",
      "canis.bone.basisphenoid",
      "canis.bone.palatine",
      "canis.bone.pterygoid",
      "canis.bone.parietal",
    ]) {
      assert.equal(
        byId.get(skullId)?.regionCategory,
        "head",
        `${skullId} must belong to head region`
      );
    }

    const boneRegs = BODY_MAP_REGIONS.filter((r) => r.layer === "bones");
    const jointRegs = BODY_MAP_REGIONS.filter((r) => r.layer === "joints");
    const muscleRegs = BODY_MAP_REGIONS.filter((r) => r.layer === "muscles");

    const missedBones = dataset.structures.filter(
      (s) => s.type === "bone" && !boneRegs.some((r) => r.matchesStructure(s))
    );
    const missedJoints = dataset.structures.filter(
      (s) => s.type === "joint" && !jointRegs.some((r) => r.matchesStructure(s))
    );
    const missedMuscles = dataset.structures.filter(
      (s) => s.type === "muscle" && !muscleRegs.some((r) => r.matchesStructure(s))
    );

    assert.equal(missedBones.length, 0);
    assert.equal(missedJoints.length, 0);
    assert.equal(missedMuscles.length, 0);
  });

  it("extracts isolated 2D vector artwork for all 292 structures and all 978 specific parts", () => {
    const dataset = loadAtlasDataset(process.cwd());
    let totalParts = 0;

    for (const s of dataset.structures) {
      const bundle = getSpecimenBundle(s.id, process.cwd());
      assert.ok(bundle, `Bundle missing for ${s.id}`);
      assert.ok(bundle.parentArtSvg.length > 0, `Empty parent SVG for ${s.id}`);
      assert.equal(bundle.parts.length, s.specificParts.length);
      for (const p of bundle.parts) {
        totalParts++;
        assert.ok(p.artSvg.length > 0, `Empty specific-part SVG for ${p.partId}`);
      }
    }
    assert.equal(totalParts, 978);
  });

  it("places Body Map & Skull callout pills with zero pill-pill and zero pill-pin overlap", () => {
    const dataset = loadAtlasDataset(process.cwd());
    const skull = dataset.diagrams.find(
      (d) => d.diagramId === "canis.diagram.skull.lateral-left.v1"
    );
    assert.ok(skull);

    const W = 740;
    const H = 620;
    const inputs = skull.markers.map((m) => ({
      id: m.structureId,
      x: 40 + m.x * (W - 80),
      y: 80 + m.y * (H - 160),
      label: m.label,
      preferredSide: (m.x >= 0.5 ? "right" : "left") as "left" | "right",
    }));

    const solved = solveCalloutPlacements(inputs, { width: W, height: H });
    assert.equal(solved.length, inputs.length);

    for (let i = 0; i < solved.length; i++) {
      const a = solved[i];
      // Must not cover any pin circle
      for (let j = 0; j < solved.length; j++) {
        const b = solved[j];
        const pinOverlap = !(
          a.pillX + a.pillWidth <= b.pinX - 13 ||
          b.pinX + 13 <= a.pillX ||
          a.pillY + a.pillHeight <= b.pinY - 13 ||
          b.pinY + 13 <= a.pillY
        );
        assert.equal(
          pinOverlap,
          false,
          `Pill "${inputs[i].label}" must not cover pin "${inputs[j].label}"`
        );
      }
      // Must not overlap any other pill
      for (let j = i + 1; j < solved.length; j++) {
        const b = solved[j];
        const pillOverlap = !(
          a.pillX + a.pillWidth <= b.pillX ||
          b.pillX + b.pillWidth <= a.pillX ||
          a.pillY + a.pillHeight <= b.pillY ||
          b.pillY + b.pillHeight <= a.pillY
        );
        assert.equal(
          pillOverlap,
          false,
          `Pill "${inputs[i].label}" must not overlap pill "${inputs[j].label}"`
        );
      }
    }
  });

  it("places Atlas DiagramStage labels for Tarsus, Carpus, Skull Base (11 pins), and Head Muscles with 100% coverage and zero overlap", () => {
    const dataset = loadAtlasDataset(process.cwd());
    const targetDiagrams = [
      "canis.diagram.hindpaw.tarsus.lateral.v1",
      "canis.diagram.forepaw.carpus.lateral.v1",
      "canis.diagram.skull.ventral.v1",
      "canis.diagram.muscles.head.lateral-left.v1",
    ];

    const W = 740;
    const H = 560;
    const pad = 24;

    for (const diagramId of targetDiagrams) {
      const diag = dataset.diagrams.find((d) => d.diagramId === diagramId);
      assert.ok(diag, `Missing diagram ${diagramId}`);

      const aspect = diag.widthPx / diag.heightPx;
      let boxW = W - pad;
      let boxH = boxW / aspect;
      if (boxH > H - pad) {
        boxH = H - pad;
        boxW = boxH * aspect;
      }
      const plateLeft = (W - boxW) / 2;
      const plateTop = (H - boxH) / 2;

      const inputs = diag.markers.map((m) => ({
        id: m.markerKey,
        x: plateLeft + m.x * boxW,
        y: plateTop + m.y * boxH,
        label: m.label,
      }));

      const solved = solveDiagramLabels(inputs, {
        width: W,
        height: H,
        plateLeft,
        plateRight: plateLeft + boxW,
        plateTop,
        plateBottom: plateTop + boxH,
      });

      assert.equal(
        solved.length,
        diag.markers.length,
        `${diagramId} must render a label for every single marker`
      );

      for (let i = 0; i < solved.length; i++) {
        const a = solved[i];
        for (let j = i + 1; j < solved.length; j++) {
          const b = solved[j];
          const overlap = !(
            a.pillX + a.pillWidth <= b.pillX ||
            b.pillX + b.pillWidth <= a.pillX ||
            a.pillY + a.pillHeight <= b.pillY ||
            b.pillY + b.pillHeight <= a.pillY
          );
          assert.equal(
            overlap,
            false,
            `${diagramId}: pill "${inputs[i].label}" overlapped pill "${inputs[j].label}"`
          );
        }
      }
    }
  });
});
