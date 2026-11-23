import { NextResponse } from "next/server";
import { loadStudyPackPayload } from "@/domain/anatomy/loader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ packId: string }> }
) {
  const { packId } = await context.params;
  const payload = loadStudyPackPayload(packId);
  if (!payload) {
    return NextResponse.json(
      { error: `Unknown study pack '${packId}'.` },
      { status: 404 }
    );
  }

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-cache",
    },
  });
}
