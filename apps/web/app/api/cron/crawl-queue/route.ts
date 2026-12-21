import { isNull } from "drizzle-orm";
import { NextResponse } from "next/server";

import { allTables } from "@galaxy-farm/infra-db";

import { cronAuthorized } from "@/lib/cron-auth";
import { database } from "@/lib/credential-store";
import { registryGraph } from "@/lib/registry";
import { checkCatalog } from "@/lib/sale-catalog-check";

/**
 * /api/cron/crawl-queue: the registration numbers on sale lots that the
 * crawled catalog does not hold yet (Eli, 2026-12-21: "adding anything new to
 * the crawlers queue").
 *
 * The crawl box cannot be written to from here, so it asks. Its daily refresh
 * calls this with the cron key and queues what comes back (`deploy/sale_seeds.py`
 * in cattle-graph). Nothing needs marking done: once the crawl has an animal
 * it stops being missing and drops out of the answer.
 *
 * Angus is not crawlable on its own (angus.org refuses bots), so its numbers
 * go to the herdbook lane, which looks Angus up by number.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }
  const graph = registryGraph();
  if (graph === undefined) {
    return NextResponse.json({ error: "The catalog is not connected here." }, { status: 503 });
  }

  const db = database();
  const lots = await db
    .select({
      id: allTables.saleLots.id,
      registration: allTables.saleLots.registration,
      breed: allTables.saleLots.breed,
    })
    .from(allTables.saleLots)
    .where(isNull(allTables.saleLots.deletedAt));

  const checks = await checkCatalog(
    graph,
    lots.flatMap((lot) =>
      lot.registration === null
        ? []
        : [{ key: lot.id, registration: lot.registration, breed: lot.breed ?? undefined }],
    ),
    false,
  );

  const seen = new Set<string>();
  const requests: { code: string; regNumber: string; seed: string; lane: string }[] = [];
  for (const check of checks) {
    if (check.status !== "missing" || check.registration === undefined) continue;
    const { code, regNumber } = check.registration;
    const id = `${code}:${regNumber}`;
    if (seen.has(id)) continue;
    seen.add(id);
    requests.push(
      code === "ANGUS"
        ? { code, regNumber, seed: `SIMM:USAAN${regNumber}`, lane: "ANGUSHB" }
        : { code, regNumber, seed: id, lane: code },
    );
  }
  return NextResponse.json({ requests });
}
