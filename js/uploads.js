import { api } from "./api.js";

/**
 * Upload an image through whichever storage driver the API advertises.
 * Returns { url, publicId, provider }.
 */
export async function uploadFile(file, folder) {
  if (!file) throw new Error("Choose an image first.");
  const signed = await api("/api/uploads/sign", { method: "POST", body: { folder } });
  if (signed.maxFileBytes && file.size > signed.maxFileBytes) {
    throw new Error("Image is larger than 10 MB.");
  }

  if (signed.provider !== "cloudinary") {
    const res = await fetch(signed.uploadUrl, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-Upload-Folder": signed.folder,
        "X-Requested-With": "fetch",
      },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || "Upload failed");
    return { ...data, provider: signed.provider };
  }

  const fd = new FormData();
  fd.append("file", file);
  fd.append("api_key", signed.apiKey);
  fd.append("timestamp", String(signed.timestamp));
  fd.append("signature", signed.signature);
  fd.append("folder", signed.folder);
  fd.append("allowed_formats", (signed.allowedFormats || []).join(","));
  fd.append("max_file_size", String(signed.maxFileBytes));
  const res = await fetch(signed.uploadUrl, { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || "Upload failed");
  return { url: data.secure_url, publicId: data.public_id, provider: "cloudinary" };
}
