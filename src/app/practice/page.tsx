import React, { Suspense } from "react";
import type { Metadata } from "next";
import { PracticeWorkspace } from "@/features/practice/components/PracticeWorkspace";

export const metadata: Metadata = {
  title: "Identification Practice",
};

export const dynamic = "force-dynamic";

export default function PracticePage() {
  return (
    <Suspense
      fallback={
        <div className="ar-page">
          <p style={{ color: "var(--atlas-muted)" }}>Loading practice workspace…</p>
        </div>
      }
    >
      <PracticeWorkspace />
    </Suspense>
  );
}
