"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  AtlasIcon,
  Cube3DIcon,
  PracticeIcon,
  StudyIcon,
} from "@/features/atlas/components/BrandIcons";

export function HomeView() {
  return (
    <div className="ar-home">
      <div className="ar-home-container">
        <header className="ar-home-header">
          <p className="ar-home-eyebrow">YOUR STUDY SPACE</p>
          <h1 className="ar-home-title">Explore veterinary anatomy.</h1>
          <p className="ar-home-lead">
            Learn, identify, and understand anatomical structures and lecture materials.
          </p>
        </header>

        <section
          className="ar-home-modules"
          aria-label="Learning modules"
        >
          <Link
            href="/atlas"
            className="ar-module-card"
            data-testid="home-primary-cta"
          >
            <div className="ar-module-card-top">
              <span className="ar-module-icon" aria-hidden="true">
                <AtlasIcon size={22} />
              </span>
              <span className="ar-module-arrow" aria-hidden="true">
                <ArrowRightIcon size={18} />
              </span>
            </div>
            <div className="ar-module-body">
              <h2 className="ar-module-title">2D Anatomy Atlas</h2>
              <p className="ar-module-desc">
                Explore anatomical illustrations.
              </p>
            </div>
          </Link>

          <Link
            href="/atlas?view=3d"
            className="ar-module-card"
            data-testid="home-3d-cta"
          >
            <div className="ar-module-card-top">
              <span className="ar-module-icon" aria-hidden="true">
                <Cube3DIcon size={22} />
              </span>
              <span className="ar-module-arrow" aria-hidden="true">
                <ArrowRightIcon size={18} />
              </span>
            </div>
            <div className="ar-module-body">
              <h2 className="ar-module-title">3D Anatomy Viewer</h2>
              <p className="ar-module-desc">
                Rotate, zoom, and isolate structures.
              </p>
            </div>
          </Link>

          <Link
            href="/practice"
            className="ar-module-card"
            data-testid="home-practice-cta"
          >
            <div className="ar-module-card-top">
              <span className="ar-module-icon" aria-hidden="true">
                <PracticeIcon size={22} />
              </span>
              <span className="ar-module-arrow" aria-hidden="true">
                <ArrowRightIcon size={18} />
              </span>
            </div>
            <div className="ar-module-body">
              <h2 className="ar-module-title">Practice &amp; Exams</h2>
              <p className="ar-module-desc">
                Test your anatomical knowledge.
              </p>
            </div>
          </Link>

          <Link
            href="/study"
            className="ar-module-card"
            data-testid="home-study-cta"
          >
            <div className="ar-module-card-top">
              <span className="ar-module-icon" aria-hidden="true">
                <StudyIcon size={22} />
              </span>
              <span className="ar-module-arrow" aria-hidden="true">
                <ArrowRightIcon size={18} />
              </span>
            </div>
            <div className="ar-module-body">
              <h2 className="ar-module-title">Study Materials</h2>
              <p className="ar-module-desc">
                Turn your lecture PDFs into summaries and personalized practice questions.
              </p>
            </div>
          </Link>
        </section>
      </div>
    </div>
  );
}
