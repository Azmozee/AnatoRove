export type Canine3DSide = "L" | "R" | "axial" | "bilateral";

export type Canine3DLayer = "Bones" | "Muscles";

export type Canine3DRegionId =
  | "overview"
  | "head"
  | "neck-and-back"
  | "trunk"
  | "forelimbs"
  | "forepaws"
  | "hindlimbs"
  | "hindpaws"
  | "tail";

export interface Canine3DModelFileInfo {
  id: Canine3DRegionId;
  file: string;
  label: string;
  regionName: string | null;
  url: string;
  bytes: number;
  triangles: number;
  meshObjects: number;
  maxRoundtripBoundsErrorMm: number;
  maxSampledLodErrorMm: number;
  sha256: string;
}

export interface Canine3DCoverageRecord {
  atlasId: string;
  name: string;
  category: "bone" | "joint" | "muscle";
  status: string;
  atlasLaterality: string;
  representedSides: Canine3DSide[];
  atlasRegion: string;
  platesOrDiagrams: string[];
  representation: string[];
  scopeOrNeededEvidence: string;
  regions: Canine3DRegionId[];
}

export interface Canine3DJointSet {
  atlasId: string;
  setName: string;
  side: Canine3DSide;
  region: string;
  regionId: Canine3DRegionId;
  members: string[];
}

export interface Canine3DLandmarkCandidate {
  parentId: string;
  partId: string;
  name: string;
  kind: string;
  plate: string;
  candidateObjects: string[];
  status: string;
  evidenceNeeded: string;
  /** True ONLY when an independently verified 3D surface landmark coordinate exists. */
  hasVerified3DPin: boolean;
}

export interface Canine3DObjectRecord {
  objectName: string;
  atlasIds: string[];
  partId: string | null;
  side: Canine3DSide;
  region: string;
  regionId: Canine3DRegionId;
  layer: Canine3DLayer;
  source: string;
  sideEvidence: string;
  mirrorMatch: string | null;
  review: string;
  reference: string | null;
  scope: string | null;
}

export interface Canine3DCreditEntry {
  title: string;
  author: string;
  license: string;
  licenseUrl?: string;
  sourceUrl?: string;
  notes: string;
}

export interface Canine3DCatalog {
  version: string;
  generatedAt: string;
  models: Canine3DModelFileInfo[];
  coverageById: Record<string, Canine3DCoverageRecord>;
  jointSets: Canine3DJointSet[];
  landmarkCandidatesByParentId: Record<string, Canine3DLandmarkCandidate[]>;
  unverifiedLandmarkCountsByParentId: Record<string, number>;
  objectsByName: Record<string, Canine3DObjectRecord>;
  summary: {
    totalMeshes: number;
    totalParents: number;
    checkedParents: number;
    awaitingReviewParents: number;
    totalParts: number;
    candidateParts: number;
    verifiedParts: number;
    jointSets: number;
  };
  creditsSummary: string;
  credits: Canine3DCreditEntry[];
}
