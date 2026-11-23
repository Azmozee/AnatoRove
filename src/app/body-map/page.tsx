import React, { Suspense } from "react";
import type { Metadata } from "next";
import { BodyMapWorkspace } from "@/features/bodymap/components/BodyMapWorkspace";

export const metadata: Metadata = {
  title: "Interactive Body Map",
};

export const dynamic = "force-dynamic";

export default function BodyMapPage() {
  return (
    <Suspense
      fallback={
        <div className="ar-page">
          <p style={{ color: "var(--atlas-muted)" }}>Loading canine body map…</p>
        </div>
      }
    >
      <BodyMapWorkspace />
    </Suspense>
  );
}
