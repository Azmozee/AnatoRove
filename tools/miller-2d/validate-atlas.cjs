'use strict';

// Comprehensive data-consistency and 2D integration validator for AnatoRove Canine Atlas.
// Note: Passing these checks proves JSON validity, ID uniqueness, cross-reference integrity,
// and 2D atlas synchronization — NOT veterinary sign-off on anatomical content.

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..', '..');
const STRUCT_DIR = path.join(ROOT, 'content', 'structures');
const DIAG_DIR = path.join(ROOT, 'content', 'diagrams');
const MILLER_PATH = path.join(ROOT, 'content', 'miller-2d-complete-atlas.json');
const BUNDLE_PATH = path.join(ROOT, 'content', 'atlas-bundle.js');
const HTML_PATH = path.join(ROOT, 'assets', 'diagrams', 'canine-location-atlas.html');

const errors = [];
function check(cond, msg) {
  if (!cond) errors.push(msg);
}

// 1. Parse all structure JSON files and verify ID uniqueness
const structFiles = fs.readdirSync(STRUCT_DIR).filter(f => f.endsWith('.json')).sort();
const structures = new Map();
const partIds = new Map();
let boneCount = 0;
let muscleCount = 0;
let jointCount = 0;

for (const f of structFiles) {
  const full = path.join(STRUCT_DIR, f);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    errors.push(`JSON parse failure in content/structures/${f}: ${err.message}`);
    continue;
  }
  for (const s of (data.structures || [])) {
    check(typeof s.id === 'string' && s.id.startsWith('canis.'), `${f}: invalid structure ID ${s.id}`);
    check(!structures.has(s.id), `Duplicate structure ID: ${s.id} (${f} vs ${structures.get(s.id)?._file})`);
    structures.set(s.id, { ...s, _file: f });
    if (s.id.startsWith('canis.bone.')) boneCount++;
    else if (s.id.startsWith('canis.muscle.')) muscleCount++;
    else if (s.id.startsWith('canis.joint.')) jointCount++;

    for (const p of (s.specificParts || [])) {
      check(!partIds.has(p.partId), `Duplicate partId: ${p.partId}`);
      check(p.parentId === s.id, `Part ${p.partId} parentId mismatch (${p.parentId} !== ${s.id})`);
      partIds.set(p.partId, { ...p, _parent: s });
    }
  }
}

check(boneCount === 73, `Expected 73 bones, found ${boneCount}`);
check(muscleCount === 199, `Expected 199 muscles, found ${muscleCount}`);
check(jointCount === 20, `Expected 20 joints, found ${jointCount}`);
check(structures.size === 292, `Expected 292 total structures, found ${structures.size}`);
check(partIds.size === 978, `Expected 978 specificParts, found ${partIds.size}`);

// 2. Validate bone completeness and articulation foreign keys
const BAD_PROSE_RE = /\[FLAGGED|\(omitted on p\d|\(not listed on slide|\(exact .*not stated|\(Compital\)|Os\u57fapresphenoidale|bone Narrowest rostrally|cranicolaterally|cranomedial/;
const BAD_LATIN_RE = /Processus suprahamatus|\(Compital\)|Os\u57fapresphenoidale/;
let bonesWithFlags = 0;
let musclesWithFlags = 0;
let musclesMissingOI = [];

for (const s of structures.values()) {
  if (s.id.startsWith('canis.bone.')) {
    for (const req of ['name', 'latinName', 'commonName', 'skeletonDivision', 'classification', 'bodyRegion', 'shortDefinition', 'function', 'laterality', 'reviewStatus']) {
      check(typeof s[req] === 'string' && s[req].trim().length > 0, `Bone ${s.id} missing required string field '${req}'`);
    }
    check(typeof s.paired === 'boolean', `Bone ${s.id} missing boolean 'paired'`);
    check(Array.isArray(s.keyLandmarks), `Bone ${s.id} missing 'keyLandmarks' array`);
    check(Array.isArray(s.articulations) && s.articulations.length > 0, `Bone ${s.id} missing non-empty 'articulations' array`);
    for (const art of (s.articulations || [])) {
      if (art.structureId !== null) {
        check(structures.has(art.structureId), `Bone ${s.id} articulation references unknown structureId: ${art.structureId}`);
      }
    }
    for (const field of ['name', 'latinName', 'shortDefinition', 'function']) {
      check(!BAD_PROSE_RE.test(s[field] || ''), `Bone ${s.id}.${field} contains prohibited draft/erroneous text: ${s[field]}`);
    }
    for (const p of (s.specificParts || [])) {
      for (const pf of ['name', 'latinName', 'description', 'attachmentsOrContents']) {
        check(!BAD_PROSE_RE.test(p[pf] || ''), `Bone part ${p.partId}.${pf} contains prohibited text: ${p[pf]}`);
      }
      check(!BAD_LATIN_RE.test(p.latinName || ''), `Bone part ${p.partId}.latinName contains invalid Latin: ${p.latinName}`);
    }
    if (s.reviewFlags && s.reviewFlags.length) bonesWithFlags++;
  }

  if (s.id.startsWith('canis.muscle.')) {
    for (const req of ['name', 'latinName', 'group', 'bodyRegion', 'shortDescription', 'laterality', 'action', 'innervation', 'reviewStatus']) {
      check(typeof s[req] === 'string' && s[req].trim().length > 0, `Muscle ${s.id} missing required string field '${req}'`);
    }
    check(Array.isArray(s.relatedBoneIds), `Muscle ${s.id} missing 'relatedBoneIds' array`);
    for (const bid of (s.relatedBoneIds || [])) {
      check(structures.has(bid) && bid.startsWith('canis.bone.'), `Muscle ${s.id} relatedBoneIds references invalid bone ID: ${bid}`);
    }
    if (!s.origin || !s.insertion) {
      musclesMissingOI.push(s.id);
      check(s.reviewFlags && s.reviewFlags.length > 0, `Muscle ${s.id} has null origin/insertion without a reviewFlag`);
    }
    for (const field of ['name', 'latinName', 'shortDescription', 'origin', 'insertion', 'action', 'innervation']) {
      check(!BAD_PROSE_RE.test(s[field] || ''), `Muscle ${s.id}.${field} contains prohibited draft/erroneous text: ${s[field]}`);
    }
    for (const p of (s.specificParts || [])) {
      for (const pf of ['name', 'latinName', 'description', 'attachmentsOrContents']) {
        check(!BAD_PROSE_RE.test(p[pf] || ''), `Muscle part ${p.partId}.${pf} contains prohibited text: ${p[pf]}`);
      }
    }
    if (s.reviewFlags && s.reviewFlags.length) musclesWithFlags++;
  }
}

// 3. Validate all diagram JSON files, asset dimensions, quiz-clean parity & bi-directional marker backlinks
function readJpegSize(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) break;
    let marker = buf[offset + 1];
    while (marker === 0xff && offset + 2 < buf.length) {
      offset++;
      marker = buf[offset + 1];
    }
    const len = buf.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    offset += 2 + len;
  }
  return null;
}

const diagFiles = fs.readdirSync(DIAG_DIR).filter(f => f.endsWith('.json')).sort();
const markersByStruct = new Map();
let totalMarkers = 0;
let quizCleanVerified = 0;
let previewsVerified = 0;

for (const f of diagFiles) {
  const full = path.join(DIAG_DIR, f);
  const d = JSON.parse(fs.readFileSync(full, 'utf8'));
  check(typeof d.diagramId === 'string' && d.diagramId.length > 0, `Diagram ${f} missing diagramId`);
  check(typeof d.layer === 'string' && d.layer.length > 0, `Diagram ${f} missing layer`);
  const localAbs = d.asset?.localPath ? path.join(ROOT, d.asset.localPath) : null;
  check(localAbs && fs.existsSync(localAbs), `Diagram ${f} missing asset file: ${d.asset?.localPath}`);
  if (localAbs && fs.existsSync(localAbs) && d.asset.mimeType === 'image/jpeg') {
    const dim = readJpegSize(localAbs);
    check(dim && dim.width === d.asset.widthPx && dim.height === d.asset.heightPx,
      `Diagram ${f} localPath JPEG dimension mismatch: actual ${dim?.width}x${dim?.height} vs declared ${d.asset.widthPx}x${d.asset.heightPx}`);
  }
  if (d.asset?.unmodifiedMasterPath) {
    check(fs.existsSync(path.join(ROOT, d.asset.unmodifiedMasterPath)), `Diagram ${f} missing unmodifiedMasterPath: ${d.asset.unmodifiedMasterPath}`);
  }
  if (d.asset?.quizCleanPath) {
    const qAbs = path.join(ROOT, d.asset.quizCleanPath);
    check(fs.existsSync(qAbs), `Diagram ${f} missing quizCleanPath: ${d.asset.quizCleanPath}`);
    if (fs.existsSync(qAbs)) {
      const qDim = readJpegSize(qAbs);
      check(qDim && qDim.width === d.asset.widthPx && qDim.height === d.asset.heightPx,
        `Diagram ${f} quizCleanPath dimension mismatch: actual ${qDim?.width}x${qDim?.height} vs declared ${d.asset.widthPx}x${d.asset.heightPx}`);
      quizCleanVerified++;
    }
  }
  if ((d.markers || []).length > 0) {
    check(d.asset?.markerPreviewPath && fs.existsSync(path.join(ROOT, d.asset.markerPreviewPath)),
      `Diagram ${f} has ${d.markers.length} markers but missing markerPreviewPath: ${d.asset?.markerPreviewPath}`);
    if (d.asset?.markerPreviewPath && fs.existsSync(path.join(ROOT, d.asset.markerPreviewPath))) {
      previewsVerified++;
    }
  }
  for (const mk of (d.markers || [])) {
    totalMarkers++;
    check(structures.has(mk.structureId), `Diagram ${f} marker points to unknown structureId: ${mk.structureId}`);
    check(mk.x >= 0 && mk.x <= 1 && mk.y >= 0 && mk.y <= 1, `Diagram ${f} marker ${mk.structureId} out of [0,1] bounds`);
    if (!markersByStruct.has(mk.structureId)) markersByStruct.set(mk.structureId, []);
    markersByStruct.get(mk.structureId).push({ diagramId: d.diagramId, x: mk.x, y: mk.y });
  }
}

for (const [id, s] of structures) {
  const expected = markersByStruct.get(id) || [];
  const actual = s.diagramMarkers || [];
  check(expected.length === actual.length, `Backlink mismatch for ${id}: ${expected.length} in diagrams vs ${actual.length} in structure.diagramMarkers`);
  for (const e of expected) {
    const found = actual.find(a => a.diagramId === e.diagramId && Math.abs(a.x - e.x) < 1e-6 && Math.abs(a.y - e.y) < 1e-6);
    check(!!found, `Missing/mismatched backlink coordinate for ${id} on ${e.diagramId}`);
  }
}

// 4. Validate Miller 2D JSON, atlas-bundle.js, 16 SVG plates, and HTML location atlas
const miller = JSON.parse(fs.readFileSync(MILLER_PATH, 'utf8'));
global.window = {};
require(BUNDLE_PATH);
const bundle = window.ANATOROVE_BUNDLE;

check(miller.structures.length === 292, `Miller atlas structure count mismatch: ${miller.structures.length}`);
check(bundle.structures.length === 292, `Bundle structure count mismatch: ${bundle.structures.length}`);
check(bundle.diagrams.length === diagFiles.length, `Bundle diagram count mismatch: ${bundle.diagrams.length}`);
assert.deepEqual(miller.plates, bundle.miller2dPlates, 'Miller plates differ from atlas-bundle.js');

const bundleById = new Map(bundle.structures.map(s => [s.id, s]));
const millerById = new Map(miller.structures.map(s => [s.id, s]));
for (const [id, s] of structures) {
  const { _file, ...cleanS } = s;
  check(JSON.stringify(cleanS) === JSON.stringify(millerById.get(id)), `Miller JSON out of sync with structure file for ${id}`);
  check(JSON.stringify(cleanS) === JSON.stringify(bundleById.get(id)), `atlas-bundle.js out of sync with structure file for ${id}`);
}

let svgOccurrences = 0;
for (const plate of miller.plates) {
  const svgPath = path.join(ROOT, plate.svgRelativePath);
  check(fs.existsSync(svgPath), `Missing SVG plate: ${plate.svgRelativePath}`);
  const svg = fs.readFileSync(svgPath, 'utf8');
  check(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>') && svg.trim().endsWith('</svg>'), `SVG plate ${plate.code} invalid XML envelope`);
  check(svg.includes('function camera(target)') && svg.includes('function select(id)'), `SVG plate ${plate.code} missing embedded interaction script`);
  check(!BAD_PROSE_RE.test(svg), `SVG plate ${plate.code} contains prohibited draft/erroneous text`);
  const matches = [...svg.matchAll(/<g id="([^"]+)" class="anatomy-(?:structure|subpart)-node"[^>]*data-viewbox="([^"]+)"/g)];
  svgOccurrences += matches.length;
  check(matches.length === plate.structureCount + plate.specificPartCount, `SVG plate ${plate.code} node count mismatch: ${matches.length}`);
  const seenIds = new Set();
  for (const [, id, vbox] of matches) {
    check(!seenIds.has(id), `SVG plate ${plate.code} duplicate node ID: ${id}`);
    seenIds.add(id);
    check(structures.has(id) || partIds.has(id), `SVG plate ${plate.code} unknown target ID: ${id}`);
    const nums = vbox.split(/\s+/).map(Number);
    check(nums.length === 4 && !nums.some(Number.isNaN) && nums[2] > 0 && nums[3] > 0, `SVG plate ${plate.code} invalid viewBox for ${id}: ${vbox}`);
  }
}
check(svgOccurrences === 1343, `Expected 1343 total SVG interactive occurrences across 16 plates, got ${svgOccurrences}`);

const html = fs.readFileSync(HTML_PATH, 'utf8');
const sMarker = '<script id="atlas-data" type="application/json">';
const sIdx = html.indexOf(sMarker) + sMarker.length;
const eIdx = html.indexOf('</script>', sIdx);
const htmlData = JSON.parse(html.slice(sIdx, eIdx));
const htmlKeys = Object.keys(htmlData.atlas);
check(htmlKeys.length === 1270, `Expected 1270 entries in location HTML atlas, found ${htmlKeys.length}`);
for (const [id, entry] of Object.entries(htmlData.atlas)) {
  check(structures.has(id) || partIds.has(id), `HTML atlas unknown ID: ${id}`);
  check(structures.has(entry.p), `HTML atlas entry ${id} references unknown parent ${entry.p}`);
  check(!BAD_PROSE_RE.test(entry.n) && !BAD_PROSE_RE.test(entry.d), `HTML atlas entry ${id} contains prohibited text`);
}

// Report summary
const mappedBones = [...structures.values()].filter(s => s.id.startsWith('canis.bone.') && (s.diagramMarkers?.length || 0) > 0).length;
const mappedMuscles = [...structures.values()].filter(s => s.id.startsWith('canis.muscle.') && (s.diagramMarkers?.length || 0) > 0).length;
const mappedJoints = [...structures.values()].filter(s => s.id.startsWith('canis.joint.') && (s.diagramMarkers?.length || 0) > 0).length;
const draftCount = [...structures.values()].filter(s => s.reviewStatus === 'draft_pending_veterinary_review').length;

console.log('=== ANATOROVE ATLAS VALIDATION SUMMARY ===');
console.log(`Structures: ${structures.size} (${boneCount} bones, ${muscleCount} muscles, ${jointCount} joints)`);
console.log(`Specific subparts: ${partIds.size} | Total 16-plate SVG occurrences: ${svgOccurrences} | HTML atlas targets: ${htmlKeys.length}`);
console.log(`2D raster/SVG diagram pins: ${totalMarkers} across ${diagFiles.length} manifests (${mappedBones}/${boneCount} bones, ${mappedMuscles}/${muscleCount} muscles, ${mappedJoints}/${jointCount} joints)`);
console.log(`2D asset checks: ${previewsVerified}/${diagFiles.length} marker previews verified | ${quizCleanVerified} quiz-clean plate links verified at exact widthPx x heightPx`);
console.log(`Review tracking (separate from schema validation):`);
console.log(`  - Structures still marked draft_pending_veterinary_review: ${draftCount}/${structures.size}`);
console.log(`  - Bones with explicit reviewFlags: ${bonesWithFlags}/${boneCount}`);
console.log(`  - Muscles with explicit reviewFlags: ${musclesWithFlags}/${muscleCount}`);
console.log(`  - Muscles with null origin/insertion (honestly unverified): ${musclesMissingOI.length} (${musclesMissingOI.join(', ')})`);

if (errors.length > 0) {
  console.error(`\nFAILED with ${errors.length} error(s):`);
  for (const err of errors.slice(0, 30)) console.error(' -', err);
  process.exit(1);
} else {
  console.log('\nALL DATA CONSISTENCY & 2D SYNCHRONIZATION CHECKS PASSED (0 errors).');
}
