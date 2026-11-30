"use client";

import React, { useState } from "react";
import Link from "next/link";
import { formatBytes } from "@/features/offline/packManager";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  DownloadsIcon,
  MintLightAppIcon,
  PracticeIcon,
  ResetIcon,
  XCircleIcon,
} from "@/features/atlas/components/BrandIcons";

export function DownloadsWorkspace() {
  const {
    dataset,
    isOnline,
    packStates,
    activeDownloads,
    packErrors,
    storageOverview,
    swRegistered,
    swStatusMessage,
    installPromptAvailable,
    isStandaloneInstalled,
    triggerInstallApp,
    downloadPack,
    removePack,
    refreshOfflineAudit,
    issueReports,
  } = useOfflineAtlas();

  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [removingPackId, setRemovingPackId] = useState<string | null>(null);

  const handleInstallClick = async () => {
    const outcome = await triggerInstallApp();
    if (outcome === "accepted") {
      setInstallFeedback("Installation prompt accepted. AnatoRove will appear on your home screen.");
    } else if (outcome === "dismissed") {
      setInstallFeedback("Install prompt dismissed. You can install anytime from this button or your browser menu.");
    } else {
      setInstallFeedback(
        "Your browser did not fire an automatic install prompt here. Follow the Android Chrome or iPhone Safari steps below."
      );
    }
  };

  const handleRemove = async (packId: string) => {
    setRemovingPackId(packId);
    try {
      await removePack(packId);
    } finally {
      setRemovingPackId(null);
    }
  };

  const storagePercent =
    storageOverview.browserQuotaBytes && storageOverview.browserQuotaBytes > 0
      ? Math.min(
          100,
          Math.max(
            storageOverview.verifiedPacksBytes > 0 ? 4 : 0,
            Math.round(
              ((storageOverview.browserUsageBytes ?? storageOverview.verifiedPacksBytes) /
                storageOverview.browserQuotaBytes) *
                100
            )
          )
        )
      : storageOverview.verifiedPacksBytes > 0
        ? 18
        : 0;

  return (
    <div className="ar-page">
      <div className="ar-page-header">
        <div className="ar-page-header-left">
          <p className="ar-eyebrow">OFFLINE STORAGE</p>
          <h1 className="ar-page-title">Offline Packs &amp; App Install</h1>
          <p className="ar-page-lead">
            Download only the study packs you need for offline reading and practice.
            Installing the app and downloading offline study packs are managed separately.
          </p>
        </div>

        <div className="ar-page-header-controls">
          <Link href="/settings" className="ar-btn ar-btn-ghost ar-btn-sm">
            ← Back to Settings
          </Link>
          <button
            type="button"
            className="ar-btn ar-btn-secondary ar-btn-sm"
            onClick={() => refreshOfflineAudit()}
          >
            <ResetIcon size={14} />
            <span>Verify cached packs</span>
          </button>
        </div>
      </div>

      {/* SECTION 1: Storage Summary */}
      <section className="ar-storage-card" aria-label="Offline storage usage">
        <div className="ar-storage-head">
          <div>
            <div className="ar-storage-title-row">
              <h2 className="ar-storage-heading ar-tabular" data-testid="storage-summary-heading">
                {formatBytes(storageOverview.verifiedPacksBytes)} stored offline ·{" "}
                {storageOverview.verifiedPacksCount} verified{" "}
                {storageOverview.verifiedPacksCount === 1 ? "pack" : "packs"}
              </h2>
              <span className="ar-badge ar-badge-teal">INDEXEDDB + CACHESTORAGE</span>
            </div>
            <p className="ar-storage-sub ar-tabular">
              {storageOverview.supported && storageOverview.browserQuotaBytes
                ? `Origin allocations: ${formatBytes(storageOverview.browserUsageBytes ?? 0)} of ${formatBytes(storageOverview.browserQuotaBytes)} persistent quota`
                : "Storage quota telemetry depends on browser support."}
            </p>
          </div>

          <span className={`ar-badge ${swRegistered ? "ar-badge-ok" : "ar-badge-draft"}`}>
            {swRegistered ? "OFFLINE SHELL ACTIVE" : "SHELL REQUIRES HTTPS / LOCALHOST"}
          </span>
        </div>

        <div className="ar-quota-row">
          <span className="ar-mono-meta">QUOTA PARTITIONING</span>
          <span className="ar-mono-meta ar-tabular">{storagePercent}% UTILIZED</span>
        </div>
        <div className="ar-progress-track">
          <div className="ar-progress-fill" style={{ width: `${storagePercent}%` }} />
        </div>

        <p className="ar-storage-policy">
          {swStatusMessage} Only packs whose diagrams and JSON records pass cache
          verification display &ldquo;Available offline&rdquo;.
        </p>
      </section>

      {/* SECTION 2: Download for Offline Study (Separate from Install App!) */}
      <div className="ar-section-bar">
        <div className="ar-section-title-group">
          <h2 className="ar-section-heading">Download for offline study</h2>
          <span className="ar-badge ar-badge-slate">{dataset.packs.length} MODULES</span>
        </div>
        <span className="ar-section-count">1:1 Vector Plates &amp; NAV Nomina Records</span>
      </div>
      <div className="ar-packs-grid" data-testid="study-packs-grid">
        {dataset.packs.map((pack) => {
          const audit = packStates.get(pack.packId);
          const progress = activeDownloads.get(pack.packId);
          const errorMsg = packErrors.get(pack.packId) ?? audit?.errorMessage ?? null;
          const isDownloading = Boolean(progress);
          const isAvailableOffline =
            !isDownloading &&
            (audit?.status === "available_offline" ||
              audit?.status === "update_available");
          const hasUpdate = audit?.status === "update_available";
          const isIncomplete = audit?.status === "incomplete";
          const isIncompatible = audit?.status === "incompatible";

          const pct = progress
            ? Math.min(
                100,
                Math.round(
                  (progress.loadedBytes / Math.max(progress.totalBytes, 1)) * 100
                )
              )
            : 0;

          const firstDiagramId = pack.diagramIds[0];

          return (
            <article
              key={pack.packId}
              className={`ar-pack-card ${isAvailableOffline ? "is-offline" : ""}`}
              data-testid="study-pack-card"
              data-pack-id={pack.packId}
              data-pack-status={isDownloading ? "downloading" : audit?.status ?? "not_downloaded"}
            >
              <div className="ar-pack-card-head">
                <span className="ar-pack-kicker">{pack.badge}</span>
                {isDownloading ? (
                  <span className="ar-badge ar-badge-slate ar-tabular">Downloading {pct}%</span>
                ) : isAvailableOffline ? (
                  <span className="ar-badge ar-badge-ok" data-testid="pack-offline-badge">
                    <CheckCircleIcon size={12} />
                    <span>Available offline</span>
                  </span>
                ) : isIncomplete || isIncompatible ? (
                  <span className="ar-badge ar-badge-err">
                    <AlertTriangleIcon size={12} />
                    <span>{isIncomplete ? "Incomplete" : "Outdated schema"}</span>
                  </span>
                ) : (
                  <span className="ar-badge ar-badge-slate ar-tabular">
                    {formatBytes(pack.totalBytes)}
                  </span>
                )}
              </div>

              <h3 className="ar-pack-title">{pack.title}</h3>
              <p className="ar-pack-desc">{pack.description}</p>

              <dl className="ar-pack-specs ar-tabular">
                <div className="ar-pack-spec-row">
                  <dt>Structures / Pins</dt>
                  <dd>
                    {pack.structureCount} structures · {pack.markerPlacementCount} pins
                  </dd>
                </div>
                <div className="ar-pack-spec-row">
                  <dt>Plates / Prompts</dt>
                  <dd>
                    {pack.diagramIds.length} {pack.diagramIds.length === 1 ? "view" : "views"} ·{" "}
                    {pack.eligiblePracticeCount} targets
                  </dd>
                </div>
                <div className="ar-pack-spec-row">
                  <dt>Package Payload</dt>
                  <dd>
                    {formatBytes(pack.totalBytes)} ({pack.requiredAssets.length}{" "}
                    {pack.requiredAssets.length === 1 ? "file" : "files"})
                  </dd>
                </div>
              </dl>

              {isDownloading && progress && (
                <div className="ar-pack-progress">
                  <div className="ar-progress-track">
                    <div className="ar-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="ar-pack-progress-text">
                    {progress.phase === "fetching_manifest"
                      ? "Fetching pack manifest..."
                      : progress.phase === "verifying"
                        ? "Verifying all required files in Cache Storage..."
                        : `Saving diagram ${progress.completedAssets}/${progress.totalAssets} (${formatBytes(progress.loadedBytes)} / ${formatBytes(progress.totalBytes)})`}
                  </span>
                </div>
              )}

              {hasUpdate && !isDownloading && (
                <div className="ar-flag-box">
                  <span>
                    An updated pack version is available online. Updating verifies
                    the new files first so your current offline copy stays intact if
                    interrupted.
                  </span>
                </div>
              )}

              {errorMsg && !isDownloading && (
                <div className="ar-feedback-box is-wrong" role="alert">
                  <div className="ar-feedback-title">
                    <XCircleIcon size={15} />
                    <span>{errorMsg}</span>
                  </div>
                </div>
              )}

              <div className="ar-pack-actions">
                {!isAvailableOffline ? (
                  <button
                    type="button"
                    className="ar-btn ar-btn-primary ar-btn-sm ar-btn-block"
                    onClick={() => downloadPack(pack.packId)}
                    disabled={isDownloading || !isOnline}
                    data-testid={`download-pack-${pack.packId}`}
                  >
                    <DownloadsIcon size={14} />
                    <span>
                      {isIncomplete || isIncompatible || errorMsg
                        ? "Retry download"
                        : `Download (${formatBytes(pack.totalBytes)})`}
                    </span>
                  </button>
                ) : (
                  <>
                    {firstDiagramId && (
                      <Link
                        href={`/atlas?diagram=${encodeURIComponent(firstDiagramId)}`}
                        className="ar-btn ar-btn-tint ar-btn-sm"
                      >
                        Open Atlas →
                      </Link>
                    )}
                    {firstDiagramId && (
                      <Link
                        href={`/practice?diagram=${encodeURIComponent(firstDiagramId)}`}
                        className="ar-btn ar-btn-secondary ar-btn-sm"
                      >
                        <PracticeIcon size={14} />
                        <span>Practice</span>
                      </Link>
                    )}
                    {hasUpdate && isOnline && (
                      <button
                        type="button"
                        className="ar-btn ar-btn-primary ar-btn-sm"
                        onClick={() => downloadPack(pack.packId)}
                        disabled={isDownloading}
                      >
                        Update pack
                      </button>
                    )}
                  </>
                )}

                {(isAvailableOffline || isIncomplete || isIncompatible) && (
                  <button
                    type="button"
                    className="ar-btn ar-btn-danger ar-btn-sm"
                    onClick={() => handleRemove(pack.packId)}
                    disabled={isDownloading || removingPackId === pack.packId}
                    data-testid={`remove-pack-${pack.packId}`}
                  >
                    {removingPackId === pack.packId ? "Removing..." : "Remove"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* SECTION 3: Separate "Install app" PWA Section */}
      <section className="ar-install-card" aria-label="Install anatoRove app">
        <div className="ar-install-left">
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <MintLightAppIcon size={44} />
            <div>
              <span className="ar-badge ar-badge-teal">
                PWA · STANDALONE APP
              </span>
              <h2 className="ar-install-title" style={{ marginTop: "4px" }}>
                Install app on your device
              </h2>
            </div>
          </div>
          <p className="ar-install-desc">
            Installing adds anatoRove as a standalone app icon on your Android home
            screen or desktop without requiring an app store. Ordinary browser access
            always remains available.
          </p>

          <div className="ar-install-cta-row">
            {isStandaloneInstalled ? (
              <span className="ar-badge ar-badge-ok">
                <CheckCircleIcon size={14} />
                <span>Running as installed app</span>
              </span>
            ) : (
              <button
                type="button"
                className="ar-btn ar-btn-secondary"
                onClick={handleInstallClick}
                data-testid="install-app-btn"
              >
                <DownloadsIcon size={15} />
                <span>
                  {installPromptAvailable
                    ? "Install app"
                    : "Install app (check compatibility)"}
                </span>
              </button>
            )}
          </div>

          {installFeedback && (
            <p role="status" className="ar-install-feedback">
              {installFeedback}
            </p>
          )}
        </div>

        <div className="ar-install-right">
          <div className="ar-install-guides-grid">
            <div className="ar-install-guide-box">
              <div className="ar-install-guide-head">
                <strong>ANDROID CHROME</strong>
                <span className="ar-mono-meta">CHROMIUM</span>
              </div>
              <ol className="ar-steps-list">
                <li>Open AnatoRove in Chrome over HTTPS (or via USB port forwarding to localhost).</li>
                <li>Tap <strong>Install app</strong>, or open Chrome&rsquo;s <strong>⋮ menu → Install app</strong>.</li>
              </ol>
            </div>

            <div className="ar-install-guide-box">
              <div className="ar-install-guide-head">
                <strong>IPHONE / IPAD SAFARI</strong>
                <span className="ar-mono-meta">WEBKIT</span>
              </div>
              <ol className="ar-steps-list">
                <li>Tap Safari&rsquo;s <strong>Share</strong> button in the browser toolbar.</li>
                <li>Scroll the action list and select <strong>Add to Home Screen</strong>.</li>
              </ol>
            </div>
          </div>

          <div className="ar-flag-box">
            <strong>LOCAL DEVELOPMENT &amp; USB REVERSE PROXY NOTICE:</strong>
            <span>
              Android Chrome requires a <strong>secure context (HTTPS or localhost)</strong> for
              Service Workers, Cache Storage, and PWA installation. Use USB{" "}
              <code>adb reverse tcp:3000 tcp:3000</code> (then open{" "}
              <code>http://localhost:3000</code> on the phone) or a local HTTPS tunnel.
            </span>
          </div>
        </div>
      </section>

      {/* SECTION 4: Live Data Integrity & Provenance Diagnostics */}
      <details className="ar-details-accordion ar-provenance-bar">
        <summary>
          <span>ATLAS DATA INTEGRITY &amp; PROVENANCE SUMMARY</span>
          <span className={`ar-badge ${dataset.validation.passed ? "ar-badge-ok" : "ar-badge-err"}`}>
            {dataset.validation.passed ? "0 VALIDATION ERRORS" : `${dataset.validation.errorCount} ERRORS`}
          </span>
        </summary>
        <div className="ar-provenance-body">
          <div>
            <strong>Loaded unique structures:</strong> {dataset.inventory.totalUniqueStructures} (
            {dataset.inventory.bonesCount} bones, {dataset.inventory.jointsCount} joints,{" "}
            {dataset.inventory.musclesCount} muscles) ·{" "}
            <strong>Specific subparts:</strong> {dataset.inventory.specificPartsCount}
          </div>
          <div>
            <strong>Active diagram views:</strong> {dataset.inventory.activeDiagramViewsCount} ·{" "}
            <strong>Marker placements:</strong> {dataset.inventory.totalMarkerPlacements} ·{" "}
            <strong>Mapped unique:</strong> {dataset.inventory.mappedUniqueStructures} ·{" "}
            <strong>Unmapped (card only):</strong> {dataset.inventory.unmappedStructuresCount}
          </div>
          {dataset.validation.issues.length > 0 && (
            <ul className="ar-flag-list">
              {dataset.validation.issues.map((issue, idx) => (
                <li key={idx}>
                  [{issue.severity.toUpperCase()}] {issue.code}: {issue.message}
                </li>
              ))}
            </ul>
          )}
          {issueReports.length > 0 && (
            <div>
              <strong>Saved local reviewer notes ({issueReports.length}):</strong>
              <ul className="ar-flag-list">
                {issueReports.map((r) => (
                  <li key={r.reportId}>
                    <code>{r.structureId}</code>: {r.note}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
