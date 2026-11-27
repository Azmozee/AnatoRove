"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BODY_REGION_OPTIONS } from "@/domain/anatomy/regions";
import type {
  AnatomyStructure,
  BodyRegionCategory,
  StructureType,
} from "@/domain/anatomy/types";
import { countStructuresByType, filterStructures } from "../atlasNavigation";
import { SearchIcon } from "./BrandIcons";

interface StructureIndexProps {
  structures: AnatomyStructure[];
  selectedStructureId: string | null;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  systemFilter: "all" | StructureType;
  onSystemFilterChange: (system: "all" | StructureType) => void;
  regionFilter: BodyRegionCategory;
  onRegionFilterChange: (region: BodyRegionCategory) => void;
  mappedOnly: boolean;
  onMappedOnlyChange: (v: boolean) => void;
  onSelectStructure: (structure: AnatomyStructure) => void;
  scrollMemoryKey?: string;
}

const listScrollMemory = new Map<string, number>();

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export const StructureIndex = React.memo(function StructureIndex({
  structures,
  selectedStructureId,
  searchQuery,
  onSearchQueryChange,
  systemFilter,
  onSystemFilterChange,
  regionFilter,
  onRegionFilterChange,
  mappedOnly,
  onMappedOnlyChange,
  onSelectStructure,
  scrollMemoryKey,
}: StructureIndexProps) {
  const listRef = useRef<HTMLUListElement | null>(null);

  const counts = useMemo(() => countStructuresByType(structures), [structures]);

  const filtered = useMemo(
    () =>
      filterStructures(structures, {
        query: searchQuery,
        systemFilter,
        regionFilter,
        mappedOnly,
      }),
    [structures, searchQuery, systemFilter, regionFilter, mappedOnly]
  );

  // Restore saved scroll position when remounting a keyed list (e.g., mobile drawer)
  useIsomorphicLayoutEffect(() => {
    if (!scrollMemoryKey || !listRef.current) return;
    const saved = listScrollMemory.get(scrollMemoryKey);
    if (typeof saved === "number" && saved > 0) {
      listRef.current.scrollTop = saved;
    }
  }, [scrollMemoryKey]);

  // Reset list scroll to top when active filters change (skip initial mount)
  const filterKey = `${searchQuery}\0${systemFilter}\0${regionFilter}\0${mappedOnly ? "1" : "0"}`;
  const prevFilterKeyRef = useRef<string>(filterKey);
  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      const list = listRef.current;
      if (list) {
        list.scrollTop = 0;
        if (scrollMemoryKey) {
          listScrollMemory.set(scrollMemoryKey, 0);
        }
      }
    }
  }, [filterKey, scrollMemoryKey]);

  // Keep selected item visible inside the list without scrolling outer containers
  useEffect(() => {
    const list = listRef.current;
    if (!list || !selectedStructureId || list.offsetParent === null) return;

    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(selectedStructureId)
        : selectedStructureId.replace(/["\\]/g, "\\$&");
    const target = list.querySelector<HTMLElement>(
      `[data-structure-id="${escaped}"]`
    );
    if (!target) return;

    const listRect = list.getBoundingClientRect();
    const itemRect = target.getBoundingClientRect();
    const margin = 8;

    if (itemRect.top < listRect.top + margin) {
      list.scrollTop -= listRect.top + margin - itemRect.top;
    } else if (itemRect.bottom > listRect.bottom - margin) {
      list.scrollTop += itemRect.bottom - (listRect.bottom - margin);
    }
  }, [selectedStructureId]);

  return (
    <div className="ar-index" aria-label="Canine structure index">
      <div className="ar-index-header">
        <div className="ar-search-box">
          <span className="ar-search-icon" aria-hidden="true">
            <SearchIcon size={15} />
          </span>
          <input
            type="search"
            className="ar-search-input"
            placeholder="Search anatomical or common name..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            aria-label="Search canine structures by anatomical or common name"
            data-testid="structure-search-input"
          />
        </div>

        <div
          className="ar-filter-chips"
          role="group"
          aria-label="Filter by system"
        >
          {(
            [
              ["all", `All (${counts.all})`],
              ["bone", `Bones (${counts.bone})`],
              ["joint", `Joints (${counts.joint})`],
              ["muscle", `Muscles (${counts.muscle})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`ar-chip ${systemFilter === key ? "is-active" : ""}`}
              onClick={() => onSystemFilterChange(key)}
              aria-pressed={systemFilter === key}
            >
              {label}
            </button>
          ))}
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
          <span
            style={{
              fontSize: "11px",
              fontWeight: 600,
              color: "var(--atlas-muted)",
            }}
          >
            Body region
          </span>
          <select
            className="ar-region-select"
            value={regionFilter}
            onChange={(e) =>
              onRegionFilterChange(e.target.value as BodyRegionCategory)
            }
            aria-label="Filter by canine body region"
          >
            {BODY_REGION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <div className="ar-index-count-row">
          <span data-testid="structure-match-count">
            Showing {filtered.length} of {structures.length}
          </span>
          <label className="ar-index-toggle-label">
            <input
              type="checkbox"
              checked={mappedOnly}
              onChange={(e) => onMappedOnlyChange(e.target.checked)}
            />
            <span>Mapped in 2D only</span>
          </label>
        </div>
      </div>

      <ul
        ref={listRef}
        className="ar-index-list"
        role="listbox"
        aria-label="Matching structures"
        onScroll={(e) => {
          if (scrollMemoryKey) {
            listScrollMemory.set(scrollMemoryKey, e.currentTarget.scrollTop);
          }
        }}
      >
        {filtered.length === 0 ? (
          <li
            style={{
              padding: "18px 12px",
              textAlign: "center",
              fontSize: "13px",
              color: "var(--atlas-muted)",
            }}
          >
            No canine structures match your filter.
          </li>
        ) : (
          filtered.map((item) => {
            const isSelected = item.id === selectedStructureId;
            const mapped = item.diagramMarkers.length > 0;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`ar-index-item ${isSelected ? "is-selected" : ""}`}
                  onClick={() => onSelectStructure(item)}
                  data-testid="structure-list-item"
                  data-structure-id={item.id}
                >
                  <div className="ar-index-item-top">
                    <span className="ar-index-item-name">
                      {isSelected && (
                        <span className="ar-index-active-dot" aria-hidden="true" />
                      )}
                      <span>{item.name}</span>
                    </span>
                    <span className="ar-index-item-tags">
                      {mapped && (
                        <span
                          className="ar-map-tag is-mapped"
                          aria-label="Mapped on a 2D plate"
                        >
                          2D
                        </span>
                      )}
                      <span className={`ar-type-tag is-${item.type}`}>
                        {item.type}
                      </span>
                    </span>
                  </div>
                  <div className="ar-index-item-sub">
                    <span className="ar-index-item-region">
                      {item.commonName ? `${item.commonName} · ` : ""}
                      {item.bodyRegion}
                    </span>
                    {!mapped && (
                      <span
                        className="ar-map-tag is-unmapped"
                        aria-label="Card only"
                      >
                        Card
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
});
