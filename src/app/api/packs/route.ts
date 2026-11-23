import { NextResponse } from "next/server";
import { loadAtlasDataset } from "@/domain/anatomy/loader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const dataset = loadAtlasDataset();
  return NextResponse.json(
    {
      datasetVersion: dataset.datasetVersion,
      contentHash: dataset.contentHash,
      generatedAt: dataset.generatedAt,
      packs: dataset.packs,
    },
    {
      headers: {
        "Cache-Control": "no-cache",
      },
    }
  );
}
