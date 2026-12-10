import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Actor } from "@galaxy-farm/core";

/**
 * `/api/registry/search` and `/api/registry/animal` with no catalog connected.
 *
 * Not connected is a state, not a failure: the answer is 200 with
 * `available: false`. A 503 made the browser log a failed request on every
 * search, for something the farm chose not to set up.
 */

const session = vi.hoisted(() => ({ signedIn: true }));
const catalog = vi.hoisted(() => ({ graph: undefined as undefined | { search: () => unknown } }));

vi.mock("@/lib/auth", () => ({
  currentActor: async () =>
    session.signedIn ? ({ id: "01ARZ3NDEKTSV4RRFFQ69G5FU1" } as unknown as Actor) : undefined,
}));

vi.mock("@/lib/registry", () => ({
  registryGraph: () => catalog.graph,
}));

const { GET: search } = await import("../app/api/registry/search/route.js");
const { GET: animal } = await import("../app/api/registry/animal/route.js");

beforeEach(() => {
  session.signedIn = true;
  catalog.graph = undefined;
});

describe("registry routes with no catalog connected", () => {
  it("answers the search 200 with available false, not 503", async () => {
    const response = await search(new Request("http://farm.test/api/registry/search?text=Montego"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ available: false, found: [], total: 0 });
  });

  it("answers the animal lookup 200 with available false, not 503", async () => {
    const response = await animal(
      new Request("http://farm.test/api/registry/animal?association=ACA&regNumber=1"),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ available: false });
  });

  it("still refuses an anonymous caller before anything else", async () => {
    session.signedIn = false;
    const response = await search(new Request("http://farm.test/api/registry/search?text=x"));

    expect(response.status).toBe(401);
  });

  it("searches the catalog when one is connected", async () => {
    const searched = vi.fn(async () => ({ found: [], total: 0 }));
    catalog.graph = { search: searched };

    const response = await search(new Request("http://farm.test/api/registry/search?text=Montego"));

    expect(response.status).toBe(200);
    expect(searched).toHaveBeenCalledWith(expect.objectContaining({ text: "Montego" }));
    expect(await response.json()).toEqual({ found: [], total: 0 });
  });
});
