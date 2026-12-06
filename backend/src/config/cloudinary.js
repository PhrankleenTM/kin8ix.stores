import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";

/**
 * Cloudinary SDK is used only server-side to create upload signatures and to
 * delete assets. The API secret never reaches the browser.
 */
export const CLOUDINARY_ENABLED = Boolean(
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
);

if (CLOUDINARY_ENABLED) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

function requireCloudinary() {
  if (!CLOUDINARY_ENABLED) {
    throw new Error("Cloudinary is not configured (set STORAGE_DRIVER=cloudinary and the three CLOUDINARY_* values)");
  }
}

export const UPLOAD_FOLDERS = ["products", "avatars", "banners", "brands", "categories", "pages", "site"];
export const ALLOWED_FORMATS = ["jpg", "jpeg", "png", "webp"];
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB before client-side resize

/**
 * Build a short-lived signed upload payload for direct browser uploads.
 * @param {string} folder one of UPLOAD_FOLDERS
 */
export function signUpload(folder) {
  requireCloudinary();
  const timestamp = Math.floor(Date.now() / 1000);
  const fullFolder = `king-communications/${folder}`;
  const params = {
    timestamp,
    folder: fullFolder,
    allowed_formats: ALLOWED_FORMATS.join(","),
    max_file_size: MAX_UPLOAD_BYTES,
  };
  const signature = cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET);
  return {
    signature,
    timestamp,
    apiKey: env.CLOUDINARY_API_KEY,
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    folder: fullFolder,
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    allowedFormats: ALLOWED_FORMATS,
    maxFileBytes: MAX_UPLOAD_BYTES,
  };
}

const CLOUDINARY_PREFIX = env.CLOUDINARY_CLOUD_NAME
  ? `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/`
  : "https://res.cloudinary.com/";

/** Only accept URLs that belong to our Cloudinary cloud. */
export function isOurCloudinaryUrl(url) {
  return typeof url === "string" && url.startsWith(CLOUDINARY_PREFIX);
}

/** Best-effort asset deletion; failures are logged, never fatal. */
export async function destroyAsset(publicId) {
  if (!publicId) return { ok: false };
  if (!CLOUDINARY_ENABLED) return { ok: false, error: "cloudinary disabled" };
  try {
    const result = await cloudinary.uploader.destroy(publicId, { invalidate: true });
    return { ok: result.result === "ok" || result.result === "not found", result };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

export { cloudinary };
