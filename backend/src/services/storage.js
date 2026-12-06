import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env, isProd } from "../config/env.js";
import {
  ALLOWED_FORMATS,
  MAX_UPLOAD_BYTES,
  UPLOAD_FOLDERS,
  CLOUDINARY_ENABLED,
  destroyAsset,
  isOurCloudinaryUrl,
  signUpload as signCloudinaryUpload,
} from "../config/cloudinary.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, "../..");

/**
 * Storage abstraction. `local` writes to disk and serves /uploads; `cloudinary`
 * uses signed direct browser uploads; `s3` uses Neon Object Storage.
 */
export const STORAGE_DRIVER =
  env.STORAGE_DRIVER === "cloudinary" && !CLOUDINARY_ENABLED ? "local" : env.STORAGE_DRIVER;

const S3_BUCKET = env.S3_BUCKET || "uploads";
let s3Client;

function getS3Client() {
  if (!s3Client) {
    s3Client = new S3Client({
      region: env.AWS_REGION,
      endpoint: env.AWS_ENDPOINT_URL_S3,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.AWS_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

function s3PublicUrl(key) {
  const endpoint = String(env.AWS_ENDPOINT_URL_S3 || "").replace(/\/+$/, "");
  return `${endpoint}/${S3_BUCKET}/${key}`;
}

export const uploadDir = env.UPLOAD_DIR
  ? path.resolve(backendDir, env.UPLOAD_DIR)
  : path.join(backendDir, "uploads");

export { ALLOWED_FORMATS, MAX_UPLOAD_BYTES, UPLOAD_FOLDERS };

const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isAllowedFolder(folder) {
  return UPLOAD_FOLDERS.includes(folder);
}

/** Payload the browser needs before uploading. */
export function signUpload(folder) {
  if (!isAllowedFolder(folder)) throw new Error("Invalid upload folder");
  if (STORAGE_DRIVER === "cloudinary") {
    return { provider: "cloudinary", ...signCloudinaryUpload(folder) };
  }
  return {
    provider: STORAGE_DRIVER,
    uploadUrl: "/api/uploads/file",
    folder,
    allowedFormats: ALLOWED_FORMATS,
    maxFileBytes: MAX_UPLOAD_BYTES,
  };
}

/**
 * Persist a raw image body through the active storage driver.
 * @param {{folder: string, buffer: Buffer, mime: string, baseUrl: string}} input
 */
export async function saveUpload({ folder, buffer, mime, baseUrl }) {
  if (!isAllowedFolder(folder)) throw new Error("Invalid upload folder");
  const type = String(mime || "").split(";")[0].trim().toLowerCase();
  const ext = EXT_BY_MIME[type];
  if (!ext) throw new Error("Only JPG, PNG or WebP images are allowed");
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error("Empty file");
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error("File is larger than 10 MB");

  if (STORAGE_DRIVER === "s3") {
    const key = `${folder}/${randomUUID()}.${ext}`;
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: type,
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
    return { provider: "s3", url: s3PublicUrl(key), publicId: key };
  }

  if (STORAGE_DRIVER !== "local") throw new Error("This storage driver cannot accept raw uploads");

  const dir = path.join(uploadDir, folder);
  await mkdir(dir, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(dir, name), buffer);

  const publicId = `${folder}/${name}`;
  const origin = String(baseUrl || "").replace(/\/+$/, "");
  return { provider: "local", url: `${origin}/uploads/${publicId}`, publicId };
}

/** Best-effort deletion of a previously stored asset. */
export async function deleteUpload(publicId) {
  if (!publicId) return { ok: false };
  if (STORAGE_DRIVER === "cloudinary") return destroyAsset(publicId);
  if (STORAGE_DRIVER === "s3") {
    try {
      await getS3Client().send(
        new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: String(publicId) })
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }
  const target = path.resolve(uploadDir, publicId);
  if (!target.startsWith(uploadDir + path.sep)) return { ok: false, error: "invalid path" };
  try {
    await unlink(target);
    return { ok: true };
  } catch (err) {
    return { ok: err?.code === "ENOENT", error: String(err?.message || err) };
  }
}

/** Accept both Cloudinary URLs and our own /uploads paths. */
export function isOurUploadUrl(url) {
  if (typeof url !== "string") return false;
  if (isOurCloudinaryUrl(url)) return true;
  try {
    const parsed = new URL(url, "http://localhost");
    if (parsed.pathname.startsWith("/uploads/")) return true;
    if (!env.AWS_ENDPOINT_URL_S3) return false;
    const endpoint = new URL(env.AWS_ENDPOINT_URL_S3);
    return (
      parsed.origin === endpoint.origin &&
      parsed.pathname.startsWith(`/${S3_BUCKET}/`)
    );
  } catch {
    return false;
  }
}

export const LOCAL_UPLOADS_ENABLED = STORAGE_DRIVER === "local";
export const UPLOAD_STATIC_MAX_AGE = isProd ? "7d" : 0;
