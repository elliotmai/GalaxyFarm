import { NextResponse } from "next/server";

import { database } from "@/lib/credential-store";
import { ingest, ownerNotifier } from "@/lib/tank-scale-store";

/**
 * POST /api/scale/ingest: a scale under a semen tank reports its weight.
 *
 *   Authorization: Bearer <the scale's key>
 *   { "points": [{ "agoS": 12, "raw": 1234567, "min": 1234500, "max": 1234600 }], "fw": "1.0", "rssi": -61 }
 *   → { "ok": true, "nextS": 300 }
 *
 * No session: the board holds a key, shown once when the scale was added on
 * the Tanks screen, and only its hash is stored. The body is capped, and a
 * report that does not parse is refused without touching the tank.
 */

export const dynamic = "force-dynamic";

const MAX_BYTES = 8_192;

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "too big" }, { status: 413 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }
  const key = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim();

  try {
    const result = await ingest(database(), key, payload, new Date(), ownerNotifier());
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    console.error("[scale:ingest]", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "server" }, { status: 503 });
  }
}
