import type { Canine3DCatalog } from "@/domain/anatomy/canine3dTypes";
import { buildPracticePool, shuffleCandidates } from "@/domain/anatomy/practice";
import type {
  AnatomyDiagram,
  AnatomyStructure,
  AtlasDataset,
  DiagramMarker,
} from "@/domain/anatomy/types";
import { buildSelectable3DStructureMap } from "./questionGenerator";
import type {
  DifficultyLevel,
  Exam3DRef,
  ExamOption,
  IdentificationConfig,
  IdentificationQuestion,
  IdentificationQuestionKind,
} from "./types";

function normalizeStr(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function infer2DDifficulty(
  diagram: AnatomyDiagram,
  structure: AnatomyStructure
): DifficultyLevel {
  if (diagram.isStarterView || (diagram.markers.length <= 12 && structure.commonName)) {
    return "easy";
  }
  if (diagram.markers.length <= 25) {
    return "medium";
  }
  return "hard";
}

function infer3DDifficulty(structure: AnatomyStructure): DifficultyLevel {
  if (structure.diagramMarkers.length > 0 && structure.commonName) {
    return "easy";
  }
  if (structure.diagramMarkers.length > 0) {
    return "medium";
  }
  return "hard";
}

function buildNameOptions(
  target: AnatomyStructure,
  localCandidates: AnatomyStructure[],
  allEligible: AnatomyStructure[],
  seed: number,
  questionId: string
): { options: ExamOption[]; correctOptionId: string } | null {
  const targetNorm = normalizeStr(target.name);
  const seen = new Set<string>([targetNorm]);
  const distractorNames: string[] = [];

  const sameLocal = shuffleCandidates(
    localCandidates.filter(
      (s) => s.id !== target.id && s.type === target.type
    ),
    seed + 5
  );
  const sameRegion = shuffleCandidates(
    allEligible.filter(
      (s) =>
        s.id !== target.id &&
        s.type === target.type &&
        s.regionCategory === target.regionCategory
    ),
    seed + 9
  );
  const sameSystem = shuffleCandidates(
    allEligible.filter(
      (s) => s.id !== target.id && s.type === target.type
    ),
    seed + 13
  );

  for (const item of [...sameLocal, ...sameRegion, ...sameSystem]) {
    const norm = normalizeStr(item.name);
    if (seen.has(norm)) continue;
    seen.add(norm);
    distractorNames.push(item.name);
    if (distractorNames.length === 3) break;
  }

  if (distractorNames.length < 3) return null;

  const raw = [
    { id: `${questionId}::opt0`, text: target.name, isCorrect: true },
    { id: `${questionId}::opt1`, text: distractorNames[0], isCorrect: false },
    { id: `${questionId}::opt2`, text: distractorNames[1], isCorrect: false },
    { id: `${questionId}::opt3`, text: distractorNames[2], isCorrect: false },
  ];
  const shuffled = shuffleCandidates(raw, seed + 19);
  const correct = shuffled.find((o) => o.isCorrect);
  if (!correct) return null;

  return {
    options: shuffled.map(({ id, text }) => ({ id, text })),
    correctOptionId: correct.id,
  };
}

interface Candidate2D {
  modality: "2d";
  diagram: AnatomyDiagram;
  marker: DiagramMarker;
  structure: AnatomyStructure;
  difficulty: DifficultyLevel;
}

interface Candidate3D {
  modality: "3d";
  model3dRef: Exam3DRef;
  structure: AnatomyStructure;
  difficulty: DifficultyLevel;
}

type IdentificationCandidateEntry = Candidate2D | Candidate3D;

function collect2DEntries(
  dataset: AtlasDataset,
  config: Pick<
    IdentificationConfig,
    "system" | "region" | "difficulty" | "diagramId"
  >
): Candidate2D[] {
  const structureById = new Map(dataset.structures.map((s) => [s.id, s]));
  const entries: Candidate2D[] = [];
  const seenKey = new Set<string>();

  const diagramsToScan = config.diagramId
    ? dataset.diagrams.filter((d) => d.diagramId === config.diagramId)
    : dataset.diagrams;

  for (const diagram of diagramsToScan) {
    const pool = buildPracticePool(diagram, structureById);
    for (const cand of pool.eligibleDraftCandidates) {
      const s = cand.structure;
      if (config.system !== "mixed" && s.type !== config.system) continue;
      if (config.region !== "all" && s.regionCategory !== config.region) continue;

      const difficulty = infer2DDifficulty(diagram, s);
      if (config.difficulty !== "mixed" && difficulty !== config.difficulty) {
        continue;
      }

      const dedupeKey = config.diagramId
        ? `${diagram.diagramId}::${s.id}`
        : s.id;
      if (seenKey.has(dedupeKey)) continue;
      seenKey.add(dedupeKey);

      entries.push({
        modality: "2d",
        diagram,
        marker: cand.marker,
        structure: s,
        difficulty,
      });
    }
  }

  return entries;
}

function collect3DEntries(
  dataset: AtlasDataset,
  config: Pick<
    IdentificationConfig,
    "system" | "region" | "difficulty"
  >,
  catalog3d: Canine3DCatalog | null | undefined
): Candidate3D[] {
  const selectable3D = buildSelectable3DStructureMap(catalog3d);
  if (selectable3D.size === 0) return [];

  const entries: Candidate3D[] = [];
  for (const s of dataset.structures) {
    if (!s.hasTraceableSource || s.hasDisputedClaims) continue;
    if (config.system !== "mixed" && s.type !== config.system) continue;
    if (config.region !== "all" && s.regionCategory !== config.region) continue;

    const ref = selectable3D.get(s.id);
    if (!ref) continue;

    const difficulty = infer3DDifficulty(s);
    if (config.difficulty !== "mixed" && difficulty !== config.difficulty) {
      continue;
    }

    entries.push({
      modality: "3d",
      model3dRef: {
        structureId: s.id,
        regionId: ref.regionId,
        regionLabel: ref.regionLabel,
        layer: s.type,
        side: ref.side,
      },
      structure: s,
      difficulty,
    });
  }

  return entries;
}

export function countIdentificationPool(
  dataset: AtlasDataset,
  config: Pick<
    IdentificationConfig,
    "system" | "region" | "difficulty" | "diagramId" | "visualMode"
  >,
  catalog3d?: Canine3DCatalog | null
): number {
  const visualMode = config.diagramId ? "2d" : config.visualMode ?? "both";
  const entries2D = visualMode === "3d" ? [] : collect2DEntries(dataset, config);
  const entries3D =
    visualMode === "2d" ? [] : collect3DEntries(dataset, config, catalog3d);

  if (visualMode === "2d") return entries2D.length;
  if (visualMode === "3d") return entries3D.length;

  // In "both" mode, count unique structures available across 2D + 3D
  const uniqueIds = new Set<string>([
    ...entries2D.map((e) => e.structure.id),
    ...entries3D.map((e) => e.structure.id),
  ]);
  return uniqueIds.size;
}

/**
 * Generates an Identification Practice session supporting both 2D atlas plates
 * and interactive 3D canine models across all 3 formats:
 * 1. locate_on_diagram — tap the target structure marker (2D) or mesh (3D)
 * 2. identify_highlighted — identify a highlighted target (? in 2D / highlighted mesh in 3D)
 * 3. name_multiple_choice — choose the correct anatomical name from 4 options
 */
export function generateIdentificationSession(
  dataset: AtlasDataset,
  config: IdentificationConfig,
  seed: number = Date.now(),
  catalog3d?: Canine3DCatalog | null
): {
  questions: IdentificationQuestion[];
  availableCount: number;
} {
  const effectiveVisualMode = config.diagramId ? "2d" : config.visualMode;
  const entries2D =
    effectiveVisualMode === "3d" ? [] : collect2DEntries(dataset, config);
  const entries3D =
    effectiveVisualMode === "2d"
      ? []
      : collect3DEntries(dataset, config, catalog3d);

  const availableCount = countIdentificationPool(dataset, config, catalog3d);
  if (availableCount === 0) {
    return { questions: [], availableCount: 0 };
  }

  const picked: IdentificationCandidateEntry[] = [];
  const usedStructureIds = new Set<string>();

  if (effectiveVisualMode === "2d") {
    for (const entry of shuffleCandidates(entries2D, seed)) {
      if (picked.length >= config.questionCount) break;
      picked.push(entry);
    }
  } else if (effectiveVisualMode === "3d") {
    for (const entry of shuffleCandidates(entries3D, seed)) {
      if (picked.length >= config.questionCount) break;
      picked.push(entry);
    }
  } else {
    // Interleave 2D and 3D cleanly while avoiding duplicate structures in the same session
    const shuffled2D = shuffleCandidates(entries2D, seed + 3);
    const shuffled3D = shuffleCandidates(entries3D, seed + 17);
    let i2 = 0;
    let i3 = 0;
    let prefer3D = seed % 2 === 1;

    while (
      picked.length < config.questionCount &&
      (i2 < shuffled2D.length || i3 < shuffled3D.length)
    ) {
      let added = false;
      if (prefer3D && i3 < shuffled3D.length) {
        const cand = shuffled3D[i3++];
        if (!usedStructureIds.has(cand.structure.id)) {
          usedStructureIds.add(cand.structure.id);
          picked.push(cand);
          added = true;
        }
      } else if (!prefer3D && i2 < shuffled2D.length) {
        const cand = shuffled2D[i2++];
        if (!usedStructureIds.has(cand.structure.id)) {
          usedStructureIds.add(cand.structure.id);
          picked.push(cand);
          added = true;
        }
      }

      if (!added) {
        // Fallback to the other stream
        if (i3 < shuffled3D.length) {
          const cand = shuffled3D[i3++];
          if (!usedStructureIds.has(cand.structure.id)) {
            usedStructureIds.add(cand.structure.id);
            picked.push(cand);
          }
        } else if (i2 < shuffled2D.length) {
          const cand = shuffled2D[i2++];
          if (!usedStructureIds.has(cand.structure.id)) {
            usedStructureIds.add(cand.structure.id);
            picked.push(cand);
          }
        }
      }

      prefer3D = !prefer3D;
    }
  }

  const allEligibleStructures = dataset.structures.filter(
    (s) => s.hasTraceableSource && !s.hasDisputedClaims
  );
  const structureById = new Map(allEligibleStructures.map((s) => [s.id, s]));

  // Index paired 2D & 3D lookups so students can toggle 2D <-> 3D on any question that exists in both
  const selectable3D = buildSelectable3DStructureMap(catalog3d);
  const diagramPairByStructureId = new Map<
    string,
    { diagram: AnatomyDiagram; marker: DiagramMarker }
  >();
  for (const diagram of dataset.diagrams) {
    for (const marker of diagram.markers) {
      if (!diagramPairByStructureId.has(marker.structureId)) {
        diagramPairByStructureId.set(marker.structureId, { diagram, marker });
      }
    }
  }

  const mixedRotation: IdentificationQuestionKind[] = [
    "locate_on_diagram",
    "identify_highlighted",
    "name_multiple_choice",
  ];

  const questions: IdentificationQuestion[] = picked.map((entry, idx) => {
    const kind: IdentificationQuestionKind =
      config.format === "mixed"
        ? mixedRotation[idx % mixedRotation.length]
        : config.format;

    const explanation = `${entry.structure.name} (${entry.structure.bodyRegion}): ${entry.structure.shortDefinition}`;

    if (entry.modality === "2d") {
      const qId = `ident.2d.${entry.diagram.diagramId}.${entry.structure.id}.${idx}`;
      const diagramStructures = entry.diagram.markers
        .map((m) => structureById.get(m.structureId))
        .filter((s): s is AnatomyStructure => Boolean(s));
      const paired3D = selectable3D.get(entry.structure.id);
      const model3dRef: Exam3DRef | undefined = paired3D
        ? {
            structureId: entry.structure.id,
            regionId: paired3D.regionId,
            regionLabel: paired3D.regionLabel,
            layer: entry.structure.type,
            side: paired3D.side,
          }
        : undefined;

      if (kind === "locate_on_diagram") {
        return {
          id: qId,
          modality: "2d",
          kind,
          difficulty: entry.difficulty,
          system: entry.structure.type,
          regionCategory: entry.structure.regionCategory,
          diagram: entry.diagram,
          marker: entry.marker,
          model3dRef,
          structure: entry.structure,
          prompt: `Locate and select the ${entry.structure.name} on the 2D diagram.`,
          explanation,
        };
      }

      const built = buildNameOptions(
        entry.structure,
        diagramStructures,
        allEligibleStructures,
        seed + idx * 31,
        qId
      );

      if (!built) {
        return {
          id: qId,
          modality: "2d",
          kind: "locate_on_diagram",
          difficulty: entry.difficulty,
          system: entry.structure.type,
          regionCategory: entry.structure.regionCategory,
          diagram: entry.diagram,
          marker: entry.marker,
          model3dRef,
          structure: entry.structure,
          prompt: `Locate and select the ${entry.structure.name} on the 2D diagram.`,
          explanation,
        };
      }

      const prompt =
        kind === "identify_highlighted"
          ? `Identify the highlighted ${entry.structure.type} (?) on the ${entry.diagram.shortTitle} diagram.`
          : `Choose the correct anatomical name for the highlighted ${entry.structure.type} located in the ${entry.structure.bodyRegion}.`;

      return {
        id: qId,
        modality: "2d",
        kind,
        difficulty: entry.difficulty,
        system: entry.structure.type,
        regionCategory: entry.structure.regionCategory,
        diagram: entry.diagram,
        marker: entry.marker,
        model3dRef,
        structure: entry.structure,
        prompt,
        options: built.options,
        correctOptionId: built.correctOptionId,
        explanation,
      };
    }

    // 3D interactive identification question
    const qId = `ident.3d.${entry.model3dRef.regionId}.${entry.structure.id}.${idx}`;
    const paired2D = diagramPairByStructureId.get(entry.structure.id);

    if (kind === "locate_on_diagram") {
      return {
        id: qId,
        modality: "3d",
        kind,
        difficulty: entry.difficulty,
        system: entry.structure.type,
        regionCategory: entry.structure.regionCategory,
        diagram: paired2D?.diagram,
        marker: paired2D?.marker,
        model3dRef: entry.model3dRef,
        structure: entry.structure,
        prompt: `Rotate the 3D ${entry.model3dRef.regionLabel.toLowerCase()} model and click directly on the ${entry.structure.name}.`,
        explanation,
      };
    }

    const built = buildNameOptions(
      entry.structure,
      [],
      allEligibleStructures,
      seed + idx * 37,
      qId
    );

    if (!built) {
      return {
        id: qId,
        modality: "3d",
        kind: "locate_on_diagram",
        difficulty: entry.difficulty,
        system: entry.structure.type,
        regionCategory: entry.structure.regionCategory,
        diagram: paired2D?.diagram,
        marker: paired2D?.marker,
        model3dRef: entry.model3dRef,
        structure: entry.structure,
        prompt: `Rotate the 3D ${entry.model3dRef.regionLabel.toLowerCase()} model and click directly on the ${entry.structure.name}.`,
        explanation,
      };
    }

    const prompt =
      kind === "identify_highlighted"
        ? `Inspect the highlighted ${entry.structure.type} in the 3D ${entry.model3dRef.regionLabel.toLowerCase()} model and choose its name.`
        : `Choose the correct anatomical name for the highlighted 3D ${entry.structure.type} in the ${entry.structure.bodyRegion}.`;

    return {
      id: qId,
      modality: "3d",
      kind,
      difficulty: entry.difficulty,
      system: entry.structure.type,
      regionCategory: entry.structure.regionCategory,
      diagram: paired2D?.diagram,
      marker: paired2D?.marker,
      model3dRef: entry.model3dRef,
      structure: entry.structure,
      prompt,
      options: built.options,
      correctOptionId: built.correctOptionId,
      explanation,
    };
  });

  return { questions, availableCount };
}
