import React, { Suspense } from "react";
import type { Metadata } from "next";
import { AtlasWorkspace } from "@/features/atlas/components/AtlasWorkspace";

export const metadata: Metadata = {
  title: "2D Canine Atlas",
};

export const dynamic = "force-dynamic";

export default function AtlasPage() {
  return (
    <Suspense
      fallback={
        <div className="ar-page">
          <p style={{ color: "var(--atlas-muted)" }}>Loading canine anatomy atlas…</p>
        </div>
      }
    >
      <AtlasWorkspace />
    </Suspense>
  );
}
