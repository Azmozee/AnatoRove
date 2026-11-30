"use client";

import React from "react";
import dynamic from "next/dynamic";
import type { Practice3DStageProps } from "./Practice3DStage";

const DynamicPractice3DStage = dynamic(
  () => import("./Practice3DStage").then((m) => m.Practice3DStage),
  {
    ssr: false,
    loading: () => (
      <div className="ar-practice-3d-card" aria-label="Loading 3D canine model">
        <div className="ar-practice-3d-viewport">
          <div className="ar-3d-status-overlay" role="status">
            <span className="ar-3d-spinner" aria-hidden="true" />
            <span>Initializing 3D viewer…</span>
          </div>
        </div>
      </div>
    ),
  }
);

export function LazyPractice3DStage(props: Practice3DStageProps) {
  return <DynamicPractice3DStage {...props} />;
}
