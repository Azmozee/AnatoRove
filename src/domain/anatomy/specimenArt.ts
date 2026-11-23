import fs from "node:fs";
import path from "node:path";
import { loadAtlasDataset } from "./loader";
import type { AnatomyStructure, MillerPlateSummary } from "./types";
import {
  expandSpecimenFromArchive,
  type CompactSpecimenPartArt,
  type CompactSpecimenRecord,
  type PackSpecimenArchive,
  type SpecimenBundle,
} from "./specimenTypes";

export {
  expandSpecimenFromArchive,
  type CompactSpecimenPartArt,
  type CompactSpecimenRecord,
  type PackSpecimenArchive,
  type SpecimenBundle,
  type SpecimenPartArt,
} from "./specimenTypes";

const SHARED_BASE_DEFS = `<linearGradient id="ivory" x1="0" y1="0" x2=".8" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#fff6dd"/><stop offset=".24" stop-color="#ebd7ae"/><stop offset=".49" stop-color="#b89b71"/><stop offset=".65" stop-color="#f0dfbd"/><stop offset="1" stop-color="#aa8965"/></linearGradient>
<pattern id="trabeculae" width="18" height="15" patternUnits="userSpaceOnUse"><path d="M1 3l4 1 3-3m-3 3 2 4 4 1 2-2m-6 1-3 3m7-2 3 4 3 1" fill="none" stroke="#796047" stroke-width=".65" opacity=".42"/><path d="m2 4 3 1m3 4 3 1" stroke="#fff7d6" opacity=".7" fill="none"/></pattern>
<linearGradient id="hyaline" x2=".35" y2="1"><stop stop-color="#eef4df"/><stop offset=".48" stop-color="#bacdc4"/><stop offset="1" stop-color="#789995"/></linearGradient>
<linearGradient id="flesh" x1=".2" x2=".55" y2="1"><stop stop-color="#782f34"/><stop offset=".25" stop-color="#b55a4c"/><stop offset=".45" stop-color="#e59a7d"/><stop offset=".67" stop-color="#c76e5c"/><stop offset="1" stop-color="#78353a"/></linearGradient>
<linearGradient id="collagen" x2=".25" y2="1"><stop stop-color="#80989a"/><stop offset=".32" stop-color="#e3e5d9"/><stop offset=".49" stop-color="#fff6df"/><stop offset=".72" stop-color="#b8cac6"/><stop offset="1" stop-color="#728f8c"/></linearGradient>
<linearGradient id="depression" x2=".4" y2="1"><stop stop-color="#806749"/><stop offset=".52" stop-color="#b89b73"/><stop offset="1" stop-color="#e9d5ad"/></linearGradient>
<radialGradient id="edge-fade"><stop offset=".58" stop-color="white"/><stop offset="1" stop-color="black"/></radialGradient>
<mask id="specimen-window" maskUnits="userSpaceOnUse" x="-50" y="-43" width="100" height="86"><ellipse rx="48" ry="39" fill="url(#edge-fade)"/></mask>
<clipPath id="specimen-hit-boundary"><ellipse rx="48" ry="39"/></clipPath>`;

const CATEGORY_LABELS: Record<string, string> = {
  spine_crest: "Spine / crest",
  process: "Bony process",
  tubercle: "Tubercle",
  tuberosity: "Tuberosity",
  epicondyle: "Epicondyle",
  trochanter: "Trochanter",
  fossa: "Fossa",
  surface: "Bony landmark",
  border: "Bone margin",
  notch_groove: "Notch / groove",
  articular_surface: "Articular surface",
  foramen: "Foramen / canal",
  sub_bone: "Osseous detail",
  origin_site: "Origin site (Origo)",
  insertion_site: "Insertion site (Insertio)",
  head_or_division: "Muscle head / division",
  belly_fascicles: "Muscle belly / fascicles",
  opening_or_ring: "Opening / ring",
  tendon_or_aponeurosis: "Tendon / aponeurosis",
  bone: "Bone",
  muscle: "Muscle",
  joint: "Articulation",
};

interface LocationAtlasCache {
  art: Record<string, string>;
  bones: Record<string, string>;
  sites: Record<string, [number, number] | null>;
  studyDefs: Map<string, string>;
}

const cachedIndexByRoot = new Map<string, LocationAtlasCache>();

function extractStudyDefsFromMarkup(markup: string, target: Map<string, string>) {
  // Match <g id="study-...">...</g> (which contains one nested <clipPath> and two nested <g>)
  let idx = 0;
  while (true) {
    const start = markup.indexOf('<g id="study-', idx);
    if (start === -1) break;
    const idEnd = markup.indexOf('"', start + 7);
    const id = markup.slice(start + 7, idEnd);

    let depth = 0;
    let pos = start;
    while (pos < markup.length) {
      const nextOpen = markup.indexOf("<g", pos);
      const nextClose = markup.indexOf("</g>", pos);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        // Ensure `<g` is a tag start (`<g ` or `<g>`)
        const ch = markup[nextOpen + 2];
        if (ch === " " || ch === ">") {
          depth++;
        }
        pos = nextOpen + 2;
      } else {
        depth--;
        pos = nextClose + 4;
        if (depth === 0) {
          if (!target.has(id)) {
            target.set(id, markup.slice(start, pos));
          }
          break;
        }
      }
    }
    idx = pos;
  }
}

function extractSpecimenInnerFromNode(svg: string, nodeId: string): string | null {
  const anchor = `id="${nodeId}"`;
  const start = svg.indexOf(anchor);
  if (start === -1) return null;
  const specStart = svg.indexOf('<g class="specimen"', start);
  if (specStart === -1 || specStart - start > 1400) return null;
  const openTagEnd = svg.indexOf(">", specStart);
  if (openTagEnd === -1) return null;

  let depth = 1;
  let pos = openTagEnd + 1;
  while (pos < svg.length && depth > 0) {
    const nextOpen = svg.indexOf("<g", pos);
    const nextClose = svg.indexOf("</g>", pos);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const ch = svg[nextOpen + 2];
      if (ch === " " || ch === ">") {
        depth++;
      }
      pos = nextOpen + 2;
    } else {
      depth--;
      if (depth === 0) {
        return svg.slice(openTagEnd + 1, nextClose);
      }
      pos = nextClose + 4;
    }
  }
  return null;
}

function loadSpecimenIndex(projectRoot = process.cwd()): LocationAtlasCache {
  const resolvedRoot = path.resolve(projectRoot);
  const existing = cachedIndexByRoot.get(resolvedRoot);
  if (existing) return existing;

  const art: Record<string, string> = {};
  const bones: Record<string, string> = {};
  const sites: Record<string, [number, number] | null> = {};
  const studyDefs = new Map<string, string>();

  // 1. Load pre-extracted isolated art, bone maps, and exact [x, y] landmark sites from canine-location-atlas.html
  const htmlPath = path.join(projectRoot, "assets", "diagrams", "canine-location-atlas.html");
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, "utf8");
    const marker = '<script id="atlas-data" type="application/json">';
    const start = html.indexOf(marker);
    if (start !== -1) {
      const end = html.indexOf("</script>", start + marker.length);
      if (end !== -1) {
        const parsed = JSON.parse(html.slice(start + marker.length, end)) as {
          atlas?: Record<string, { b?: [number, number] | null }>;
          art?: Record<string, string>;
          bones?: Record<string, string>;
          defs?: Record<string, string>;
        };
        if (parsed.art) Object.assign(art, parsed.art);
        if (parsed.bones) Object.assign(bones, parsed.bones);
        if (parsed.atlas) {
          for (const [id, entry] of Object.entries(parsed.atlas)) {
            sites[id] = Array.isArray(entry.b) && entry.b.length === 2 ? entry.b : null;
          }
        }
        if (parsed.defs) {
          for (const defStr of Object.values(parsed.defs)) {
            extractStudyDefsFromMarkup(defStr, studyDefs);
          }
        }
      }
    }
  }

  // 2. Fill any remaining targets (e.g. presphenoid, basisphenoid, auditory ossicles, tarsals 1-4, popliteal sesamoid) directly from the 16 Miller 2D SVG plates
  const millerDir = path.join(projectRoot, "assets", "diagrams", "miller-2d");
  if (fs.existsSync(millerDir)) {
    const svgFiles = fs
      .readdirSync(millerDir)
      .filter((f) => f.startsWith("plate-") && f.endsWith(".svg"))
      .sort();

    for (const file of svgFiles) {
      const svg = fs.readFileSync(path.join(millerDir, file), "utf8");
      extractStudyDefsFromMarkup(svg, studyDefs);

      const nodeRe = /<g id="([^"]+)" class="anatomy-(?:structure|subpart)-node"/g;
      let match: RegExpExecArray | null;
      while ((match = nodeRe.exec(svg))) {
        const id = match[1];
        if (!art[id]) {
          const inner = extractSpecimenInnerFromNode(svg, id);
          if (inner) art[id] = inner;
        }
      }
    }
  }

  const built: LocationAtlasCache = { art, bones, sites, studyDefs };
  cachedIndexByRoot.set(resolvedRoot, built);
  return built;
}

function buildCompactSpecimenRecord(
  structure: AnatomyStructure,
  millerPlatesById: Map<string, MillerPlateSummary>,
  index: LocationAtlasCache
): CompactSpecimenRecord {
  const plate = structure.primaryPlateId
    ? millerPlatesById.get(structure.primaryPlateId)
    : undefined;
  const plateCode = plate?.code ?? "B1";
  const plateId = plate?.plateId ?? structure.primaryPlateId ?? "plate-b1-full-skeleton";

  const parentArtSvg = index.art[structure.id] ?? "";
  const boneKey = structure.id.split(".").pop() ?? "";
  const rawBoneMapSvg = index.bones[boneKey] ?? parentArtSvg;
  const parentBoneMapSvg = rawBoneMapSvg === parentArtSvg ? null : rawBoneMapSvg;

  const parts: CompactSpecimenPartArt[] = structure.specificParts.map((part) => {
    const partPlate = part.plateId ? millerPlatesById.get(part.plateId) : undefined;
    const cat = part.category ?? "surface";
    const kindLabel =
      structure.type === "joint"
        ? /menisci|disc/i.test(part.partId)
          ? "Fibrocartilage"
          : "Articular detail"
        : CATEGORY_LABELS[cat] ?? "Anatomical landmark";

    const rawPartArt = index.art[part.partId] ?? parentArtSvg;
    return {
      partId: part.partId,
      name: part.name,
      category: cat,
      kindLabel,
      description: part.description ?? "",
      attachmentsOrRelations: part.attachmentsOrContents ?? null,
      plateCode: partPlate?.code ?? plateCode,
      plateId: part.plateId ?? plateId,
      site: index.sites[part.partId] ?? null,
      artSvg: rawPartArt === parentArtSvg ? null : rawPartArt,
    };
  });

  // Collect only the #study-* definitions actually referenced by parent or parts
  const allSvg = [
    parentArtSvg,
    rawBoneMapSvg,
    ...parts.map((p) => p.artSvg ?? ""),
  ].join(" ");
  const referencedStudyIds: string[] = [];
  const studyRe = /href="#(study-[a-z0-9_]+)"/g;
  const seenStudy = new Set<string>();
  let sm: RegExpExecArray | null;
  while ((sm = studyRe.exec(allSvg))) {
    const studyId = sm[1];
    if (!seenStudy.has(studyId)) {
      seenStudy.add(studyId);
      if (index.studyDefs.has(studyId)) {
        referencedStudyIds.push(studyId);
      }
    }
  }

  return {
    structureId: structure.id,
    structureName: structure.name,
    structureType: structure.type,
    plateCode,
    plateId,
    parentArtSvg,
    parentBoneMapSvg,
    referencedStudyIds,
    parts,
  };
}

export function buildSpecimenArchiveForStructures(
  structures: AnatomyStructure[],
  millerPlates: MillerPlateSummary[],
  projectRoot = process.cwd()
): PackSpecimenArchive {
  const index = loadSpecimenIndex(projectRoot);
  const millerPlatesById = new Map(millerPlates.map((p) => [p.plateId, p]));
  const studyDefs: Record<string, string> = {};
  const specimens: Record<string, CompactSpecimenRecord> = {};

  for (const structure of structures) {
    const record = buildCompactSpecimenRecord(structure, millerPlatesById, index);
    specimens[structure.id] = record;
    for (const studyId of record.referencedStudyIds) {
      if (!(studyId in studyDefs)) {
        const def = index.studyDefs.get(studyId);
        if (def) studyDefs[studyId] = def;
      }
    }
  }

  return {
    baseDefsSvg: SHARED_BASE_DEFS,
    studyDefs,
    specimens,
  };
}

export function getSpecimenBundle(
  structureId: string,
  projectRoot = process.cwd()
): SpecimenBundle | null {
  const dataset = loadAtlasDataset(projectRoot);
  const structure = dataset.structures.find((s) => s.id === structureId);
  if (!structure) return null;

  const archive = buildSpecimenArchiveForStructures(
    [structure],
    dataset.millerPlates,
    projectRoot
  );
  return expandSpecimenFromArchive(archive, structure.id);
}
