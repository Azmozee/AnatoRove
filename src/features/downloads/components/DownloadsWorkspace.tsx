"use client";

import React, { useState } from "react";
import Link from "next/link";
import { formatBytes } from "@/features/offline/packManager";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  DownloadsIcon,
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
      setInstallFeedback("Installation prompt accepted. anatoRove will appear on your home screen.");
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
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: "12px",
          flexWrap: "wrap",
          marginBottom: "18px",
        }}
      >
        <div>
          <span className="ar-badge ar-badge-teal">
            Offline Study Packs · Canis lupus familiaris
          </span>
          <h1
            className="ar-home-title"
            style={{ fontSize: "clamp(26px, 3.5vw, 36px)", marginTop: "6px" }}
          >
            Offline Packs &amp; App Install
          </h1>
          <p style={{ margin: "6px 0 0", color: "var(--atlas-body)", fontSize: "14.5px" }}>
            Download only the study packs you need for offline reading and practice.
            Installing the app and downloading offline study packs are managed separately.
          </p>
        </div>

        <button
          type="button"
          className="ar-btn ar-btn-secondary ar-btn-sm"
          onClick={() => refreshOfflineAudit()}
        >
          <ResetIcon size={14} />
          <span>Verify cached packs</span>
        </button>
      </div>

      {/* SECTION 1: Storage Summary */}
      <section className="ar-storage-card" aria-label="Offline storage usage">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-jakarta), sans-serif",
                fontSize: "18px",
              }}
              data-testid="storage-summary-heading"
            >
              {formatBytes(storageOverview.verifiedPacksBytes)} stored offline ·{" "}
              {storageOverview.verifiedPacksCount} verified{" "}
              {storageOverview.verifiedPacksCount === 1 ? "pack" : "packs"}
            </h2>
            <p style={{ margin: "3px 0 0", fontSize: "12.5px", color: "var(--atlas-muted)" }}>
              {storageOverview.supported && storageOverview.browserQuotaBytes
                ? `Browser origin usage: ${formatBytes(storageOverview.browserUsageBytes ?? 0)} of ${formatBytes(storageOverview.browserQuotaBytes)} quota`
                : "Storage quota telemetry depends on browser support."}
            </p>
          </div>

          <span className={`ar-badge ${swRegistered ? "ar-badge-ok" : "ar-badge-draft"}`}>
            {swRegistered ? "Offline Shell Active" : "Shell Requires HTTPS / Localhost"}
          </span>
        </div>

        <div className="ar-progress-track">
          <div className="ar-progress-fill" style={{ width: `${storagePercent}%` }} />
        </div>

        <p style={{ margin: 0, fontSize: "12px", color: "var(--atlas-muted)" }}>
          {swStatusMessage} Only packs whose diagrams and JSON records pass cache
          verification display &ldquo;Available offline&rdquo;.
        </p>
      </section>

      {/* SECTION 2: Download for Offline Study (Separate from Install App!) */}
      <h2 className="ar-section-heading">Download for offline study</h2>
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
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <span className="ar-badge ar-badge-teal">{pack.badge}</span>
                {isDownloading ? (
                  <span className="ar-badge ar-badge-slate">Downloading {pct}%</span>
                ) : isAvailableOffline ? (
                  <span className="ar-badge ar-badge-ok" data-testid="pack-offline-badge">
                    <CheckCircleIcon size={13} />
                    <span>Available offline</span>
                  </span>
                ) : isIncomplete || isIncompatible ? (
                  <span className="ar-badge ar-badge-err">
                    <AlertTriangleIcon size={13} />
                    <span>{isIncomplete ? "Incomplete" : "Outdated schema"}</span>
                  </span>
                ) : (
                  <span className="ar-badge ar-badge-slate">
                    {formatBytes(pack.totalBytes)}
                  </span>
                )}
              </div>

              <h3 className="ar-pack-title">{pack.title}</h3>
              <p style={{ margin: 0, fontSize: "13px", color: "var(--atlas-body)", lineHeight: 1.48 }}>
                {pack.description}
              </p>

              <div className="ar-pack-meta">
                <span>
                  <strong>{pack.structureCount}</strong> structures
                </span>
                <span>
                  · <strong>{pack.diagramIds.length}</strong>{" "}
                  {pack.diagramIds.length === 1 ? "view" : "views"}
                </span>
                <span>
                  · <strong>{pack.markerPlacementCount}</strong> pins
                </span>
                <span>
                  · <strong>{pack.eligiblePracticeCount}</strong> practice targets
                </span>
                <span>
                  · Size: <strong>{formatBytes(pack.totalBytes)}</strong> (
                  {pack.requiredAssets.length}{" "}
                  {pack.requiredAssets.length === 1 ? "file" : "files"})
                </span>
              </div>

              {isDownloading && progress && (
                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <div className="ar-progress-track">
                    <div className="ar-progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span style={{ fontSize: "11.5px", color: "var(--atlas-teal)", fontWeight: 600 }}>
                    {progress.phase === "fetching_manifest"
                      ? "Fetching pack manifest..."
                      : progress.phase === "verifying"
                        ? "Verifying all required files in Cache Storage..."
                        : `Saving diagram ${progress.completedAssets}/${progress.totalAssets} (${formatBytes(progress.loadedBytes)} / ${formatBytes(progress.totalBytes)})`}
                  </span>
                </div>
              )}

              {hasUpdate && !isDownloading && (
                <div className="ar-flag-box" style={{ padding: "8px 10px" }}>
                  <span>
                    An updated pack version is available online. Updating verifies
                    the new files first so your current offline copy stays intact if
                    interrupted.
                  </span>
                </div>
              )}

              {errorMsg && !isDownloading && (
                <div className="ar-feedback-box is-wrong" style={{ padding: "8px 10px" }} role="alert">
                  <div className="ar-feedback-title" style={{ fontSize: "12.5px" }}>
                    <XCircleIcon size={15} />
                    <span>{errorMsg}</span>
                  </div>
                </div>
              )}

              <div className="ar-pack-actions">
                {!isAvailableOffline ? (
                  <button
                    type="button"
                    className="ar-btn ar-btn-primary ar-btn-sm"
                    onClick={() => downloadPack(pack.packId)}
                    disabled={isDownloading || !isOnline}
                    data-testid={`download-pack-${pack.packId}`}
                  >
                    <DownloadsIcon size={15} />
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
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <span className="ar-badge ar-badge-slate" style={{ alignSelf: "flex-start" }}>
            Progressive Web App · Separate from Study Packs
          </span>
          <h2
            style={{
              margin: 0,
              fontFamily: "var(--font-lora), Georgia, serif",
              fontSize: "26px",
              fontWeight: 500,
            }}
          >
            Install app on your device
          </h2>
          <p style={{ margin: 0, fontSize: "14px", color: "var(--atlas-body)" }}>
            Installing adds anatoRove as a standalone app icon on your Android home
            screen or desktop without requiring an app store. Ordinary browser access
            always remains available.
          </p>

          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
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
                <DownloadsIcon size={16} />
                <span>
                  {installPromptAvailable
                    ? "Install app"
                    : "Install app (check browser support)"}
                </span>
              </button>
            )}
          </div>

          {installFeedback && (
            <p
              role="status"
              style={{ margin: 0, fontSize: "12.5px", color: "var(--atlas-teal)", fontWeight: 600 }}
            >
              {installFeedback}
            </p>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div>
            <strong style={{ fontSize: "13.5px" }}>Android Chrome</strong>
            <ol className="ar-steps-list">
              <li>Open anatoRove in Chrome over HTTPS (or via USB port forwarding to localhost).</li>
              <li>Tap <strong>Install app</strong> above, or open Chrome&rsquo;s <strong>⋮ menu → Install app / Add to Home screen</strong>.</li>
            </ol>
          </div>

          <div>
            <strong style={{ fontSize: "13.5px" }}>iPhone / iPad Safari</strong>
            <ol className="ar-steps-list">
              <li>Tap Safari&rsquo;s <strong>Share</strong> button and choose <strong>Add to Home Screen</strong>.</li>
            </ol>
          </div>

          <div className="ar-flag-box" style={{ padding: "10px 12px" }}>
            <strong>Note for testing from an Android phone on local Wi-Fi:</strong>
            <span>
              Opening a plain <code>http://&lt;your-PC-IP&gt;:3000</code> URL lets you test
              responsive browsing, but Android Chrome requires a{" "}
              <strong>secure context (HTTPS or localhost)</strong> for Service Workers,
              Cache Storage, and PWA installation. Use USB{" "}
              <code>adb reverse tcp:3000 tcp:3000</code> (then open{" "}
              <code>http://localhost:3000</code> on the phone) or a local HTTPS tunnel.
            </span>
          </div>
        </div>
      </section>

      {/* SECTION 4: Live Data Integrity & Provenance Diagnostics */}
      <details className="ar-details-accordion" style={{ marginTop: "20px", background: "var(--atlas-white)" }}>
        <summary>
          Atlas Data Integrity &amp; Provenance Summary (
          {dataset.validation.passed ? "0 validation errors" : `${dataset.validation.errorCount} errors`})
        </summary>
        <div style={{ marginTop: "12px", fontSize: "13px", color: "var(--atlas-body)", display: "flex", flexDirection: "column", gap: "8px" }}>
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
