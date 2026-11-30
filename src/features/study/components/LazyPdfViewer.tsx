"use client";

import dynamic from "next/dynamic";
import React from "react";

export const LazyPdfViewer = dynamic(
  () => import("./PdfCanvasViewer").then((mod) => mod.PdfCanvasViewer),
  {
    ssr: false,
    loading: () => (
      <div className="ar-doc-panel">
        <div className="ar-pdf-viewer-stage">
          <p className="ar-page-lead">Loading PDF viewer...</p>
        </div>
      </div>
    ),
  }
);
