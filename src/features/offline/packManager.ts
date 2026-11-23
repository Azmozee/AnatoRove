import {
  expandSpecimenFromArchive,
  type SpecimenBundle,
} from "@/domain/anatomy/specimenTypes";
import type {
  AnatomyDiagram,
  AnatomyStructure,
  AtlasDataset,
  StudyPackPayload,
  StudyPackSummary,
} from "@/domain/anatomy/types";
import {
  idbDeletePack,
  idbGetAllPacks,
  idbGetPack,
  idbPutPack,
  PACK_SCHEMA_VERSION,
  type StoredPackRecord,
} from "./db";

export const PACK_CACHE_PREFIX = "anatorove-pack-";
export const SPECIMEN_CACHE_NAME = "anatorove-specimens-v1";

export type PackEffectiveStatus =
  | "not_downloaded"
  | "downloading"
  | "available_offline"
  | "update_available"
  | "incomplete"
  | "incompatible"
  | "error";

export interface PackDownloadProgress {
  packId: string;
  phase: "fetching_manifest" | "downloading_assets" | "verifying";
  loadedBytes: number;
  totalBytes: number;
  completedAssets: number;
  totalAssets: number;
}

export interface AuditedPackState {
  packId: string;
  status: PackEffectiveStatus;
  storedRecord: StoredPackRecord | null;
  missingAssetUrls: string[];
  hasUpdate: boolean;
  remoteHash: string | null;
  errorMessage: string | null;
}

export interface StorageOverview {
  supported: boolean;
  cacheApiSupported: boolean;
  secureContext: boolean;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  verifiedPacksBytes: number;
  verifiedPacksCount: number;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isCacheStorageAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.caches !== "undefined";
}

export function buildPackCacheName(packId: string, contentHash: string): string {
  return `${PACK_CACHE_PREFIX}${packId}-${contentHash}`;
}

async function verifyAssetsInCache(
  cacheName: string,
  requiredUrls: string[]
): Promise<{ valid: boolean; missingUrls: string[] }> {
  if (!isCacheStorageAvailable()) {
    return { valid: false, missingUrls: [...requiredUrls] };
  }

  const cacheNames = await window.caches.keys();
  if (!cacheNames.includes(cacheName)) {
    return { valid: false, missingUrls: [...requiredUrls] };
  }

  const cache = await window.caches.open(cacheName);
  const missingUrls: string[] = [];

  for (const url of requiredUrls) {
    const res = await cache.match(url, { ignoreVary: true });
    if (!res || !res.ok) {
      missingUrls.push(url);
      continue;
    }
    const blob = await res.blob();
    if (blob.size <= 0) {
      missingUrls.push(url);
    }
  }

  return { valid: missingUrls.length === 0, missingUrls };
}

export async function auditAllStoredPacks(
  remotePacks?: StudyPackSummary[]
): Promise<Map<string, AuditedPackState>> {
  const remoteById = new Map((remotePacks ?? []).map((p) => [p.packId, p]));
  const storedList = await idbGetAllPacks();
  const storedById = new Map(storedList.map((r) => [r.packId, r]));

  const allPackIds = new Set<string>([
    ...remoteById.keys(),
    ...storedById.keys(),
  ]);

  const results = new Map<string, AuditedPackState>();

  for (const packId of allPackIds) {
    const stored = storedById.get(packId) ?? null;
    const remote = remoteById.get(packId) ?? null;

    if (!stored) {
      results.set(packId, {
        packId,
        status: "not_downloaded",
        storedRecord: null,
        missingAssetUrls: [],
        hasUpdate: false,
        remoteHash: remote?.contentHash ?? null,
        errorMessage: null,
      });
      continue;
    }

    if (stored.schemaVersion !== PACK_SCHEMA_VERSION) {
      results.set(packId, {
        packId,
        status: "incompatible",
        storedRecord: stored,
        missingAssetUrls: [],
        hasUpdate: Boolean(remote),
        remoteHash: remote?.contentHash ?? null,
        errorMessage: `Stored offline data uses schema v${stored.schemaVersion}, which is incompatible with v${PACK_SCHEMA_VERSION}. Re-download to refresh.`,
      });
      continue;
    }

    const integrity = await verifyAssetsInCache(
      stored.cacheName,
      stored.requiredAssetUrls
    );

    if (!integrity.valid) {
      results.set(packId, {
        packId,
        status: "incomplete",
        storedRecord: { ...stored, status: "incomplete" },
        missingAssetUrls: integrity.missingUrls,
        hasUpdate: Boolean(remote && remote.contentHash !== stored.contentHash),
        remoteHash: remote?.contentHash ?? null,
        errorMessage: `Incomplete offline pack: ${integrity.missingUrls.length} required diagram file(s) missing from device cache. Tap Retry to repair.`,
      });
      continue;
    }

    const hasUpdate = Boolean(remote && remote.contentHash !== stored.contentHash);
    results.set(packId, {
      packId,
      status: hasUpdate ? "update_available" : "available_offline",
      storedRecord: stored,
      missingAssetUrls: [],
      hasUpdate,
      remoteHash: remote?.contentHash ?? null,
      errorMessage: null,
    });
  }

  return results;
}

export async function downloadStudyPack(
  packId: string,
  onProgress?: (progress: PackDownloadProgress) => void
): Promise<StoredPackRecord> {
  if (!isCacheStorageAvailable()) {
    throw new Error(
      "Offline Cache Storage is unavailable in this browser context. Open anatoRove over HTTPS or localhost to download offline packs."
    );
  }

  const existingBefore = await idbGetPack(packId);

  onProgress?.({
    packId,
    phase: "fetching_manifest",
    loadedBytes: 0,
    totalBytes: 1,
    completedAssets: 0,
    totalAssets: 0,
  });

  const manifestRes = await fetch(`/api/packs/${encodeURIComponent(packId)}`, {
    cache: "no-store",
  });
  if (!manifestRes.ok) {
    throw new Error(
      `Could not fetch study pack manifest (HTTP ${manifestRes.status}). Check your connection and retry.`
    );
  }

  const payload = (await manifestRes.json()) as StudyPackPayload;
  if (!payload || !Array.isArray(payload.requiredAssets) || !Array.isArray(payload.diagrams)) {
    throw new Error("Received an invalid study pack payload from the server.");
  }

  // Proactive storage quota check when supported
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (
        typeof est.quota === "number" &&
        typeof est.usage === "number" &&
        est.quota - est.usage < payload.totalBytes * 1.2
      ) {
        throw new Error(
          `Not enough device storage available for this pack (${formatBytes(payload.totalBytes)} required, ${formatBytes(Math.max(0, est.quota - est.usage))} free). Remove an unused pack or free storage and retry.`
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Not enough device storage")) {
        throw err;
      }
    }
  }

  const stagingCacheName = buildPackCacheName(packId, payload.contentHash);
  const cache = await window.caches.open(stagingCacheName);

  const totalAssets = payload.requiredAssets.length;
  const totalBytes = Math.max(payload.assetsBytes, 1);
  let loadedBytes = 0;

  try {
    for (let i = 0; i < totalAssets; i++) {
      const asset = payload.requiredAssets[i];
      onProgress?.({
        packId,
        phase: "downloading_assets",
        loadedBytes,
        totalBytes,
        completedAssets: i,
        totalAssets,
      });

      const assetRes = await fetch(asset.url, { cache: "no-store" });
      if (!assetRes.ok) {
        throw new Error(
          `Failed to download diagram asset (${asset.url}, HTTP ${assetRes.status}).`
        );
      }

      const blob = await assetRes.blob();
      if (blob.size <= 0) {
        throw new Error(`Downloaded asset ${asset.url} was empty.`);
      }

      const headers = new Headers(assetRes.headers);
      if (!headers.get("Content-Type")) {
        headers.set("Content-Type", asset.mimeType);
      }
      const cacheResponse = new Response(blob, {
        status: 200,
        statusText: "OK",
        headers,
      });

      await cache.put(asset.url, cacheResponse);
      loadedBytes += blob.size || asset.sizeBytes;

      onProgress?.({
        packId,
        phase: "downloading_assets",
        loadedBytes: Math.min(loadedBytes, totalBytes),
        totalBytes,
        completedAssets: i + 1,
        totalAssets,
      });
    }

    onProgress?.({
      packId,
      phase: "verifying",
      loadedBytes: totalBytes,
      totalBytes,
      completedAssets: totalAssets,
      totalAssets,
    });

    const requiredAssetUrls = payload.requiredAssets.map((a) => a.url);
    const verification = await verifyAssetsInCache(stagingCacheName, requiredAssetUrls);
    if (!verification.valid) {
      throw new Error(
        `Verification failed: ${verification.missingUrls.length} required file(s) could not be confirmed in offline cache.`
      );
    }

    const now = new Date().toISOString();
    const record: StoredPackRecord = {
      packId,
      schemaVersion: PACK_SCHEMA_VERSION,
      version: payload.version,
      contentHash: payload.contentHash,
      cacheName: stagingCacheName,
      status: "available_offline",
      downloadedAt: now,
      verifiedAt: now,
      totalBytes: payload.totalBytes,
      requiredAssetUrls,
      payload,
    };

    // Atomic commit to IndexedDB only after all assets verify
    await idbPutPack(record);

    // Clean up obsolete previous cache versions for this pack after commit
    const allCacheNames = await window.caches.keys();
    await Promise.all(
      allCacheNames
        .filter(
          (name) =>
            name.startsWith(`${PACK_CACHE_PREFIX}${packId}-`) &&
            name !== stagingCacheName
        )
        .map((name) => window.caches.delete(name))
    );

    return record;
  } catch (err) {
    // Keep any previously complete pack intact; clean up incomplete staging cache if it wasn't the previous valid cache
    if (!existingBefore || existingBefore.cacheName !== stagingCacheName) {
      await window.caches.delete(stagingCacheName).catch(() => {});
    }

    if (err instanceof DOMException && err.name === "QuotaExceededError") {
      throw new Error(
        "Device storage is full. Remove another downloaded pack or free space on your device, then retry."
      );
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function removeStudyPack(packId: string): Promise<void> {
  await idbDeletePack(packId);
  if (isCacheStorageAvailable()) {
    const names = await window.caches.keys();
    await Promise.all(
      names
        .filter((name) => name.startsWith(`${PACK_CACHE_PREFIX}${packId}-`))
        .map((name) => window.caches.delete(name))
    );
  }
}

export async function getStorageOverview(
  auditedMap: Map<string, AuditedPackState>
): Promise<StorageOverview> {
  const secureContext =
    typeof window !== "undefined" ? Boolean(window.isSecureContext) : false;
  const cacheApiSupported = isCacheStorageAvailable();

  let verifiedPacksBytes = 0;
  let verifiedPacksCount = 0;
  for (const state of auditedMap.values()) {
    if (
      (state.status === "available_offline" || state.status === "update_available") &&
      state.storedRecord
    ) {
      verifiedPacksBytes += state.storedRecord.totalBytes;
      verifiedPacksCount += 1;
    }
  }

  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;
  let supported = false;

  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      browserUsageBytes = typeof est.usage === "number" ? est.usage : null;
      browserQuotaBytes = typeof est.quota === "number" ? est.quota : null;
      supported = browserUsageBytes !== null || browserQuotaBytes !== null;
    } catch {
      supported = false;
    }
  }

  return {
    supported,
    cacheApiSupported,
    secureContext,
    browserUsageBytes,
    browserQuotaBytes,
    verifiedPacksBytes,
    verifiedPacksCount,
  };
}

export function buildSpecimenApiUrl(structureId: string): string {
  return `/api/specimens/${encodeURIComponent(structureId)}`;
}

/**
 * Synchronously resolves an isolated 2D specimen bundle from already-audited
 * verified offline study packs in memory.
 */
export function findSpecimenInVerifiedPacks(
  auditedMap: Map<string, AuditedPackState>,
  structureId: string
): SpecimenBundle | null {
  for (const state of auditedMap.values()) {
    if (
      (state.status === "available_offline" || state.status === "update_available") &&
      state.storedRecord?.payload.specimenArchive
    ) {
      const bundle = expandSpecimenFromArchive(
        state.storedRecord.payload.specimenArchive,
        structureId
      );
      if (bundle) return bundle;
    }
  }
  return null;
}

/**
 * Directly checks IndexedDB stored packs for an offline specimen bundle.
 * Used as an async fallback if a component mounts before OfflineAtlasProvider's
 * initial audit completes.
 */
export async function findSpecimenInStoredPacks(
  structureId: string
): Promise<SpecimenBundle | null> {
  try {
    const storedList = await idbGetAllPacks();
    for (const record of storedList) {
      if (record.schemaVersion !== PACK_SCHEMA_VERSION) continue;
      if (!record.payload?.specimenArchive) continue;
      const bundle = expandSpecimenFromArchive(
        record.payload.specimenArchive,
        structureId
      );
      if (bundle) return bundle;
    }
  } catch {
    // Ignore IndexedDB unavailability in restricted contexts
  }
  return null;
}

/**
 * Reads a previously viewed specimen bundle from Cache Storage (works even
 * before the Service Worker takes control or on browsers with SW quirks).
 */
export async function readCachedSpecimenResponse(
  structureId: string
): Promise<SpecimenBundle | null> {
  if (!isCacheStorageAvailable()) return null;
  try {
    const url = buildSpecimenApiUrl(structureId);
    const cache = await window.caches.open(SPECIMEN_CACHE_NAME);
    const match = await cache.match(url, { ignoreVary: true });
    if (!match || !match.ok) return null;
    const data = (await match.json()) as SpecimenBundle;
    if (data && data.structureId === structureId) {
      return data;
    }
  } catch {
    // Ignore malformed or restricted cache entries
  }
  return null;
}

/**
 * Stores a specimen bundle fetched online into Cache Storage so reopening it
 * offline works on all devices without needing to re-fetch from the network.
 */
export async function writeCachedSpecimenResponse(
  structureId: string,
  bundle: SpecimenBundle
): Promise<void> {
  if (!isCacheStorageAvailable()) return;
  try {
    const url = buildSpecimenApiUrl(structureId);
    const cache = await window.caches.open(SPECIMEN_CACHE_NAME);
    const res = new Response(JSON.stringify(bundle), {
      status: 200,
      statusText: "OK",
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
    await cache.put(url, res);
  } catch {
    // Never fail specimen rendering if Cache Storage quota is tight
  }
}

export function buildDatasetFromVerifiedPacks(
  auditedMap: Map<string, AuditedPackState>
): AtlasDataset | null {
  const structureById = new Map<string, AnatomyStructure>();
  const diagramById = new Map<string, AnatomyDiagram>();
  const packSummaries: StudyPackSummary[] = [];

  for (const state of auditedMap.values()) {
    if (
      (state.status === "available_offline" || state.status === "update_available") &&
      state.storedRecord
    ) {
      const { payload } = state.storedRecord;
      const { diagrams: _d, structures: _s, generatedAt: _g, ...summary } = payload;
      void _d;
      void _s;
      void _g;
      packSummaries.push(summary);
      for (const d of payload.diagrams) {
        if (!diagramById.has(d.diagramId)) diagramById.set(d.diagramId, d);
      }
      for (const s of payload.structures) {
        if (!structureById.has(s.id)) structureById.set(s.id, s);
      }
    }
  }

  if (diagramById.size === 0 && structureById.size === 0) {
    return null;
  }

  const structures = Array.from(structureById.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const diagrams = Array.from(diagramById.values());
  const bones = structures.filter((s) => s.type === "bone");
  const joints = structures.filter((s) => s.type === "joint");
  const muscles = structures.filter((s) => s.type === "muscle");
  const mappedDiagramIds = new Set(diagrams.map((d) => d.diagramId));

  // Filter each structure's diagramMarkers to diagrams available offline right now
  const offlineStructures = structures.map((s) => ({
    ...s,
    diagramMarkers: s.diagramMarkers.filter((m) => mappedDiagramIds.has(m.diagramId)),
  }));

  const mappedBones = offlineStructures.filter(
    (s) => s.type === "bone" && s.diagramMarkers.length > 0
  );
  const mappedJoints = offlineStructures.filter(
    (s) => s.type === "joint" && s.diagramMarkers.length > 0
  );
  const mappedMuscles = offlineStructures.filter(
    (s) => s.type === "muscle" && s.diagramMarkers.length > 0
  );
  const totalMarkerPlacements = diagrams.reduce((sum, d) => sum + d.markers.length, 0);
  const mappedUnique = mappedBones.length + mappedJoints.length + mappedMuscles.length;

  return {
    generatedAt: new Date().toISOString(),
    datasetVersion: "offline-local",
    contentHash: "offline-packs",
    species: {
      id: "canis_lupus_familiaris",
      scientificName: "Canis lupus familiaris",
      commonName: "Domestic dog",
    },
    structures: offlineStructures,
    diagrams,
    millerPlates: [],
    packs: packSummaries,
    inventory: {
      totalUniqueStructures: offlineStructures.length,
      bonesCount: bones.length,
      jointsCount: joints.length,
      musclesCount: muscles.length,
      specificPartsCount: offlineStructures.reduce(
        (sum, s) => sum + s.specificParts.length,
        0
      ),
      activeDiagramViewsCount: diagrams.length,
      totalMarkerPlacements,
      mappedUniqueStructures: mappedUnique,
      mappedBonesCount: mappedBones.length,
      mappedJointsCount: mappedJoints.length,
      mappedMusclesCount: mappedMuscles.length,
      unmappedStructuresCount: offlineStructures.length - mappedUnique,
      reviewedCount: offlineStructures.filter((s) => s.isVeterinaryReviewed).length,
      draftPendingReviewCount: offlineStructures.filter((s) => !s.isVeterinaryReviewed)
        .length,
      disputedClaimsCount: offlineStructures.filter((s) => s.hasDisputedClaims).length,
      missingSourcesCount: offlineStructures.filter((s) => !s.hasTraceableSource).length,
      quizCleanPlatesCount: diagrams.filter((d) => Boolean(d.quizCleanImageUrl)).length,
    },
    validation: {
      passed: true,
      errorCount: 0,
      warningCount: 0,
      issues: [],
    },
  };
}
