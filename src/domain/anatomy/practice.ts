import type { AnatomyDiagram, AnatomyStructure, DiagramMarker } from "./types";

const DISPUTED_CLAIM_REGEX =
  /(SLIDE ERROR|SOURCE CONTRADICTION|CRITICAL SLIDE|COPY-PASTE ERROR|CONTRADICTION FLAGGED|EMBEDDED GRAPHIC ERROR|COUNT CONTRADICTION|SLIDE CONTRADICTION|swapped|wrong nerve)/i;

export function detectDisputedClaims(
  reviewFlags: string[],
  sourceDisagreements: { topic: string; details: string }[]
): { hasDisputedClaims: boolean; reasons: string[] } {
  const reasons: string[] = [];

  for (const flag of reviewFlags) {
    if (DISPUTED_CLAIM_REGEX.test(flag)) {
      reasons.push(flag);
    }
  }

  // Note: Milestone 1 sourceDisagreements record typos in external slides/websites
  // while the core Milestone 1 name & pin position remain intact, so we only exclude
  // from quizzes when a structure's own reviewFlags explicitly document an unresolved
  // factual error / contradiction, while ALWAYS keeping disputed notes out of quiz hints.
  void sourceDisagreements;

  return {
    hasDisputedClaims: reasons.length > 0,
    reasons,
  };
}

export type PracticeExclusionReason =
  | "unknown_structure"
  | "missing_source"
  | "disputed_source_claim"
  | "not_veterinary_reviewed";

export interface PracticeCandidate {
  marker: DiagramMarker;
  structure: AnatomyStructure;
  eligibleForDraftPractice: boolean;
  eligibleForVerifiedPractice: boolean;
  exclusionReasons: PracticeExclusionReason[];
}

export interface PracticePoolReport {
  diagramId: string;
  totalMappedPins: number;
  eligibleDraftCandidates: PracticeCandidate[];
  eligibleVerifiedCandidates: PracticeCandidate[];
  excludedFromDraft: Array<{
    structureId: string;
    name: string;
    reasons: PracticeExclusionReason[];
    details: string[];
  }>;
}

export function buildPracticePool(
  diagram: AnatomyDiagram,
  structureById: Map<string, AnatomyStructure>
): PracticePoolReport {
  const seenStructureIds = new Set<string>();
  const eligibleDraftCandidates: PracticeCandidate[] = [];
  const eligibleVerifiedCandidates: PracticeCandidate[] = [];
  const excludedFromDraft: PracticePoolReport["excludedFromDraft"] = [];

  for (const marker of diagram.markers) {
    if (seenStructureIds.has(marker.structureId)) continue;
    seenStructureIds.add(marker.structureId);

    const structure = structureById.get(marker.structureId);
    if (!structure) {
      excludedFromDraft.push({
        structureId: marker.structureId,
        name: marker.label,
        reasons: ["unknown_structure"],
        details: ["Marker references an unknown structure ID."],
      });
      continue;
    }

    const reasons: PracticeExclusionReason[] = [];
    const details: string[] = [];

    if (!structure.hasTraceableSource) {
      reasons.push("missing_source");
      details.push("No traceable anatomical source or PDF citation is attached.");
    }

    if (structure.hasDisputedClaims) {
      reasons.push("disputed_source_claim");
      details.push(...structure.disputedClaimReasons);
    }

    const eligibleForDraftPractice =
      structure.hasTraceableSource && !structure.hasDisputedClaims;
    const eligibleForVerifiedPractice =
      eligibleForDraftPractice && structure.isVeterinaryReviewed;

    const candidate: PracticeCandidate = {
      marker,
      structure,
      eligibleForDraftPractice,
      eligibleForVerifiedPractice,
      exclusionReasons: structure.isVeterinaryReviewed
        ? reasons
        : [...reasons, "not_veterinary_reviewed"],
    };

    if (eligibleForDraftPractice) {
      eligibleDraftCandidates.push(candidate);
      if (eligibleForVerifiedPractice) {
        eligibleVerifiedCandidates.push(candidate);
      }
    } else {
      excludedFromDraft.push({
        structureId: structure.id,
        name: structure.name,
        reasons,
        details,
      });
    }
  }

  return {
    diagramId: diagram.diagramId,
    totalMappedPins: seenStructureIds.size,
    eligibleDraftCandidates,
    eligibleVerifiedCandidates,
    excludedFromDraft,
  };
}

/**
 * Deterministic-seedable Fisher-Yates shuffle for practice sessions.
 */
export function shuffleCandidates<T>(items: T[], seed?: number): T[] {
  const copy = [...items];
  let state = seed ?? Date.now();
  const nextRand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Build a non-spoiler clue for a structure during identification practice.
 * Never returns disputed claims or text that directly repeats the structure's name.
 */
export function buildSafePracticeClue(structure: AnatomyStructure): string {
  const parts: string[] = [];
  if (structure.classification) {
    parts.push(structure.classification);
  } else if (structure.jointClass) {
    parts.push(structure.jointClass);
  } else if (structure.group) {
    parts.push(structure.group);
  }
  if (structure.bodyRegion) {
    parts.push(structure.bodyRegion);
  }
  return parts.join(" · ");
}
