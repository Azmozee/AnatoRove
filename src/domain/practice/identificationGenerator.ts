import { buildPracticePool, shuffleCandidates } from "@/domain/anatomy/practice";
import type {
  AnatomyDiagram,
  AnatomyStructure,
  AtlasDataset,
  DiagramMarker,
} from "@/domain/anatomy/types";
import type {
  DifficultyLevel,
  ExamOption,
  IdentificationConfig,
  IdentificationQuestion,
  IdentificationQuestionKind,
} from "./types";

function normalizeStr(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function inferIdentificationDifficulty(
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

function buildNameOptions(
  target: AnatomyStructure,
  diagramCandidates: AnatomyStructure[],
  allEligible: AnatomyStructure[],
  seed: number,
  questionId: string
): { options: ExamOption[]; correctOptionId: string } | null {
  const targetNorm = normalizeStr(target.name);
  const seen = new Set<string>([targetNorm]);
  const distractorNames: string[] = [];

  const sameDiagram = shuffleCandidates(
    diagramCandidates.filter(
      (s) => s.id !== target.id && s.type === target.type
    ),
    seed + 5
  );
  const sameSystem = shuffleCandidates(
    allEligible.filter(
      (s) => s.id !== target.id && s.type === target.type
    ),
    seed + 13
  );

  for (const item of [...sameDiagram, ...sameSystem]) {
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

interface IdentificationCandidateEntry {
  diagram: AnatomyDiagram;
  marker: DiagramMarker;
  structure: AnatomyStructure;
  difficulty: DifficultyLevel;
}

function collectEligibleIdentificationEntries(
  dataset: AtlasDataset,
  config: Pick<IdentificationConfig, "system" | "region" | "difficulty" | "diagramId">
): IdentificationCandidateEntry[] {
  const structureById = new Map(dataset.structures.map((s) => [s.id, s]));
  const entries: IdentificationCandidateEntry[] = [];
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

      const difficulty = inferIdentificationDifficulty(diagram, s);
      if (config.difficulty !== "mixed" && difficulty !== config.difficulty) {
        continue;
      }

      // Deduplicate by structureId across plates unless locked to a single diagram
      const dedupeKey = config.diagramId
        ? `${diagram.diagramId}::${s.id}`
        : s.id;
      if (seenKey.has(dedupeKey)) continue;
      seenKey.add(dedupeKey);

      entries.push({
        diagram,
        marker: cand.marker,
        structure: s,
        difficulty,
      });
    }
  }

  return entries;
}

export function countIdentificationPool(
  dataset: AtlasDataset,
  config: Pick<IdentificationConfig, "system" | "region" | "difficulty" | "diagramId">
): number {
  return collectEligibleIdentificationEntries(dataset, config).length;
}

/**
 * Generates an Identification Practice session supporting:
 * 1. locate_on_diagram — tap the target structure marker on the unlabeled diagram
 * 2. identify_highlighted — identify a single highlighted marker (?) on the diagram from 4 choices
 * 3. name_multiple_choice — choose the correct anatomical name from 4 options given highlighted context & clue
 */
export function generateIdentificationSession(
  dataset: AtlasDataset,
  config: IdentificationConfig,
  seed: number = Date.now()
): {
  questions: IdentificationQuestion[];
  availableCount: number;
} {
  const entries = collectEligibleIdentificationEntries(dataset, config);
  const availableCount = entries.length;
  if (availableCount === 0) {
    return { questions: [], availableCount: 0 };
  }

  const allEligibleStructures = dataset.structures.filter(
    (s) => s.hasTraceableSource && !s.hasDisputedClaims
  );
  const structureById = new Map(allEligibleStructures.map((s) => [s.id, s]));

  const shuffledEntries = shuffleCandidates(entries, seed);
  const picked = shuffledEntries.slice(0, Math.min(config.questionCount, entries.length));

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

    const qId = `ident.${entry.diagram.diagramId}.${entry.structure.id}.${idx}`;
    const diagramStructures = entry.diagram.markers
      .map((m) => structureById.get(m.structureId))
      .filter((s): s is AnatomyStructure => Boolean(s));

    const explanation = `${entry.structure.name} (${entry.structure.bodyRegion}): ${entry.structure.shortDefinition}`;

    if (kind === "locate_on_diagram") {
      return {
        id: qId,
        kind,
        difficulty: entry.difficulty,
        system: entry.structure.type,
        regionCategory: entry.structure.regionCategory,
        diagram: entry.diagram,
        marker: entry.marker,
        structure: entry.structure,
        prompt: `Locate and select the ${entry.structure.name} on the diagram.`,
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
      // Safe fallback to locate_on_diagram if fewer than 4 options exist
      return {
        id: qId,
        kind: "locate_on_diagram",
        difficulty: entry.difficulty,
        system: entry.structure.type,
        regionCategory: entry.structure.regionCategory,
        diagram: entry.diagram,
        marker: entry.marker,
        structure: entry.structure,
        prompt: `Locate and select the ${entry.structure.name} on the diagram.`,
        explanation,
      };
    }

    const prompt =
      kind === "identify_highlighted"
        ? `Identify the highlighted ${entry.structure.type} (?) on the ${entry.diagram.shortTitle} diagram.`
        : `Choose the correct anatomical name for the highlighted ${entry.structure.type} located in the ${entry.structure.bodyRegion}.`;

    return {
      id: qId,
      kind,
      difficulty: entry.difficulty,
      system: entry.structure.type,
      regionCategory: entry.structure.regionCategory,
      diagram: entry.diagram,
      marker: entry.marker,
      structure: entry.structure,
      prompt,
      options: built.options,
      correctOptionId: built.correctOptionId,
      explanation,
    };
  });

  return { questions, availableCount };
}
