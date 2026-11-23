import { loadAtlasDataset } from "../src/domain/anatomy/loader";
import { buildPracticePool } from "../src/domain/anatomy/practice";

const dataset = loadAtlasDataset(process.cwd());
const { inventory, validation, diagrams, packs, structures } = dataset;
const structureById = new Map(structures.map((s) => [s.id, s]));

console.log("=== ANATOROVE SHARED LOADER VERIFICATION ===");
console.log(
  `Unique structures: ${inventory.totalUniqueStructures} (${inventory.bonesCount} bones, ${inventory.jointsCount} joints, ${inventory.musclesCount} muscles)`
);
console.log(`Specific subparts: ${inventory.specificPartsCount}`);
console.log(
  `Active diagram views: ${inventory.activeDiagramViewsCount} | Total marker placements: ${inventory.totalMarkerPlacements}`
);
console.log(
  `Mapped unique structures: ${inventory.mappedUniqueStructures}/${inventory.totalUniqueStructures} (${inventory.mappedBonesCount}/${inventory.bonesCount} bones, ${inventory.mappedJointsCount}/${inventory.jointsCount} joints, ${inventory.mappedMusclesCount}/${inventory.musclesCount} muscles)`
);
console.log(`Unmapped structures (honestly kept unpinned): ${inventory.unmappedStructuresCount}`);
console.log(
  `Review status: ${inventory.reviewedCount} reviewed | ${inventory.draftPendingReviewCount} draft_pending_veterinary_review`
);
console.log(
  `Disputed-claim structures held back from quiz prompts: ${inventory.disputedClaimsCount} | Missing sources: ${inventory.missingSourcesCount}`
);
console.log(`Quiz-clean retouched plates: ${inventory.quizCleanPlatesCount}/${inventory.activeDiagramViewsCount}`);

console.log("\n=== STUDY PACKS ===");
for (const pack of packs) {
  console.log(
    ` - ${pack.packId}: ${pack.diagramIds.length} view(s), ${pack.structureCount} structures, ${pack.markerPlacementCount} pins, ${pack.eligiblePracticeCount} eligible practice targets, ${(pack.totalBytes / 1024 / 1024).toFixed(2)} MB (hash ${pack.contentHash})`
  );
}

console.log("\n=== PER-VIEW PRACTICE ELIGIBILITY ===");
for (const d of diagrams) {
  const pool = buildPracticePool(d, structureById);
  console.log(
    ` - ${d.diagramId}: ${pool.eligibleDraftCandidates.length}/${pool.totalMappedPins} eligible draft targets (${pool.excludedFromDraft.length} excluded for disputed claims)`
  );
}

console.log(
  `\nValidation: ${validation.passed ? "PASS" : "FAIL"} (${validation.errorCount} errors, ${validation.warningCount} warnings)`
);
if (validation.issues.length > 0) {
  for (const issue of validation.issues) {
    console.log(` [${issue.severity.toUpperCase()}] ${issue.code}: ${issue.message}`);
  }
}

if (!validation.passed) {
  process.exit(1);
}
