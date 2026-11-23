export interface SpecimenPartArt {
  partId: string;
  name: string;
  category: string;
  kindLabel: string;
  description: string;
  attachmentsOrRelations: string | null;
  plateCode: string;
  plateId: string;
  /** Exact [x, y] landmark spot on the isolated parent bone in [-56..56] space, if defined */
  site: [number, number] | null;
  /** Isolated 2D vector illustration of this specific part (viewBox "-61 -61 122 122") */
  artSvg: string;
}

export interface SpecimenBundle {
  structureId: string;
  structureName: string;
  structureType: "bone" | "joint" | "muscle";
  plateCode: string;
  plateId: string;
  /** Shared SVG <defs> gradients, patterns, masks, and referenced #study-* definitions */
  defsSvg: string;
  /** Isolated 2D vector illustration of the parent structure (viewBox "-61 -61 122 122") */
  parentArtSvg: string;
  /** Clean parent bone silhouette SVG for the "On bone" landmark locator (viewBox "-56 -56 112 112") */
  parentBoneMapSvg: string;
  /** All specific parts/landmarks belonging to this structure */
  parts: SpecimenPartArt[];
}

export interface CompactSpecimenPartArt {
  partId: string;
  name: string;
  category: string;
  kindLabel: string;
  description: string;
  attachmentsOrRelations: string | null;
  plateCode: string;
  plateId: string;
  site: [number, number] | null;
  /** Omitted or null when identical to parentArtSvg to keep offline study packs compact */
  artSvg?: string | null;
}

export interface CompactSpecimenRecord {
  structureId: string;
  structureName: string;
  structureType: "bone" | "joint" | "muscle";
  plateCode: string;
  plateId: string;
  parentArtSvg: string;
  /** Omitted or null when identical to parentArtSvg */
  parentBoneMapSvg?: string | null;
  /** Ordered #study-* def IDs referenced by parent or parts */
  referencedStudyIds: string[];
  parts: CompactSpecimenPartArt[];
}

export interface PackSpecimenArchive {
  /** Shared SVG base gradients, patterns, masks, and clipPaths stored once per pack */
  baseDefsSvg: string;
  /** Deduplicated #study-* <g> definitions referenced by structures in this pack */
  studyDefs: Record<string, string>;
  /** Compact specimen records keyed by structureId */
  specimens: Record<string, CompactSpecimenRecord>;
}

/**
 * Losslessly expands a compact offline specimen record back into the exact
 * SpecimenBundle shape returned by GET /api/specimens/[id].
 */
export function expandSpecimenFromArchive(
  archive: PackSpecimenArchive | null | undefined,
  structureId: string
): SpecimenBundle | null {
  if (!archive || !archive.specimens) return null;
  const entry = archive.specimens[structureId];
  if (!entry) return null;

  const referencedDefs = entry.referencedStudyIds
    .map((id) => archive.studyDefs[id] ?? "")
    .join("");
  const defsSvg = `${archive.baseDefsSvg}${referencedDefs}`;
  const parentArtSvg = entry.parentArtSvg;
  const parentBoneMapSvg = entry.parentBoneMapSvg || parentArtSvg;

  return {
    structureId: entry.structureId,
    structureName: entry.structureName,
    structureType: entry.structureType,
    plateCode: entry.plateCode,
    plateId: entry.plateId,
    defsSvg,
    parentArtSvg,
    parentBoneMapSvg,
    parts: entry.parts.map((part) => ({
      partId: part.partId,
      name: part.name,
      category: part.category,
      kindLabel: part.kindLabel,
      description: part.description,
      attachmentsOrRelations: part.attachmentsOrRelations,
      plateCode: part.plateCode,
      plateId: part.plateId,
      site: part.site,
      artSvg: part.artSvg || parentArtSvg,
    })),
  };
}
