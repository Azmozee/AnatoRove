"use client";

import React from "react";
import Link from "next/link";
import { useOfflineAtlas } from "@/features/offline/useOfflineAtlas";
import {
  AtlasIcon,
  BodyMapIcon,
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
      <section className="ar-home-hero" aria-label="AnatoRove canine anatomy overview">
        <div className="ar-home-copy">
          <div className="ar-home-taxon">
            <span className="ar-taxon-dot" aria-hidden="true" />
            <span className="ar-taxon-latin">Canis lupus familiaris</span>
            <span className="ar-taxon-meta">· NAV 6th ed. Standard Specimen</span>
          </div>

          <h1 className="ar-home-title">
            Interactive Canine Anatomy Studio
          </h1>

          <p className="ar-home-subtitle">
            Systematic high-density osteological, arthrological, and myological atlas.
            Inspect {inventory.totalUniqueStructures} curated structures and{" "}
            {inventory.specificPartsCount.toLocaleString("en-US")} anatomical landmarks
            with calibrated 2D zoom plates and recall assessment — no sign-in required.
          </p>

          <div className="ar-home-actions">
            <Link
              href="/body-map"
              className="ar-btn ar-btn-primary"
              data-testid="home-bodymap-cta"
            >
              <BodyMapIcon size={15} />
              <span>Launch Zoomable Body Map</span>
            </Link>

            <Link
              href="/atlas"
              className="ar-btn ar-btn-secondary"
              data-testid="home-primary-cta"
            >
              <AtlasIcon size={15} />
              <span>Explore Directory</span>
            </Link>

            <Link href="/practice" className="ar-btn ar-btn-secondary">
              <PracticeIcon size={15} />
              <span>Practice Identification</span>
            </Link>

            <Link href="/downloads" className="ar-btn ar-btn-ghost">
              <DownloadsIcon size={15} />
              <span>Offline Packs</span>
            </Link>
          </div>

          <div className="ar-kpi-strip" aria-label="Loaded dataset counts">
            <div className="ar-kpi-cell">
              <div className="ar-kpi-value ar-tabular" data-testid="kpi-structures">
                {inventory.totalUniqueStructures}
              </div>
              <div className="ar-kpi-label">STRUCTURES</div>
            </div>
            <div className="ar-kpi-cell">
              <div className="ar-kpi-value ar-tabular" data-testid="kpi-markers">
                {inventory.totalMarkerPlacements}
              </div>
              <div className="ar-kpi-label">2D PINS</div>
            </div>
            <div className="ar-kpi-cell">
              <div className="ar-kpi-value ar-tabular" data-testid="kpi-views">
                {inventory.specificPartsCount.toLocaleString("en-US")}
              </div>
              <div className="ar-kpi-label">LANDMARKS</div>
            </div>
          </div>
        </div>

        <Link
          href="/body-map"
          className="ar-hero-stage"
          aria-label="Click to launch zoomable canine body map"
        >
          <div className="ar-hero-stage-top">
            <span className="ar-hero-plate-code">
              PLATE 03 · LATERAL SKELETON
            </span>
            <span className="ar-badge ar-badge-teal">
              {inventory.activeDiagramViewsCount} Active Plates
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

          <div className="ar-hero-stage-foot">
            <p className="ar-hero-credit">
              {heroDiagram?.attribution.creditText ??
                "Canis lupus familiaris · Ellenberger & Baum · Public Domain"}
            </p>
            <span className="ar-hero-launch-link">Launch Plate →</span>
          </div>
        </Link>
      </section>

      <div className="ar-section-bar">
        <div>
          <h2 className="ar-section-heading">Explore by Anatomical System</h2>
          <p className="ar-section-sub">
            Systematic classification adhering to Nomina Anatomica Veterinaria (NAV 6th ed.)
          </p>
        </div>
        <span className="ar-section-count">4 Primary Divisions</span>
      </div>

      <section className="ar-system-table" aria-label="Canine anatomical systems">
        <Link href="/atlas?layer=skeleton" className="ar-system-row">
          <span className="ar-system-code is-bone">OSTEOLOGY</span>
          <div className="ar-system-main">
            <div className="ar-system-title-line">
              <h3 className="ar-system-title">Canine Skeleton &amp; Skull</h3>
              <span className="ar-system-latin">Systema skeletale</span>
            </div>
            <p className="ar-system-desc">
              Full axial &amp; appendicular skeleton, cranium, mandibula, carpus, tarsus,
              vertebral column, and 4× landmark breakdowns.
            </p>
          </div>
          <div className="ar-system-meta">
            <span className="ar-system-stat ar-tabular">
              <strong>{inventory.bonesCount}</strong> bones · {inventory.mappedBonesCount} mapped ({boneViewsCount} views)
            </span>
            <span className="ar-system-action">Open Plate →</span>
          </div>
        </Link>

        <Link href="/atlas?layer=joints" className="ar-system-row">
          <span className="ar-system-code is-joint">ARTHROLOGY</span>
          <div className="ar-system-main">
            <div className="ar-system-title-line">
              <h3 className="ar-system-title">Joints &amp; Ligaments</h3>
              <span className="ar-system-latin">Systema articulare</span>
            </div>
            <p className="ar-system-desc">
              Shoulder, cubiti, coxae, genus (cranial cruciate ligament), tarsus, carpus,
              and vertebral articulations.
            </p>
          </div>
          <div className="ar-system-meta">
            <span className="ar-system-stat ar-tabular">
              <strong>{inventory.jointsCount}</strong> joints · {inventory.mappedJointsCount} mapped ({jointViewsCount} {jointViewsCount === 1 ? "view" : "views"})
            </span>
            <span className="ar-system-action">Open Plate →</span>
          </div>
        </Link>

        <Link href="/atlas?layer=muscles" className="ar-system-row">
          <span className="ar-system-code is-muscle">MYOLOGY</span>
          <div className="ar-system-main">
            <div className="ar-system-title-line">
              <h3 className="ar-system-title">Muscular System</h3>
              <span className="ar-system-latin">Systema musculorum</span>
            </div>
            <p className="ar-system-desc">
              Cranial, cervical, thoracic, diaphragm, abdominal wall, forelimb &amp; hindlimb
              muscles with origins, insertions, and actions.
            </p>
          </div>
          <div className="ar-system-meta">
            <span className="ar-system-stat ar-tabular">
              <strong>{inventory.musclesCount}</strong> muscles · {inventory.mappedMusclesCount} mapped ({muscleViewsCount} views)
            </span>
            <span className="ar-system-action">Open Plate →</span>
          </div>
        </Link>

        <Link href="/body-map" className="ar-system-row is-featured">
          <span className="ar-system-code is-regional">REGIONAL</span>
          <div className="ar-system-main">
            <div className="ar-system-title-line">
              <h3 className="ar-system-title">Composite Body Map</h3>
              <span className="ar-system-latin">Topographia</span>
            </div>
            <p className="ar-system-desc">
              Multi-layer interactive plate for cross-system regional exploration with
              2.35× to 2.8× continuous optical zoom into bones, joints, muscles &amp; landmarks.
            </p>
          </div>
          <div className="ar-system-meta">
            <span className="ar-system-stat ar-tabular">
              <strong>8</strong> regions · 2.35× to 2.8× zoom
            </span>
            <span className="ar-system-action is-primary">Launch Map →</span>
          </div>
        </Link>
      </section>
    </div>
  );
}
