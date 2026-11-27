import { NextResponse } from "next/server";
import { loadCanine3DCatalog } from "@/domain/anatomy/canine3dLoader";

export const runtime = "nodejs";

export async function GET() {
  try {
    const catalog = loadCanine3DCatalog(process.cwd());
    return NextResponse.json(catalog, {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Failed to load canine 3D catalog.",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
