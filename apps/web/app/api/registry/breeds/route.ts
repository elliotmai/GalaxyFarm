import { NextResponse } from "next/server";

import { READABLE_REGISTRIES } from "@galaxy-farm/module-cattle";

import { currentActor } from "@/lib/auth";
import { registryGraph } from "@/lib/registry";

/**
 * /api/registry/breeds — the breeds the catalog holds papers for (§5.2).
 *
 * For the breed filter on the catalog screen. Read from the catalog, because
 * the crawler adds associations as it reaches them and a list written into
 * the app would hide every new one until somebody edited it.
 *
 * Never fails the screen: with no catalog, or a catalog that cannot list its
 * breeds, the answer is the registries this app already knows.
 */

export const dynamic = "force-dynamic";

/** New breeds arrive over days of crawling, not seconds. */
const FRESH_MS = 10 * 60 * 1000;

let cached: { at: number; breeds: readonly string[] } | undefined;

export async function GET() {
  const actor = await currentActor();
  if (actor === undefined) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  if (cached !== undefined && Date.now() - cached.at < FRESH_MS) {
    return NextResponse.json({ breeds: cached.breeds });
  }

  const graph = registryGraph();
  try {
    const breeds = graph?.breeds === undefined ? [] : await graph.breeds();
    if (breeds.length > 0) {
      cached = { at: Date.now(), breeds };
      return NextResponse.json({ breeds });
    }
  } catch {
    // Fall through to the known registries: a filter with four breeds beats
    // a filter that will not open.
  }
  return NextResponse.json({ breeds: READABLE_REGISTRIES });
}
