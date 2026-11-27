import fs from "node:fs";
import path from "node:path";
import type {
  Canine3DCatalog,
  Canine3DCoverageRecord,
  Canine3DCreditEntry,
  Canine3DJointSet,
  Canine3DLandmarkCandidate,
  Canine3DLayer,
  Canine3DModelFileInfo,
  Canine3DObjectRecord,
  Canine3DRegionId,
  Canine3DSide,
} from "./canine3dTypes";

export const CANINE_3D_REGION_NAME_TO_ID: Record<string, Canine3DRegionId> = {
  Head: "head",
  "Neck and back": "neck-and-back",
  Trunk: "trunk",
  Forelimbs: "forelimbs",
  Forepaws: "forepaws",
  Hindlimbs: "hindlimbs",
  Hindpaws: "hindpaws",
  Tail: "tail",
};

export const CANINE_3D_FILE_LABELS: Record<
  Canine3DRegionId,
  { label: string; regionName: string | null }
> = {
  overview: { label: "Whole Dog (Overview)", regionName: null },
  head: { label: "Head (High Detail)", regionName: "Head" },
  "neck-and-back": {
    label: "Neck & Back (High Detail)",
    regionName: "Neck and back",
  },
  trunk: { label: "Trunk & Thorax (High Detail)", regionName: "Trunk" },
  forelimbs: { label: "Forelimbs (High Detail)", regionName: "Forelimbs" },
  forepaws: { label: "Forepaws / Manus (High Detail)", regionName: "Forepaws" },
  hindlimbs: { label: "Hindlimbs (High Detail)", regionName: "Hindlimbs" },
  hindpaws: { label: "Hindpaws / Pes (High Detail)", regionName: "Hindpaws" },
  tail: { label: "Tail (High Detail)", regionName: "Tail" },
};

const CANINE_3D_CREDITS: Canine3DCreditEntry[] = [
  {
    title: "Pharaoh Dog Musculoskeletal Surfaces (Base Assembly)",
    author: "leo3Dmodels for Google DeepMind (dm_control)",
    license: "Apache License 2.0",
    licenseUrl:
      "https://github.com/google-deepmind/dm_control/blob/d7e52e3602a555df6cc20cc928ea5b41e9920158/LICENSE",
    sourceUrl:
      "https://github.com/google-deepmind/dm_control/tree/d7e52e3602a555df6cc20cc928ea5b41e9920158/dm_control/suite/dog_assets",
    notes:
      "Artist-authored base bone and muscle surfaces plus standing donor skin reference. AnatoRove separated dental, vertebral, sternal, and rib surfaces, set anatomical origins, assigned materials, mapped atlas IDs, and assembled joint selection sets.",
  },
  {
    title: "Dog Baculum (Os penis male reference)",
    author: "SusanElaineJones (oriented & reduced via Ketbome/Vet Atlas)",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    sourceUrl:
      "https://sketchfab.com/3d-models/dog-baculum-5b9ab71b1e4f43b0a70a2e9a86f177ac",
    notes:
      "Scaled using hip-bone length, recentered on the sagittal plane, and registered to the pelvis as an estimated male reference.",
  },
  {
    title: "Domestic Dog Middle Ear Micro-CT (Auditory Ossicles)",
    author: "Matthew James Mason, University of Cambridge (Poodle.zip)",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    sourceUrl: "https://doi.org/10.5281/zenodo.10410546",
    notes:
      "Malleus, incus, and partial stapedial crura extracted at native 0.0443 mm isotropic spacing. Right-side assignment reflected to left; temporal registration estimated.",
  },
  {
    title: "ELTE Canine Skull CT Database (Specimen 026_A_BORD)",
    author: "Csóka et al., Eötvös Loránd University",
    license: "CC0 1.0 Public Domain",
    sourceUrl: "https://doi.org/10.6084/m9.figshare.26082811.v1",
    notes:
      "Border collie CT source for candidate dorsal/ventral nasal conchal fragments and midline presphenoid/basisphenoid cortical samples.",
  },
  {
    title: "AnatoRove Original Regional Reconstructions & Surface Territories",
    author: "AnatoRove Project (27 November 2026)",
    license: "Project-authored derivatives (awaiting anatomical review)",
    notes:
      "Includes skull/pelvic territory patches, articulated hind-dewclaw variant, facial/auricular/tongue/pharyngeal/laryngeal/intrinsic paw drafts, and ossified clavicle/popliteal sesamoid variants. All 292 parent records and 978 subparts await veterinary anatomical sign-off.",
  },
];

/**
 * RFC-4180 compliant CSV parser supporting quoted fields, escaped quotes (""),
 * and embedded commas/newlines.
 */
export function parseCsvRecords(raw: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (raw[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.replace(/^\uFEFF/, "").trim());
  const out: Array<Record<string, string>> = [];

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    if (cells.length === 1 && cells[0].trim() === "") continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < header.length; c++) {
      obj[header[c]] = (cells[c] ?? "").trim();
    }
    out.push(obj);
  }
  return out;
}

function parseJsonStringArray(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item): item is string => typeof item === "string")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  } catch {
    // Fallback to pipe-delimited
  }
  return raw
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeSide(raw: string): Canine3DSide {
  if (raw === "L" || raw === "R" || raw === "axial" || raw === "bilateral") {
    return raw;
  }
  return "axial";
}

function normalizeLayer(raw: string): Canine3DLayer {
  return raw === "Muscles" ? "Muscles" : "Bones";
}

function normalizeRegionId(regionName: string): Canine3DRegionId {
  return CANINE_3D_REGION_NAME_TO_ID[regionName] ?? "overview";
}

let cachedCatalog: Canine3DCatalog | null = null;
let cachedSignature = "";

function computeModelFilesSignature(modelRoot: string): string {
  const files = [
    "coverage.csv",
    "joint-sets.csv",
    "landmarks.csv",
    "objects.csv",
    path.join("exports", "verification.csv"),
  ];
  return files
    .map((f) => {
      try {
        const st = fs.statSync(path.join(modelRoot, f));
        return `${f}:${st.size}:${st.mtimeMs}`;
      } catch {
        return `${f}:missing`;
      }
    })
    .join("|");
}

export function loadCanine3DCatalog(
  rootDir: string = process.cwd()
): Canine3DCatalog {
  const modelRoot = path.join(rootDir, "assets", "models", "canine");
  const isDefaultRoot = path.resolve(rootDir) === path.resolve(process.cwd());
  if (isDefaultRoot) {
    const sig = computeModelFilesSignature(modelRoot);
    if (cachedCatalog && sig === cachedSignature) {
      return cachedCatalog;
    }
    cachedSignature = sig;
  }

  // 1. Verification / GLB export manifest
  const verificationRaw = fs.readFileSync(
    path.join(modelRoot, "exports", "verification.csv"),
    "utf8"
  );
  const verificationRows = parseCsvRecords(verificationRaw);
  const models: Canine3DModelFileInfo[] = verificationRows
    .map((row) => {
      const file = row.file;
      const id = file.replace(/\.glb$/i, "") as Canine3DRegionId;
      const meta = CANINE_3D_FILE_LABELS[id] ?? {
        label: id,
        regionName: null,
      };
      return {
        id,
        file,
        label: meta.label,
        regionName: meta.regionName,
        url: `/api/assets/models/${encodeURIComponent(file)}`,
        bytes: Number(row.bytes) || 0,
        triangles: Number(row.triangles) || 0,
        meshObjects: Number(row.mesh_objects) || 0,
        maxRoundtripBoundsErrorMm: Number(row.max_roundtrip_bounds_error_mm) || 0,
        maxSampledLodErrorMm: Number(row.max_sampled_LOD_error_mm) || 0,
        sha256: row.sha256 || "",
      };
    })
    .sort((a, b) => {
      if (a.id === "overview") return -1;
      if (b.id === "overview") return 1;
      return a.label.localeCompare(b.label);
    });

  // 2. Objects CSV
  const objectsRaw = fs.readFileSync(path.join(modelRoot, "objects.csv"), "utf8");
  const objectRows = parseCsvRecords(objectsRaw);
  const objectsByName: Record<string, Canine3DObjectRecord> = {};
  const regionsByAtlasId = new Map<string, Set<Canine3DRegionId>>();

  for (const row of objectRows) {
    const objectName = row.object;
    if (!objectName) continue;
    const atlasIds = (row.atlas_ids || "")
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const regionId = normalizeRegionId(row.region);
    const rec: Canine3DObjectRecord = {
      objectName,
      atlasIds,
      partId: row.part_id || null,
      side: normalizeSide(row.side),
      region: row.region,
      regionId,
      layer: normalizeLayer(row.layer),
      source: row.source,
      sideEvidence: row.side_evidence,
      mirrorMatch: row.mirror_match || null,
      review: row.review,
      reference: row.reference || null,
      scope: row.scope || null,
    };
    objectsByName[objectName] = rec;

    for (const id of atlasIds) {
      const set = regionsByAtlasId.get(id) ?? new Set<Canine3DRegionId>();
      if (regionId !== "overview") set.add(regionId);
      regionsByAtlasId.set(id, set);
    }
  }

  // 3. Joint sets CSV
  const jointSetsRaw = fs.readFileSync(
    path.join(modelRoot, "joint-sets.csv"),
    "utf8"
  );
  const jointSetRows = parseCsvRecords(jointSetsRaw);
  const jointSets: Canine3DJointSet[] = jointSetRows
    .filter((row) => Boolean(row.atlas_id && row.set))
    .map((row) => {
      const regionId = normalizeRegionId(row.region);
      const set = regionsByAtlasId.get(row.atlas_id) ?? new Set<Canine3DRegionId>();
      if (regionId !== "overview") set.add(regionId);
      regionsByAtlasId.set(row.atlas_id, set);

      return {
        atlasId: row.atlas_id,
        setName: row.set,
        side: normalizeSide(row.side),
        region: row.region,
        regionId,
        members: parseJsonStringArray(row.members),
      };
    });

  // 4. Coverage CSV
  const coverageRaw = fs.readFileSync(
    path.join(modelRoot, "coverage.csv"),
    "utf8"
  );
  const coverageRows = parseCsvRecords(coverageRaw);
  const coverageById: Record<string, Canine3DCoverageRecord> = {};
  let checkedParents = 0;
  let awaitingReviewParents = 0;

  for (const row of coverageRows) {
    const atlasId = row.atlas_id;
    if (!atlasId) continue;
    const category =
      row.category === "joint" || row.category === "muscle"
        ? row.category
        : "bone";
    const status = row.status || "modeled; awaiting anatomical review";
    if (status.toLowerCase().includes("awaiting")) {
      awaitingReviewParents++;
    } else if (status.toLowerCase().includes("checked")) {
      checkedParents++;
    }

    const representedSides = (row.represented_sides || "")
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(normalizeSide);

    const regions = Array.from(regionsByAtlasId.get(atlasId) ?? []);

    coverageById[atlasId] = {
      atlasId,
      name: row.name,
      category,
      status,
      atlasLaterality: row.atlas_laterality,
      representedSides,
      atlasRegion: row.atlas_region,
      platesOrDiagrams: (row.plate_or_diagram || "")
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean),
      representation: parseJsonStringArray(row.representation),
      scopeOrNeededEvidence: row.scope_or_needed_evidence,
      regions,
    };
  }

  // 5. Landmarks CSV
  // Important: A candidate mesh binding alone does NOT establish a precise 3D surface landmark pin!
  // We preserve candidate bindings honestly as review items and never set hasVerified3DPin=true
  // unless the CSV status explicitly confirms a verified 3D landmark location.
  const landmarksRaw = fs.readFileSync(
    path.join(modelRoot, "landmarks.csv"),
    "utf8"
  );
  const landmarkRows = parseCsvRecords(landmarksRaw);
  const landmarkCandidatesByParentId: Record<string, Canine3DLandmarkCandidate[]> =
    {};
  const unverifiedLandmarkCountsByParentId: Record<string, number> = {};
  let candidateParts = 0;
  let verifiedParts = 0;

  for (const row of landmarkRows) {
    const parentId = row.parent_id;
    if (!parentId) continue;
    const candidateObjects = (row.objects || "")
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const status = row.status || "unverified";
    const isVerified = status.toLowerCase() === "verified";
    if (isVerified) verifiedParts++;

    if (candidateObjects.length > 0) {
      candidateParts++;
      const list = landmarkCandidatesByParentId[parentId] ?? [];
      list.push({
        parentId,
        partId: row.part_id,
        name: row.name,
        kind: row.kind,
        plate: row.plate,
        candidateObjects,
        status,
        evidenceNeeded: row.evidence_needed,
        hasVerified3DPin: isVerified,
      });
      landmarkCandidatesByParentId[parentId] = list;
    } else {
      unverifiedLandmarkCountsByParentId[parentId] =
        (unverifiedLandmarkCountsByParentId[parentId] ?? 0) + 1;
    }
  }

  const overviewSha =
    models.find((m) => m.id === "overview")?.sha256.slice(0, 12) ?? "draft";

  const catalog: Canine3DCatalog = {
    version: `canine-3d-${overviewSha}`,
    generatedAt: new Date().toISOString(),
    models,
    coverageById,
    jointSets,
    landmarkCandidatesByParentId,
    unverifiedLandmarkCountsByParentId,
    objectsByName,
    summary: {
      totalMeshes: Object.keys(objectsByName).length,
      totalParents: Object.keys(coverageById).length,
      checkedParents,
      awaitingReviewParents,
      totalParts: landmarkRows.length,
      candidateParts,
      verifiedParts,
      jointSets: jointSets.length,
    },
    creditsSummary:
      "Pharaoh Dog by leo3Dmodels for DeepMind (Apache-2.0) · Os penis by SusanElaineJones via Vet Atlas (CC BY 4.0) · Poodle ear micro-CT by M. J. Mason, Cambridge (CC BY 4.0) · ELTE skull CT (CC0) · AnatoRove adaptation.",
    credits: CANINE_3D_CREDITS,
  };

  if (isDefaultRoot) {
    cachedCatalog = catalog;
  }
  return catalog;
}
