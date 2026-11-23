"use client";

import { useEffect, useMemo, useState } from "react";
import type { SpecimenBundle } from "@/domain/anatomy/specimenTypes";
import {
  buildSpecimenApiUrl,
  findSpecimenInStoredPacks,
  readCachedSpecimenResponse,
  writeCachedSpecimenResponse,
} from "@/features/offline/packManager";
import { useOptionalOfflineAtlas } from "@/features/offline/useOfflineAtlas";

const specimenCache = new Map<string, SpecimenBundle>();

interface FetchResult {
  id: string;
  bundle: SpecimenBundle | null;
  error: string | null;
  isOfflineError: boolean;
}

async function resolveFromOfflineStores(
  structureId: string
): Promise<SpecimenBundle | null> {
  const fromPack = await findSpecimenInStoredPacks(structureId);
  if (fromPack) return fromPack;
  const fromCache = await readCachedSpecimenResponse(structureId);
  if (fromCache) return fromCache;
  return null;
}

export function useSpecimenBundle(structureId: string | null) {
  const offlineAtlas = useOptionalOfflineAtlas();
  const isOnline = offlineAtlas?.isOnline ?? true;
  const getOfflineSpecimenBundle = offlineAtlas?.getOfflineSpecimenBundle;

  const packBundle = useMemo(
    () =>
      structureId && getOfflineSpecimenBundle
        ? getOfflineSpecimenBundle(structureId)
        : null,
    [structureId, getOfflineSpecimenBundle]
  );

  const [result, setResult] = useState<FetchResult | null>(null);

  useEffect(() => {
    if (!structureId) return;

    if (packBundle) {
      specimenCache.set(structureId, packBundle);
      return;
    }

    if (specimenCache.has(structureId)) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      const browserOffline =
        !isOnline ||
        (typeof navigator !== "undefined" && navigator.onLine === false);

      // When offline, check IndexedDB packs & Cache Storage immediately without hitting the network.
      if (browserOffline) {
        const localBundle = await resolveFromOfflineStores(structureId);
        if (cancelled) return;
        if (localBundle) {
          specimenCache.set(structureId, localBundle);
          setResult({
            id: structureId,
            bundle: localBundle,
            error: null,
            isOfflineError: false,
          });
          return;
        }
        setResult({
          id: structureId,
          bundle: null,
          error:
            "Offline specimen diagrams are not cached for this structure yet.",
          isOfflineError: true,
        });
        return;
      }

      // Online: fetch from API, persist to Cache Storage for future offline reloads,
      // and fall back gracefully to local offline stores if the request drops or returns 503.
      let httpStatus: number | null = null;
      let fetchError: unknown = null;
      try {
        const res = await fetch(buildSpecimenApiUrl(structureId));
        httpStatus = res.status;
        if (res.ok) {
          const data = (await res.json()) as SpecimenBundle;
          if (cancelled) return;
          specimenCache.set(structureId, data);
          void writeCachedSpecimenResponse(structureId, data);
          setResult({
            id: structureId,
            bundle: data,
            error: null,
            isOfflineError: false,
          });
          return;
        }
        fetchError = new Error(`HTTP ${res.status}`);
      } catch (err) {
        fetchError = err;
      }

      const localBundle = await resolveFromOfflineStores(structureId);
      if (cancelled) return;
      if (localBundle) {
        specimenCache.set(structureId, localBundle);
        setResult({
          id: structureId,
          bundle: localBundle,
          error: null,
          isOfflineError: false,
        });
        return;
      }

      const offlineLike =
        httpStatus === 503 ||
        httpStatus === null ||
        (typeof navigator !== "undefined" && navigator.onLine === false);

      setResult({
        id: structureId,
        bundle: null,
        error: offlineLike
          ? "Offline specimen diagrams are not cached for this structure yet."
          : fetchError instanceof Error
            ? fetchError.message
            : "Failed to load specimen vector",
        isOfflineError: offlineLike,
      });
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [structureId, packBundle, isOnline]);

  const cached = structureId
    ? packBundle ?? specimenCache.get(structureId) ?? null
    : null;
  const current = result?.id === structureId ? result : null;
  const bundle = cached ?? current?.bundle ?? null;
  const error = cached ? null : current?.error ?? null;
  const isOfflineError = cached ? false : current?.isOfflineError ?? false;
  const loading = Boolean(structureId && !cached && !current);

  return { bundle, loading, error, isOfflineError };
}
