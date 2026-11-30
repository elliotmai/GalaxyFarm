import { NextResponse } from "next/server";
import { z } from "zod";

import { can, TIMES_OF_DAY, ulidSchema } from "@galaxy-farm/core";

import { currentActor } from "@/lib/auth";
import { database } from "@/lib/credential-store";
import { saveZntLink, serverZntHerd, syncZntFeedings, zntConfig, zntServes } from "@/lib/znt-store";

/**
 * ZNT's breeding herd, for the day sheet and the Connected apps page.
 *
 *   GET  /api/znt → { propertyId, connected: false } | { propertyId, connected: true, herd }
 *   POST /api/znt { zoneId, feedTypeId, timeOfDay } → { ok: true, propertyId, herd? }
 *
 * `herd` is left out of a POST answer when the save went through but ZNT did
 * not answer the read after it.
 *
 * Reading takes `care.read` or `records.read`: the housesitter and the barn
 * kiosk feed the herd too. Linking it takes `integrations.manage`. A read also
 * catches up any tick whose feeding has not reached ZNT yet.
 */

export const dynamic = "force-dynamic";

const linkSchema = z.object({
  zoneId: ulidSchema,
  feedTypeId: ulidSchema,
  timeOfDay: z.enum(TIMES_OF_DAY),
});

export async function GET() {
  const now = new Date();
  const actor = await currentActor();
  if (actor === undefined) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(actor, "care.read", now) && !can(actor, "records.read", now)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const config = zntConfig();
  if (config === undefined || !zntServes(config, actor.propertyId)) {
    return NextResponse.json({ propertyId: actor.propertyId, connected: false });
  }
  const herd = await serverZntHerd(actor.propertyId);
  if (herd === undefined) {
    return NextResponse.json(
      { propertyId: actor.propertyId, connected: true, error: "unreachable" },
      { status: 503 },
    );
  }
  await syncZntFeedings(database(), actor.propertyId);
  return NextResponse.json(
    { propertyId: actor.propertyId, connected: true, herd },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const now = new Date();
  const actor = await currentActor();
  if (actor === undefined) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(actor, "integrations.manage", now)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsed = linkSchema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Choose the pasture, the feed and the time" },
      { status: 400 },
    );
  try {
    await saveZntLink(actor.propertyId, parsed.data);
  } catch (error) {
    console.error("[znt:link]", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "ZNT did not answer. Try again in a minute." },
      { status: 503 },
    );
  }
  return NextResponse.json({
    ok: true,
    propertyId: actor.propertyId,
    herd: await serverZntHerd(actor.propertyId),
  });
}
