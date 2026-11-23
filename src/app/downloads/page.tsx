import React from "react";
import type { Metadata } from "next";
import { DownloadsWorkspace } from "@/features/downloads/components/DownloadsWorkspace";

export const metadata: Metadata = {
  title: "Offline Packs & Install",
};

export const dynamic = "force-dynamic";

export default function DownloadsPage() {
  return <DownloadsWorkspace />;
}
