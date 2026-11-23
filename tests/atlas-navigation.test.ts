import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadAtlasDataset } from "../src/domain/anatomy/loader";
import {
  countStructuresByType,
  diagramHasStructure,
  filterStructures,
  findFocusMarker,
  pickDiagramForLayer,
  preferredDiagramForStructure,
  resolveAtlasUrlState,
  selectionAfterDiagramChange,
  structureTypeForLayer,
} from "../src/features/atlas/atlasNavigation";
import {
  solveDiagramLabels,
  type DiagramLabelInput,
} from "../src/features/atlas/labelSolver";
import {
  clampPan,
  computeFittedBox,
  computeStagePadding,
  focusView,
  INITIAL_VIEW,
  MAX_ZOOM,
  MIN_ZOOM,
  rescaleViewForResize,
  zoomBy,
} from "../src/features/atlas/viewportMath";

const dataset = loadAtlasDataset(process.cwd());
const structuresById = new Map(dataset.structures.map((s) => [s.id, s]));
const diagramsById = new Map(dataset.diagrams.map((d) => [d.diagramId, d]));

describe("Atlas navigation & selection state regression tests", () => {
  it("resolves a diagram containing the structure for every mapped structure from any current plate, and returns null for unmapped structures", () => {
    for (const structure of dataset.structures) {
      if (structure.diagramMarkers.length === 0) {
        const result = preferredDiagramForStructure(
          structure,
          dataset.diagrams[0].diagramId,
          diagramsById
        );
        assert.equal(
          result,
          null,
          `Unmapped structure ${structure.id} must resolve to null`
        );
        continue;
      }

      for (const current of dataset.diagrams) {
        const chosenId = preferredDiagramForStructure(
          structure,
          current.diagramId,
          diagramsById
        );
        assert.ok(
          chosenId,
          `Mapped structure ${structure.id} must resolve to a valid diagram from ${current.diagramId}`
        );
        const chosenDiagram = diagramsById.get(chosenId);
        assert.ok(chosenDiagram, `Resolved diagram ${chosenId} must exist`);
        assert.equal(
          diagramHasStructure(chosenDiagram, structure.id),
          true,
          `Resolved diagram ${chosenId} must contain a marker for ${structure.id}`
        );

        if (diagramHasStructure(current, structure.id)) {
          assert.equal(
            chosenId,
            current.diagramId,
            `Should stay on current diagram ${current.diagramId} when it already contains ${structure.id}`
          );
        }
      }
    }

    const ethmoid = structuresById.get("canis.bone.ethmoid");
    assert.ok(ethmoid, "canis.bone.ethmoid must exist in dataset");
    assert.equal(
      preferredDiagramForStructure(
        ethmoid,
        dataset.diagrams[0].diagramId,
        diagramsById
      ),
      null
    );
  });

  it("selectionAfterDiagramChange preserves selection only when next diagram contains a marker for it", () => {
    const fullSkeleton = diagramsById.get(
      "canis.diagram.skeleton.full.lateral-left.v1"
    );
    const superficialMuscles = diagramsById.get(
      "canis.diagram.muscles.superficial.lateral-right.v1"
    );
    assert.ok(fullSkeleton && superficialMuscles);

    const firstBoneId = fullSkeleton.markers[0].structureId;
    assert.equal(
      selectionAfterDiagramChange(firstBoneId, fullSkeleton),
      firstBoneId
    );
    assert.equal(
      selectionAfterDiagramChange(firstBoneId, superficialMuscles),
      null
    );
    assert.equal(selectionAfterDiagramChange(null, fullSkeleton), null);
  });

  it("pickDiagramForLayer remembers last diagram, falls back on stale IDs, matches selected structures, and returns null for empty layers", () => {
    const muscleDiagrams = dataset.diagrams.filter(
      (d) => d.layer === "muscles"
    );
    assert.ok(muscleDiagrams.length >= 2);
    const secondMuscle = muscleDiagrams[1];

    // 1. Remembered diagram is honored
    const pickedRemembered = pickDiagramForLayer(
      "muscles",
      dataset.diagrams,
      { muscles: secondMuscle.diagramId },
      null
    );
    assert.equal(pickedRemembered?.diagramId, secondMuscle.diagramId);

    // 2. Stale remembered ID falls back to first diagram in layer
    const pickedFallback = pickDiagramForLayer(
      "muscles",
      dataset.diagrams,
      { muscles: "canis.diagram.nonexistent.v99" },
      null
    );
    assert.equal(pickedFallback?.diagramId, muscleDiagrams[0].diagramId);

    // 3. Selected structure picks a diagram in that layer containing it
    const targetMuscleId = secondMuscle.markers[0].structureId;
    const pickedForSelection = pickDiagramForLayer(
      "muscles",
      dataset.diagrams,
      {},
      targetMuscleId
    );
    assert.ok(pickedForSelection);
    assert.equal(
      diagramHasStructure(pickedForSelection, targetMuscleId),
      true
    );

    // 4. Layer with no diagrams returns null
    const noJointDiagrams = dataset.diagrams.filter(
      (d) => d.layer !== "joints"
    );
    assert.equal(
      pickDiagramForLayer("joints", noJointDiagrams, {}, null),
      null
    );

    assert.equal(structureTypeForLayer("skeleton"), "bone");
    assert.equal(structureTypeForLayer("joints"), "joint");
    assert.equal(structureTypeForLayer("muscles"), "muscle");
  });

  it("resolveAtlasUrlState handles deep links, invalid structure IDs, specimen mode, and layer filters", () => {
    // Skull-only bone resolves directly to a skull diagram containing it
    const skullOnlyBone = dataset.structures.find(
      (s) =>
        s.type === "bone" &&
        s.diagramMarkers.length > 0 &&
        s.diagramMarkers.every((m) => m.diagramId.includes(".skull."))
    );
    assert.ok(skullOnlyBone, "Dataset should include a skull-only mapped bone");

    const skullResolved = resolveAtlasUrlState(
      new URLSearchParams(`structure=${encodeURIComponent(skullOnlyBone.id)}`),
      structuresById,
      diagramsById,
      dataset.diagrams,
      null
    );
    assert.equal(skullResolved.structureId, skullOnlyBone.id);
    assert.equal(skullResolved.stageMode, "plate");
    assert.equal(
      diagramHasStructure(
        diagramsById.get(skullResolved.diagramId),
        skullOnlyBone.id
      ),
      true
    );

    // Invalid structure ID resolves to null without corrupting state
    const bogusResolved = resolveAtlasUrlState(
      new URLSearchParams("structure=canis.bone.does_not_exist"),
      structuresById,
      diagramsById,
      dataset.diagrams,
      null
    );
    assert.equal(bogusResolved.structureId, null);
    assert.equal(bogusResolved.stageMode, "plate");

    // view=specimen with valid structure opens specimen mode
    const specimenResolved = resolveAtlasUrlState(
      new URLSearchParams(
        `structure=${encodeURIComponent(skullOnlyBone.id)}&view=specimen`
      ),
      structuresById,
      diagramsById,
      dataset.diagrams,
      null
    );
    assert.equal(specimenResolved.stageMode, "specimen");
    assert.equal(specimenResolved.structureId, skullOnlyBone.id);

    // layer=muscles picks a muscle plate and sets systemFilter to "muscle"
    const musclesResolved = resolveAtlasUrlState(
      new URLSearchParams("layer=muscles"),
      structuresById,
      diagramsById,
      dataset.diagrams,
      null
    );
    assert.equal(musclesResolved.systemFilter, "muscle");
    assert.equal(
      diagramsById.get(musclesResolved.diagramId)?.layer,
      "muscles"
    );
  });

  it("findFocusMarker honors preferredMarkerKey when matching and falls back to first marker", () => {
    const diagram = dataset.diagrams[0];
    const first = diagram.markers[0];
    const second = diagram.markers[1];
    assert.ok(first && second);

    const exact = findFocusMarker(diagram, first.structureId, first.markerKey);
    assert.equal(exact?.markerKey, first.markerKey);

    // Mismatched preferred key for a different structure falls back cleanly
    const fallback = findFocusMarker(
      diagram,
      first.structureId,
      second.markerKey
    );
    assert.equal(fallback?.markerKey, first.markerKey);

    assert.equal(
      findFocusMarker(diagram, "canis.bone.ethmoid", null),
      null
    );
  });

  it("filterStructures and countStructuresByType filter muscles and search queries accurately", () => {
    const counts = countStructuresByType(dataset.structures);
    assert.equal(counts.all, 292);
    assert.equal(counts.bone, 73);
    assert.equal(counts.joint, 20);
    assert.equal(counts.muscle, 199);

    const mappedMuscles = filterStructures(dataset.structures, {
      query: "",
      systemFilter: "muscle",
      regionFilter: "all",
      mappedOnly: true,
    });
    assert.equal(mappedMuscles.length, 74);
    assert.ok(
      mappedMuscles.every(
        (s) => s.type === "muscle" && s.diagramMarkers.length > 0
      )
    );

    const deltoidMatches = filterStructures(dataset.structures, {
      query: "deltoid",
      systemFilter: "all",
      regionFilter: "all",
      mappedOnly: false,
    });
    assert.ok(deltoidMatches.length > 0);
    assert.ok(
      deltoidMatches.every((s) =>
        `${s.name} ${s.commonName ?? ""} ${s.latinName ?? ""} ${s.bodyRegion} ${s.group ?? ""} ${s.id}`
          .toLowerCase()
          .includes("deltoid")
      )
    );
  });
});

describe("Atlas viewportMath pure geometry & zoom/pan stability", () => {
  it("focusView centers the target normalized marker inside the viewport", () => {
    const viewport = { width: 640, height: 440 };
    const fitted = { width: 600, height: 400 };
    const mx = 0.55;
    const my = 0.48;

    const focused = focusView(mx, my, 1, 2.0, fitted, viewport);
    assert.equal(focused.zoom, 2.0);

    const screenX =
      viewport.width / 2 +
      focused.x -
      (fitted.width * focused.zoom) / 2 +
      mx * fitted.width * focused.zoom;
    const screenY =
      viewport.height / 2 +
      focused.y -
      (fitted.height * focused.zoom) / 2 +
      my * fitted.height * focused.zoom;

    assert.ok(
      Math.abs(screenX - viewport.width / 2) < 0.01,
      `Expected screenX (${screenX}) ≈ ${viewport.width / 2}`
    );
    assert.ok(
      Math.abs(screenY - viewport.height / 2) < 0.01,
      `Expected screenY (${screenY}) ≈ ${viewport.height / 2}`
    );
  });

  it("rescaleViewForResize keeps the focused normalized coordinate centered after sidebar collapse/resize", () => {
    const prevViewport = { width: 640, height: 440 };
    const nextViewport = { width: 1000, height: 600 };
    const prevFitted = computeFittedBox(prevViewport, 1500, 1000);
    const nextFitted = computeFittedBox(nextViewport, 1500, 1000);
    const mx = 0.56;
    const my = 0.47;

    const before = focusView(mx, my, 1, 2.0, prevFitted, prevViewport);
    const after = rescaleViewForResize(
      before,
      prevFitted,
      nextFitted,
      nextViewport
    );

    const screenXAfter =
      nextViewport.width / 2 +
      after.x -
      (nextFitted.width * after.zoom) / 2 +
      mx * nextFitted.width * after.zoom;
    const screenYAfter =
      nextViewport.height / 2 +
      after.y -
      (nextFitted.height * after.zoom) / 2 +
      my * nextFitted.height * after.zoom;

    assert.ok(
      Math.abs(screenXAfter - nextViewport.width / 2) < 0.1,
      `Expected resized screenX (${screenXAfter}) ≈ ${nextViewport.width / 2}`
    );
    assert.ok(
      Math.abs(screenYAfter - nextViewport.height / 2) < 0.1,
      `Expected resized screenY (${screenYAfter}) ≈ ${nextViewport.height / 2}`
    );
  });

  it("zoomBy is pure (idempotent for StrictMode) and clamps zoom to [MIN_ZOOM, MAX_ZOOM]", () => {
    const viewport = { width: 640, height: 440 };
    const fitted = { width: 600, height: 400 };
    const start = Object.freeze({ zoom: 2.0, x: -45, y: 20 });

    const first = zoomBy(start, 1.35, fitted, viewport);
    const second = zoomBy(start, 1.35, fitted, viewport);
    assert.deepEqual(first, second);
    assert.deepEqual(start, { zoom: 2.0, x: -45, y: 20 });

    const zoomedMax = zoomBy(start, 10, fitted, viewport);
    assert.equal(zoomedMax.zoom, MAX_ZOOM);

    const zoomedMin = zoomBy(start, 0.1, fitted, viewport);
    assert.equal(zoomedMin.zoom, MIN_ZOOM);
    assert.equal(zoomedMin.x, 0);
    assert.equal(zoomedMin.y, 0);

    assert.deepEqual(clampPan(120, -80, INITIAL_VIEW.zoom, fitted, viewport), {
      x: 0,
      y: 0,
    });
  });

  it("places Bones, Joints, Superficial Muscles (42 pins), and Head Muscles on clean outside margin rails across mobile, tablet, small laptop, and desktop viewports with zero overlap", () => {
    const diagramIds = [
      "canis.diagram.skeleton.full.lateral-left.v1",
      "canis.diagram.joints.full.lateral-left.v1",
      "canis.diagram.muscles.superficial.lateral-right.v1",
      "canis.diagram.muscles.head.lateral-left.v1",
      "canis.diagram.skull.lateral-left.v1",
    ];
    const viewports = [
      { width: 364, height: 420 }, // Mobile 390px
      { width: 410, height: 480 }, // Narrow tablet 768px
      { width: 490, height: 480 }, // Tablet 900px
      { width: 528, height: 440 }, // Small laptop 1180px (sidebar open)
      { width: 706, height: 540 }, // Desktop 1440px (sidebar open)
      { width: 1010, height: 540 }, // Desktop 1440px (sidebar hidden)
    ];

    for (const diagramId of diagramIds) {
      const diag = diagramsById.get(diagramId);
      assert.ok(diag, `Expected ${diagramId}`);

      for (const vp of viewports) {
        const { padX, padY } = computeStagePadding(vp, true);
        const fitted = computeFittedBox(vp, diag.widthPx, diag.heightPx, padX, padY);
        const plateLeft = vp.width / 2 - fitted.width / 2;
        const plateTop = vp.height / 2 - fitted.height / 2;
        const plateRight = plateLeft + fitted.width;
        const plateBottom = plateTop + fitted.height;

        const inputs: DiagramLabelInput[] = diag.markers.map((m) => ({
          id: m.markerKey,
          x: plateLeft + m.x * fitted.width,
          y: plateTop + m.y * fitted.height,
          label: m.label,
        }));

        const solved = solveDiagramLabels(inputs, {
          width: vp.width,
          height: vp.height,
          plateLeft,
          plateRight,
          plateTop,
          plateBottom,
        });

        assert.equal(solved.length, diag.markers.length);

        for (let i = 0; i < solved.length; i++) {
          const a = solved[i];
          const outsidePlate =
            a.pillX + a.pillWidth <= plateLeft + 1 || a.pillX >= plateRight - 1;
          assert.equal(
            outsidePlate,
            true,
            `${diagramId} @ ${vp.width}x${vp.height}: label "${inputs[i].label}" should sit on clean outside margin rails (pill [${a.pillX}, ${a.pillX + a.pillWidth}], plate [${plateLeft}, ${plateRight}])`
          );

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
              `${diagramId} @ ${vp.width}x${vp.height}: "${inputs[i].label}" overlapped "${inputs[j].label}"`
            );
          }
        }
      }
    }
  });

  it("never shifts callout pill coordinates on hover (prevents hover flickering in both rail and zoomed modes)", () => {
    const diag = diagramsById.get("canis.diagram.muscles.head.lateral-left.v1");
    assert.ok(diag);

    // Zoomed-in / no-margin Strategy 2 layout
    const vp = { width: 520, height: 420 };
    const fitted = computeFittedBox(vp, diag.widthPx, diag.heightPx, 24, 24);
    const plateLeft = vp.width / 2 - fitted.width / 2;
    const plateTop = vp.height / 2 - fitted.height / 2;
    const rect = {
      width: vp.width,
      height: vp.height,
      plateLeft,
      plateRight: plateLeft + fitted.width,
      plateTop,
      plateBottom: plateTop + fitted.height,
    };

    const baseInputs = diag.markers.map((m) => ({
      id: m.markerKey,
      x: plateLeft + m.x * fitted.width,
      y: plateTop + m.y * fitted.height,
      label: m.label,
    }));
    const baseline = solveDiagramLabels(baseInputs, rect);

    const hoveredInputs = baseInputs.map((inp, idx) => ({
      ...inp,
      isHovered: idx === 5,
    }));
    const withHover = solveDiagramLabels(hoveredInputs, rect);

    assert.deepEqual(
      withHover.map((s) => ({ id: s.id, x: s.pillX, y: s.pillY })),
      baseline.map((s) => ({ id: s.id, x: s.pillX, y: s.pillY }))
    );
  });

  it("keeps zoomed-in mobile dense muscle plates overlap-free with the selected label always visible, and restores all 42 rail labels on reset", () => {
    const diag = diagramsById.get(
      "canis.diagram.muscles.superficial.lateral-right.v1"
    );
    assert.ok(diag);

    const vp = { width: 364, height: 420 };
    const { padX, padY } = computeStagePadding(vp, true);
    const fitted = computeFittedBox(vp, diag.widthPx, diag.heightPx, padX, padY);

    const target = diag.markers.find(
      (m) => m.structureId === "canis.muscle.flexor_carpi_ulnaris"
    );
    assert.ok(target, "Expected Flexor carpi ulnaris marker");

    // 1. Zoomed in to 2.6x on mobile
    const zoomed = focusView(target.x, target.y, 1, 2.6, fitted, vp);
    const zoomedW = fitted.width * zoomed.zoom;
    const zoomedH = fitted.height * zoomed.zoom;
    const plateLeft = vp.width / 2 + zoomed.x - zoomedW / 2;
    const plateTop = vp.height / 2 + zoomed.y - zoomedH / 2;

    const zoomedInputs: DiagramLabelInput[] = diag.markers
      .map((m) => ({
        id: m.markerKey,
        x: plateLeft + m.x * zoomedW,
        y: plateTop + m.y * zoomedH,
        label: m.label,
        isSelected: m.markerKey === target.markerKey,
      }))
      .filter(
        (p) =>
          p.x >= -18 && p.x <= vp.width + 18 && p.y >= -18 && p.y <= vp.height + 18
      );

    const zoomedSolved = solveDiagramLabels(zoomedInputs, {
      width: vp.width,
      height: vp.height,
      plateLeft,
      plateRight: plateLeft + zoomedW,
      plateTop,
      plateBottom: plateTop + zoomedH,
    });

    assert.ok(
      zoomedSolved.some((s) => s.id === target.markerKey),
      "Selected label must always remain visible when zoomed in on mobile"
    );
    for (let i = 0; i < zoomedSolved.length; i++) {
      const a = zoomedSolved[i];
      for (let j = i + 1; j < zoomedSolved.length; j++) {
        const b = zoomedSolved[j];
        const overlap = !(
          a.pillX + a.pillWidth <= b.pillX ||
          b.pillX + b.pillWidth <= a.pillX ||
          a.pillY + a.pillHeight <= b.pillY ||
          b.pillY + b.pillHeight <= a.pillY
        );
        assert.equal(overlap, false, "Zoomed mobile labels must not overlap");
      }
    }

    // 2. Reset back to 1.0x restores all 42/42 outside margin rail labels
    const resetLeft = vp.width / 2 - fitted.width / 2;
    const resetTop = vp.height / 2 - fitted.height / 2;
    const resetInputs: DiagramLabelInput[] = diag.markers.map((m) => ({
      id: m.markerKey,
      x: resetLeft + m.x * fitted.width,
      y: resetTop + m.y * fitted.height,
      label: m.label,
      isSelected: m.markerKey === target.markerKey,
    }));
    const resetSolved = solveDiagramLabels(resetInputs, {
      width: vp.width,
      height: vp.height,
      plateLeft: resetLeft,
      plateRight: resetLeft + fitted.width,
      plateTop: resetTop,
      plateBottom: resetTop + fitted.height,
    });
    assert.equal(resetSolved.length, 42);
  });
});
