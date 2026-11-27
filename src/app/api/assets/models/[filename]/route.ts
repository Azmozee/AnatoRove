import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

function resolveSafeModelPath(rawFilename: string): string | null {
  let decoded = "";
  try {
    decoded = decodeURIComponent(rawFilename);
  } catch {
    return null;
  }

  // Strict single-segment filename check: disallow slashes, backslashes, or traversal
  if (
    !decoded ||
    decoded.includes("/") ||
    decoded.includes("\\") ||
    decoded.includes("..")
  ) {
    return null;
  }

  if (path.extname(decoded).toLowerCase() !== ".glb") {
    return null;
  }

  const modelsRoot = path.resolve(
    process.cwd(),
    "assets",
    "models",
    "canine",
    "exports"
  );
  const candidate = path.resolve(modelsRoot, decoded);
  if (!candidate.startsWith(modelsRoot + path.sep)) {
    return null;
  }
  if (!fs.existsSync(candidate)) {
    return null;
  }
  return candidate;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const resolved = resolveSafeModelPath(filename);
  if (!resolved) {
    return NextResponse.json(
      { error: "3D model asset not found." },
      { status: 404 }
    );
  }

  const stat = fs.statSync(resolved);
  const bytes = fs.readFileSync(resolved);

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "model/gltf-binary",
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
  const resolved = resolveSafeModelPath(filename);
  if (!resolved) {
    return new NextResponse(null, { status: 404 });
  }

  const stat = fs.statSync(resolved);
  return new NextResponse(null, {
    status: 200,
    headers: {
      "Content-Type": "model/gltf-binary",
      "Content-Length": String(stat.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
