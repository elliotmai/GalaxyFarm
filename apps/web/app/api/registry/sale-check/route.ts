import { NextResponse } from "next/server";

import { currentActor } from "@/lib/auth";
import { registryGraph } from "@/lib/registry";
import { checkCatalog, MAX_ITEMS, type CheckItem } from "@/lib/sale-catalog-check";

/**
 * /api/registry/sale-check: which of a sale's animals the crawled catalog
 * already holds, with their pedigree (Eli, 2026-12-21). Reads only.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await currentActor();
  if (actor === undefined) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const graph = registryGraph();
  if (graph === undefined) return NextResponse.json({ available: false });

  const body = (await request.json().catch(() => ({}))) as { items?: unknown };
  const items = Array.isArray(body.items)
    ? (body.items as CheckItem[]).filter(
        (item) => typeof item?.key === "string" && typeof item.registration === "string",
      )
    : [];
  if (items.length === 0 || items.length > MAX_ITEMS) {
    return NextResponse.json({ error: `Send 1 to ${MAX_ITEMS} animals.` }, { status: 400 });
  }
  const results = await checkCatalog(graph, items, true);
  return NextResponse.json({ available: true, results });
}
