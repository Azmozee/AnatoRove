import type { Metadata } from "next";
import React from "react";
import { FigureAnnotationWorkspace } from "@/features/study/components/FigureAnnotationWorkspace";

export const metadata: Metadata = {
  title: "Verify & Annotate Figures",
};

export const dynamic = "force-dynamic";

export default async function StudyDocumentFiguresPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FigureAnnotationWorkspace documentId={id} />;
}
