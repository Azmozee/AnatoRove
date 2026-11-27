"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import { useTheme } from "@/features/theme/ThemeProvider";
import {
  AtlasIcon,
  BodyMapIcon,
  BrandMarkIcon,
  DownloadsIcon,
  HomeIcon,
  MoonIcon,
  PracticeIcon,
  SearchIcon,
  SunIcon,
  WifiOffIcon,
} from "./BrandIcons";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: HomeIcon },
  { href: "/atlas", label: "Atlas", icon: AtlasIcon },
  { href: "/body-map", label: "Body map", icon: BodyMapIcon },
  { href: "/practice", label: "Practice", icon: PracticeIcon },
  { href: "/downloads", label: "Downloads", icon: DownloadsIcon },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { dataset, isOnline, offlineFallbackAvailable, storageOverview } =
    useOfflineAtlas();
  const { theme, mounted, setTheme } = useTheme();

  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      } else if (e.key === "Escape" && quickSearchOpen) {
        setQuickSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [quickSearchOpen]);

  useEffect(() => {
    if (quickSearchOpen) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuickQuery("");
    }
  }, [quickSearchOpen]);

  const quickResults = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return dataset.structures.slice(0, 10);
    return dataset.structures
      .filter((s) => {
        const hay = `${s.name} ${s.commonName ?? ""} ${s.latinName ?? ""} ${s.bodyRegion} ${s.id}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 14);
  }, [dataset.structures, quickQuery]);

  const handleSelectQuickResult = (structureId: string) => {
    setQuickSearchOpen(false);
    router.push(`/atlas?structure=${encodeURIComponent(structureId)}`);
  };

  const activeTheme = mounted ? theme : "light";

  return (
    <div className="ar-shell">
      <a href="#main-content" className="ar-skip-link">
        Skip to main content
      </a>

      <header className="ar-topbar">
        <div className="ar-topbar-inner">
          <div className="ar-topbar-left">
            <Link href="/" className="ar-brand" aria-label="AnatoRove home">
              <span className="ar-brand-badge" aria-hidden="true">
                <BrandMarkIcon size={17} />
              </span>
              <span className="ar-wordmark">AnatoRove</span>
              <span className="ar-brand-edition">NAV 6th Ed.</span>
            </Link>
          </div>

          <nav className="ar-desktop-nav" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`ar-nav-pill ${active ? "is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="ar-topbar-right">
            <button
              type="button"
              className="ar-quicksearch-btn"
              onClick={() => setQuickSearchOpen(true)}
              aria-label={`Search ${dataset.inventory.totalUniqueStructures} canine structures`}
            >
              <SearchIcon size={13} />
              <span className="ar-quicksearch-label">
                Search {dataset.inventory.totalUniqueStructures} structures...
              </span>
              <kbd className="ar-kbd">Ctrl K</kbd>
            </button>

            <div
              className="ar-theme-switch"
              role="group"
              aria-label="Color theme"
              data-testid="theme-toggle"
            >
              <button
                type="button"
                className={`ar-theme-btn ${activeTheme === "light" ? "is-active" : ""}`}
                onClick={() => setTheme("light")}
                aria-label="Switch to light mode"
                aria-pressed={activeTheme === "light"}
                title="Light mode"
                data-testid="theme-light-btn"
              >
                <SunIcon size={13} />
                <span className="ar-theme-btn-text">Light</span>
              </button>
              <button
                type="button"
                className={`ar-theme-btn ${activeTheme === "dark" ? "is-active" : ""}`}
                onClick={() => setTheme("dark")}
                aria-label="Switch to dark mode"
                aria-pressed={activeTheme === "dark"}
                title="Dark mode"
                data-testid="theme-dark-btn"
              >
                <MoonIcon size={13} />
                <span className="ar-theme-btn-text">Dark</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {!isOnline && (
        <div className="ar-offline-banner" role="status" aria-live="polite">
          <WifiOffIcon size={15} />
          <span>
            {offlineFallbackAvailable
              ? `Offline mode active · Using ${storageOverview.verifiedPacksCount} downloaded study pack(s) stored on this device.`
              : "You are offline and no study pack has been downloaded yet. Reconnect and download a pack in Downloads to study offline."}
          </span>
        </div>
      )}

      <main id="main-content" className="ar-main">
        {children}
      </main>

      <nav className="ar-mobile-nav" aria-label="Mobile primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`ar-mobile-nav-item ${active ? "is-active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <span className="ar-mobile-nav-icon">
                <Icon size={19} />
              </span>
              <span className="ar-mobile-nav-label">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {quickSearchOpen && (
        <div
          className="ar-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Quick search canine structures"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickSearchOpen(false);
          }}
        >
          <div className="ar-quicksearch-modal">
            <div className="ar-quicksearch-header">
              <SearchIcon size={18} />
              <input
                ref={inputRef}
                type="search"
                className="ar-quicksearch-input"
                placeholder="Search bone, joint, muscle, Latin or common name..."
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                aria-label="Search anatomical structures"
              />
              <button
                type="button"
                className="ar-btn ar-btn-ghost ar-btn-sm"
                onClick={() => setQuickSearchOpen(false)}
              >
                Close
              </button>
            </div>
            <ul className="ar-quicksearch-list" role="listbox">
              {quickResults.length === 0 ? (
                <li className="ar-quicksearch-empty">
                  No canine structures match &ldquo;{quickQuery}&rdquo;.
                </li>
              ) : (
                quickResults.map((item) => {
                  const mapped = item.diagramMarkers.length > 0;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="ar-quicksearch-row"
                        onClick={() => handleSelectQuickResult(item.id)}
                      >
                        <div className="ar-quicksearch-row-left">
                          <div className="ar-quicksearch-row-main">
                            <span className={`ar-type-tag is-${item.type}`}>
                              {item.type}
                            </span>
                            <span className="ar-quicksearch-name">{item.name}</span>
                            {item.commonName && (
                              <span className="ar-quicksearch-common">
                                {item.commonName}
                              </span>
                            )}
                          </div>
                          <div className="ar-quicksearch-region">
                            {item.bodyRegion}
                          </div>
                        </div>
                        <span
                          className={`ar-map-tag ${mapped ? "is-mapped" : "is-unmapped"}`}
                        >
                          {mapped
                            ? `${item.diagramMarkers.length} view${item.diagramMarkers.length === 1 ? "" : "s"}`
                            : "Card only"}
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
            <div className="ar-quicksearch-footer">
              <span>
                Showing {quickResults.length} matching anatomical{" "}
                {quickResults.length === 1 ? "structure" : "structures"}
              </span>
              <span className="ar-quicksearch-hints">
                Esc to close · Select to inspect
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
