import { createHash } from "node:crypto";

import type { FileStorage } from "@galaxy-farm/core";

/**
 * Our own copies of a lot's pictures and videos (Eli, 2026-12-20: "save the
 * videos and images so they don't disappear when the sale ends").
 *
 * The key is derived from the property, the lot and the link, so the copy can
 * be found again with no record to update: whoever saved it (this app for
 * pictures, the crawl box for videos) writes to the same key, and a lot's link
 * is "saved" exactly when that object exists.
 */

/** Pictures this app will fetch for itself. Videos go through the box. */
const PICTURE_HOSTS: readonly RegExp[] = [
  /^media\.cci\.auction$/,
  /^cci-assets(?:-private)?-production\.s3\.[a-z0-9-]+\.amazonaws\.com$/,
  /^sco-media\.azureedge\.net$/,
];

export function pictureAllowed(raw: string): URL | undefined {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return undefined;
    return PICTURE_HOSTS.some((host) => host.test(url.hostname)) ? url : undefined;
  } catch {
    return undefined;
  }
}

export function savedKey(
  propertyId: string,
  lotId: string,
  url: string,
  extension: string,
): string {
  const digest = createHash("sha1").update(url).digest("hex").slice(0, 12);
  return `${propertyId}/SaleLot/${lotId}/media-${digest}.${extension}`;
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
};
export const extensionFor = (contentType: string): string | undefined =>
  EXTENSIONS[contentType.split(";")[0]!.trim().toLowerCase()];

/** Does the bucket hold this key? A one-byte read, since a HEAD cannot reuse a GET signature. */
export async function objectExists(storage: FileStorage, key: string): Promise<boolean> {
  try {
    const url = await storage.presignDownload({ key, expiresIn: 60 });
    const response = await fetch(url, {
      headers: { range: "bytes=0-0" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return response.status === 200 || response.status === 206;
  } catch {
    return false;
  }
}

/** The key a link's copy lives at, trying each file type we store. */
export async function findSaved(
  storage: FileStorage,
  propertyId: string,
  lotId: string,
  url: string,
): Promise<string | undefined> {
  for (const extension of ["mp4", "jpg", "png", "webp", "gif"]) {
    const key = savedKey(propertyId, lotId, url, extension);
    if (await objectExists(storage, key)) return key;
  }
  return undefined;
}
