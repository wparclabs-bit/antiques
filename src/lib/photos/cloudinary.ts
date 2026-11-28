import { createHash } from "node:crypto";

// Photo storage (spec: Cloudinary, free tier). One uploaded original per
// photo; every marketplace-sized variant is a derived URL transformation
// (c_limit = scale down only), so nothing is resized or stored twice.

export type StoredPhoto = {
  publicId: string;
  format: string;
  width: number;
  height: number;
};

// Longest-side pixel sizes. eBay asks for 1600px images, Etsy for 2000px;
// the app itself needs only smaller views. The listing-draft ticket will
// paste the marketplace URLs straight into its photo bundles.
export const PHOTO_VARIANTS = {
  thumbnail: 400,
  display: 1200,
  ebay: 1600,
  etsy: 2000,
} as const;

export type PhotoVariantName = keyof typeof PHOTO_VARIANTS;

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
// The browser resizes photos before upload (src/app/items/resize-photos.ts),
// compressing harder for bigger batches so one submit stays inside the
// request-body limits of the hosting platform.
export const MAX_PHOTOS_PER_UPLOAD = 10;
// An Item carries at most ten photos in total (addPhotos enforces what is
// left; extra batches land on later sittings).
export const MAX_PHOTOS_PER_ITEM = 10;

// Thrown when uploads fail or the service is not set up; actions turn this
// into a form error instead of a crash.
export class PhotoStorageError extends Error {}

function storageConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

export function isPhotoStorageConfigured(): boolean {
  return storageConfig() !== null;
}

// Cloudinary's signature: sha1 of the signed parameters sorted and joined
// "k=v&k=v", with the api secret appended.
function signParams(params: Record<string, string>, apiSecret: string) {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

async function cloudinaryRequest(
  endpoint: string,
  params: Record<string, string>,
  file?: File
): Promise<Record<string, unknown>> {
  const config = storageConfig();
  if (!config) {
    throw new PhotoStorageError(
      "Photo storage is not configured yet — see README (Cloudinary)."
    );
  }

  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000).toString() };
  const body = new FormData();
  for (const [key, value] of Object.entries(signed)) body.append(key, value);
  body.append("api_key", config.apiKey);
  body.append("signature", signParams(signed, config.apiSecret));
  if (file) body.append("file", file, file.name);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/${endpoint}`,
    { method: "POST", body }
  );
  if (!response.ok) {
    let detail = `status ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) detail = body.error.message;
    } catch {
      // Non-JSON body — keep the status-only detail.
    }
    throw new PhotoStorageError(`Cloudinary refused the request: ${detail}`);
  }
  return response.json();
}

export async function uploadItemPhoto(file: File): Promise<StoredPhoto> {
  return uploadImage("antiques/items", file);
}

// The Showcase hero image (ticket 02) lives in its own folder — one file,
// swapped whole, never part of a family photo cleanup.
export async function uploadShowcaseHero(file: File): Promise<StoredPhoto> {
  return uploadImage("antiques/showcase", file);
}

// Certificate scans live beside item photos, in their own folder, so a
// family photo cleanup can never touch compliance evidence.
export async function uploadCertificateScan(file: File): Promise<StoredPhoto> {
  // "authenticated" is Cloudinary's upload-time value for signed-delivery-
  // only assets — the bare URL 401s the moment it lands, the s-- signed
  // URL works. (The word "restricted" describes the folder tier, not the
  // upload directive.)
  return uploadImage("antiques/certificates", file, "authenticated");
}

async function uploadImage(
  folder: string,
  file: File,
  accessMode?: "authenticated"
): Promise<StoredPhoto> {
  // access_mode=authenticated (Phase 5 step 1): the asset is born signed-
  // delivery-only — a bare URL stops working the moment it lands, so the
  // folder never needs a console flip and no scan is ever briefly public.
  const params: Record<string, string> = { folder };
  if (accessMode) params.access_mode = accessMode;
  const json = (await cloudinaryRequest("image/upload", params, file)) as {
    public_id: string;
    format: string;
    width: number;
    height: number;
  };

  return {
    publicId: json.public_id,
    format: json.format,
    width: json.width,
    height: json.height,
  };
}

// Best effort: if this fails the row is still gone from our database; the
// stored original is cleaned up on Cloudinary's side eventually or can be
// purged from their console. Never blocks the user's action.
export async function destroyItemPhoto(publicId: string): Promise<void> {
  try {
    await cloudinaryRequest("image/destroy", { public_id: publicId });
  } catch {
    // Intentionally swallowed — see above.
  }
}

// Phase 5 step 4 (.scratch/phase-5/issues/04): the destroy that REPORTS —
// the orphan reconciliation needs a per-file verdict, never a silent
// swallow. Throws on refusal so the caller can record the failure.
export async function destroyCloudinaryResource(publicId: string): Promise<void> {
  await cloudinaryRequest("image/destroy", { public_id: publicId });
}

// Phase 5 step 4: the Admin API's folder listing — HTTP Basic auth (key
// plus secret), unlike the signed POST calls. Powers the orphan scan; the
// collections here are family-sized, but the cursor loop is capped anyway.
export type CloudinaryResource = {
  publicId: string;
  format: string;
  bytes: number;
  uploadedAt: Date;
};

export async function listCloudinaryResources(
  folder: string,
  maxPages = 5
): Promise<CloudinaryResource[]> {
  const config = storageConfig();
  if (!config) {
    throw new PhotoStorageError(
      "Photo storage is not configured yet — see README (Cloudinary)."
    );
  }
  const basic = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString(
    "base64"
  );
  const resources: CloudinaryResource[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const url = new URL(
      `https://api.cloudinary.com/v1_1/${config.cloudName}/resources/image`
    );
    url.searchParams.set("type", "upload");
    url.searchParams.set("prefix", folder);
    url.searchParams.set("max_results", "500");
    if (cursor) url.searchParams.set("next_cursor", cursor);
    const response = await fetch(url, {
      headers: { Authorization: `Basic ${basic}` },
    });
    if (!response.ok) {
      throw new PhotoStorageError(
        `Cloudinary refused the listing request (status ${response.status}).`
      );
    }
    const json = (await response.json()) as {
      resources?: {
        public_id: string;
        format: string;
        bytes: number;
        created_at: string;
      }[];
      next_cursor?: string;
    };
    for (const r of json.resources ?? []) {
      resources.push({
        publicId: r.public_id,
        format: r.format,
        bytes: r.bytes,
        uploadedAt: new Date(r.created_at),
      });
    }
    if (!json.next_cursor) break;
    cursor = json.next_cursor;
  }
  return resources;
}

// A derived display URL scaled to fit `maxEdge` on the longest side
// (c_limit never enlarges) — the general form photoVariantUrl specializes.
export function imageUrl(
  photo: { publicId: string; format: string },
  maxEdge: number
): string | null {
  const config = storageConfig();
  if (!config) return null;
  return `https://res.cloudinary.com/${config.cloudName}/image/upload/f_auto,q_auto,c_limit,w_${maxEdge},h_${maxEdge}/${photo.publicId}.${photo.format}`;
}

// Phase 5.5 (Owner, 2026-11-28): the PUBLIC showcase's derived URLs carry a
// diagonal site-URL watermark (bottom-left → top-right, 30% opacity) —
// anti-photo-theft for unique pieces. The mark lives in the DERIVED URL
// only: originals, listing kits, ZIP downloads and backups stay clean,
// because marketplaces refuse watermarked listing photos and the family's
// transfers must be pristine. One more derived transformation — never a
// second upload, reversible in one line.
export const WATERMARK_TEXT = "antiques-nine.vercel.app";

export function watermarkLayer(maxEdge: number): string {
  // White glyphs with a soft dark shadow — the shadow FOLLOWS THE LETTERS
  // (e_shadow), so the mark reads on dark wood AND bright ceramics without
  // the box-shaped border artifact a bo_ outline drew around the text's
  // bounding box (v2's live screenshot caught it hugging the photo edges).
  // 40% opacity; the font scales with the variant so it stays crisp
  // through rotation and the browser's downscale. a_-30 (counterclockwise)
  // runs the text from the bottom-left toward the top-right. The site
  // URL's dots and hyphens are URL-safe in text overlays.
  const font = Math.max(26, Math.round(maxEdge * 0.05));
  return `l_text:Arial_${font}_bold:${WATERMARK_TEXT},co_white,e_shadow:20,o_40,a_-30/fl_layer_apply`;
}

export function watermarkedImageUrl(
  photo: { publicId: string; format: string },
  maxEdge: number
): string | null {
  const config = storageConfig();
  if (!config) return null;
  return `https://res.cloudinary.com/${config.cloudName}/image/upload/f_auto,q_auto,c_limit,w_${maxEdge},h_${maxEdge}/${watermarkLayer(maxEdge)}/${photo.publicId}.${photo.format}`;
}

export function photoVariantUrl(
  photo: { publicId: string; format: string },
  variant: PhotoVariantName
): string | null {
  return imageUrl(photo, PHOTO_VARIANTS[variant]);
}

// The stored file itself — the browser-downscaled upload, with no derived
// transformation. The backup command and the per-item photos archive serve
// exactly what was uploaded, never a variant.
export function originalUrl(
  photo: { publicId: string; format: string }
): string | null {
  const config = storageConfig();
  if (!config) return null;
  return `https://res.cloudinary.com/${config.cloudName}/image/upload/${photo.publicId}.${photo.format}`;
}

// The download URL the backup command uses (Phase 5 step 1): certificate
// scans are access_mode=authenticated, so their originals must carry the
// signature (an empty transformation means the hash covers just
// `<publicId>.<format>` + secret); family photos stay bare originals.
export function originalDownloadUrl(
  photo: { publicId: string; format: string }
): string | null {
  const config = storageConfig();
  if (!config) return null;
  if (!photo.publicId.startsWith("antiques/certificates/")) {
    return originalUrl(photo);
  }
  const toSign = `${photo.publicId}.${photo.format}`;
  const signature = createHash("sha1")
    .update(toSign + config.apiSecret)
    .digest("base64url")
    .slice(0, 8);
  return `https://res.cloudinary.com/${config.cloudName}/image/upload/s--${signature}--/${photo.publicId}.${photo.format}`;
}

// The same variant, but served as a file download (Cloudinary's
// fl_attachment sets Content-Disposition) — the photo-bundle half of a
// listing package, one click per photo.
export function attachmentUrl(displayUrl: string): string {
  return displayUrl.replace("/image/upload/", "/image/upload/fl_attachment/");
}

// Phase 5 step 1 (.scratch/phase-5/issues/01): certificate scans upload as
// access_mode=authenticated — born signed-delivery-only, no console flip
// ever needed (proven live: bare URL 401s, signed URL serves). Scans are
// delivered as the SIGNED ORIGINAL with no transformations: Cloudinary's
// auto-transformations (f_auto/q_auto) rewrite the delivery URL, which
// breaks a signature computed on the requested path — and fidelity is what
// a compliance document wants anyway. Minted per request in the
// never-cached cockpit and API reads; s-- signatures do not expire
// (Cloudinary's exp token mechanism would be the follow-up nicety).
export function signedCertificateUrl(
  photo: { publicId: string; format: string }
): string | null {
  return originalDownloadUrl(photo);
}

// The bytes behind one photo URL (variant or original — both are unsigned
// CDN URLs). The one definition shared by the listing kits, the per-item
// photos ZIP, and the backup command: null when the fetch fails, so every
// caller can report the skip honestly instead of crashing.
export async function fetchPhotoBytes(url: string): Promise<Buffer | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    // Batch E: an absurd content-length means a broken or enormous asset —
    // skip it (callers note the missing photo) rather than buffer it whole.
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_PHOTO_BYTES) return null;
    return Buffer.from(await response.arrayBuffer());
  } catch {
    return null;
  }
}

// Client-side-of-the-API checks before any upload: the browser's file picker
// can be bypassed, so the server re-checks type, size, and count.
export function photoUploadProblem(files: File[]): string | null {
  if (files.length > MAX_PHOTOS_PER_UPLOAD) {
    return `Upload up to ${MAX_PHOTOS_PER_UPLOAD} photos at a time.`;
  }
  for (const file of files) {
    // Batch C: SVGs pass the image/ prefix check but can carry scripts —
    // refuse them explicitly before the prefix rule.
    if (file.type === "image/svg+xml") {
      return `"${file.name}" is not a supported image format.`;
    }
    if (!file.type.startsWith("image/")) {
      return `"${file.name}" is not an image.`;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return `"${file.name}" is larger than 10 MB.`;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Phase 2 PR 9: orphan hygiene. Storage is not transactional with the
// database (file 00 §5), so the two can drift; the maintenance cron reports
// the drift READ-ONLY — deletion is a separate human-approved step that
// does not exist yet.
// ---------------------------------------------------------------------------

export type OrphanReport = {
  // DB rows whose Cloudinary asset is gone (re-upload, or investigate).
  missingFromStorage: string[];
  // Storage assets no DB row references (prune candidates, human-approved).
  unreferenced: string[];
};

export function buildOrphanReport(
  dbPublicIds: string[],
  storedPublicIds: string[]
): OrphanReport {
  const stored = new Set(storedPublicIds);
  const db = new Set(dbPublicIds);
  return {
    missingFromStorage: dbPublicIds.filter((id) => !stored.has(id)),
    unreferenced: storedPublicIds.filter((id) => !db.has(id)),
  };
}

// Lists every stored public id under the app's folders via the Cloudinary
// Admin API (basic auth with the server-side key pair). Returns null when
// storage is not configured or the listing fails — the report treats null
// as "unknown", never as "empty".
export async function listStoredPublicIds(): Promise<string[] | null> {
  if (!isPhotoStorageConfigured()) return null;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const auth = Buffer.from(
    `${process.env.CLOUDINARY_API_KEY}:${process.env.CLOUDINARY_API_SECRET}`
  ).toString("base64");
  const ids: string[] = [];
  let cursor: string | undefined;
  try {
    for (let page = 0; page < 5; page++) {
      const query = new URLSearchParams({
        prefix: "antiques/",
        type: "upload",
        max_results: "500",
        ...(cursor ? { next_cursor: cursor } : {}),
      });
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/resources/by_prefix?${query}`,
        { headers: { authorization: `Basic ${auth}` } }
      );
      if (!response.ok) return null;
      const body = (await response.json()) as {
        resources?: { public_id: string }[];
        next_cursor?: string;
      };
      for (const resource of body.resources ?? []) ids.push(resource.public_id);
      cursor = body.next_cursor;
      if (!cursor) break;
    }
    return ids;
  } catch {
    return null;
  }
}

// Phase 4 (PR 4.2): the API upload cap (file 03 §7). The platform's
// ~4.5 MB serverless ingress limit cannot be raised, so an API upload is
// refused BEFORE any Cloudinary work with 413 PAYLOAD_TOO_LARGE — a
// deliberate UI/API asymmetry: the cockpit's downscaled action bodies cap
// at 12 MB, the API at 4.5 MB.
export const API_MAX_PHOTO_BYTES = 4_500_000;
