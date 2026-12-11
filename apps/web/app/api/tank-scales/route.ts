import { NextResponse } from "next/server";

import { can } from "@galaxy-farm/core";
import { scaleActionSchema } from "@galaxy-farm/module-cattle";

import { currentActor } from "@/lib/auth";
import { database } from "@/lib/credential-store";
import { applyAction, listScales } from "@/lib/tank-scale-store";

/**
 * The scales under the semen tanks, for the Tanks screen.
 *
 *   GET  /api/tank-scales            → { scales: ScaleView[] }
 *   POST /api/tank-scales { action } → { ok, key?, scale? }
 *
 * Session-checked. Reading takes `records.read`, any change `records.write`.
 * A new scale's key is in the answer to `create` and nowhere after that.
 */

export const dynamic = "force-dynamic";

export async function GET() {
  const now = new Date();
  const actor = await currentActor();
  if (actor === undefined) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(actor, "records.read", now)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  try {
    const scales = await listScales(database(), actor.propertyId, now);
    return NextResponse.json({ scales }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    console.error("[tank-scales:read]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const now = new Date();
  const actor = await currentActor();
  if (actor === undefined) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(actor, "records.write", now)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const parsed = scaleActionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try {
    const result = await applyAction(database(), actor.propertyId, parsed.data, now);
    return NextResponse.json(result, {
      status: result.ok ? 200 : 409,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    console.error("[tank-scales:write]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
