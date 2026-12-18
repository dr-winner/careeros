import { BlobNotFoundError, del, get, put } from "@vercel/blob";
import { createClient } from "@supabase/supabase-js";
import { createReadStream } from "node:fs";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { getSupabaseConfig, readEnv } from "./env";

type ResumeFile =
  | { kind: "private-blob"; url: string }
  | { kind: "public-blob"; url: string }
  | { kind: "supabase"; bucket: string; key: string }
  | { kind: "local"; key: string };

const safeName = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,249}$/;
const newKey = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\.(pdf|docx?)$/;
const safeBucket = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const localDir = () => path.join(process.cwd(), "uploads");
const localAllowed = () => !process.env.VERCEL && process.env.NODE_ENV !== "production";

function isMissing(error: unknown): boolean {
  return error instanceof BlobNotFoundError ||
    (typeof error === "object" && error !== null &&
      (("code" in error && error.code === "ENOENT") ||
        ("statusCode" in error && String(error.statusCode) === "404") ||
        ("status" in error && Number(error.status) === 404)));
}

function supabaseClient() {
  const { url, serviceKey } = getSupabaseConfig();
  if (!url || !serviceKey) throw new Error("CV storage provider not configured");
  return createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

function configuredPrivateBucket() {
  const name = readEnv("CV_PRIVATE_SUPABASE_BUCKET");
  if (name && (!safeBucket.test(name) || name === "resumes")) {
    throw new Error("CV storage requires a dedicated private bucket");
  }
  return name;
}

export function parseResumeFile(reference: string): ResumeFile {
  if (reference.startsWith("private-supabase:")) {
    const [bucket, key, extra] = reference.slice("private-supabase:".length).split("/");
    if (!extra && safeBucket.test(bucket) && bucket === configuredPrivateBucket() && newKey.test(key)) {
      return { kind: "supabase", bucket, key };
    }
  } else if (reference.startsWith("/uploads/")) {
    const key = reference.slice("/uploads/".length);
    if (safeName.test(key)) return { kind: "local", key };
  } else {
    const url = new URL(reference);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) {
      throw new Error("Unsupported CV storage reference");
    }
    if (/^[a-z0-9]+\.private\.blob\.vercel-storage\.com$/.test(url.hostname) &&
        url.pathname.startsWith("/resumes/") && newKey.test(url.pathname.slice("/resumes/".length))) {
      return { kind: "private-blob", url: url.href };
    }
    const fileName = url.pathname.slice(1);
    if (/^[a-z0-9]+\.public\.blob\.vercel-storage\.com$/.test(url.hostname) && safeName.test(fileName)) {
      return { kind: "public-blob", url: url.href };
    }
    const { url: supabaseUrl } = getSupabaseConfig();
    const prefix = "/storage/v1/object/public/resumes/";
    if (supabaseUrl && url.origin === new URL(supabaseUrl).origin && url.pathname.startsWith(prefix)) {
      const key = url.pathname.slice(prefix.length);
      if (safeName.test(key)) return { kind: "supabase", bucket: "resumes", key };
    }
  }
  throw new Error("Unsupported CV storage reference");
}

function blobToken(privateStore: boolean) {
  const token = readEnv(privateStore ? "CV_PRIVATE_BLOB_READ_WRITE_TOKEN" : "BLOB_READ_WRITE_TOKEN");
  if (!token) throw new Error("CV storage provider not configured");
  return token;
}

/** Persist an opaque server-only reference; never write to a public store. */
export async function uploadResumeFile(key: string, bytes: Buffer, contentType: string): Promise<string> {
  if (!newKey.test(key)) throw new Error("Invalid CV storage key");
  if (readEnv("CV_PRIVATE_BLOB_READ_WRITE_TOKEN")) {
    const blob = await put(`resumes/${key}`, bytes, {
      access: "private", token: blobToken(true), contentType, addRandomSuffix: false, allowOverwrite: false,
    });
    return blob.url;
  }
  const bucket = configuredPrivateBucket();
  if (bucket) {
    const client = supabaseClient();
    const metadata = await client.storage.getBucket(bucket);
    if (metadata.error || metadata.data?.public !== false) throw new Error("CV bucket is not private");
    const result = await client.storage.from(bucket).upload(key, bytes, { contentType, upsert: false });
    if (result.error) throw result.error;
    return `private-supabase:${bucket}/${key}`;
  }
  if (!localAllowed()) throw new Error("Private CV storage not configured");
  await mkdir(localDir(), { recursive: true, mode: 0o700 });
  await writeFile(path.join(localDir(), key), bytes, { mode: 0o600, flag: "wx" });
  return `/uploads/${key}`;
}

export async function readResumeFile(reference: string): Promise<ReadableStream<Uint8Array> | null> {
  const file = parseResumeFile(reference);
  try {
    if (file.kind === "private-blob") {
      const result = await get(file.url, { access: "private", token: blobToken(true), useCache: false });
      return result?.statusCode === 200 ? result.stream : null;
    }
    if (file.kind === "public-blob") {
      const result = await fetch(file.url, { cache: "no-store", redirect: "error" });
      if (result.status === 404) return null;
      if (!result.ok || !result.body) throw new Error("Legacy CV could not be retrieved");
      return result.body;
    }
    if (file.kind === "supabase") {
      const { data, error } = await supabaseClient().storage.from(file.bucket).download(file.key);
      if (error) throw error;
      return data.stream();
    }
    if (!localAllowed()) throw new Error("Local CV file is not available on this deployment");
    const filename = path.join(localDir(), file.key);
    await stat(filename);
    return Readable.toWeb(createReadStream(filename)) as ReadableStream<Uint8Array>;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** Only proceed with metadata deletion when the object is already gone or deletion succeeds. */
export async function deleteResumeFile(reference: string): Promise<void> {
  const file = parseResumeFile(reference);
  try {
    if (file.kind === "private-blob") {
      await del(file.url, { token: blobToken(true) });
    } else if (file.kind === "public-blob") {
      await del(file.url, { token: blobToken(false) });
    } else if (file.kind === "supabase") {
      const { error } = await supabaseClient().storage.from(file.bucket).remove([file.key]);
      if (error) throw error;
    } else {
      if (!localAllowed()) throw new Error("Local CV file is not available on this deployment");
      await unlink(path.join(localDir(), file.key));
    }
  } catch (error) {
    // A missing local file or explicit missing Blob is idempotent. Treat
    // other provider errors (including "bucket not found") as retryable.
    if (error instanceof BlobNotFoundError ||
        (file.kind === "local" && isMissing(error))) return;
    throw error;
  }
}
