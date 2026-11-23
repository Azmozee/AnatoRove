import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildPracticePool, detectDisputedClaims } from "./practice";
import { classifyBodyRegion } from "./regions";
import { buildSpecimenArchiveForStructures } from "./specimenArt";
import type {
  AnatomyDiagram,
  AnatomyStructure,
  ArticulationRef,
  AtlasDataset,
  BodyRegionCategory,
  DiagramAttribution,
  DiagramLayer,
  DiagramMarker,
  InventorySummary,
  MillerPlateSummary,
  PdfAddedFact,
  SourceCitation,
  SourceDisagreement,
  SpecificPartRecord,
  StructureDiagramMarkerRef,
  StructureType,
  StudyPackAsset,
  StudyPackPayload,
  StudyPackSummary,
  ValidationIssue,
  WebSource,
} from "./types";

const NATURAL_TEXT_FREE_DIAGRAMS = new Set<string>([
  "canis.diagram.muscles.forelimb.medial.v1",
  "canis.diagram.muscles.forelimb.lateral-right.v1",
  "canis.diagram.muscles.forelimb.frontal-right.v1",
]);

const SHORT_TITLE_OVERRIDES: Record<string, string> = {
  "canis.diagram.skeleton.full.lateral-left.v1": "Full Skeleton (Left Lateral)",
  "canis.diagram.skeleton.lateral-left.v1": "Starter 5 Bones (Left Lateral)",
  "canis.diagram.skull.lateral-left.v1": "Skull & Mandible (Lateral)",
  "canis.diagram.skull.dorsal.v1": "Skull (Dorsal)",
  "canis.diagram.skull.ventral.v1": "Skull Base (Ventral)",
  "canis.diagram.forepaw.carpus.lateral.v1": "Carpus & Forepaw (Lateral)",
  "canis.diagram.hindpaw.tarsus.lateral.v1": "Tarsus & Hindpaw (Lateral)",
  "canis.diagram.joints.full.lateral-left.v1": "Major Joints (Left Lateral)",
  "canis.diagram.muscles.superficial.lateral-right.v1": "Superficial Muscles (Right Lateral)",
  "canis.diagram.muscles.head.lateral-left.v1": "Head Muscles (Left Lateral)",
  "canis.diagram.muscles.ventral.neck-thorax.v1": "Ventral Neck & Thorax Muscles",
  "canis.diagram.muscles.forelimb.medial.v1": "Forelimb Muscles (Medial)",
  "canis.diagram.muscles.forelimb.lateral-sisson.v1": "Forearm & Forepaw (Lateral · Sisson)",
  "canis.diagram.muscles.pelvic.medial.v1": "Pelvic Limb & Floor (Medial)",
  "canis.diagram.muscles.forelimb.lateral-right.v1": "Right Forelimb Muscles (Vector SVG)",
  "canis.diagram.muscles.forelimb.frontal-right.v1": "Right Forepaw Dorsal (Vector SVG)",
};

const DIAGRAM_DISPLAY_ORDER: string[] = [
  "canis.diagram.skeleton.full.lateral-left.v1",
  "canis.diagram.skeleton.lateral-left.v1",
  "canis.diagram.skull.lateral-left.v1",
  "canis.diagram.skull.dorsal.v1",
  "canis.diagram.skull.ventral.v1",
  "canis.diagram.forepaw.carpus.lateral.v1",
  "canis.diagram.hindpaw.tarsus.lateral.v1",
  "canis.diagram.joints.full.lateral-left.v1",
  "canis.diagram.muscles.superficial.lateral-right.v1",
  "canis.diagram.muscles.head.lateral-left.v1",
  "canis.diagram.muscles.ventral.neck-thorax.v1",
  "canis.diagram.muscles.forelimb.medial.v1",
  "canis.diagram.muscles.forelimb.lateral-sisson.v1",
  "canis.diagram.muscles.pelvic.medial.v1",
  "canis.diagram.muscles.forelimb.lateral-right.v1",
  "canis.diagram.muscles.forelimb.frontal-right.v1",
];

function inferStructureType(id: string): StructureType | null {
  if (id.includes(".bone.")) return "bone";
  if (id.includes(".joint.")) return "joint";
  if (id.includes(".muscle.")) return "muscle";
  return null;
}

function toAssetApiUrl(localPath: string | null | undefined): string | null {
  if (!localPath) return null;
  const normalized = localPath.replace(/\\/g, "/");
  const filename = path.posix.basename(normalized);
  return `/api/assets/diagrams/${encodeURIComponent(filename)}`;
}

function safeFileSize(rootDir: string, relativePath: string | null | undefined): number {
  if (!relativePath) return 0;
  const abs = path.join(rootDir, relativePath);
  try {
    return fs.statSync(abs).size;
  } catch {
    return 0;
  }
}

function normalizeLayer(rawLayer: unknown): DiagramLayer {
  if (rawLayer === "joints" || rawLayer === "muscles" || rawLayer === "skeleton") {
    return rawLayer;
  }
  return "skeleton";
}

function buildShortTitle(diagramId: string, fullTitle: string): string {
  if (SHORT_TITLE_OVERRIDES[diagramId]) {
    return SHORT_TITLE_OVERRIDES[diagramId];
  }
  return fullTitle
    .replace(/^Canine\s+/i, "")
    .replace(/\s*\(Historical Engraving\)$/i, "")
    .replace(/\s*\(Vector SVG\)$/i, "")
    .trim();
}

function normalizeAttribution(raw: Record<string, unknown> | undefined): DiagramAttribution {
  const reuse = (raw?.reuseTerms as Record<string, unknown> | undefined) ?? {};
  const links = (raw?.sourceLinks as Record<string, unknown> | undefined) ?? {};
  const status = String(reuse.status ?? "Rights unspecified");
  const creditText = String(
    reuse.requiredCreditText ??
      reuse.recommendedCredit ??
      raw?.originalWork ??
      "Source credit pending"
  );

  return {
    status,
    licenseUrl: typeof reuse.licenseUrl === "string" ? reuse.licenseUrl : null,
    attributionLegallyRequired: Boolean(reuse.attributionLegallyRequired),
    creditText,
    originalWork: typeof raw?.originalWork === "string" ? raw.originalWork : null,
    sourceUrl:
      (typeof links.canonicalWikimediaUrl === "string" && links.canonicalWikimediaUrl) ||
      (typeof links.planReferenceUrl === "string" && links.planReferenceUrl) ||
      (typeof links.bhlPageUrl === "string" && links.bhlPageUrl) ||
      null,
    doi: typeof links.doi === "string" ? links.doi : null,
  };
}

function normalizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

function normalizeStructure(
  raw: Record<string, unknown>,
  sourceFile: string,
  speciesFallback: string
): AnatomyStructure | null {
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const type = inferStructureType(id);
  if (!id || !type) return null;

  const reviewFlags = normalizeStringArray(raw.reviewFlags);
  const sourceDisagreements: SourceDisagreement[] = Array.isArray(raw.sourceDisagreements)
    ? raw.sourceDisagreements
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === "object"))
        .map((d) => ({
          topic: String(d.topic ?? "Source discrepancy"),
          details: String(d.details ?? ""),
        }))
    : [];

  const sources: WebSource[] = Array.isArray(raw.sources)
    ? raw.sources
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s) => ({
          sourceName: typeof s.sourceName === "string" ? s.sourceName : undefined,
          title: typeof s.title === "string" ? s.title : undefined,
          url: typeof s.url === "string" ? s.url : undefined,
          type: typeof s.type === "string" ? s.type : undefined,
          notes: typeof s.notes === "string" ? s.notes : undefined,
        }))
    : [];

  const sourceCitations: SourceCitation[] = Array.isArray(raw.sourceCitations)
    ? raw.sourceCitations
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
        .map((c) => ({
          pdfFilename: typeof c.pdfFilename === "string" ? c.pdfFilename : undefined,
          deckTitle: typeof c.deckTitle === "string" ? c.deckTitle : undefined,
          pdfPages: Array.isArray(c.pdfPages)
            ? c.pdfPages.filter((n): n is number => typeof n === "number")
            : undefined,
          title: typeof c.title === "string" ? c.title : undefined,
          url: typeof c.url === "string" ? c.url : undefined,
          author: typeof c.author === "string" ? c.author : undefined,
          notes: typeof c.notes === "string" ? c.notes : undefined,
        }))
    : [];

  const pdfAddedFacts: PdfAddedFact[] = Array.isArray(raw.pdfAddedFacts)
    ? raw.pdfAddedFacts
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .map((f) => ({
          fact: String(f.fact ?? ""),
          pdfFilename: typeof f.pdfFilename === "string" ? f.pdfFilename : undefined,
          deckTitle: typeof f.deckTitle === "string" ? f.deckTitle : undefined,
          pdfPage: typeof f.pdfPage === "number" ? f.pdfPage : undefined,
          pdfPages: Array.isArray(f.pdfPages)
            ? f.pdfPages.filter((n): n is number => typeof n === "number")
            : undefined,
        }))
        .filter((f) => f.fact.length > 0)
    : [];

  const articulations: ArticulationRef[] = Array.isArray(raw.articulations)
    ? raw.articulations
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
        .map((a) => ({
          structureId: typeof a.structureId === "string" ? a.structureId : null,
          label: typeof a.label === "string" ? a.label : undefined,
          jointName: typeof a.jointName === "string" ? a.jointName : undefined,
          notes: typeof a.notes === "string" ? a.notes : undefined,
        }))
    : [];

  const specificParts: SpecificPartRecord[] = Array.isArray(raw.specificParts)
    ? raw.specificParts
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p, idx) => ({
          partId: String(p.partId ?? ""),
          parentId: String(p.parentId ?? id),
          index: typeof p.index === "number" ? p.index : idx + 1,
          name: String(p.name ?? ""),
          latinName: typeof p.latinName === "string" ? p.latinName : null,
          category: typeof p.category === "string" ? p.category : null,
          description: typeof p.description === "string" ? p.description : null,
          attachmentsOrContents:
            typeof p.attachmentsOrContents === "string" ? p.attachmentsOrContents : null,
          partType: typeof p.partType === "string" ? p.partType : null,
          plateId: typeof p.plateId === "string" ? p.plateId : null,
          x: typeof p.x === "number" ? p.x : null,
          y: typeof p.y === "number" ? p.y : null,
          viewBox: typeof p.viewBox === "string" ? p.viewBox : null,
        }))
        .filter((p) => p.partId.length > 0 && p.name.length > 0)
    : [];

  const diagramMarkers: StructureDiagramMarkerRef[] = Array.isArray(raw.diagramMarkers)
    ? raw.diagramMarkers
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
        .map((m) => ({
          diagramId: String(m.diagramId ?? ""),
          diagramFile: typeof m.diagramFile === "string" ? m.diagramFile : undefined,
          viewingAngle: typeof m.viewingAngle === "string" ? m.viewingAngle : undefined,
          side: typeof m.side === "string" ? m.side : null,
          x: Number(m.x),
          y: Number(m.y),
          historicalPlateRef:
            typeof m.historicalPlateRef === "string" ? m.historicalPlateRef : null,
          markerReviewStatus:
            typeof m.markerReviewStatus === "string" ? m.markerReviewStatus : undefined,
        }))
    : [];

  const name = String(raw.name ?? id);
  const bodyRegion = String(raw.bodyRegion ?? "Canine anatomy");
  const group = typeof raw.group === "string" ? raw.group : null;
  const shortDefinition = String(
    raw.shortDefinition ?? raw.shortDescription ?? ""
  ).trim();
  const reviewStatus = String(raw.reviewStatus ?? "draft_pending_veterinary_review");
  const { hasDisputedClaims, reasons: disputedClaimReasons } = detectDisputedClaims(
    reviewFlags,
    sourceDisagreements
  );

  const hasTraceableSource = sources.length > 0 || sourceCitations.length > 0;
  const isVeterinaryReviewed = reviewStatus === "reviewed";

  return {
    id,
    speciesId: speciesFallback,
    type,
    name,
    latinName: typeof raw.latinName === "string" ? raw.latinName : null,
    commonName: typeof raw.commonName === "string" ? raw.commonName : null,
    group,
    skeletonDivision:
      typeof raw.skeletonDivision === "string" ? raw.skeletonDivision : null,
    classification:
      typeof raw.classification === "string"
        ? raw.classification
        : typeof raw.jointClass === "string"
          ? raw.jointClass
          : null,
    bodyRegion,
    regionCategory: classifyBodyRegion(bodyRegion, group, name),
    paired: typeof raw.paired === "boolean" ? raw.paired : null,
    laterality: typeof raw.laterality === "string" ? raw.laterality : null,
    shortDefinition,
    functionText: typeof raw.function === "string" ? raw.function : null,
    keyLandmarks: normalizeStringArray(raw.keyLandmarks),
    articulations,
    jointClass: typeof raw.jointClass === "string" ? raw.jointClass : null,
    articulatingBones: normalizeStringArray(raw.articulatingBones),
    keyLigamentsAndFeatures: normalizeStringArray(raw.keyLigamentsAndFeatures),
    clinicalSignificance:
      typeof raw.clinicalSignificance === "string" ? raw.clinicalSignificance : null,
    subparts: normalizeStringArray(raw.subparts),
    origin: typeof raw.origin === "string" ? raw.origin : null,
    insertion: typeof raw.insertion === "string" ? raw.insertion : null,
    action: typeof raw.action === "string" ? raw.action : null,
    innervation: typeof raw.innervation === "string" ? raw.innervation : null,
    relatedBoneIds: normalizeStringArray(raw.relatedBoneIds),
    primaryPlateId:
      typeof raw.primaryPlateId === "string" ? raw.primaryPlateId : null,
    millerViewBox: null,
    specificParts,
    reviewStatus,
    reviewFlags,
    sourceDisagreements,
    sources,
    sourceCitations,
    pdfAddedFacts,
    gapsPendingReview: normalizeStringArray(raw.gapsPendingReview),
    diagramMarkers,
    markerStatus: String(
      raw.markerStatus ??
        (diagramMarkers.length > 0
          ? "mapped_draft_pending_veterinary_review"
          : "unmapped_not_visible_in_current_2d_views")
    ),
    sourceFile,
    hasDisputedClaims,
    disputedClaimReasons,
    isVeterinaryReviewed,
    hasTraceableSource,
  };
}

function buildPacks(
  structures: AnatomyStructure[],
  diagrams: AnatomyDiagram[],
  millerPlates: MillerPlateSummary[],
  rootDir: string
): StudyPackSummary[] {
  const structureById = new Map(structures.map((s) => [s.id, s]));
  const diagramById = new Map(diagrams.map((d) => [d.diagramId, d]));

  const definitions: Array<{
    packId: string;
    title: string;
    subtitle: string;
    description: string;
    badge: string;
    layer: DiagramLayer | "starter";
    selectDiagrams: () => AnatomyDiagram[];
    selectStructures: (packDiagrams: AnatomyDiagram[]) => AnatomyStructure[];
  }> = [
    {
      packId: "canine-starter-5-bones",
      title: "Starter 5-Bone Canine Pack",
      subtitle: "Milestone 1 · Core forelimb & hindlimb bones",
      description:
        "Scapula, humerus, ulna, femur, and tibia on the left-lateral skeleton engraving with quiz-clean plate and practice prompts.",
      badge: "STARTER · 1 PLATE",
      layer: "starter",
      selectDiagrams: () => {
        const starter = diagramById.get("canis.diagram.skeleton.lateral-left.v1");
        return starter ? [starter] : [];
      },
      selectStructures: (packDiagrams) => {
        const ids = new Set(packDiagrams.flatMap((d) => d.markers.map((m) => m.structureId)));
        return structures.filter((s) => ids.has(s.id));
      },
    },
    {
      packId: "canine-osteology-skull",
      title: "Canine Osteology & Skull Pack",
      subtitle: "Full axial & appendicular skeleton + skull, carpus & tarsus",
      description:
        "All skeletal plates (lateral full skeleton, lateral/dorsal/ventral skull, carpus, tarsus, starter view) and every canine bone record.",
      badge: "OSTEOLOGY",
      layer: "skeleton",
      selectDiagrams: () => diagrams.filter((d) => d.layer === "skeleton"),
      selectStructures: () => structures.filter((s) => s.type === "bone"),
    },
    {
      packId: "canine-arthrology-joints",
      title: "Canine Joints & Ligaments Pack",
      subtitle: "Axial & limb articulations + arthrology records",
      description:
        "Left-lateral major canine joints overlay with quiz-clean plate plus all joint classifications, ligaments, and clinical notes.",
      badge: "ARTHROLOGY",
      layer: "joints",
      selectDiagrams: () => diagrams.filter((d) => d.layer === "joints"),
      selectStructures: () => structures.filter((s) => s.type === "joint"),
    },
    {
      packId: "canine-myology-muscles",
      title: "Canine Myology & Muscles Pack",
      subtitle: "Superficial, head, ventral, medial & lateral muscle views",
      description:
        "All canine muscle plates (historical engravings and DBCLS CC BY 4.0 vector SVGs) plus every muscle record with origins, insertions, and actions.",
      badge: "MYOLOGY",
      layer: "muscles",
      selectDiagrams: () => diagrams.filter((d) => d.layer === "muscles"),
      selectStructures: () => structures.filter((s) => s.type === "muscle"),
    },
  ];

  return definitions
    .map((def) => {
      const packDiagrams = def.selectDiagrams();
      const packStructures = def.selectStructures(packDiagrams);
      if (packDiagrams.length === 0 && packStructures.length === 0) {
        return null;
      }

      // Deduplicate required asset URLs inside this pack
      const assetMap = new Map<string, StudyPackAsset>();
      for (const d of packDiagrams) {
        if (!assetMap.has(d.imageUrl)) {
          assetMap.set(d.imageUrl, {
            url: d.imageUrl,
            kind: "diagram",
            diagramId: d.diagramId,
            sizeBytes: d.fileSizeBytes,
            mimeType: d.mimeType,
          });
        }
        if (d.quizCleanImageUrl && !assetMap.has(d.quizCleanImageUrl)) {
          assetMap.set(d.quizCleanImageUrl, {
            url: d.quizCleanImageUrl,
            kind: "quiz_clean",
            diagramId: d.diagramId,
            sizeBytes: d.quizCleanFileSizeBytes,
            mimeType: d.mimeType,
          });
        }
      }

      const requiredAssets = Array.from(assetMap.values());
      const assetsBytes = requiredAssets.reduce((sum, a) => sum + a.sizeBytes, 0);
      const specimenArchive = buildSpecimenArchiveForStructures(
        packStructures,
        millerPlates,
        rootDir
      );
      const serializedData = JSON.stringify({
        diagrams: packDiagrams,
        structures: packStructures,
        specimenArchive,
      });
      const estimatedDataBytes = Buffer.byteLength(serializedData, "utf8");
      const contentHash = crypto
        .createHash("sha256")
        .update(serializedData)
        .update(JSON.stringify(requiredAssets))
        .digest("hex")
        .slice(0, 16);

      const mappedIds = new Set(
        packDiagrams.flatMap((d) => d.markers.map((m) => m.structureId))
      );
      const markerPlacementCount = packDiagrams.reduce(
        (sum, d) => sum + d.markers.length,
        0
      );
      const eligibleIds = new Set<string>();
      for (const d of packDiagrams) {
        const pool = buildPracticePool(d, structureById);
        for (const c of pool.eligibleDraftCandidates) {
          eligibleIds.add(c.structure.id);
        }
      }

      return {
        packId: def.packId,
        title: def.title,
        subtitle: def.subtitle,
        description: def.description,
        badge:
          def.layer === "starter"
            ? def.badge
            : `${def.badge} · ${packDiagrams.length} ${packDiagrams.length === 1 ? "VIEW" : "VIEWS"}`,
        layer: def.layer,
        version: `1.0-${contentHash.slice(0, 8)}`,
        contentHash,
        diagramIds: packDiagrams.map((d) => d.diagramId),
        structureCount: packStructures.length,
        mappedStructureCount: mappedIds.size,
        markerPlacementCount,
        eligiblePracticeCount: eligibleIds.size,
        estimatedDataBytes,
        assetsBytes,
        totalBytes: assetsBytes + estimatedDataBytes,
        requiredAssets,
      } satisfies StudyPackSummary;
    })
    .filter((p): p is StudyPackSummary => p !== null);
}

let cachedDefaultDataset: AtlasDataset | null = null;
let cachedDefaultMtimeSignature = "";

function computeContentSignature(rootDir: string): string {
  const dirs = [
    path.join(rootDir, "content", "structures"),
    path.join(rootDir, "content", "diagrams"),
  ];
  const parts: string[] = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.endsWith(".json")) continue;
      try {
        const stat = fs.statSync(path.join(dir, file));
        parts.push(`${file}:${stat.size}:${stat.mtimeMs}`);
      } catch {
        parts.push(`${file}:missing`);
      }
    }
  }
  return parts.join("|");
}

export function loadAtlasDataset(rootDir: string = process.cwd()): AtlasDataset {
  const isDefaultRoot = path.resolve(rootDir) === path.resolve(process.cwd());
  if (isDefaultRoot) {
    const signature = computeContentSignature(rootDir);
    if (cachedDefaultDataset && signature === cachedDefaultMtimeSignature) {
      return cachedDefaultDataset;
    }
  }

  const structuresDir = path.join(rootDir, "content", "structures");
  const diagramsDir = path.join(rootDir, "content", "diagrams");
  const issues: ValidationIssue[] = [];

  // 1. Dynamically load all structure JSON files
  const structureMap = new Map<string, AnatomyStructure>();
  const structureFiles = fs.existsSync(structuresDir)
    ? fs.readdirSync(structuresDir).filter((f) => f.endsWith(".json")).sort()
    : [];

  for (const file of structureFiles) {
    const fullPath = path.join(structuresDir, file);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, "utf8")) as Record<string, unknown>;
    } catch (err) {
      issues.push({
        severity: "error",
        code: "JSON_PARSE_ERROR",
        file: `content/structures/${file}`,
        message: `Failed to parse structure JSON: ${err instanceof Error ? err.message : String(err)}`,
      });
      continue;
    }

    const rawSpecies = parsed.species as Record<string, unknown> | undefined;
    const speciesId =
      (typeof rawSpecies?.scientificName === "string" &&
      rawSpecies.scientificName.toLowerCase().includes("canis")
        ? "canis_lupus_familiaris"
        : typeof rawSpecies?.id === "string"
          ? rawSpecies.id
          : "canis_lupus_familiaris");

    const rawStructures = Array.isArray(parsed.structures) ? parsed.structures : [];
    for (const entry of rawStructures) {
      if (!entry || typeof entry !== "object") continue;
      const normalized = normalizeStructure(
        entry as Record<string, unknown>,
        `content/structures/${file}`,
        speciesId
      );
      if (!normalized) {
        issues.push({
          severity: "error",
          code: "UNKNOWN_STRUCTURE_REF",
          file: `content/structures/${file}`,
          message: `Skipped malformed structure record missing valid ID or type in ${file}.`,
        });
        continue;
      }

      if (structureMap.has(normalized.id)) {
        issues.push({
          severity: "error",
          code: "DUPLICATE_STRUCTURE_ID",
          file: `content/structures/${file}`,
          structureId: normalized.id,
          message: `Duplicate structure ID '${normalized.id}' found in ${file} (already loaded from ${structureMap.get(normalized.id)?.sourceFile}).`,
        });
        continue;
      }

      if (!normalized.hasTraceableSource) {
        issues.push({
          severity: "warning",
          code: "MISSING_SOURCE",
          file: `content/structures/${file}`,
          structureId: normalized.id,
          message: `Structure '${normalized.id}' has no linked source URL or PDF citation.`,
        });
      }

      structureMap.set(normalized.id, normalized);
    }
  }

  // 2. Dynamically load all diagram manifests & validate assets/coordinates/references
  const diagramMap = new Map<string, AnatomyDiagram>();
  const markersByStructureId = new Map<string, DiagramMarker[]>();
  const diagramFiles = fs.existsSync(diagramsDir)
    ? fs.readdirSync(diagramsDir).filter((f) => f.endsWith(".json")).sort()
    : [];

  for (const file of diagramFiles) {
    const fullPath = path.join(diagramsDir, file);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, "utf8")) as Record<string, unknown>;
    } catch (err) {
      issues.push({
        severity: "error",
        code: "JSON_PARSE_ERROR",
        file: `content/diagrams/${file}`,
        message: `Failed to parse diagram JSON: ${err instanceof Error ? err.message : String(err)}`,
      });
      continue;
    }

    const diagramId = typeof parsed.diagramId === "string" ? parsed.diagramId.trim() : "";
    if (!diagramId) {
      issues.push({
        severity: "error",
        code: "JSON_PARSE_ERROR",
        file: `content/diagrams/${file}`,
        message: `Diagram file ${file} is missing a valid diagramId.`,
      });
      continue;
    }

    if (diagramMap.has(diagramId)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_DIAGRAM_ID",
        file: `content/diagrams/${file}`,
        diagramId,
        message: `Duplicate diagramId '${diagramId}' found in ${file}.`,
      });
      continue;
    }

    const asset = (parsed.asset as Record<string, unknown> | undefined) ?? {};
    const localPath = typeof asset.localPath === "string" ? asset.localPath : "";
    const quizCleanPath =
      typeof asset.quizCleanPath === "string" ? asset.quizCleanPath : null;
    const markerPreviewPath =
      typeof asset.markerPreviewPath === "string" ? asset.markerPreviewPath : null;

    const localAbs = localPath ? path.join(rootDir, localPath) : "";
    if (!localPath || !fs.existsSync(localAbs)) {
      issues.push({
        severity: "error",
        code: "MISSING_ASSET",
        file: `content/diagrams/${file}`,
        diagramId,
        message: `Missing primary diagram asset '${localPath || "(empty)"}' referenced by ${diagramId}.`,
      });
    }

    if (quizCleanPath && !fs.existsSync(path.join(rootDir, quizCleanPath))) {
      issues.push({
        severity: "error",
        code: "MISSING_ASSET",
        file: `content/diagrams/${file}`,
        diagramId,
        message: `Missing quiz-clean diagram asset '${quizCleanPath}' referenced by ${diagramId}.`,
      });
    }

    if (markerPreviewPath && !fs.existsSync(path.join(rootDir, markerPreviewPath))) {
      issues.push({
        severity: "warning",
        code: "MISSING_ASSET",
        file: `content/diagrams/${file}`,
        diagramId,
        message: `Missing marker preview asset '${markerPreviewPath}' referenced by ${diagramId}.`,
      });
    }

    const rawMarkers = Array.isArray(parsed.markers) ? parsed.markers : [];
    const validMarkers: DiagramMarker[] = [];
    const regionSet = new Set<Exclude<BodyRegionCategory, "all">>();

    rawMarkers.forEach((rawM, idx) => {
      if (!rawM || typeof rawM !== "object") return;
      const m = rawM as Record<string, unknown>;
      const structureId = typeof m.structureId === "string" ? m.structureId.trim() : "";
      const x = Number(m.x);
      const y = Number(m.y);

      const coordValid =
        Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1;

      if (!coordValid) {
        issues.push({
          severity: "error",
          code: "INVALID_COORDINATE",
          file: `content/diagrams/${file}`,
          diagramId,
          structureId,
          message: `Invalid normalized coordinate (${String(m.x)}, ${String(m.y)}) for '${structureId}' in ${file}.`,
        });
        return;
      }

      const linkedStructure = structureMap.get(structureId);
      if (!linkedStructure) {
        issues.push({
          severity: "error",
          code: "UNKNOWN_STRUCTURE_REF",
          file: `content/diagrams/${file}`,
          diagramId,
          structureId,
          message: `Marker in ${file} references unknown structureId '${structureId}'.`,
        });
        return;
      }

      regionSet.add(linkedStructure.regionCategory);

      const marker: DiagramMarker = {
        markerKey: `${diagramId}::${structureId}::${idx}`,
        diagramId,
        structureId,
        label: typeof m.label === "string" && m.label.trim() ? m.label.trim() : linkedStructure.name,
        side: typeof m.side === "string" ? m.side : null,
        x,
        y,
        pixelX: typeof m.pixelX === "number" ? m.pixelX : null,
        pixelY: typeof m.pixelY === "number" ? m.pixelY : null,
        historicalPlateRef:
          typeof m.historicalPlateRef === "string" ? m.historicalPlateRef : null,
        markerReviewStatus: String(
          m.markerReviewStatus ?? parsed.reviewStatus ?? "draft_pending_veterinary_review"
        ),
        placementNotes: typeof m.placementNotes === "string" ? m.placementNotes : null,
      };

      validMarkers.push(marker);
      const existing = markersByStructureId.get(structureId) ?? [];
      existing.push(marker);
      markersByStructureId.set(structureId, existing);
    });

    const viewingAngleObj =
      (parsed.viewingAngle as Record<string, unknown> | undefined) ?? {};
    const title = String(parsed.title ?? diagramId);

    const diagram: AnatomyDiagram = {
      diagramId,
      title,
      shortTitle: buildShortTitle(diagramId, title),
      speciesId: "canis_lupus_familiaris",
      layer: normalizeLayer(parsed.layer),
      isStarterView: diagramId === "canis.diagram.skeleton.lateral-left.v1",
      reviewStatus: String(parsed.reviewStatus ?? "draft_pending_veterinary_review"),
      viewingAngle: String(viewingAngleObj.primary ?? "Anatomical view"),
      orientationNote: String(viewingAngleObj.orientation ?? ""),
      limbArrangementNote:
        typeof viewingAngleObj.limbArrangementNote === "string"
          ? viewingAngleObj.limbArrangementNote
          : null,
      imageUrl: toAssetApiUrl(localPath) ?? "",
      quizCleanImageUrl: toAssetApiUrl(quizCleanPath),
      markerPreviewUrl: toAssetApiUrl(markerPreviewPath),
      localPath,
      quizCleanPath,
      markerPreviewPath,
      mimeType: String(asset.mimeType ?? "image/jpeg"),
      widthPx: Number(asset.widthPx ?? 1000),
      heightPx: Number(asset.heightPx ?? 1000),
      fileSizeBytes: safeFileSize(rootDir, localPath) || Number(asset.fileSizeBytes ?? 0),
      quizCleanFileSizeBytes: safeFileSize(rootDir, quizCleanPath),
      naturallyTextFree: NATURAL_TEXT_FREE_DIAGRAMS.has(diagramId),
      attribution: normalizeAttribution(
        parsed.attributionAndRights as Record<string, unknown> | undefined
      ),
      knownVisualGaps: normalizeStringArray(
        (parsed.attributionAndRights as Record<string, unknown> | undefined)
          ?.knownVisualGapsForApp
      ),
      markers: validMarkers,
      sourceFile: `content/diagrams/${file}`,
      regionCategories: Array.from(regionSet),
    };

    diagramMap.set(diagramId, diagram);
  }

  // 3. Reconcile backlinks & foreign keys on structures (without mutating files)
  for (const structure of structureMap.values()) {
    const actualDiagramMarkers = markersByStructureId.get(structure.id) ?? [];
    if (actualDiagramMarkers.length !== structure.diagramMarkers.length) {
      issues.push({
        severity: "warning",
        code: "BACKLINK_MISMATCH",
        file: structure.sourceFile,
        structureId: structure.id,
        message: `Structure '${structure.id}' lists ${structure.diagramMarkers.length} diagramMarkers, while active diagrams place ${actualDiagramMarkers.length} markers for it.`,
      });
    }

    // Bind diagramMarkers from the live diagrams so future diagram additions appear automatically
    structure.diagramMarkers = actualDiagramMarkers.map((m) => ({
      diagramId: m.diagramId,
      viewingAngle: diagramMap.get(m.diagramId)?.viewingAngle,
      side: m.side,
      x: m.x,
      y: m.y,
      historicalPlateRef: m.historicalPlateRef,
      markerReviewStatus: m.markerReviewStatus,
    }));

    // Validate articulation & relatedBone references
    for (const art of structure.articulations) {
      if (art.structureId && !structureMap.has(art.structureId)) {
        issues.push({
          severity: "error",
          code: "UNKNOWN_STRUCTURE_REF",
          file: structure.sourceFile,
          structureId: structure.id,
          message: `Articulation on '${structure.id}' references unknown structureId '${art.structureId}'.`,
        });
      }
    }
    for (const boneId of structure.relatedBoneIds) {
      if (!structureMap.has(boneId)) {
        issues.push({
          severity: "error",
          code: "UNKNOWN_STRUCTURE_REF",
          file: structure.sourceFile,
          structureId: structure.id,
          message: `relatedBoneIds on '${structure.id}' references unknown structureId '${boneId}'.`,
        });
      }
    }
  }

  // Sort diagrams deterministically (known curated order first, then alphabetical for future drops)
  const diagrams = Array.from(diagramMap.values()).sort((a, b) => {
    const idxA = DIAGRAM_DISPLAY_ORDER.indexOf(a.diagramId);
    const idxB = DIAGRAM_DISPLAY_ORDER.indexOf(b.diagramId);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.title.localeCompare(b.title);
  });

  // Sort structures deterministically (mapped first optional in UI, alphabetical by name here)
  const structures = Array.from(structureMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  // 3b. Load Miller 2D vector plate summaries & per-structure viewBoxes if present
  const millerPlates: MillerPlateSummary[] = [];
  const millerJsonPath = path.join(rootDir, "content", "miller-2d-complete-atlas.json");
  if (fs.existsSync(millerJsonPath)) {
    try {
      const millerRaw = JSON.parse(fs.readFileSync(millerJsonPath, "utf8")) as {
        plates?: Array<Record<string, unknown>>;
      };
      const viewBoxByPlateAndId = new Map<string, string>();
      const fallbackViewBoxById = new Map<string, string>();
      for (const p of millerRaw.plates ?? []) {
        const plateId = String(p.plateId ?? "");
        const fileName = String(p.fileName ?? "");
        if (!plateId || !fileName) continue;
        const svgPath = path.join(rootDir, "assets", "diagrams", "miller-2d", fileName);
        if (fs.existsSync(svgPath)) {
          const svgTxt = fs.readFileSync(svgPath, "utf8");
          for (const m of svgTxt.matchAll(
            /<g id="([^"]+)" class="anatomy-structure-node"[^>]*data-viewbox="([^"]+)"/g
          )) {
            viewBoxByPlateAndId.set(`${plateId}::${m[1]}`, m[2]);
            if (!fallbackViewBoxById.has(m[1])) {
              fallbackViewBoxById.set(m[1], m[2]);
            }
          }
        }
        millerPlates.push({
          plateId,
          code: String(p.code ?? ""),
          category: String(p.category ?? "osteology"),
          title: String(p.title ?? plateId),
          subtitle: String(p.subtitle ?? ""),
          viewAngle: String(p.viewAngle ?? ""),
          width: Number(p.width ?? 1600),
          height: Number(p.height ?? 1100),
          fileName,
          svgUrl: `/api/assets/miller/${encodeURIComponent(fileName)}`,
          structureCount: Number(p.structureCount ?? 0),
          specificPartCount: Number(p.specificPartCount ?? 0),
        });
      }
      for (const s of structures) {
        const vb =
          (s.primaryPlateId
            ? viewBoxByPlateAndId.get(`${s.primaryPlateId}::${s.id}`)
            : undefined) ?? fallbackViewBoxById.get(s.id);
        if (vb) s.millerViewBox = vb;
      }
    } catch {
      // Optional enrichment — never fail core loader if Miller JSON is absent in synthetic test roots
    }
  }

  // 4. Compute exact inventory counts from unique structure IDs and separate marker placements
  const bones = structures.filter((s) => s.type === "bone");
  const joints = structures.filter((s) => s.type === "joint");
  const muscles = structures.filter((s) => s.type === "muscle");
  const mappedBones = bones.filter((s) => s.diagramMarkers.length > 0);
  const mappedJoints = joints.filter((s) => s.diagramMarkers.length > 0);
  const mappedMuscles = muscles.filter((s) => s.diagramMarkers.length > 0);
  const totalMarkerPlacements = diagrams.reduce((sum, d) => sum + d.markers.length, 0);
  const mappedUniqueStructures =
    mappedBones.length + mappedJoints.length + mappedMuscles.length;

  const inventory: InventorySummary = {
    totalUniqueStructures: structures.length,
    bonesCount: bones.length,
    jointsCount: joints.length,
    musclesCount: muscles.length,
    specificPartsCount: structures.reduce((sum, s) => sum + s.specificParts.length, 0),
    activeDiagramViewsCount: diagrams.length,
    totalMarkerPlacements,
    mappedUniqueStructures,
    mappedBonesCount: mappedBones.length,
    mappedJointsCount: mappedJoints.length,
    mappedMusclesCount: mappedMuscles.length,
    unmappedStructuresCount: structures.length - mappedUniqueStructures,
    reviewedCount: structures.filter((s) => s.isVeterinaryReviewed).length,
    draftPendingReviewCount: structures.filter((s) => !s.isVeterinaryReviewed).length,
    disputedClaimsCount: structures.filter((s) => s.hasDisputedClaims).length,
    missingSourcesCount: structures.filter((s) => !s.hasTraceableSource).length,
    quizCleanPlatesCount: diagrams.filter((d) => Boolean(d.quizCleanImageUrl)).length,
  };

  const packs = buildPacks(structures, diagrams, millerPlates, rootDir);
  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;
  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(packs.map((p) => `${p.packId}:${p.contentHash}`)))
    .digest("hex")
    .slice(0, 16);

  const dataset: AtlasDataset = {
    generatedAt: new Date().toISOString(),
    datasetVersion: `1.1-${contentHash.slice(0, 8)}`,
    contentHash,
    species: {
      id: "canis_lupus_familiaris",
      scientificName: "Canis lupus familiaris",
      commonName: "Domestic dog",
    },
    structures,
    diagrams,
    millerPlates,
    packs,
    inventory,
    validation: {
      passed: errorCount === 0,
      errorCount,
      warningCount,
      issues,
    },
  };

  if (isDefaultRoot) {
    cachedDefaultDataset = dataset;
    cachedDefaultMtimeSignature = computeContentSignature(rootDir);
  }

  return dataset;
}

export function loadStudyPackPayload(
  packId: string,
  rootDir: string = process.cwd()
): StudyPackPayload | null {
  const dataset = loadAtlasDataset(rootDir);
  const summary = dataset.packs.find((p) => p.packId === packId);
  if (!summary) return null;

  const diagramIdSet = new Set(summary.diagramIds);
  const packDiagrams = dataset.diagrams.filter((d) => diagramIdSet.has(d.diagramId));

  let packStructures: AnatomyStructure[];
  if (summary.layer === "starter") {
    const markerStructIds = new Set(
      packDiagrams.flatMap((d) => d.markers.map((m) => m.structureId))
    );
    packStructures = dataset.structures.filter((s) => markerStructIds.has(s.id));
  } else if (summary.layer === "skeleton") {
    packStructures = dataset.structures.filter((s) => s.type === "bone");
  } else if (summary.layer === "joints") {
    packStructures = dataset.structures.filter((s) => s.type === "joint");
  } else {
    packStructures = dataset.structures.filter((s) => s.type === "muscle");
  }

  const specimenArchive = buildSpecimenArchiveForStructures(
    packStructures,
    dataset.millerPlates,
    rootDir
  );

  return {
    ...summary,
    generatedAt: dataset.generatedAt,
    diagrams: packDiagrams,
    structures: packStructures,
    specimenArchive,
  };
}
