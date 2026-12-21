import { NextResponse } from "next/server";

import { currentActor } from "@/lib/auth";
import { findSaved } from "@/lib/saved-media";
import { fileStorage } from "@/lib/storage";

/**
 * /api/storage/saved: where a lot's copy of a link lives, and an address to
 * read it from (Eli, 2026-12-21). Property comes from the session, never the
 * query, like the other storage routes.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await currentActor();
  if (actor === undefined) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const storage = fileStorage();
  if (storage === undefined) return NextResponse.json({ state: "unavailable" });
  const params = new URL(request.url).searchParams;
  const lotId = params.get("lotId") ?? "";
  const url = params.get("url") ?? "";
  if (!/^[0-9A-Za-z]{10,40}$/.test(lotId) || url === "") {
    return NextResponse.json({ error: "Ask for a lot and a link." }, { status: 400 });
  }
  const key = await findSaved(storage, actor.propertyId, lotId, url);
  if (key === undefined) return NextResponse.json({ state: "none" });
  return NextResponse.json({
    state: "saved",
    key,
    url: await storage.presignDownload({ key, expiresIn: 3600 }),
  });
}
