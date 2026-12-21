import { isNull } from "drizzle-orm";
import { NextResponse } from "next/server";

import { allTables } from "@galaxy-farm/infra-db";

import { cronAuthorized } from "@/lib/cron-auth";
import { database } from "@/lib/credential-store";
import { findSaved, savedKey } from "@/lib/saved-media";
import { fileStorage } from "@/lib/storage";

/**
 * /api/cron/media-queue: the sale videos with no copy of ours yet (Eli,
 * 2026-12-21). The crawl box (`deploy/save_videos.py` in cattle-graph) asks
 * for them, downloads each with ffmpeg or yt-dlp, and PUTs the file to the
 * address given here. Nothing is marked done: a link is saved exactly when its
 * object exists, so a lot's copy is found again and the video drops off this
 * list by itself.
 */

export const dynamic = "force-dynamic";

const LIMIT = 10;
const UPLOAD_SECONDS = 6 * 60 * 60;

export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }
  const storage = fileStorage();
  if (storage === undefined) {
    return NextResponse.json({ error: "Storage is not set up here." }, { status: 503 });
  }

  const db = database();
  const lots = await db
    .select({
      id: allTables.saleLots.id,
      propertyId: allTables.saleLots.propertyId,
      links: allTables.saleLots.links,
    })
    .from(allTables.saleLots)
    .where(isNull(allTables.saleLots.deletedAt));

  const items: {
    lotId: string;
    url: string;
    key: string;
    uploadUrl: string;
    contentType: string;
  }[] = [];
  for (const lot of lots) {
    for (const link of lot.links) {
      if (items.length >= LIMIT) break;
      if (link.kind !== "video" || link.savedKey !== undefined) continue;
      if (await findSaved(storage, lot.propertyId, lot.id, link.url)) continue;
      const key = savedKey(lot.propertyId, lot.id, link.url, "mp4");
      const signed = await storage.presignUpload({
        key,
        contentType: "video/mp4",
        expiresIn: UPLOAD_SECONDS,
      });
      items.push({
        lotId: lot.id,
        url: link.url,
        key,
        uploadUrl: signed.url,
        contentType: "video/mp4",
      });
    }
  }
  return NextResponse.json({ items });
}
