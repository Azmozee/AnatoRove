import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { loadAtlasDataset, loadStudyPackPayload } from "../src/domain/anatomy/loader";
import { getSpecimenBundle } from "../src/domain/anatomy/specimenArt";
import { PACK_SCHEMA_VERSION, type StoredPackRecord } from "../src/features/offline/db";
import {
  auditAllStoredPacks,
  buildDatasetFromVerifiedPacks,
  downloadStudyPack,
  findSpecimenInStoredPacks,
  findSpecimenInVerifiedPacks,
  readCachedSpecimenResponse,
  removeStudyPack,
  writeCachedSpecimenResponse,
} from "../src/features/offline/packManager";

// Minimal deterministic in-memory IndexedDB & CacheStorage mocks for Node unit testing
class FakeIDBRequest<T> {
  result!: T;
  error: Error | null = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  resolve(val: T) {
    this.result = val;
    queueMicrotask(() => this.onsuccess?.());
  }
}

function createMockIndexedDB() {
  const stores = new Map<string, Map<string, unknown>>([
    ["packs", new Map()],
    ["practiceProgress", new Map()],
    ["issueReports", new Map()],
  ]);

  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      return { createIndex: () => {} };
    },
    transaction: (storeName: string) => {
      const storeMap = stores.get(storeName)!;
      const tx = {
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        objectStore: () => ({
          getAll: () => {
            const req = new FakeIDBRequest<unknown[]>();
            req.resolve(Array.from(storeMap.values()));
            queueMicrotask(() => tx.oncomplete?.());
            return req;
          },
          get: (key: string) => {
            const req = new FakeIDBRequest<unknown>();
            req.resolve(storeMap.get(key));
            queueMicrotask(() => tx.oncomplete?.());
            return req;
          },
          put: (val: Record<string, unknown>) => {
            const key = String(val.packId ?? val.sessionId ?? val.reportId);
            storeMap.set(key, val);
            const req = new FakeIDBRequest<string>();
            req.resolve(key);
            queueMicrotask(() => tx.oncomplete?.());
            return req;
          },
          delete: (key: string) => {
            storeMap.delete(key);
            const req = new FakeIDBRequest<undefined>();
            req.resolve(undefined);
            queueMicrotask(() => tx.oncomplete?.());
            return req;
          },
        }),
      };
      return tx;
    },
    close: () => {},
  };

  return {
    stores,
    indexedDB: {
      open: () => {
        const req = new FakeIDBRequest<typeof db>();
        req.resolve(db);
        return req;
      },
    },
  };
}

function createMockCacheStorage() {
  const buckets = new Map<string, Map<string, Response>>();
  return {
    buckets,
    caches: {
      keys: async () => Array.from(buckets.keys()),
      open: async (name: string) => {
        if (!buckets.has(name)) buckets.set(name, new Map());
        const map = buckets.get(name)!;
        return {
          put: async (url: string, res: Response) => {
            map.set(url, res);
          },
          match: async (url: string) => {
            const hit = map.get(url);
            return hit ? hit.clone() : undefined;
          },
          delete: async (url: string) => map.delete(url),
        };
      },
      delete: async (name: string) => buckets.delete(name),
    },
  };
}

describe("Gate 5: Offline Study Pack Manager integrity & failure recovery", () => {
  const origWindow = globalThis.window;
  const origFetch = globalThis.fetch;
  let mockIdb: ReturnType<typeof createMockIndexedDB>;
  let mockCaches: ReturnType<typeof createMockCacheStorage>;
  let fetchedUrls: string[];
  let failOnUrl: string | null;
  let payloadOverrideHash: string | null;

  beforeEach(() => {
    mockIdb = createMockIndexedDB();
    mockCaches = createMockCacheStorage();
    fetchedUrls = [];
    failOnUrl = null;
    payloadOverrideHash = null;

    (globalThis as unknown as Record<string, unknown>).window = {
      indexedDB: mockIdb.indexedDB,
      caches: mockCaches.caches,
      isSecureContext: true,
    };

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      fetchedUrls.push(url);
      if (failOnUrl && url.includes(failOnUrl)) {
        return new Response("Simulated network drop", { status: 503 });
      }
      if (url.startsWith("/api/packs/")) {
        const packId = decodeURIComponent(url.replace("/api/packs/", ""));
        const payload = loadStudyPackPayload(packId, process.cwd());
        if (!payload) return new Response("Not found", { status: 404 });
        const finalPayload = payloadOverrideHash
          ? { ...payload, contentHash: payloadOverrideHash }
          : payload;
        return new Response(JSON.stringify(finalPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("/api/assets/diagrams/")) {
        return new Response(new Uint8Array([1, 2, 3, 4, 5, 6]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;
  });

  afterEach(() => {
    (globalThis as unknown as Record<string, unknown>).window = origWindow;
    globalThis.fetch = origFetch;
  });

  it("downloads ONLY the explicitly selected pack and marks it available_offline only after verifying all assets", async () => {
    const dataset = loadAtlasDataset(process.cwd());
    const record = await downloadStudyPack("canine-starter-5-bones");

    assert.equal(record.status, "available_offline");
    assert.equal(record.schemaVersion, PACK_SCHEMA_VERSION);
    assert.equal(record.requiredAssetUrls.length, 2, "Starter pack requires 2 files (plate + quiz-clean)");

    // Ensure other packs' assets were NOT automatically fetched
    assert.equal(fetchedUrls.length, 3, "Only 1 manifest + 2 pack assets should be downloaded");

    const audit = await auditAllStoredPacks(dataset.packs);
    assert.equal(audit.get("canine-starter-5-bones")?.status, "available_offline");
    assert.equal(audit.get("canine-myology-muscles")?.status, "not_downloaded");

    // Verify offline dataset builds solely from downloaded verified packs
    const offlineDataset = buildDatasetFromVerifiedPacks(audit);
    assert.ok(offlineDataset);
    assert.equal(offlineDataset.diagrams.length, 1);
    assert.equal(offlineDataset.structures.length, 5);
  });

  it("detects incomplete cache eviction and incompatible cached schemas honestly", async () => {
    const dataset = loadAtlasDataset(process.cwd());
    const record = await downloadStudyPack("canine-starter-5-bones");

    // Simulate cache eviction of 1 mandatory diagram asset
    const bucket = mockCaches.buckets.get(record.cacheName)!;
    bucket.delete(record.requiredAssetUrls[1]);

    const incompleteAudit = await auditAllStoredPacks(dataset.packs);
    const starterState = incompleteAudit.get("canine-starter-5-bones");
    assert.equal(starterState?.status, "incomplete");
    assert.equal(starterState?.missingAssetUrls.length, 1);
    // Incomplete pack must NOT feed offline dataset
    assert.equal(buildDatasetFromVerifiedPacks(incompleteAudit), null);

    // Simulate outdated incompatible schema in IndexedDB
    const stored = mockIdb.stores.get("packs")!.get("canine-starter-5-bones") as StoredPackRecord;
    mockIdb.stores.get("packs")!.set("canine-starter-5-bones", {
      ...stored,
      schemaVersion: "0.9.0-legacy",
    });
    const incompatibleAudit = await auditAllStoredPacks(dataset.packs);
    assert.equal(incompatibleAudit.get("canine-starter-5-bones")?.status, "incompatible");
  });

  it("preserves the previous verified pack intact when an interrupted update fails mid-download, and cleanly removes packs", async () => {
    const dataset = loadAtlasDataset(process.cwd());
    const v1 = await downloadStudyPack("canine-starter-5-bones");

    // Simulate server publishing a newer hash, but network drops on the 2nd asset
    payloadOverrideHash = "newhash999999999";
    failOnUrl = "quiz-clean";
    await assert.rejects(() => downloadStudyPack("canine-starter-5-bones"));

    // Previous v1 cache and IndexedDB record must still be completely intact!
    const remoteWithNewHash = dataset.packs.map((p) =>
      p.packId === "canine-starter-5-bones" ? { ...p, contentHash: "newhash999999999" } : p
    );
    const auditAfterFailedUpdate = await auditAllStoredPacks(remoteWithNewHash);
    const state = auditAfterFailedUpdate.get("canine-starter-5-bones");
    assert.equal(state?.status, "update_available");
    assert.equal(state?.storedRecord?.cacheName, v1.cacheName);
    assert.ok(buildDatasetFromVerifiedPacks(auditAfterFailedUpdate), "Previous complete pack remains usable offline");

    // Clean removal releases both IndexedDB and Cache Storage
    await removeStudyPack("canine-starter-5-bones");
    const auditAfterRemove = await auditAllStoredPacks(dataset.packs);
    assert.equal(auditAfterRemove.get("canine-starter-5-bones")?.status, "not_downloaded");
    assert.equal(mockCaches.buckets.size, 0);
  });

  it("resolves Explore parts specimen bundles offline with exact parity to online API and caches viewed specimens", async () => {
    const dataset = loadAtlasDataset(process.cwd());
    await downloadStudyPack("canine-starter-5-bones");

    const audit = await auditAllStoredPacks(dataset.packs);

    // Simulate going completely offline: network fetch throws / returns 503
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ offline: true }), { status: 503 })) as typeof fetch;

    const starterPayload = loadStudyPackPayload("canine-starter-5-bones", process.cwd());
    assert.ok(starterPayload?.specimenArchive, "Study pack payload must include compact specimenArchive");

    // Every structure in the downloaded pack resolves offline with exact parity to getSpecimenBundle()
    for (const struct of starterPayload.structures) {
      const expected = getSpecimenBundle(struct.id, process.cwd());
      assert.ok(expected, `Expected online bundle for ${struct.id}`);

      const fromVerified = findSpecimenInVerifiedPacks(audit, struct.id);
      assert.deepEqual(
        fromVerified,
        expected,
        `Verified pack offline bundle for ${struct.id} must match online API bundle exactly`
      );

      const fromIdb = await findSpecimenInStoredPacks(struct.id);
      assert.deepEqual(
        fromIdb,
        expected,
        `Direct IndexedDB offline bundle for ${struct.id} must match online API bundle exactly`
      );
    }

    // Structures from non-downloaded packs are NOT auto-included in starter pack
    assert.equal(findSpecimenInVerifiedPacks(audit, "canis.muscle.masseter"), null);

    // Individually viewed specimen cached in Cache Storage remains readable offline
    const masseterOnline = getSpecimenBundle("canis.muscle.masseter", process.cwd());
    assert.ok(masseterOnline);
    await writeCachedSpecimenResponse("canis.muscle.masseter", masseterOnline);
    const masseterOffline = await readCachedSpecimenResponse("canis.muscle.masseter");
    assert.deepEqual(masseterOffline, masseterOnline);

    // Removing the starter pack removes its offline specimen archive from pack lookups
    await removeStudyPack("canine-starter-5-bones");
    assert.equal(await findSpecimenInStoredPacks("canis.bone.humerus"), null);
  });
});
