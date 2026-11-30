import type { StudyPackPayload } from "@/domain/anatomy/types";

export const OFFLINE_DB_NAME = "anatorove-offline-db";
export const OFFLINE_DB_VERSION = 1;
export const PACK_SCHEMA_VERSION = "1.1.0";

export type StoredPackStatus =
  | "available_offline"
  | "incomplete"
  | "incompatible";

export interface StoredPackRecord {
  packId: string;
  schemaVersion: string;
  version: string;
  contentHash: string;
  cacheName: string;
  status: StoredPackStatus;
  downloadedAt: string;
  verifiedAt: string;
  totalBytes: number;
  requiredAssetUrls: string[];
  payload: StudyPackPayload;
}

export interface PracticeSessionRecord {
  sessionId: string;
  mode?: "identification" | "exam";
  diagramId: string;
  diagramTitle: string;
  score: number;
  total: number;
  missedStructureIds: string[];
  completedAt: string;
  wasOffline: boolean;
  elapsedSeconds?: number;
  systemFilter?: string;
  regionFilter?: string;
  difficulty?: string;
}

export interface LocalIssueReport {
  reportId: string;
  structureId: string;
  diagramId: string | null;
  note: string;
  createdAt: string;
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error("IndexedDB is not available in this browser environment."));
  }

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("packs")) {
        db.createObjectStore("packs", { keyPath: "packId" });
      }
      if (!db.objectStoreNames.contains("practiceProgress")) {
        const store = db.createObjectStore("practiceProgress", {
          keyPath: "sessionId",
        });
        store.createIndex("completedAt", "completedAt", { unique: false });
      }
      if (!db.objectStoreNames.contains("issueReports")) {
        db.createObjectStore("issueReports", { keyPath: "reportId" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open anatoRove offline database."));
  });
}

function runTx<T>(
  storeName: "packs" | "practiceProgress" | "issueReports",
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () =>
          reject(req.error ?? new Error(`IndexedDB request failed on ${storeName}`));
        tx.oncomplete = () => db.close();
        tx.onerror = () => db.close();
      })
  );
}

export async function idbGetAllPacks(): Promise<StoredPackRecord[]> {
  if (!isIndexedDbAvailable()) return [];
  return runTx("packs", "readonly", (store) => store.getAll());
}

export async function idbGetPack(packId: string): Promise<StoredPackRecord | undefined> {
  if (!isIndexedDbAvailable()) return undefined;
  return runTx("packs", "readonly", (store) => store.get(packId));
}

export async function idbPutPack(record: StoredPackRecord): Promise<void> {
  await runTx("packs", "readwrite", (store) => store.put(record));
}

export async function idbDeletePack(packId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await runTx("packs", "readwrite", (store) => store.delete(packId));
}

export async function idbSavePracticeSession(
  record: PracticeSessionRecord
): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await runTx("practiceProgress", "readwrite", (store) => store.put(record));
}

export async function idbGetPracticeSessions(): Promise<PracticeSessionRecord[]> {
  if (!isIndexedDbAvailable()) return [];
  const all = await runTx<PracticeSessionRecord[]>(
    "practiceProgress",
    "readonly",
    (store) => store.getAll()
  );
  return all.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
}

export async function idbSaveIssueReport(report: LocalIssueReport): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await runTx("issueReports", "readwrite", (store) => store.put(report));
}

export async function idbGetIssueReports(): Promise<LocalIssueReport[]> {
  if (!isIndexedDbAvailable()) return [];
  const all = await runTx<LocalIssueReport[]>("issueReports", "readonly", (store) =>
    store.getAll()
  );
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
