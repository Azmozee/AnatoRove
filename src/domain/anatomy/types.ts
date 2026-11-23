import type { PackSpecimenArchive } from "./specimenTypes";

export type SpeciesId = "canis_lupus_familiaris" | (string & {});

export type StructureType = "bone" | "joint" | "muscle";

export type DiagramLayer = "skeleton" | "joints" | "muscles";

export type BodyRegionCategory =
  | "all"
  | "head"
  | "neck_back"
  | "thorax_abdomen"
  | "forelimb"
  | "hindlimb"
  | "pelvis_tail";

export interface SourceCitation {
  pdfFilename?: string;
  deckTitle?: string;
  pdfPages?: number[];
  title?: string;
  url?: string;
  author?: string;
  notes?: string;
}

export interface WebSource {
  sourceName?: string;
  title?: string;
  url?: string;
  type?: string;
  notes?: string;
}

export interface PdfAddedFact {
  fact: string;
  pdfFilename?: string;
  deckTitle?: string;
  pdfPage?: number;
  pdfPages?: number[];
}

export interface SourceDisagreement {
  topic: string;
  details: string;
}

export interface ArticulationRef {
  structureId: string | null;
  label?: string;
  jointName?: string;
  notes?: string;
}

export interface SpecificPartRecord {
  partId: string;
  parentId: string;
  index: number | null;
  name: string;
  latinName?: string | null;
  category?: string | null;
  description?: string | null;
  attachmentsOrContents?: string | null;
  partType?: string | null;
  plateId?: string | null;
  x?: number | null;
  y?: number | null;
  viewBox?: string | null;
}

export interface MillerPlateSummary {
  plateId: string;
  code: string;
  category: "osteology" | "myology" | string;
  title: string;
  subtitle: string;
  viewAngle: string;
  width: number;
  height: number;
  fileName: string;
  svgUrl: string;
  structureCount: number;
  specificPartCount: number;
}

export interface StructureDiagramMarkerRef {
  diagramId: string;
  diagramFile?: string;
  viewingAngle?: string;
  side?: string | null;
  x: number;
  y: number;
  historicalPlateRef?: string | null;
  markerReviewStatus?: string;
}

export interface AnatomyStructure {
  id: string;
  speciesId: SpeciesId;
  type: StructureType;
  name: string;
  latinName: string | null;
  commonName: string | null;
  group: string | null;
  skeletonDivision: string | null;
  classification: string | null;
  bodyRegion: string;
  regionCategory: Exclude<BodyRegionCategory, "all">;
  paired: boolean | null;
  laterality: string | null;
  shortDefinition: string;
  functionText: string | null;
  // Bone-specific
  keyLandmarks: string[];
  articulations: ArticulationRef[];
  // Joint-specific
  jointClass: string | null;
  articulatingBones: string[];
  keyLigamentsAndFeatures: string[];
  clinicalSignificance: string | null;
  // Muscle-specific
  subparts: string[];
  origin: string | null;
  insertion: string | null;
  action: string | null;
  innervation: string | null;
  relatedBoneIds: string[];
  // Specific subparts & Miller 2D vector plate binding
  primaryPlateId: string | null;
  millerViewBox: string | null;
  specificParts: SpecificPartRecord[];
  // Provenance & review
  reviewStatus: string;
  reviewFlags: string[];
  sourceDisagreements: SourceDisagreement[];
  sources: WebSource[];
  sourceCitations: SourceCitation[];
  pdfAddedFacts: PdfAddedFact[];
  gapsPendingReview: string[];
  // View bindings (separate from scientific text)
  diagramMarkers: StructureDiagramMarkerRef[];
  markerStatus: string;
  sourceFile: string;
  // Computed eligibility flags
  hasDisputedClaims: boolean;
  disputedClaimReasons: string[];
  isVeterinaryReviewed: boolean;
  hasTraceableSource: boolean;
}

export interface DiagramMarker {
  markerKey: string;
  diagramId: string;
  structureId: string;
  label: string;
  side: string | null;
  x: number;
  y: number;
  pixelX: number | null;
  pixelY: number | null;
  historicalPlateRef: string | null;
  markerReviewStatus: string;
  placementNotes: string | null;
}

export interface DiagramAttribution {
  status: string;
  licenseUrl: string | null;
  attributionLegallyRequired: boolean;
  creditText: string;
  originalWork: string | null;
  sourceUrl: string | null;
  doi: string | null;
}

export interface AnatomyDiagram {
  diagramId: string;
  title: string;
  shortTitle: string;
  speciesId: SpeciesId;
  layer: DiagramLayer;
  isStarterView: boolean;
  reviewStatus: string;
  viewingAngle: string;
  orientationNote: string;
  limbArrangementNote: string | null;
  imageUrl: string;
  quizCleanImageUrl: string | null;
  markerPreviewUrl: string | null;
  localPath: string;
  quizCleanPath: string | null;
  markerPreviewPath: string | null;
  mimeType: string;
  widthPx: number;
  heightPx: number;
  fileSizeBytes: number;
  quizCleanFileSizeBytes: number;
  naturallyTextFree: boolean;
  attribution: DiagramAttribution;
  knownVisualGaps: string[];
  markers: DiagramMarker[];
  sourceFile: string;
  regionCategories: Exclude<BodyRegionCategory, "all">[];
}

export interface ValidationIssue {
  severity: "error" | "warning";
  code:
    | "DUPLICATE_STRUCTURE_ID"
    | "DUPLICATE_DIAGRAM_ID"
    | "MISSING_ASSET"
    | "INVALID_COORDINATE"
    | "UNKNOWN_STRUCTURE_REF"
    | "BACKLINK_MISMATCH"
    | "JSON_PARSE_ERROR"
    | "MISSING_SOURCE"
    | "UNREVIEWED_CONTENT";
  message: string;
  file?: string;
  structureId?: string;
  diagramId?: string;
}

export interface InventorySummary {
  totalUniqueStructures: number;
  bonesCount: number;
  jointsCount: number;
  musclesCount: number;
  specificPartsCount: number;
  activeDiagramViewsCount: number;
  totalMarkerPlacements: number;
  mappedUniqueStructures: number;
  mappedBonesCount: number;
  mappedJointsCount: number;
  mappedMusclesCount: number;
  unmappedStructuresCount: number;
  reviewedCount: number;
  draftPendingReviewCount: number;
  disputedClaimsCount: number;
  missingSourcesCount: number;
  quizCleanPlatesCount: number;
}

export interface StudyPackAsset {
  url: string;
  kind: "diagram" | "quiz_clean";
  diagramId: string;
  sizeBytes: number;
  mimeType: string;
}

export interface StudyPackSummary {
  packId: string;
  title: string;
  subtitle: string;
  description: string;
  badge: string;
  layer: DiagramLayer | "starter";
  version: string;
  contentHash: string;
  diagramIds: string[];
  structureCount: number;
  mappedStructureCount: number;
  markerPlacementCount: number;
  eligiblePracticeCount: number;
  estimatedDataBytes: number;
  assetsBytes: number;
  totalBytes: number;
  requiredAssets: StudyPackAsset[];
}

export interface StudyPackPayload extends StudyPackSummary {
  generatedAt: string;
  diagrams: AnatomyDiagram[];
  structures: AnatomyStructure[];
  /** Compact offline archive of isolated 2D vector specimens for every structure in this pack */
  specimenArchive?: PackSpecimenArchive;
}

export interface AtlasDataset {
  generatedAt: string;
  datasetVersion: string;
  contentHash: string;
  species: {
    id: SpeciesId;
    scientificName: string;
    commonName: string;
  };
  structures: AnatomyStructure[];
  diagrams: AnatomyDiagram[];
  millerPlates: MillerPlateSummary[];
  packs: StudyPackSummary[];
  inventory: InventorySummary;
  validation: {
    passed: boolean;
    errorCount: number;
    warningCount: number;
    issues: ValidationIssue[];
  };
}
