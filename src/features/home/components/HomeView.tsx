"use client";

import React from "react";
import Link from "next/link";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import {
  AtlasIcon,
  DownloadsIcon,
  PracticeIcon,
} from "@/features/atlas/components/BrandIcons";

export function HomeView() {
  const { dataset } = useOfflineAtlas();
  const { inventory } = dataset;

  const heroDiagram =
    dataset.diagrams.find(
      (d) => d.diagramId === "canis.diagram.skeleton.full.lateral-left.v1"
    ) ?? dataset.diagrams[0];

  const boneViewsCount = dataset.diagrams.filter((d) => d.layer === "skeleton").length;
  const jointViewsCount = dataset.diagrams.filter((d) => d.layer === "joints").length;
  const muscleViewsCount = dataset.diagrams.filter((d) => d.layer === "muscles").length;

  return (
    <div className="ar-page">
      <section className="ar-home-hero" aria-label="anatoRove canine anatomy overview">
        <div className="ar-home-copy">
          <span className="ar-badge ar-badge-teal">
            Canis lupus familiaris · 2D Atlas
          </span>

          <h1 className="ar-home-title">
            Interactive Canine Anatomy Studio
          </h1>

          <p className="ar-home-subtitle">
            Zoom directly into any canine body region, inspect{" "}
            {inventory.totalUniqueStructures} bones, joints, and muscles with{" "}
            {inventory.specificPartsCount.toLocaleString("en-US")} osteological &amp; myological
            landmarks, and test recall with interactive identification practice — no
            sign-in required.
          </p>

          <div className="ar-home-actions">
            <Link
              href="/body-map"
              className="ar-btn ar-btn-primary"
              data-testid="home-bodymap-cta"
            >
              <span>Open Zoomable Body Map</span>
            </Link>

            <Link
              href="/atlas"
              className="ar-btn ar-btn-secondary"
              data-testid="home-primary-cta"
            >
              <AtlasIcon size={17} />
              <span>Explore canine anatomy</span>
            </Link>
          </div>

          <div className="ar-home-actions" style={{ marginTop: "-4px" }}>
            <Link href="/practice" className="ar-btn ar-btn-tint" style={{ flex: "1 1 200px" }}>
              <PracticeIcon size={16} />
              <span>Practice identification</span>
            </Link>
            <Link href="/downloads" className="ar-btn ar-btn-ghost" style={{ flex: "0 1 auto" }}>
              <DownloadsIcon size={16} />
              <span>Offline packs</span>
            </Link>
          </div>

          <div className="ar-kpi-grid" aria-label="Loaded dataset counts">
            <div className="ar-kpi-card">
              <div className="ar-kpi-value" data-testid="kpi-structures">
                {inventory.totalUniqueStructures}
              </div>
              <div className="ar-kpi-label">Canine structures</div>
            </div>
            <div className="ar-kpi-card">
              <div className="ar-kpi-value" data-testid="kpi-markers">
                {inventory.totalMarkerPlacements}
              </div>
              <div className="ar-kpi-label">Clickable 2D pins</div>
            </div>
            <div className="ar-kpi-card">
              <div className="ar-kpi-value" data-testid="kpi-views">
                {inventory.specificPartsCount.toLocaleString("en-US")}
              </div>
              <div className="ar-kpi-label">Zoomable landmarks</div>
            </div>
          </div>
        </div>

        <Link
          href="/body-map"
          className="ar-hero-stage"
          aria-label="Click to launch zoomable canine body map"
        >
          <div className="ar-hero-stage-top">
            <span className="ar-badge ar-badge-teal ar-hero-launch-badge">
              Click to launch zoomable body map →
            </span>
            <span className="ar-badge ar-badge-slate">
              {inventory.activeDiagramViewsCount} Active 2D Plates
            </span>
          </div>

          <div className="ar-hero-plate-wrap">
            {heroDiagram && (
              <img
                src={heroDiagram.imageUrl}
                alt={heroDiagram.title}
                width={heroDiagram.widthPx}
                height={heroDiagram.heightPx}
              />
            )}
          </div>

          <p className="ar-hero-credit">
            {heroDiagram?.attribution.creditText ??
              "Canis lupus familiaris · Ellenberger et al. · Public Domain"}
          </p>
        </Link>
      </section>

      <h2 className="ar-section-heading">Explore by anatomical system</h2>

      <section className="ar-bento-grid" aria-label="Canine anatomical systems">
        <Link href="/atlas?layer=skeleton" className="ar-bento-card">
          <span className="ar-bento-kicker">
            Osteology · {boneViewsCount} views
          </span>
          <h3 className="ar-bento-title">Canine Skeleton &amp; Skull</h3>
          <span className="ar-bento-stat">
            {inventory.bonesCount} bones · {inventory.mappedBonesCount} mapped in 2D
          </span>
          <p className="ar-bento-desc">
            Full axial &amp; appendicular skeleton, skull &amp; mandible plates, carpus,
            tarsus, and 4× landmark breakdowns.
          </p>
          <span className="ar-bento-cta">Open workspace →</span>
        </Link>

        <Link href="/atlas?layer=joints" className="ar-bento-card">
          <span className="ar-bento-kicker">
            Arthrology · {jointViewsCount} {jointViewsCount === 1 ? "view" : "views"}
          </span>
          <h3 className="ar-bento-title">Joints &amp; Ligaments</h3>
          <span className="ar-bento-stat">
            {inventory.jointsCount} joints · {inventory.mappedJointsCount} mapped in 2D
          </span>
          <p className="ar-bento-desc">
            Shoulder, elbow, hip, stifle (CCL), tarsus, carpus &amp; vertebral
            articulations.
          </p>
          <span className="ar-bento-cta">Open workspace →</span>
        </Link>

        <Link href="/atlas?layer=muscles" className="ar-bento-card">
          <span className="ar-bento-kicker">
            Myology · {muscleViewsCount} views
          </span>
          <h3 className="ar-bento-title">Muscular System</h3>
          <span className="ar-bento-stat">
            {inventory.musclesCount} muscles · {inventory.mappedMusclesCount} mapped in 2D
          </span>
          <p className="ar-bento-desc">
            Head, neck, back, thoracic wall, diaphragm, forelimb &amp; hindlimb muscles
            with origins, insertions, and actions.
          </p>
          <span className="ar-bento-cta">Open workspace →</span>
        </Link>

        <Link href="/body-map" className="ar-bento-card is-accent">
          <span className="ar-bento-kicker">Interactive Zoom</span>
          <h3 className="ar-bento-title">Regional Body Map</h3>
          <span className="ar-bento-stat">
            8 regions · 2.35× to 2.8× zoom
          </span>
          <p className="ar-bento-desc">
            Click any region on the dog to zoom directly into bones, small bones,
            joints, muscles &amp; 4× landmarks.
          </p>
          <span className="ar-bento-cta">Launch zoom map →</span>
        </Link>
      </section>
    </div>
  );
}
