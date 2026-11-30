import type { Metadata } from "next";
import React from "react";
import { StudyLibraryWorkspace } from "@/features/study/components/StudyLibraryWorkspace";

export const metadata: Metadata = {
  title: "Study Materials",
  description:
    "Upload private veterinary lecture PDFs to generate grounded summaries, mock examinations, and identification practice.",
};

export const dynamic = "force-dynamic";

export default function StudyPage() {
  return <StudyLibraryWorkspace />;
}
