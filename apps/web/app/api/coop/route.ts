import { NextResponse } from "next/server";

import { can } from "@galaxy-farm/core";
import { coopTagSchema } from "@galaxy-farm/module-poultry";

import { currentActor } from "@/lib/auth";
import {
  COOP_EVENT_LIMIT,
  COOP_HISTORY_DAYS,
  coopConfig,
  coopServes,
  coopSource,
} from "@/lib/coop-store";

/**
 * The coop readers (spec §5.4 "Coop readers"), for the Coop screen.
 *
 *   GET  /api/coop        → { connected: false } | { connected: true, readers, tags, events, readAt }
 *   POST /api/coop  { tag, label, hen, kind, active } → { ok: true }   (add or edit a tag)
 *
 * Session-checked and server-side: the browser never holds Hive's login.
 * Reading takes `records.read`; saving a tag takes `records.write`. A tag is
 * never deleted, only retired (`active: false`), and Hive's login cannot
 * delete one either.
 */

export const dynamic = "force-dynamic";

const NOT_CONNECTED = () => NextResponse.json({ connected: false });
const UNREACHABLE = () =>
  NextResponse.json(
    {
      connected: true,
      error: "unreachable",
      detail: "Hive did not answer. Try again in a minute.",
    },
    { status: 503 },
  );

export async function GET() {
  const now = new Date();
  const actor = await currentActor();
  if (actor === undefined) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(actor, "records.read", now)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const config = coopConfig();
  if (config === undefined || !coopServes(config, actor.propertyId)) return NOT_CONNECTED();

  try {
    const since = new Date(now.getTime() - COOP_HISTORY_DAYS * 24 * 60 * 60 * 1000);
    const snapshot = await coopSource(config).read(since, COOP_EVENT_LIMIT);
    return NextResponse.json(
      { connected: true, ...snapshot },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    console.error("[coop:read]", error instanceof Error ? error.message : error);
    return UNREACHABLE();
  }
}

export async function POST(request: Request) {
  const now = new Date();
  const actor = await currentActor();
  if (actor === undefined) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(actor, "records.write", now)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const config = coopConfig();
  if (config === undefined || !coopServes(config, actor.propertyId)) return NOT_CONNECTED();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const parsed = coopTagSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "bad_request", fields: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const blank = (value: string | null) => (value === null || value === "" ? null : value);
  try {
    await coopSource(config).saveTag({
      ...parsed.data,
      label: blank(parsed.data.label),
      hen: blank(parsed.data.hen),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[coop:save]", error instanceof Error ? error.message : error);
    return UNREACHABLE();
  }
}
