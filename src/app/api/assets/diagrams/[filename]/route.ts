import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const ALLOWED_EXT_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

function resolveSafeDiagramPath(rawFilename: string): {
  filePath: string;
  mimeType: string;
} | null {
  const decoded = decodeURIComponent(rawFilename);
  // Strict single-segment filename check: disallow slashes, backslashes, or traversal
  if (!decoded || decoded.includes("/") || decoded.includes("\\") || decoded.includes("..")) {
    return null;
  }

  const ext = path.extname(decoded).toLowerCase();
  const mimeType = ALLOWED_EXT_MIME[ext];
  if (!mimeType) return null;

  const diagramsRoot = path.resolve(process.cwd(), "assets", "diagrams");
  const candidate = path.resolve(diagramsRoot, decoded);
  if (!candidate.startsWith(diagramsRoot + path.sep)) {
    return null;
  }
  if (!fs.existsSync(candidate)) {
    return null;
  }
  return { filePath: candidate, mimeType };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const resolved = resolveSafeDiagramPath(filename);
  if (!resolved) {
    return NextResponse.json({ error: "Diagram asset not found." }, { status: 404 });
  }

  const stat = fs.statSync(resolved.filePath);
  const bytes = fs.readFileSync(resolved.filePath);

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": resolved.mimeType,
      "Content-Length": String(stat.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function HEAD(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const resolved = resolveSafeDiagramPath(filename);
  if (!resolved) {
    return new NextResponse(null, { status: 404 });
  }

  const stat = fs.statSync(resolved.filePath);
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": resolved.mimeType,
      "Content-Length": String(stat.size),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
