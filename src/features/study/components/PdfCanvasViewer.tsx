"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeftIcon,
  MaximizeIcon,
  MinimizeIcon,
  SearchIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/features/atlas/components/BrandIcons";

interface PdfCanvasViewerProps {
  documentId: string;
  fileUrl: string;
  pageCount: number;
  currentPage: number;
  onPageChange: (page: number) => void;
}

type FitMode = "width" | "page" | "custom";

export function PdfCanvasViewer({
  documentId,
  fileUrl,
  pageCount,
  currentPage,
  onPageChange,
}: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<import("pdfjs-dist").PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);

  const [numPages, setNumPages] = useState<number>(Math.max(1, pageCount));
  const [fitMode, setFitMode] = useState<FitMode>("width");
  const [scale, setScale] = useState<number>(1.15);
  const [fullscreen, setFullscreen] = useState<boolean>(false);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchMatches, setSearchMatches] = useState<
    Array<{ pageNumber: number; heading: string | null; snippet: string }>
  >([]);
  const [searching, setSearching] = useState<boolean>(false);

  // Load PDF off main thread using vendored PDF.js worker
  useEffect(() => {
    let active = true;
    setLoadingPdf(true);
    setLoadError(null);

    let loadingTask: { destroy: () => Promise<void>; promise: Promise<import("pdfjs-dist").PDFDocumentProxy> } | null =
      null;

    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
        loadingTask = pdfjs.getDocument({
          url: fileUrl,
          withCredentials: true,
        });
        const pdf = await loadingTask.promise;
        if (!active) {
          await loadingTask.destroy();
          return;
        }
        pdfDocRef.current = pdf;
        setNumPages(pdf.numPages);
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Could not load original PDF preview."
        );
      } finally {
        if (active) setLoadingPdf(false);
      }
    })();

    return () => {
      active = false;
      renderTaskRef.current?.cancel();
      if (loadingTask) {
        void loadingTask.destroy();
      }
      pdfDocRef.current = null;
    };
  }, [fileUrl]);

  const renderPage = useCallback(async () => {
    const pdf = pdfDocRef.current;
    const canvas = canvasRef.current;
    const stage = containerRef.current;
    if (!pdf || !canvas || !stage) return;

    const safePage = Math.max(1, Math.min(pdf.numPages, currentPage));
    try {
      renderTaskRef.current?.cancel();
      const page = await pdf.getPage(safePage);
      const baseViewport = page.getViewport({ scale: 1 });

      let targetScale = scale;
      if (fitMode === "width") {
        const availWidth = Math.max(260, stage.clientWidth - 40);
        targetScale = Math.min(2.4, Math.max(0.5, availWidth / baseViewport.width));
      } else if (fitMode === "page") {
        const availWidth = Math.max(260, stage.clientWidth - 40);
        const availHeight = Math.max(360, stage.clientHeight - 40);
        targetScale = Math.min(
          availWidth / baseViewport.width,
          availHeight / baseViewport.height
        );
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: targetScale });
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      const task = page.render({
        canvasContext: ctx,
        canvas,
        viewport,
      });
      renderTaskRef.current = task;
      await task.promise;
    } catch (err) {
      if (err instanceof Error && /cancel/i.test(err.message)) return;
    }
  }, [currentPage, fitMode, scale]);

  useEffect(() => {
    if (!loadingPdf && !loadError) {
      void renderPage();
    }
  }, [loadingPdf, loadError, renderPage, fullscreen]);

  useEffect(() => {
    const stage = containerRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => {
      if (fitMode !== "custom") {
        void renderPage();
      }
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [fitMode, renderPage]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) {
      setSearchMatches([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(
        `/api/study/documents/${documentId}/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          matches: Array<{ pageNumber: number; heading: string | null; snippet: string }>;
        };
        setSearchMatches(data.matches ?? []);
        if (data.matches?.[0]) {
          onPageChange(data.matches[0].pageNumber);
        }
      }
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="ar-doc-panel" data-testid="pdf-viewer-panel">
      <div className="ar-doc-panel-head">
        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="ar-btn ar-btn-secondary ar-btn-sm"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            aria-label="Previous PDF page"
          >
            <ChevronLeftIcon size={14} />
          </button>
          <span className="ar-tabular" style={{ fontSize: "13px", fontWeight: 500 }}>
            Page{" "}
            <input
              type="number"
              min={1}
              max={numPages}
              value={currentPage}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(n) && n >= 1 && n <= numPages) {
                  onPageChange(n);
                }
              }}
              aria-label="Current PDF page number"
              style={{
                width: "48px",
                padding: "3px 6px",
                borderRadius: "6px",
                border: "1px solid var(--color-border-strong)",
                background: "var(--color-bg)",
                color: "var(--color-text)",
                fontFamily: "inherit",
                fontSize: "13px",
                textAlign: "center",
              }}
            />{" "}
            of {numPages}
          </span>
          <button
            type="button"
            className="ar-btn ar-btn-secondary ar-btn-sm"
            disabled={currentPage >= numPages}
            onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}
            aria-label="Next PDF page"
          >
            Next
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={() => {
              setFitMode("custom");
              setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
            }}
            aria-label="Zoom out PDF"
          >
            <ZoomOutIcon size={15} />
          </button>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={() => {
              setFitMode("custom");
              setScale((s) => Math.min(2.5, Number((s + 0.15).toFixed(2))));
            }}
            aria-label="Zoom in PDF"
          >
            <ZoomInIcon size={15} />
          </button>
          <button
            type="button"
            className={`ar-btn ar-btn-sm ${fitMode === "width" ? "ar-btn-secondary" : "ar-btn-ghost"}`}
            onClick={() => setFitMode("width")}
          >
            Fit width
          </button>
          <button
            type="button"
            className={`ar-btn ar-btn-sm ${fitMode === "page" ? "ar-btn-secondary" : "ar-btn-ghost"}`}
            onClick={() => setFitMode("page")}
          >
            Fit page
          </button>
          <button
            type="button"
            className={`ar-btn ar-btn-sm ${searchOpen ? "ar-btn-secondary" : "ar-btn-ghost"}`}
            onClick={() => setSearchOpen((o) => !o)}
            aria-label="Search inside PDF"
          >
            <SearchIcon size={14} />
          </button>
          <button
            type="button"
            className="ar-btn ar-btn-ghost ar-btn-sm"
            onClick={() => setFullscreen((f) => !f)}
            aria-label={fullscreen ? "Exit fullscreen PDF" : "Fullscreen PDF"}
          >
            {fullscreen ? <MinimizeIcon size={15} /> : <MaximizeIcon size={15} />}
          </button>
        </div>
      </div>

      {searchOpen && (
        <div
          style={{
            padding: "10px 16px",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <form onSubmit={handleSearch} style={{ display: "flex", gap: "8px" }}>
            <input
              type="search"
              className="ar-input"
              placeholder="Search extracted text inside this PDF..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button type="submit" className="ar-btn ar-btn-secondary ar-btn-sm" disabled={searching}>
              {searching ? "..." : "Find"}
            </button>
          </form>
          {searchMatches.length > 0 && (
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {searchMatches.slice(0, 8).map((m) => (
                <button
                  key={m.pageNumber}
                  type="button"
                  className="ar-citation-chip"
                  onClick={() => onPageChange(m.pageNumber)}
                  title={m.snippet}
                >
                  Page {m.pageNumber}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        className={`ar-pdf-viewer-stage ${fullscreen ? "is-fullscreen" : ""}`}
      >
        {fullscreen && (
          <div style={{ alignSelf: "flex-end", marginBottom: "10px" }}>
            <button
              type="button"
              className="ar-btn ar-btn-secondary ar-btn-sm"
              onClick={() => setFullscreen(false)}
            >
              <MinimizeIcon size={14} />
              <span>Close fullscreen</span>
            </button>
          </div>
        )}

        {loadingPdf ? (
          <p className="ar-page-lead">Rendering original PDF...</p>
        ) : loadError ? (
          <div className="ar-config-warning" role="alert">
            <span>{loadError}</span>
          </div>
        ) : (
          <div className="ar-pdf-canvas-frame">
            <canvas ref={canvasRef} aria-label={`PDF page ${currentPage} of ${numPages}`} />
          </div>
        )}
      </div>
    </div>
  );
}
