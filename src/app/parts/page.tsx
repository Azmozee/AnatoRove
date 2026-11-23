import React, { Suspense } from "react";
import type { Metadata } from "next";
import { StructurePartsWorkspace } from "@/features/parts/components/StructurePartsWorkspace";

export const metadata: Metadata = {
  title: "4× Structure Landmarks & Small Bones",
};

export const dynamic = "force-dynamic";

export default function StructurePartsPage() {
  return (
    <Suspense
      fallback={
        <div className="ar-page">
          <p style={{ color: "var(--atlas-muted)" }}>Loading 4× vector specimen…</p>
        </div>
      }
    >
      <StructurePartsWorkspace />
    </Suspense>
  );
}
