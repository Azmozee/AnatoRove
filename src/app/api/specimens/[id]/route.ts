import { NextResponse } from "next/server";
import { getSpecimenBundle } from "@/domain/anatomy/specimenArt";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const decodedId = decodeURIComponent(id);
  const bundle = getSpecimenBundle(decodedId);

  if (!bundle) {
    return NextResponse.json(
      { error: "Specimen not found", structureId: decodedId },
      { status: 404 }
    );
  }

  return NextResponse.json(bundle, {
    headers: {
      "Cache-Control": "public, max-age=3600",
    },
  });
}
