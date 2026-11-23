"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { SpecimenBundle } from "@/domain/anatomy/specimenTypes";
import type { AtlasDataset } from "@/domain/anatomy/types";
import {
  idbGetIssueReports,
  idbGetPracticeSessions,
  idbSaveIssueReport,
  idbSavePracticeSession,
  type LocalIssueReport,
  type PracticeSessionRecord,
} from "./db";
import {
  auditAllStoredPacks,
  buildDatasetFromVerifiedPacks,
  downloadStudyPack,
  findSpecimenInVerifiedPacks,
  getStorageOverview,
  removeStudyPack,
  type AuditedPackState,
  type PackDownloadProgress,
  type StorageOverview,
} from "./packManager";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface OfflineAtlasContextValue {
  dataset: AtlasDataset;
  isOfflineMode: boolean;
  isOnline: boolean;
  offlineFallbackAvailable: boolean;
  offlineDiagramIds: Set<string>;
  packStates: Map<string, AuditedPackState>;
  activeDownloads: Map<string, PackDownloadProgress>;
  packErrors: Map<string, string>;
  storageOverview: StorageOverview;
  practiceHistory: PracticeSessionRecord[];
  issueReports: LocalIssueReport[];
  swRegistered: boolean;
  swStatusMessage: string;
  installPromptAvailable: boolean;
  isStandaloneInstalled: boolean;
  triggerInstallApp: () => Promise<"accepted" | "dismissed" | "unavailable">;
  downloadPack: (packId: string) => Promise<void>;
  removePack: (packId: string) => Promise<void>;
  refreshOfflineAudit: () => Promise<void>;
  getOfflineSpecimenBundle: (structureId: string) => SpecimenBundle | null;
  recordPracticeSession: (
    session: Omit<PracticeSessionRecord, "sessionId" | "completedAt" | "wasOffline">
  ) => Promise<void>;
  submitLocalIssueReport: (
    structureId: string,
    diagramId: string | null,
    note: string
  ) => Promise<void>;
}

const OfflineAtlasContext = createContext<OfflineAtlasContextValue | null>(null);

export function OfflineAtlasProvider({
  initialDataset,
  children,
}: {
  initialDataset: AtlasDataset;
  children: React.ReactNode;
}) {
  const [liveDataset, setLiveDataset] = useState<AtlasDataset>(initialDataset);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [packStates, setPackStates] = useState<Map<string, AuditedPackState>>(
    () => new Map()
  );
  const [activeDownloads, setActiveDownloads] = useState<
    Map<string, PackDownloadProgress>
  >(() => new Map());
  const [packErrors, setPackErrors] = useState<Map<string, string>>(() => new Map());
  const [storageOverview, setStorageOverview] = useState<StorageOverview>({
    supported: false,
    cacheApiSupported: false,
    secureContext: false,
    browserUsageBytes: null,
    browserQuotaBytes: null,
    verifiedPacksBytes: 0,
    verifiedPacksCount: 0,
  });
  const [practiceHistory, setPracticeHistory] = useState<PracticeSessionRecord[]>([]);
  const [issueReports, setIssueReports] = useState<LocalIssueReport[]>([]);
  const [swRegistered, setSwRegistered] = useState<boolean>(false);
  const [swStatusMessage, setSwStatusMessage] = useState<string>(
    "Checking service worker support..."
  );
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandaloneInstalled, setIsStandaloneInstalled] = useState<boolean>(false);

  const refreshOfflineAudit = useCallback(async () => {
    try {
      const audited = await auditAllStoredPacks(liveDataset.packs);
      setPackStates(audited);
      const storage = await getStorageOverview(audited);
      setStorageOverview(storage);
    } catch {
      // Keep UI safe if IndexedDB or Cache API is restricted
    }
  }, [liveDataset.packs]);

  useEffect(() => {
    setLiveDataset(initialDataset);
  }, [initialDataset]);

  // Monitor network state, standalone display mode, beforeinstallprompt, and Service Worker
  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsOnline(window.navigator.onLine);
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandaloneInstalled(standalone);

    const handleOnline = () => {
      setIsOnline(true);
      // Re-fetch latest catalog silently when reconnecting
      fetch("/api/atlas", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: AtlasDataset | null) => {
          if (data && Array.isArray(data.structures)) {
            setLiveDataset(data);
          }
        })
        .catch(() => {});
    };
    const handleOffline = () => setIsOnline(false);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsStandaloneInstalled(true);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);

    // Register Service Worker only in secure contexts
    if (!window.isSecureContext) {
      setSwRegistered(false);
      setSwStatusMessage(
        "Plain HTTP origin detected. Service worker & PWA install require HTTPS or localhost."
      );
    } else if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          setSwRegistered(true);
          setSwStatusMessage(
            reg.active
              ? "Offline shell service worker active."
              : "Offline shell service worker registered."
          );
        })
        .catch((err) => {
          setSwRegistered(false);
          setSwStatusMessage(
            `Service worker registration failed: ${err instanceof Error ? err.message : String(err)}`
          );
        });
    } else {
      setSwRegistered(false);
      setSwStatusMessage("This browser does not support service workers.");
    }

    // Load local practice progress and issue reports
    idbGetPracticeSessions()
      .then(setPracticeHistory)
      .catch(() => {});
    idbGetIssueReports()
      .then(setIssueReports)
      .catch(() => {});

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    refreshOfflineAudit();
  }, [refreshOfflineAudit]);

  const offlineDataset = useMemo(
    () => buildDatasetFromVerifiedPacks(packStates),
    [packStates]
  );

  const offlineDiagramIds = useMemo(() => {
    const ids = new Set<string>();
    for (const state of packStates.values()) {
      if (
        (state.status === "available_offline" || state.status === "update_available") &&
        state.storedRecord
      ) {
        for (const d of state.storedRecord.payload.diagrams) {
          ids.add(d.diagramId);
        }
      }
    }
    return ids;
  }, [packStates]);

  const isOfflineMode = !isOnline;
  const activeDataset =
    isOfflineMode && offlineDataset ? offlineDataset : liveDataset;

  const downloadPack = useCallback(
    async (packId: string) => {
      setPackErrors((prev) => {
        const next = new Map(prev);
        next.delete(packId);
        return next;
      });
      setActiveDownloads((prev) => {
        const next = new Map(prev);
        next.set(packId, {
          packId,
          phase: "fetching_manifest",
          loadedBytes: 0,
          totalBytes: 1,
          completedAssets: 0,
          totalAssets: 0,
        });
        return next;
      });

      try {
        await downloadStudyPack(packId, (progress) => {
          setActiveDownloads((prev) => {
            const next = new Map(prev);
            next.set(packId, progress);
            return next;
          });
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Download failed unexpectedly.";
        setPackErrors((prev) => {
          const next = new Map(prev);
          next.set(packId, message);
          return next;
        });
      } finally {
        setActiveDownloads((prev) => {
          const next = new Map(prev);
          next.delete(packId);
          return next;
        });
        await refreshOfflineAudit();
      }
    },
    [refreshOfflineAudit]
  );

  const removePack = useCallback(
    async (packId: string) => {
      setPackErrors((prev) => {
        const next = new Map(prev);
        next.delete(packId);
        return next;
      });
      await removeStudyPack(packId);
      await refreshOfflineAudit();
    },
    [refreshOfflineAudit]
  );

  const triggerInstallApp = useCallback(async () => {
    if (!deferredInstallPrompt) return "unavailable" as const;
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredInstallPrompt(null);
    }
    return choice.outcome;
  }, [deferredInstallPrompt]);

  const recordPracticeSession = useCallback(
    async (
      session: Omit<PracticeSessionRecord, "sessionId" | "completedAt" | "wasOffline">
    ) => {
      const record: PracticeSessionRecord = {
        ...session,
        sessionId: `prac-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        completedAt: new Date().toISOString(),
        wasOffline: !window.navigator.onLine,
      };
      await idbSavePracticeSession(record);
      setPracticeHistory((prev) => [record, ...prev].slice(0, 50));
    },
    []
  );

  const submitLocalIssueReport = useCallback(
    async (structureId: string, diagramId: string | null, note: string) => {
      const report: LocalIssueReport = {
        reportId: `issue-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        structureId,
        diagramId,
        note: note.trim(),
        createdAt: new Date().toISOString(),
      };
      await idbSaveIssueReport(report);
      setIssueReports((prev) => [report, ...prev]);
    },
    []
  );

  const getOfflineSpecimenBundle = useCallback(
    (structureId: string): SpecimenBundle | null =>
      findSpecimenInVerifiedPacks(packStates, structureId),
    [packStates]
  );

  const value = useMemo<OfflineAtlasContextValue>(
    () => ({
      dataset: activeDataset,
      isOfflineMode,
      isOnline,
      offlineFallbackAvailable: Boolean(offlineDataset),
      offlineDiagramIds,
      packStates,
      activeDownloads,
      packErrors,
      storageOverview,
      practiceHistory,
      issueReports,
      swRegistered,
      swStatusMessage,
      installPromptAvailable: Boolean(deferredInstallPrompt),
      isStandaloneInstalled,
      triggerInstallApp,
      downloadPack,
      removePack,
      refreshOfflineAudit,
      getOfflineSpecimenBundle,
      recordPracticeSession,
      submitLocalIssueReport,
    }),
    [
      activeDataset,
      isOfflineMode,
      isOnline,
      offlineDataset,
      offlineDiagramIds,
      packStates,
      activeDownloads,
      packErrors,
      storageOverview,
      practiceHistory,
      issueReports,
      swRegistered,
      swStatusMessage,
      deferredInstallPrompt,
      isStandaloneInstalled,
      triggerInstallApp,
      downloadPack,
      removePack,
      refreshOfflineAudit,
      getOfflineSpecimenBundle,
      recordPracticeSession,
      submitLocalIssueReport,
    ]
  );

  return (
    <OfflineAtlasContext.Provider value={value}>
      {children}
    </OfflineAtlasContext.Provider>
  );
}

export function useOfflineAtlas(): OfflineAtlasContextValue {
  const ctx = useContext(OfflineAtlasContext);
  if (!ctx) {
    throw new Error("useOfflineAtlas must be used inside OfflineAtlasProvider.");
  }
  return ctx;
}

export function useOptionalOfflineAtlas(): OfflineAtlasContextValue | null {
  return useContext(OfflineAtlasContext);
}
