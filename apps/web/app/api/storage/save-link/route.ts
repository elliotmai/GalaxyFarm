import { NextResponse } from "next/server";

import { MAX_UPLOAD_BYTES } from "@galaxy-farm/core";

import { extensionFor, findSaved, pictureAllowed, savedKey } from "@/lib/saved-media";
import { fileStorage } from "@/lib/storage";
import { storageWriter } from "@/lib/storage-writer";

/**
 * /api/storage/save-link: keep our own copy of a lot's picture (Eli,
 * 2026-12-21). The server fetches it, because the sale site would not let a
 * browser, and stores it under a key worked out from the lot and the link.
 * Only the sale sites' own picture hosts are fetched, and nothing over the
 * photo limit, so this is not a way to make the server fetch anything else.
 *
 * Videos are not saved here: they need a download tool the site's functions
 * do not have, so the crawl box does them (`/api/cron/media-queue`). Asked
 * about a video, this only says whether its copy has arrived yet.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await storageWriter();
  if (caller instanceof NextResponse) return caller;
  const storage = fileStorage();
  if (storage === undefined) {
    return NextResponse.json({ error: "Storage is not set up here." }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    lotId?: unknown;
    url?: unknown;
    kind?: unknown;
  };
  if (typeof body.lotId !== "string" || typeof body.url !== "string") {
    return NextResponse.json({ error: "Send the lot and the link." }, { status: 400 });
  }
  if (!/^[0-9A-Za-z]{10,40}$/.test(body.lotId)) {
    return NextResponse.json({ error: "That is not a lot." }, { status: 400 });
  }

  const existing = await findSaved(storage, caller.propertyId, body.lotId, body.url);
  if (existing !== undefined) return NextResponse.json({ state: "saved", key: existing });

  if (body.kind === "video") return NextResponse.json({ state: "waiting" });

  const source = pictureAllowed(body.url);
  if (source === undefined) {
    return NextResponse.json({ state: "unsupported" });
  }

  let answer: Response;
  try {
    answer = await fetch(source, {
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
      headers: { accept: "image/*" },
    });
  } catch {
    return NextResponse.json({ state: "failed", error: "The picture could not be fetched." });
  }
  const type = answer.headers.get("content-type") ?? "";
  const extension = extensionFor(type);
  if (!answer.ok || extension === undefined || !type.startsWith("image/")) {
    return NextResponse.json({ state: "failed", error: "That link is not a picture." });
  }
  const bytes = new Uint8Array(await answer.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ state: "failed", error: "That picture is too large to keep." });
  }

  const key = savedKey(caller.propertyId, body.lotId, body.url, extension);
  const signed = await storage.presignUpload({ key, contentType: type, bytes: bytes.byteLength });
  const put = await fetch(signed.url, {
    method: signed.method,
    headers: { ...signed.headers, "Content-Type": type },
    body: bytes,
  });
  if (!put.ok) {
    return NextResponse.json({ state: "failed", error: "The photo store refused it." });
  }
  return NextResponse.json({ state: "saved", key });
}
