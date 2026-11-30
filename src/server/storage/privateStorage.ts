import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getServerStudyConfig } from "@/server/config/env";

export type EffectiveStorageMode = "supabase" | "s3" | "local";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super(
      "Private object storage is not configured. Configure Supabase Storage or S3 credentials in .env.local."
    );
    this.name = "StorageNotConfiguredError";
  }
}

declare global {
  var __anatoroveS3Client: S3Client | undefined;
}

export function getEffectiveStorageMode(): EffectiveStorageMode {
  const cfg = getServerStudyConfig();
  if (process.env.STORAGE_PROVIDER?.trim().toLowerCase() === "local") {
    return "local";
  }
  if (
    cfg.storageProvider === "supabase" &&
    cfg.supabaseUrl &&
    cfg.supabaseServiceRoleKey &&
    cfg.supabaseStorageBucket
  ) {
    return "supabase";
  }
  if (
    cfg.storageProvider === "s3" &&
    cfg.s3Bucket &&
    cfg.s3AccessKeyId &&
    cfg.s3SecretAccessKey
  ) {
    return "s3";
  }
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.ALLOW_LOCAL_STUDY_DB === "true"
  ) {
    return "local";
  }
  throw new StorageNotConfiguredError();
}

export function buildDocumentStorageKey(
  userId: string,
  documentId: string
): string {
  return `users/${userId}/documents/${documentId}/original.pdf`;
}

export function buildFigureStorageKey(
  userId: string,
  documentId: string,
  figureId: string,
  extension: string
): string {
  const safeExt = extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "png";
  return `users/${userId}/documents/${documentId}/figures/${figureId}.${safeExt}`;
}

function getLocalStorageRoot(): string {
  const custom = process.env.LOCAL_STUDY_STORAGE_DIR?.trim();
  if (custom) return path.resolve(custom);
  return path.resolve(process.cwd(), ".anatorove-local", "storage");
}

function resolveLocalKeyPath(storageKey: string): string {
  const root = getLocalStorageRoot();
  const normalized = storageKey.replace(/\\/g, "/").replace(/^\/+/, "");
  if (normalized.includes("..") || normalized.includes("\0")) {
    throw new Error("Invalid storage key.");
  }
  const full = path.resolve(root, normalized);
  if (!full.startsWith(root + path.sep) && full !== root) {
    throw new Error("Storage key escapes private storage root.");
  }
  return full;
}

function getS3Client(): S3Client {
  if (!globalThis.__anatoroveS3Client) {
    const cfg = getServerStudyConfig();
    globalThis.__anatoroveS3Client = new S3Client({
      region: cfg.s3Region,
      endpoint: cfg.s3Endpoint || undefined,
      forcePathStyle: cfg.s3ForcePathStyle,
      credentials:
        cfg.s3AccessKeyId && cfg.s3SecretAccessKey
          ? {
              accessKeyId: cfg.s3AccessKeyId,
              secretAccessKey: cfg.s3SecretAccessKey,
            }
          : undefined,
    });
  }
  return globalThis.__anatoroveS3Client;
}

function encodeStorageKeyPath(key: string): string {
  return key
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export async function putPrivateObject(
  storageKey: string,
  body: Buffer | Uint8Array,
  contentType: string
): Promise<void> {
  const mode = getEffectiveStorageMode();
  const cfg = getServerStudyConfig();
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);

  if (mode === "local") {
    const target = resolveLocalKeyPath(storageKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, buf);
    return;
  }

  if (mode === "supabase") {
    const url = `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.supabaseStorageBucket)}/${encodeStorageKeyPath(storageKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
        apikey: cfg.supabaseServiceRoleKey ?? "",
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: new Uint8Array(buf),
    });
    if (!res.ok) {
      throw new Error(`Supabase private storage upload failed (${res.status}).`);
    }
    return;
  }

  const s3 = getS3Client();
  await s3.send(
    new PutObjectCommand({
      Bucket: cfg.s3Bucket ?? "",
      Key: storageKey,
      Body: buf,
      ContentType: contentType,
      ACL: "private",
    })
  );
}

export async function getPrivateObjectBuffer(
  storageKey: string
): Promise<Buffer> {
  const mode = getEffectiveStorageMode();
  const cfg = getServerStudyConfig();

  if (mode === "local") {
    const target = resolveLocalKeyPath(storageKey);
    return fs.readFile(target);
  }

  if (mode === "supabase") {
    const url = `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.supabaseStorageBucket)}/${encodeStorageKeyPath(storageKey)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
        apikey: cfg.supabaseServiceRoleKey ?? "",
      },
    });
    if (!res.ok) {
      throw new Error(`Supabase private storage read failed (${res.status}).`);
    }
    const arrayBuf = await res.arrayBuffer();
    return Buffer.from(arrayBuf);
  }

  const s3 = getS3Client();
  const out = await s3.send(
    new GetObjectCommand({
      Bucket: cfg.s3Bucket ?? "",
      Key: storageKey,
    })
  );
  if (!out.Body) {
    throw new Error("Private storage object body was empty.");
  }
  const bytes = await out.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deletePrivateObject(storageKey: string): Promise<void> {
  const mode = getEffectiveStorageMode();
  const cfg = getServerStudyConfig();

  if (mode === "local") {
    const target = resolveLocalKeyPath(storageKey);
    await fs.rm(target, { force: true });
    return;
  }

  if (mode === "supabase") {
    const url = `${cfg.supabaseUrl}/storage/v1/object/${encodeURIComponent(cfg.supabaseStorageBucket)}`;
    await fetch(url, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
        apikey: cfg.supabaseServiceRoleKey ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefixes: [storageKey] }),
    });
    return;
  }

  const s3 = getS3Client();
  await s3.send(
    new DeleteObjectCommand({
      Bucket: cfg.s3Bucket ?? "",
      Key: storageKey,
    })
  );
}

export async function deletePrivateObjects(
  storageKeys: string[]
): Promise<void> {
  const unique = Array.from(new Set(storageKeys.filter(Boolean)));
  await Promise.allSettled(unique.map((key) => deletePrivateObject(key)));
}

/**
 * Generates a short-lived signed URL for direct authorized download when backed
 * by Supabase Storage or S3. For local storage, callers stream via authenticated API route.
 */
export async function createShortLivedSignedUrl(
  storageKey: string,
  expiresInSeconds?: number
): Promise<string | null> {
  const mode = getEffectiveStorageMode();
  const cfg = getServerStudyConfig();
  const ttl = expiresInSeconds ?? cfg.signedUrlTtlSeconds;

  if (mode === "local") {
    return null;
  }

  if (mode === "supabase") {
    const url = `${cfg.supabaseUrl}/storage/v1/object/sign/${encodeURIComponent(cfg.supabaseStorageBucket)}/${encodeStorageKeyPath(storageKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.supabaseServiceRoleKey}`,
        apikey: cfg.supabaseServiceRoleKey ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: ttl }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { signedURL?: string };
    if (!data.signedURL) return null;
    return `${cfg.supabaseUrl}/storage/v1${data.signedURL}`;
  }

  const s3 = getS3Client();
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: cfg.s3Bucket ?? "",
      Key: storageKey,
    }),
    { expiresIn: ttl }
  );
}
