"use client";

import { useEffect, useState } from "react";
import type { SpecimenBundle } from "@/domain/anatomy/specimenArt";

const specimenCache = new Map<string, SpecimenBundle>();

interface FetchResult {
  id: string;
  bundle: SpecimenBundle | null;
  error: string | null;
}

export function useSpecimenBundle(structureId: string | null) {
  const [result, setResult] = useState<FetchResult | null>(null);

  useEffect(() => {
    if (!structureId || specimenCache.has(structureId)) {
      return;
    }

    let cancelled = false;

    fetch(`/api/specimens/${encodeURIComponent(structureId)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<SpecimenBundle>;
      })
      .then((data) => {
        if (cancelled) return;
        specimenCache.set(structureId, data);
        setResult({ id: structureId, bundle: data, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        setResult({
          id: structureId,
          bundle: null,
          error:
            err instanceof Error
              ? err.message
              : "Failed to load specimen vector",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [structureId]);

  const cached = structureId ? specimenCache.get(structureId) ?? null : null;
  const current = result?.id === structureId ? result : null;
  const bundle = cached ?? current?.bundle ?? null;
  const error = cached ? null : current?.error ?? null;
  const loading = Boolean(structureId && !cached && !current);

  return { bundle, loading, error };
}
