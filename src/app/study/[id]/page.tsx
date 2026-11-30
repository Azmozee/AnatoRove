import type { Metadata } from "next";
import React from "react";
import { DocumentStudyWorkspace } from "@/features/study/components/DocumentStudyWorkspace";

export const metadata: Metadata = {
  title: "Document Study Workspace",
};

export const dynamic = "force-dynamic";

export default async function StudyDocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DocumentStudyWorkspace documentId={id} />;
}
