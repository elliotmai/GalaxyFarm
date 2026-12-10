import { NextResponse } from "next/server";

import type { RegistryQuery } from "@galaxy-farm/module-cattle";

import { currentActor } from "@/lib/auth";
import { registryGraph } from "@/lib/registry";

/**
 * /api/registry/search — find an animal anywhere in the associations (§5.2).
 *
 * On the server for two reasons. The graph's credentials must never reach a
 * browser, and the catalog is a hundred thousand animals — far too many to
 * ship to a phone, which is why this one screen is the exception to the
 * offline-first rule the rest of the site keeps.
 *
 * Read-only by construction: the port this calls has no write on it at all.
 * The crawl is somebody else's data and this app's job is to search it and
 * copy from it, never to edit it.
 */

export const dynamic = "force-dynamic";

/**
 * The extra filters from the query string, leaving out anything unset or
 * unreadable rather than passing a NaN on to the catalog.
 */
function searchFilters(params: URLSearchParams): Partial<RegistryQuery> {
  const year = (name: string): number | undefined => {
    const value = Number(params.get(name));
    return params.get(name) === null || !Number.isInteger(value) ? undefined : value;
  };
  const horns = params.get("horns");
  const color = (params.get("color") ?? "").trim();
  const breed = (params.get("breed") ?? "").trim();
  const percent = Number(params.get("percent") ?? "0");
  const bornFrom = year("bornFrom");
  const bornTo = year("bornTo");

  return {
    ...(color === "" ? {} : { color }),
    ...(horns === "polled" || horns === "horned" || horns === "scurred" ? { horns } : {}),
    ...(bornFrom === undefined ? {} : { bornFrom }),
    ...(bornTo === undefined ? {} : { bornTo }),
    ...(params.get("clean") === "1" ? { clean: true } : {}),
    ...(breed === ""
      ? {}
      : { breedShare: { breed, percent: Number.isFinite(percent) ? percent : 0 } }),
  };
}

export async function GET(request: Request) {
  const actor = await currentActor();
  if (actor === undefined) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const graph = registryGraph();
  if (graph === undefined) {
    // Not an error: an empty answer the screen reads as "not set up here".
    return NextResponse.json({ available: false, found: [], total: 0 });
  }

  const url = new URL(request.url);
  const sex = url.searchParams.get("sex");

  try {
    const result = await graph.search({
      ...(url.searchParams.get("text") === null
        ? {}
        : { text: url.searchParams.get("text") as string }),
      ...(url.searchParams.get("association") === null
        ? {}
        : { association: url.searchParams.get("association") as string }),
      ...(sex === "male" || sex === "female" ? { sex } : {}),
      ...(url.searchParams.get("limit") === null
        ? {}
        : { limit: Number(url.searchParams.get("limit")) }),
      ...searchFilters(url.searchParams),
      ...(url.searchParams.get("offset") === null
        ? {}
        : { offset: Number(url.searchParams.get("offset")) || 0 }),
    });

    return NextResponse.json(result);
  } catch (error) {
    // The adapter puts the graph's own reason in the message, and it is worth
    // passing on: a wrong database name and an expired password look identical
    // from the outside and are fixed in different places.
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The catalog could not be searched." },
      { status: 502 },
    );
  }
}
