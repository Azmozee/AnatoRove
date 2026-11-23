import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const decoded = decodeURIComponent(filename);

  if (
    !decoded ||
    decoded.includes("/") ||
    decoded.includes("\\") ||
    decoded.includes("..") ||
    !decoded.endsWith(".svg")
  ) {
    return NextResponse.json({ error: "Vector plate not found." }, { status: 404 });
  }

  const millerRoot = path.resolve(process.cwd(), "assets", "diagrams", "miller-2d");
  const candidate = path.resolve(millerRoot, decoded);
  if (!candidate.startsWith(millerRoot + path.sep) || !fs.existsSync(candidate)) {
    return NextResponse.json({ error: "Vector plate not found." }, { status: 404 });
  }

  const svg = fs.readFileSync(candidate, "utf8");
  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
