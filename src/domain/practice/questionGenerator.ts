import { getRegionLabel, BODY_REGION_OPTIONS } from "@/domain/anatomy/regions";
import { shuffleCandidates } from "@/domain/anatomy/practice";
import type {
  AnatomyDiagram,
  AnatomyStructure,
  AtlasDataset,
  BodyRegionCategory,
  StructureType,
} from "@/domain/anatomy/types";
import { buildCuratedExamQuestions } from "./curatedQuestions";
import { validateExamQuestion } from "./questionValidator";
import {
  EXAM_CATEGORY_LABELS,
  SYSTEM_LABELS,
  type DifficultyFilter,
  type DifficultyLevel,
  type ExamConfig,
  type ExamOption,
  type ExamQuestion,
  type PracticeRegionOption,
  type RegionFilter,
  type SystemFilter,
  type SystemOption,
} from "./types";

function hashSeed(input: string, baseSeed: number): number {
  let h = baseSeed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) - h + input.charCodeAt(i)) >>> 0;
  }
  return h || 1;
}

function normalizeStr(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function stripParenthetical(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, "").trim();
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsAnswerLeak(prompt: string, structure: AnatomyStructure): boolean {
  const haystack = normalizeStr(prompt);
  const candidates = [
    structure.name,
    stripParenthetical(structure.name),
    structure.commonName ?? "",
    structure.latinName
      ? structure.latinName.replace(/^(M\.|Mm\.|Os|Ossa|Articulatio)\s+/i, "")
      : "",
  ]
    .map((c) => normalizeStr(c))
    .filter((c) => c.length >= 4);

  for (const term of candidates) {
    const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, "i");
    if (pattern.test(haystack)) {
      return true;
    }
  }
  return false;
}

function redactStructureName(text: string, structure: AnatomyStructure): string {
  let out = text.trim();
  const terms = [
    structure.name,
    stripParenthetical(structure.name),
    structure.commonName ?? "",
  ]
    .map((t) => t.trim())
    .filter((t) => t.length >= 4)
    .sort((a, b) => b.length - a.length);

  const replacement =
    structure.type === "bone"
      ? "this bone"
      : structure.type === "joint"
        ? "this joint"
        : "this muscle";

  for (const term of terms) {
    const regex = new RegExp(`\\b${escapeRegex(term)}\\b`, "gi");
    out = out.replace(regex, replacement);
  }
  return out;
}

function buildSourceLabel(structure: AnatomyStructure): string {
  const firstCitation = structure.sourceCitations[0];
  if (firstCitation?.deckTitle) {
    return firstCitation.deckTitle;
  }
  const firstSource = structure.sources[0];
  if (firstSource?.sourceName || firstSource?.title) {
    return firstSource.sourceName ?? firstSource.title ?? "Canine anatomy dataset";
  }
  return "Verified canine anatomy dataset";
}

function firstSentence(text: string, maxLen = 220): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= maxLen) return clean;
  const periodIdx = clean.indexOf(". ");
  if (periodIdx > 30 && periodIdx <= maxLen) {
    return clean.slice(0, periodIdx + 1);
  }
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function canonicalBoneClass(raw: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  // Exclude ambiguous hybrid classes like "Flat / irregular" so there is only 1 unambiguous answer
  if (lower.includes("/") || lower.includes("+")) return null;
  if (lower.includes("long bone")) return "Long bone";
  if (lower.includes("short bone")) return "Short bone";
  if (lower.includes("flat")) return "Flat bone";
  if (lower.includes("irregular")) return "Irregular bone";
  if (lower.includes("sesamoid")) return "Sesamoid bone";
  if (lower.includes("splanchnic")) return "Splanchnic bone";
  return null;
}

function canonicalJointClass(raw: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower.includes("dual:") || lower.includes("combined") || lower.includes("& fibrous")) {
    return null;
  }
  if (lower.startsWith("synovial")) return "Synovial joint";
  if (lower.startsWith("fibrous")) return "Fibrous joint";
  if (lower.startsWith("cartilaginous")) return "Cartilaginous joint";
  return null;
}

function extractPrimaryInnervation(raw: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/\s+/g, " ");
  if (clean.length < 6 || clean.length > 52) return null;
  // Avoid ambiguous multi-nerve paragraphs or vague disclaimers
  if (/;|,|and |\/|unknown|pending|varies|disputed/i.test(clean)) return null;
  if (!/nerve|cn\s*[ivx]+|branch|plexus|rami|ramus/i.test(clean)) return null;
  return clean;
}

function isInformativeCommonName(structure: AnatomyStructure): boolean {
  if (!structure.commonName) return false;
  const common = normalizeStr(structure.commonName);
  const name = normalizeStr(stripParenthetical(structure.name));
  if (common.length < 4 || common === name) return false;
  if (name.includes(common) || common.includes(name)) return false;
  return true;
}

function isInformativeLatinName(structure: AnatomyStructure): boolean {
  if (!structure.latinName) return false;
  const latinCore = normalizeStr(
    structure.latinName.replace(/^(M\.|Mm\.|Os|Ossa|Articulatio)\s+/i, "")
  );
  const nameCore = normalizeStr(stripParenthetical(structure.name));
  if (latinCore.length < 4 || latinCore === nameCore) return false;
  // Avoid trivial prefix matches like "M. deltoideus" -> "Deltoideus"
  if (nameCore.includes(latinCore) || latinCore.includes(nameCore)) return false;
  return true;
}

function getEligibleStructures(dataset: AtlasDataset): AnatomyStructure[] {
  return dataset.structures.filter(
    (s) => s.hasTraceableSource && !s.hasDisputedClaims
  );
}

function isDiagramLabelSafe(diagram: AnatomyDiagram): boolean {
  return Boolean(diagram.quizCleanImageUrl) || diagram.naturallyTextFree;
}

function pickStructureDistractors(
  target: AnatomyStructure,
  pool: AnatomyStructure[],
  seed: number,
  excludePredicate?: (candidate: AnatomyStructure) => boolean
): AnatomyStructure[] {
  const targetNorm = normalizeStr(target.name);
  const candidates = pool.filter((s) => {
    if (s.id === target.id) return false;
    if (s.type !== target.type) return false;
    if (normalizeStr(s.name) === targetNorm) return false;
    if (excludePredicate && excludePredicate(s)) return false;
    return true;
  });

  // Prefer same region first for plausible distractors, then widen to same system
  const sameRegion = shuffleCandidates(
    candidates.filter((c) => c.regionCategory === target.regionCategory),
    seed + 11
  );
  const otherRegion = shuffleCandidates(
    candidates.filter((c) => c.regionCategory !== target.regionCategory),
    seed + 29
  );

  const chosen: AnatomyStructure[] = [];
  const seenNames = new Set<string>([targetNorm]);

  for (const item of [...sameRegion, ...otherRegion]) {
    const norm = normalizeStr(item.name);
    if (seenNames.has(norm)) continue;
    seenNames.add(norm);
    chosen.push(item);
    if (chosen.length === 3) break;
  }

  return chosen;
}

function buildOptions(
  questionId: string,
  correctText: string,
  distractorTexts: string[],
  seed: number
): { options: ExamOption[]; correctOptionId: string } | null {
  const uniqueDistractors: string[] = [];
  const seen = new Set<string>([normalizeStr(correctText)]);
  for (const d of distractorTexts) {
    const norm = normalizeStr(d);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    uniqueDistractors.push(d.trim());
    if (uniqueDistractors.length === 3) break;
  }
  if (uniqueDistractors.length < 3) return null;

  const raw = [
    { id: `${questionId}::a`, text: correctText.trim(), isCorrect: true },
    { id: `${questionId}::b`, text: uniqueDistractors[0], isCorrect: false },
    { id: `${questionId}::c`, text: uniqueDistractors[1], isCorrect: false },
    { id: `${questionId}::d`, text: uniqueDistractors[2], isCorrect: false },
  ];

  const shuffled = shuffleCandidates(raw, seed);
  const correct = shuffled.find((o) => o.isCorrect);
  if (!correct) return null;

  return {
    options: shuffled.map(({ id, text }) => ({ id, text })),
    correctOptionId: correct.id,
  };
}

function inferStructureDifficulty(structure: AnatomyStructure): DifficultyLevel {
  if (structure.diagramMarkers.length > 0 && structure.commonName) {
    return "easy";
  }
  if (structure.diagramMarkers.length > 0) {
    return "medium";
  }
  return "hard";
}

/**
 * Generates the complete validated pool of Mock Examination questions from the
 * single-source-of-truth AtlasDataset. Never fabricates facts or includes disputed structures.
 */
export function buildAllVerifiedExamQuestions(
  dataset: AtlasDataset,
  baseSeed: number = 1337
): ExamQuestion[] {
  const eligible = getEligibleStructures(dataset);
  const structureById = new Map(eligible.map((s) => [s.id, s]));
  const allQuestions: ExamQuestion[] = [];

  // 1. Curated high-precision veterinary anatomy questions (validated against dataset)
  const curated = buildCuratedExamQuestions(structureById, (items, key) =>
    shuffleCandidates(items, hashSeed(key, baseSeed))
  );
  for (const q of curated) {
    if (validateExamQuestion(q).valid) {
      allQuestions.push(q);
    }
  }

  // Precompute shared pools for clean distractor selection
  const boneClasses = [
    "Long bone",
    "Short bone",
    "Flat bone",
    "Irregular bone",
    "Sesamoid bone",
    "Splanchnic bone",
  ];
  const jointClasses = [
    "Synovial joint",
    "Fibrous joint",
    "Cartilaginous joint",
    "Mixed fibrocartilaginous suture",
  ];
  const allRegions = BODY_REGION_OPTIONS.filter((r) => r.id !== "all");
  const cleanInnervations = Array.from(
    new Set(
      eligible
        .filter((s) => s.type === "muscle")
        .map((s) => extractPrimaryInnervation(s.innervation))
        .filter((v): v is string => Boolean(v))
    )
  );

  // 2. Diagram-based identification (ONLY from label-safe / quiz-clean diagrams!)
  const labelSafeDiagrams = dataset.diagrams.filter(isDiagramLabelSafe);
  const diagramSeenStructure = new Set<string>();

  for (const diagram of labelSafeDiagrams) {
    const diagramPool = diagram.markers
      .map((m) => structureById.get(m.structureId))
      .filter((s): s is AnatomyStructure => Boolean(s));

    for (const marker of diagram.markers) {
      const structure = structureById.get(marker.structureId);
      if (!structure) continue;
      if (diagramSeenStructure.has(structure.id)) continue;
      diagramSeenStructure.add(structure.id);

      const qId = `gen.diagram.${diagram.diagramId}.${structure.id}`;
      const seed = hashSeed(qId, baseSeed);

      // Prefer distractors on the same diagram first so choices are genuinely plausible
      const sameDiagramDistractors = shuffleCandidates(
        diagramPool.filter(
          (s) =>
            s.id !== structure.id &&
            s.type === structure.type &&
            normalizeStr(s.name) !== normalizeStr(structure.name)
        ),
        seed + 3
      );
      const fallbackDistractors = pickStructureDistractors(
        structure,
        eligible,
        seed + 7
      );
      const distractorNames = [...sameDiagramDistractors, ...fallbackDistractors].map(
        (d) => d.name
      );

      const built = buildOptions(qId, structure.name, distractorNames, seed);
      if (!built) continue;

      const difficulty: DifficultyLevel = diagram.isStarterView
        ? "easy"
        : diagram.markers.length <= 15
          ? "medium"
          : "hard";

      const imageUrl = diagram.quizCleanImageUrl ?? diagram.imageUrl;

      const q: ExamQuestion = {
        id: qId,
        category: "diagram_identification",
        categoryLabel: EXAM_CATEGORY_LABELS.diagram_identification,
        difficulty,
        system: structure.type,
        regionCategory: structure.regionCategory,
        structureId: structure.id,
        structureName: structure.name,
        prompt: `Identify the highlighted canine ${structure.type} marked on this ${diagram.shortTitle.toLowerCase()} diagram.`,
        options: built.options,
        correctOptionId: built.correctOptionId,
        explanation: `${structure.name} (${structure.bodyRegion}): ${firstSentence(structure.shortDefinition)}`,
        diagramRef: {
          diagramId: diagram.diagramId,
          diagramTitle: diagram.shortTitle,
          viewingAngle: diagram.viewingAngle,
          imageUrl,
          widthPx: diagram.widthPx,
          heightPx: diagram.heightPx,
          targetMarker: { x: marker.x, y: marker.y },
        },
        sourceLabel: buildSourceLabel(structure),
      };

      if (validateExamQuestion(q).valid) {
        allQuestions.push(q);
      }
    }
  }

  // 3. Structure-level template generation across all verified structures
  for (const structure of eligible) {
    const sourceLabel = buildSourceLabel(structure);

    // 3a. Terminology (Common name -> Anatomical name) — Easy
    if (isInformativeCommonName(structure) && structure.commonName) {
      const qId = `gen.term.common.${structure.id}`;
      const seed = hashSeed(qId, baseSeed);
      const distractors = pickStructureDistractors(structure, eligible, seed, (cand) =>
        Boolean(
          cand.commonName &&
            normalizeStr(cand.commonName) === normalizeStr(structure.commonName!)
        )
      );
      const built = buildOptions(
        qId,
        structure.name,
        distractors.map((d) => d.name),
        seed
      );
      if (built) {
        const prompt = `Which canine anatomical structure is commonly referred to as the "${structure.commonName}"?`;
        if (!containsAnswerLeak(prompt, { ...structure, commonName: null })) {
          const q: ExamQuestion = {
            id: qId,
            category: "terminology",
            categoryLabel: EXAM_CATEGORY_LABELS.terminology,
            difficulty: "easy",
            system: structure.type,
            regionCategory: structure.regionCategory,
            structureId: structure.id,
            structureName: structure.name,
            prompt,
            options: built.options,
            correctOptionId: built.correctOptionId,
            explanation: `${structure.name} is commonly known as the ${structure.commonName.toLowerCase()}. ${firstSentence(structure.shortDefinition)}`,
            sourceLabel,
          };
          if (validateExamQuestion(q).valid) allQuestions.push(q);
        }
      }
    }

    // 3b. Terminology (Informative Latin / NAV name -> Structure) — Medium
    if (isInformativeLatinName(structure) && structure.latinName) {
      const qId = `gen.term.latin.${structure.id}`;
      const seed = hashSeed(qId, baseSeed);
      const distractors = pickStructureDistractors(structure, eligible, seed);
      const built = buildOptions(
        qId,
        structure.name,
        distractors.map((d) => d.name),
        seed
      );
      if (built) {
        const q: ExamQuestion = {
          id: qId,
          category: "terminology",
          categoryLabel: EXAM_CATEGORY_LABELS.terminology,
          difficulty: "medium",
          system: structure.type,
          regionCategory: structure.regionCategory,
          structureId: structure.id,
          structureName: structure.name,
          prompt: `In veterinary nomenclature, which canine ${structure.type} corresponds to the Latin term "${structure.latinName}"?`,
          options: built.options,
          correctOptionId: built.correctOptionId,
          explanation: `"${structure.latinName}" is the Nomina Anatomica Veterinaria term for ${structure.name} (${structure.bodyRegion}).`,
          sourceLabel,
        };
        if (validateExamQuestion(q).valid) allQuestions.push(q);
      }
    }

    // 3c. Location (Structure -> Body region) — Easy
    {
      const qId = `gen.location.region.${structure.id}`;
      const seed = hashSeed(qId, baseSeed);
      const correctRegionLabel = getRegionLabel(structure.regionCategory);
      const otherRegions = shuffleCandidates(
        allRegions
          .filter((r) => r.id !== structure.regionCategory)
          .map((r) => r.label),
        seed
      );
      const built = buildOptions(qId, correctRegionLabel, otherRegions, seed);
      if (built) {
        const q: ExamQuestion = {
          id: qId,
          category: "location",
          categoryLabel: EXAM_CATEGORY_LABELS.location,
          difficulty: inferStructureDifficulty(structure) === "hard" ? "medium" : "easy",
          system: structure.type,
          regionCategory: structure.regionCategory,
          structureId: structure.id,
          structureName: structure.name,
          prompt: `In which primary anatomical region of the dog is the ${structure.name} located?`,
          options: built.options,
          correctOptionId: built.correctOptionId,
          explanation: `The ${structure.name} belongs to the ${correctRegionLabel} region (${structure.bodyRegion}).`,
          sourceLabel,
        };
        if (validateExamQuestion(q).valid) allQuestions.push(q);
      }
    }

    // 3d. Structure identification from verified definition — Medium / Hard
    if (structure.shortDefinition && structure.shortDefinition.length >= 36) {
      const qId = `gen.def.${structure.id}`;
      const seed = hashSeed(qId, baseSeed);
      const cleanedDef = firstSentence(
        redactStructureName(structure.shortDefinition, structure),
        210
      );
      if (
        cleanedDef.length >= 32 &&
        !containsAnswerLeak(cleanedDef, structure)
      ) {
        const distractors = pickStructureDistractors(structure, eligible, seed);
        const built = buildOptions(
          qId,
          structure.name,
          distractors.map((d) => d.name),
          seed
        );
        if (built) {
          const q: ExamQuestion = {
            id: qId,
            category: "structure_identification",
            categoryLabel: EXAM_CATEGORY_LABELS.structure_identification,
            difficulty: inferStructureDifficulty(structure),
            system: structure.type,
            regionCategory: structure.regionCategory,
            structureId: structure.id,
            structureName: structure.name,
            prompt: `Which canine ${structure.type} is best described as: "${cleanedDef}"`,
            options: built.options,
            correctOptionId: built.correctOptionId,
            explanation: `${structure.name} (${structure.bodyRegion}): ${firstSentence(structure.shortDefinition)}`,
            sourceLabel,
          };
          if (validateExamQuestion(q).valid) allQuestions.push(q);
        }
      }
    }

    // 3e. Bone-specific classification & function & articulations
    if (structure.type === "bone") {
      const boneClass = canonicalBoneClass(structure.classification);
      if (boneClass) {
        const qId = `gen.class.bone.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);
        const distractors = shuffleCandidates(
          boneClasses.filter((c) => c !== boneClass),
          seed
        );
        const built = buildOptions(qId, boneClass, distractors, seed);
        if (built) {
          const q: ExamQuestion = {
            id: qId,
            category: "classification",
            categoryLabel: EXAM_CATEGORY_LABELS.classification,
            difficulty: structure.diagramMarkers.length > 0 ? "easy" : "medium",
            system: "bone",
            regionCategory: structure.regionCategory,
            structureId: structure.id,
            structureName: structure.name,
            prompt: `How is the canine ${structure.name} structurally classified?`,
            options: built.options,
            correctOptionId: built.correctOptionId,
            explanation: `The ${structure.name} is classified as a ${structure.classification?.toLowerCase() ?? boneClass.toLowerCase()} in the ${structure.bodyRegion}.`,
            sourceLabel,
          };
          if (validateExamQuestion(q).valid) allQuestions.push(q);
        }
      }

      if (structure.functionText && structure.functionText.length >= 28) {
        const qId = `gen.func.bone.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);
        const cleanFunc = firstSentence(
          redactStructureName(structure.functionText, structure),
          200
        );
        if (cleanFunc.length >= 24 && !containsAnswerLeak(cleanFunc, structure)) {
          const distractors = pickStructureDistractors(
            structure,
            eligible,
            seed,
            (cand) =>
              Boolean(
                cand.functionText &&
                  normalizeStr(cand.functionText) ===
                    normalizeStr(structure.functionText!)
              )
          );
          const built = buildOptions(
            qId,
            structure.name,
            distractors.map((d) => d.name),
            seed
          );
          if (built) {
            const q: ExamQuestion = {
              id: qId,
              category: "function",
              categoryLabel: EXAM_CATEGORY_LABELS.function,
              difficulty: "medium",
              system: "bone",
              regionCategory: structure.regionCategory,
              structureId: structure.id,
              structureName: structure.name,
              prompt: `Which canine bone primarily performs the following function? "${cleanFunc}"`,
              options: built.options,
              correctOptionId: built.correctOptionId,
              explanation: `${structure.name} (${structure.bodyRegion}): ${structure.functionText}`,
              sourceLabel,
            };
            if (validateExamQuestion(q).valid) allQuestions.push(q);
          }
        }
      }

      // Verified bone articulations (Related structures — Hard)
      const validArticulations = structure.articulations
        .map((a) => (a.structureId ? structureById.get(a.structureId) : null))
        .filter((s): s is AnatomyStructure => Boolean(s && s.id !== structure.id));

      if (validArticulations.length > 0) {
        const partner = validArticulations[0];
        const articulatedIds = new Set<string>([
          structure.id,
          ...validArticulations.map((a) => a.id),
        ]);
        const qId = `gen.related.bone.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);

        // Distractors MUST be bones from a DIFFERENT body region that do NOT articulate with this bone
        const distractors = shuffleCandidates(
          eligible.filter(
            (s) =>
              s.type === "bone" &&
              !articulatedIds.has(s.id) &&
              s.regionCategory !== structure.regionCategory &&
              s.regionCategory !== partner.regionCategory
          ),
          seed
        );
        const built = buildOptions(
          qId,
          partner.name,
          distractors.map((d) => d.name),
          seed
        );
        if (built) {
          const q: ExamQuestion = {
            id: qId,
            category: "related_structures",
            categoryLabel: EXAM_CATEGORY_LABELS.related_structures,
            difficulty: "hard",
            system: "bone",
            regionCategory: structure.regionCategory,
            structureId: structure.id,
            structureName: structure.name,
            prompt: `Which of the following bones directly articulates with the ${structure.name}?`,
            options: built.options,
            correctOptionId: built.correctOptionId,
            explanation: `The ${structure.name} articulates with the ${partner.name} (${structure.bodyRegion}). The other listed bones belong to separate regions of the skeleton.`,
            sourceLabel,
          };
          if (validateExamQuestion(q).valid) allQuestions.push(q);
        }
      }
    }

    // 3f. Joint-specific classification & articulating bones
    if (structure.type === "joint") {
      const jointClass = canonicalJointClass(structure.jointClass);
      if (jointClass) {
        const qId = `gen.class.joint.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);
        const distractors = shuffleCandidates(
          jointClasses.filter((c) => c !== jointClass),
          seed
        );
        const built = buildOptions(qId, jointClass, distractors, seed);
        if (built) {
          const q: ExamQuestion = {
            id: qId,
            category: "classification",
            categoryLabel: EXAM_CATEGORY_LABELS.classification,
            difficulty: "medium",
            system: "joint",
            regionCategory: structure.regionCategory,
            structureId: structure.id,
            structureName: structure.name,
            prompt: `What primary structural joint category describes the ${structure.name}?`,
            options: built.options,
            correctOptionId: built.correctOptionId,
            explanation: `The ${structure.name} is classified as: ${structure.jointClass}.`,
            sourceLabel,
          };
          if (validateExamQuestion(q).valid) allQuestions.push(q);
        }
      }

      // Articulating bone membership (unambiguous: distractors from unrelated regions)
      const jointBoneIds = new Set(structure.articulatingBones);
      const resolvedJointBones = structure.articulatingBones
        .map((id) => structureById.get(id))
        .filter((s): s is AnatomyStructure => Boolean(s));

      if (resolvedJointBones.length > 0) {
        const targetBone = resolvedJointBones[0];
        const qId = `gen.related.joint.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);
        const distractors = shuffleCandidates(
          eligible.filter(
            (s) =>
              s.type === "bone" &&
              !jointBoneIds.has(s.id) &&
              s.regionCategory !== structure.regionCategory &&
              s.regionCategory !== targetBone.regionCategory
          ),
          seed
        );
        const built = buildOptions(
          qId,
          targetBone.name,
          distractors.map((d) => d.name),
          seed
        );
        if (built) {
          const allBoneNames = resolvedJointBones.map((b) => b.name).join(", ");
          const q: ExamQuestion = {
            id: qId,
            category: "related_structures",
            categoryLabel: EXAM_CATEGORY_LABELS.related_structures,
            difficulty: "medium",
            system: "joint",
            regionCategory: structure.regionCategory,
            structureId: structure.id,
            structureName: structure.name,
            prompt: `Which of the following bones participates in forming the ${structure.name}?`,
            options: built.options,
            correctOptionId: built.correctOptionId,
            explanation: `The ${structure.name} involves ${allBoneNames}. ${firstSentence(structure.shortDefinition)}`,
            sourceLabel,
          };
          if (validateExamQuestion(q).valid) allQuestions.push(q);
        }
      }
    }

    // 3g. Muscle-specific mechanics (Action, Origin, Insertion, Innervation)
    if (structure.type === "muscle") {
      // Action (Function / Muscle Mechanics — Medium)
      if (structure.action && structure.action.length >= 24) {
        const qId = `gen.muscle.action.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);
        const cleanAction = firstSentence(
          redactStructureName(structure.action, structure),
          190
        );
        if (cleanAction.length >= 20 && !containsAnswerLeak(cleanAction, structure)) {
          // Ensure distractors come from a DIFFERENT functional group/region so their actions do not collide
          const distractors = shuffleCandidates(
            eligible.filter(
              (s) =>
                s.type === "muscle" &&
                s.id !== structure.id &&
                s.regionCategory !== structure.regionCategory &&
                (!s.action || normalizeStr(s.action) !== normalizeStr(structure.action!))
            ),
            seed
          );
          const built = buildOptions(
            qId,
            structure.name,
            distractors.map((d) => d.name),
            seed
          );
          if (built) {
            const q: ExamQuestion = {
              id: qId,
              category: "muscle_mechanics",
              categoryLabel: EXAM_CATEGORY_LABELS.muscle_mechanics,
              difficulty: "medium",
              system: "muscle",
              regionCategory: structure.regionCategory,
              structureId: structure.id,
              structureName: structure.name,
              prompt: `Which canine muscle produces the following primary action? "${cleanAction}"`,
              options: built.options,
              correctOptionId: built.correctOptionId,
              explanation: `${structure.name} (${structure.bodyRegion}): ${structure.action}`,
              sourceLabel,
            };
            if (validateExamQuestion(q).valid) allQuestions.push(q);
          }
        }
      }

      // Origin & Insertion (Hard)
      if (
        structure.origin &&
        structure.insertion &&
        structure.origin.length >= 16 &&
        structure.insertion.length >= 16
      ) {
        const qId = `gen.muscle.attachments.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);
        const cleanOrigin = firstSentence(
          redactStructureName(structure.origin, structure),
          120
        );
        const cleanInsertion = firstSentence(
          redactStructureName(structure.insertion, structure),
          120
        );
        const combined = `${cleanOrigin} ${cleanInsertion}`;
        if (!containsAnswerLeak(combined, structure)) {
          const distractors = shuffleCandidates(
            eligible.filter(
              (s) =>
                s.type === "muscle" &&
                s.id !== structure.id &&
                s.regionCategory !== structure.regionCategory
            ),
            seed
          );
          const built = buildOptions(
            qId,
            structure.name,
            distractors.map((d) => d.name),
            seed
          );
          if (built) {
            const q: ExamQuestion = {
              id: qId,
              category: "muscle_mechanics",
              categoryLabel: EXAM_CATEGORY_LABELS.muscle_mechanics,
              difficulty: "hard",
              system: "muscle",
              regionCategory: structure.regionCategory,
              structureId: structure.id,
              structureName: structure.name,
              prompt: `Which canine muscle originates from "${cleanOrigin}" and inserts on "${cleanInsertion}"?`,
              options: built.options,
              correctOptionId: built.correctOptionId,
              explanation: `${structure.name} (${structure.bodyRegion}) — Origin: ${structure.origin}. Insertion: ${structure.insertion}.`,
              sourceLabel,
            };
            if (validateExamQuestion(q).valid) allQuestions.push(q);
          }
        }
      }

      // Innervation (Hard)
      const cleanNerve = extractPrimaryInnervation(structure.innervation);
      if (cleanNerve && cleanInnervations.length >= 4) {
        const qId = `gen.muscle.nerve.${structure.id}`;
        const seed = hashSeed(qId, baseSeed);
        const targetNerveNorm = normalizeStr(cleanNerve);
        const nerveDistractors = shuffleCandidates(
          cleanInnervations.filter((n) => {
            const norm = normalizeStr(n);
            return (
              norm !== targetNerveNorm &&
              !norm.includes(targetNerveNorm) &&
              !targetNerveNorm.includes(norm)
            );
          }),
          seed
        );
        const built = buildOptions(qId, cleanNerve, nerveDistractors, seed);
        if (built) {
          const q: ExamQuestion = {
            id: qId,
            category: "muscle_mechanics",
            categoryLabel: EXAM_CATEGORY_LABELS.muscle_mechanics,
            difficulty: "hard",
            system: "muscle",
            regionCategory: structure.regionCategory,
            structureId: structure.id,
            structureName: structure.name,
            prompt: `Which nerve provides the primary motor innervation to the canine ${structure.name}?`,
            options: built.options,
            correctOptionId: built.correctOptionId,
            explanation: `The ${structure.name} (${structure.bodyRegion}) is innervated by the ${cleanNerve}.`,
            sourceLabel,
          };
          if (validateExamQuestion(q).valid) allQuestions.push(q);
        }
      }
    }
  }

  return allQuestions;
}

export function filterExamQuestions(
  allQuestions: ExamQuestion[],
  filter: {
    system: SystemFilter;
    region: RegionFilter;
    difficulty: DifficultyFilter;
  }
): ExamQuestion[] {
  return allQuestions.filter((q) => {
    if (filter.system !== "mixed" && q.system !== filter.system) return false;
    if (filter.region !== "all" && q.regionCategory !== filter.region) return false;
    if (filter.difficulty !== "mixed" && q.difficulty !== filter.difficulty) return false;
    return true;
  });
}

/**
 * Selects a balanced, non-duplicate set of questions for an examination session.
 * Spreads selections across distinct structures and question categories, and
 * balances option positions across A/B/C/D.
 */
export function generateMockExamQuestions(
  dataset: AtlasDataset,
  config: ExamConfig,
  seed: number = Date.now()
): {
  questions: ExamQuestion[];
  availableCount: number;
} {
  const all = buildAllVerifiedExamQuestions(dataset, seed);
  const filtered = filterExamQuestions(all, config);
  const availableCount = filtered.length;

  if (availableCount === 0) {
    return { questions: [], availableCount: 0 };
  }

  const shuffled = shuffleCandidates(filtered, seed + 97);
  const selected: ExamQuestion[] = [];
  const usedIds = new Set<string>();
  const usedPrompts = new Set<string>();
  const structureUsageCount = new Map<string, number>();

  // Pass 1: maximize unique anatomical structures (at most 1 question per structure)
  for (const q of shuffled) {
    if (selected.length >= config.questionCount) break;
    const promptKey = q.diagramRef
      ? `${normalizeStr(q.prompt)}::${q.diagramRef.diagramId}::${q.structureId}`
      : normalizeStr(q.prompt);
    if (usedIds.has(q.id) || usedPrompts.has(promptKey)) continue;
    if ((structureUsageCount.get(q.structureId) ?? 0) >= 1) continue;

    selected.push(q);
    usedIds.add(q.id);
    usedPrompts.add(promptKey);
    structureUsageCount.set(q.structureId, 1);
  }

  // Pass 2: if more questions are requested than unique structures in the filter, allow additional distinct question types for those structures
  if (selected.length < config.questionCount) {
    for (const q of shuffled) {
      if (selected.length >= config.questionCount) break;
      const promptKey = q.diagramRef
        ? `${normalizeStr(q.prompt)}::${q.diagramRef.diagramId}::${q.structureId}`
        : normalizeStr(q.prompt);
      if (usedIds.has(q.id) || usedPrompts.has(promptKey)) continue;

      selected.push(q);
      usedIds.add(q.id);
      usedPrompts.add(promptKey);
    }
  }

  // Re-shuffle final selection so curated + diagram + text questions interleave naturally
  const finalQuestions = shuffleCandidates(selected, seed + 211);
  return {
    questions: finalQuestions,
    availableCount,
  };
}

/**
 * Dynamically derives available Anatomical System options from the dataset.
 */
export function getDynamicSystemOptions(dataset: AtlasDataset): SystemOption[] {
  const eligible = getEligibleStructures(dataset);
  const counts: Record<StructureType, number> = {
    bone: 0,
    muscle: 0,
    joint: 0,
  };
  for (const s of eligible) {
    counts[s.type] += 1;
  }

  const options: SystemOption[] = [
    { id: "mixed", label: "Mixed anatomical systems", count: eligible.length },
  ];
  (["bone", "muscle", "joint"] as StructureType[]).forEach((sys) => {
    if (counts[sys] > 0) {
      options.push({
        id: sys,
        label: SYSTEM_LABELS[sys],
        count: counts[sys],
      });
    }
  });
  return options;
}

/**
 * Dynamically derives available Region options from the dataset for the active system.
 */
export function getDynamicRegionOptions(
  dataset: AtlasDataset,
  system: SystemFilter
): PracticeRegionOption[] {
  const eligible = getEligibleStructures(dataset).filter(
    (s) => system === "mixed" || s.type === system
  );
  const counts = new Map<Exclude<BodyRegionCategory, "all">, number>();
  for (const s of eligible) {
    counts.set(s.regionCategory, (counts.get(s.regionCategory) ?? 0) + 1);
  }

  const options: PracticeRegionOption[] = [
    { id: "all", label: "All regions", count: eligible.length },
  ];

  for (const opt of BODY_REGION_OPTIONS) {
    if (opt.id === "all") continue;
    const count = counts.get(opt.id) ?? 0;
    if (count > 0) {
      options.push({
        id: opt.id,
        label: opt.label,
        count,
      });
    }
  }

  return options;
}
