"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  BodyMapIcon,
  CheckCircleIcon,
  DownloadsIcon,
  MintLightAppIcon,
  MonitorIcon,
  MoonIcon,
  ResetIcon,
  SunIcon,
} from "@/features/atlas/components/BrandIcons";
import { formatBytes } from "@/features/offline/packManager";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import {
  useTheme,
  type ThemePreference,
} from "@/features/theme/ThemeProvider";

const THEME_CARDS: ReadonlyArray<{
  id: ThemePreference;
  title: string;
  description: string;
  icon: typeof SunIcon;
}> = [
  {
    id: "light",
    title: "Light",
    description: "Soft botanical canvas for daytime reading and study.",
    icon: SunIcon,
  },
  {
    id: "dark",
    title: "Dark",
    description: "Low-glare dark surfaces with preserved light specimen plates.",
    icon: MoonIcon,
  },
  {
    id: "system",
    title: "System",
    description: "Automatically follows your operating system appearance.",
    icon: MonitorIcon,
  },
];

export function SettingsWorkspace() {
  const { preference, theme, mounted, setPreference } = useTheme();
  const {
    dataset,
    storageOverview,
    swRegistered,
    swStatusMessage,
    installPromptAvailable,
    isStandaloneInstalled,
    triggerInstallApp,
    refreshOfflineAudit,
    practiceHistory,
    issueReports,
  } = useOfflineAtlas();

  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const activePreference: ThemePreference = mounted ? preference : "system";

  const handleInstallClick = async () => {
    const outcome = await triggerInstallApp();
    if (outcome === "accepted") {
      setInstallFeedback(
        "Installation accepted. anatoRove will appear on your home screen or applications list."
      );
    } else if (outcome === "dismissed") {
      setInstallFeedback(
        "Install prompt dismissed. You can install the app at any time from here or your browser menu."
      );
    } else {
      setInstallFeedback(
        "Automatic install prompt is unavailable in this browser session. Open Offline Packs & Install for manual Android and Safari steps."
      );
    }
  };

  return (
    <div className="ar-page ar-settings-page">
      <header className="ar-page-header">
        <div className="ar-page-header-left">
          <p className="ar-eyebrow">PREFERENCES &amp; STORAGE</p>
          <h1 className="ar-page-title">Settings</h1>
          <p className="ar-page-lead">
            Configure appearance, manage offline study packs, and inspect local
            study data.
          </p>
        </div>
      </header>

      <div className="ar-settings-stack">
        {/* Appearance / Theme */}
        <section
          className="ar-settings-card"
          aria-labelledby="settings-appearance-heading"
        >
          <div className="ar-settings-card-head">
            <div>
              <h2
                id="settings-appearance-heading"
                className="ar-settings-heading"
              >
                Appearance
              </h2>
              <p className="ar-settings-desc">
                Choose a theme or follow your device preference. Anatomical
                illustrations remain unaltered in dark mode for visual accuracy.
              </p>
            </div>
            {mounted && (
              <span className="ar-badge ar-badge-slate">
                Active: {theme === "dark" ? "Dark" : "Light"}
              </span>
            )}
          </div>

          <div
            className="ar-theme-choice-grid"
            role="radiogroup"
            aria-label="Theme mode"
          >
            {THEME_CARDS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = activePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`ar-theme-choice-card ${isSelected ? "is-selected" : ""}`}
                  onClick={() => setPreference(opt.id)}
                  data-testid={`settings-theme-${opt.id}`}
                >
                  <div className="ar-theme-choice-top">
                    <span className="ar-theme-choice-icon" aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className="ar-theme-choice-title">{opt.title}</span>
                  </div>
                  <p className="ar-theme-choice-desc">{opt.description}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Offline Packs & PWA Install */}
        <section
          className="ar-settings-card"
          aria-labelledby="settings-offline-heading"
        >
          <div className="ar-settings-card-head">
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <MintLightAppIcon size={44} />
              <div>
                <h2 id="settings-offline-heading" className="ar-settings-heading">
                  Offline Study &amp; App Install
                </h2>
                <p className="ar-settings-desc">
                  Download canine anatomy packs for offline access or install
                  anatoRove as a standalone app.
                </p>
              </div>
            </div>
            <span
              className={`ar-badge ${swRegistered ? "ar-badge-ok" : "ar-badge-draft"}`}
            >
              {swRegistered ? "Offline shell active" : "Online session"}
            </span>
          </div>

          <dl className="ar-settings-kv-grid ar-tabular">
            <div className="ar-settings-kv">
              <dt>Downloaded packs</dt>
              <dd>
                {storageOverview.verifiedPacksCount} of {dataset.packs.length}{" "}
                verified
              </dd>
            </div>
            <div className="ar-settings-kv">
              <dt>Offline storage used</dt>
              <dd>{formatBytes(storageOverview.verifiedPacksBytes)}</dd>
            </div>
            <div className="ar-settings-kv">
              <dt>App status</dt>
              <dd>
                {isStandaloneInstalled
                  ? "Installed standalone app"
                  : "Browser session"}
              </dd>
            </div>
          </dl>

          <p className="ar-card-supporting" style={{ margin: 0 }}>
            {swStatusMessage}
          </p>

          <div className="ar-settings-actions">
            <Link href="/downloads" className="ar-btn ar-btn-primary ar-btn-sm">
              <DownloadsIcon size={15} />
              <span>Manage offline packs</span>
              <ArrowRightIcon size={14} />
            </Link>

            {isStandaloneInstalled ? (
              <span className="ar-badge ar-badge-ok">
                <CheckCircleIcon size={14} />
                <span>Installed on device</span>
              </span>
            ) : (
              <button
                type="button"
                className="ar-btn ar-btn-secondary ar-btn-sm"
                onClick={handleInstallClick}
              >
                <DownloadsIcon size={15} />
                <span>
                  {installPromptAvailable ? "Install app" : "Install app"}
                </span>
              </button>
            )}

            <button
              type="button"
              className="ar-btn ar-btn-ghost ar-btn-sm"
              onClick={() => refreshOfflineAudit()}
            >
              <ResetIcon size={14} />
              <span>Verify cached packs</span>
            </button>
          </div>

          {installFeedback && (
            <p role="status" className="ar-install-feedback">
              {installFeedback}
            </p>
          )}
        </section>

        {/* Additional Study Views & Local Records */}
        <section
          className="ar-settings-card"
          aria-labelledby="settings-tools-heading"
        >
          <div className="ar-settings-card-head">
            <div>
              <h2 id="settings-tools-heading" className="ar-settings-heading">
                Additional Study Views &amp; Local Records
              </h2>
              <p className="ar-settings-desc">
                Access specialized regional views and review data stored locally
                in this browser.
              </p>
            </div>
          </div>

          <div className="ar-settings-link-list">
            <Link href="/body-map" className="ar-settings-link-row">
              <span className="ar-settings-link-left">
                <BodyMapIcon size={18} />
                <span>
                  <strong>Regional Body Map</strong>
                  <span className="ar-settings-link-sub">
                    Explore canine anatomy by body region with optical zoom.
                  </span>
                </span>
              </span>
              <ArrowRightIcon size={16} />
            </Link>

            <Link href="/downloads" className="ar-settings-link-row">
              <span className="ar-settings-link-left">
                <DownloadsIcon size={18} />
                <span>
                  <strong>Offline Packs &amp; Install Guide</strong>
                  <span className="ar-settings-link-sub">
                    Download individual osteology, myology, and arthrology packs.
                  </span>
                </span>
              </span>
              <ArrowRightIcon size={16} />
            </Link>
          </div>

          <dl className="ar-settings-kv-grid ar-tabular">
            <div className="ar-settings-kv">
              <dt>Practice sessions</dt>
              <dd>{practiceHistory.length} recorded locally</dd>
            </div>
            <div className="ar-settings-kv">
              <dt>Saved review notes</dt>
              <dd>{issueReports.length} local notes</dd>
            </div>
            <div className="ar-settings-kv">
              <dt>Anatomical records</dt>
              <dd>{dataset.inventory.totalUniqueStructures} canine structures</dd>
            </div>
          </dl>

          <details className="ar-details-accordion">
            <summary>Dataset provenance &amp; validation summary</summary>
            <div className="ar-provenance-body">
              <div>
                <strong>Unique structures:</strong>{" "}
                {dataset.inventory.totalUniqueStructures} (
                {dataset.inventory.bonesCount} bones,{" "}
                {dataset.inventory.jointsCount} joints,{" "}
                {dataset.inventory.musclesCount} muscles) ·{" "}
                <strong>Specific landmarks:</strong>{" "}
                {dataset.inventory.specificPartsCount}
              </div>
              <div>
                <strong>2D diagram plates:</strong>{" "}
                {dataset.inventory.activeDiagramViewsCount} ·{" "}
                <strong>Interactive pins:</strong>{" "}
                {dataset.inventory.totalMarkerPlacements} ·{" "}
                <strong>Validation:</strong>{" "}
                {dataset.validation.passed
                  ? "Passed (0 errors)"
                  : `${dataset.validation.errorCount} errors`}
              </div>
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}
