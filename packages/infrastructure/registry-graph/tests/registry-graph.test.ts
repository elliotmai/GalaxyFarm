import { describe, expect, it, vi } from "vitest";

import {
  catalogTerms,
  graphAssociation,
  neo4jRegistryGraph,
  breedsFrom,
  ourAssociation,
  SCAN_CEILING,
} from "../src/index.js";

/**
 * The Neo4j adapter, against recorded answers (spec §4.1, §5.2).
 *
 * No network and no database. The Query API returns a fixed shape — a list of
 * field names and a list of row values — so a recorded response is a faithful
 * stand-in, and the thing worth testing is the translation either side of it:
 * the graph's vocabulary in, this app's vocabulary out.
 */

const reply = (fields: string[], values: unknown[][]) => ({
  ok: true,
  status: 200,
  json: async () => ({ data: { fields, values } }),
  text: async () => "",
});

const ANIMAL_FIELDS = [
  "animal",
  "association",
  "regNumber",
  "registrations",
  "composition",
  "defects",
  "sire",
  "dam",
];

const montegoBay = [
  {
    uid: "USAM20090619Z001",
    name: "ZNT MONTEGO BAY 901W",
    sex: "M",
    dob: "2009-06-19",
    tattoo: "ZNT901W",
    color: "Black",
    horn_status: "Polled",
  },
  "MAINE",
  "402303",
  [
    { association: "MAINE", regNumber: "402303" },
    { association: "CHIA", regNumber: "359968" },
  ],
  [
    { breed: "MA", percent: 79.57 },
    { breed: "AN", percent: 14.41 },
  ],
  [
    { defect: "TH", status: "F" },
    { defect: "PHA", status: "C" },
  ],
  { association: "CHIA", regNumber: "MA364424" },
  { association: "MAINE", regNumber: "378987" },
];

const graphFor = (fetch: typeof globalThis.fetch) =>
  neo4jRegistryGraph({
    url: "neo4j+s://instance.databases.neo4j.io",
    username: "user",
    password: "secret",
    database: "instance",
    fetch,
  });

describe("the two vocabularies", () => {
  it("translates the graph's abbreviations to the breeds this app files under", () => {
    // The graph abbreviates; this app names a registry by its breed, because
    // association initials collide — `ASA` is Shorthorn here and Simmental
    // elsewhere — and a breed does not.
    expect(ourAssociation("MAINE")).toBe("Maine-Anjou");
    expect(ourAssociation("CHIA")).toBe("Chianina");
    expect(ourAssociation("SHORT")).toBe("Shorthorn");
    expect(ourAssociation("ANGUS")).toBe("Angus");
  });

  it("translates back on the way in", () => {
    expect(graphAssociation("Maine-Anjou")).toBe("MAINE");
    expect(graphAssociation("Shorthorn")).toBe("SHORT");
  });

  it("translates a filter carrying a record's old initials", () => {
    // A record written before the rename can still be the thing somebody
    // searches from, and it would otherwise reach the graph as a literal `ASA`
    // and match nothing at all.
    expect(graphAssociation("ASA")).toBe("SHORT");
    expect(graphAssociation("AAA")).toBe("ANGUS");
  });

  it("passes an unrecognized code straight through", () => {
    // A registry neither side knows about should not become a silent blank.
    expect(ourAssociation("WAGY")).toBe("WAGY");
    expect(graphAssociation("WAGY")).toBe("WAGY");
  });
});

describe("the address", () => {
  it("takes a Bolt connection string and asks the HTTP query API", async () => {
    // Nobody pasting a connection string out of the Aura console should have
    // to know that `neo4j+s://` is Bolt and the query API is plain HTTPS.
    const fetch = vi.fn().mockResolvedValue(reply(["total"], [[0]]));
    await graphFor(fetch as never).search({ text: "x" });

    expect(fetch.mock.calls[0]?.[0]).toBe(
      "https://instance.databases.neo4j.io/db/instance/query/v2",
    );
  });

  it("sends the credentials it was handed, and reads none from anywhere else", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(["total"], [[0]]));
    await graphFor(fetch as never).search({});

    const headers = (fetch.mock.calls[0]?.[1] as { headers: Record<string, string> }).headers;
    expect(headers["authorization"]).toBe(`Basic ${btoa("user:secret")}`);
  });
});

describe("reading an animal", () => {
  it("turns a row into the shape the rest of the app already speaks", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [montegoBay]));

    const found = await graphFor(fetch as never).get("Maine-Anjou", "402303");

    expect(found).toMatchObject({
      association: "Maine-Anjou",
      regNumber: "402303",
      name: "ZNT MONTEGO BAY 901W",
      sex: "male",
      tattoo: "ZNT901W",
      color: "Black",
      hornStatus: "Polled",
    });
    expect(found?.dob?.toISOString().slice(0, 10)).toBe("2009-06-19");
  });

  it("carries every registry the animal is papered in, in our codes", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [montegoBay]));

    const found = await graphFor(fetch as never).get("Maine-Anjou", "402303");

    expect(found?.registrations).toEqual([
      { association: "Maine-Anjou", regNumber: "402303" },
      { association: "Chianina", regNumber: "359968" },
    ]);
  });

  it("names the parents by registration rather than by a graph id", async () => {
    // Everything downstream identifies an outside animal by association and
    // number. A uid would have to be translated somewhere, and here is the
    // only place that knows how.
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [montegoBay]));

    const found = await graphFor(fetch as never).get("Maine-Anjou", "402303");

    expect(found?.sire).toEqual({ association: "Chianina", regNumber: "MA364424" });
    expect(found?.dam).toEqual({ association: "Maine-Anjou", regNumber: "378987" });
  });

  it("reads a founder, whose parents come back as null rather than absent", async () => {
    // Cypher's absent value is null, and `head([])` on an animal with no
    // crawled sire returns a field that is present and null. Every pedigree
    // ends in animals like this — the top row of any five-generation walk is
    // all founders — so it is the ordinary case, not the edge one.
    const row: unknown[] = [...montegoBay];
    row[6] = null;
    row[7] = null;
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [row]));

    const found = await graphFor(fetch as never).get("Maine-Anjou", "402303");

    expect(found?.name).toBe("ZNT MONTEGO BAY 901W");
    expect(found?.sire).toBeUndefined();
    expect(found?.dam).toBeUndefined();
  });

  it("survives a row whose lists came back null", async () => {
    // Same reason: a comprehension over no relationships is an empty list, but
    // a field the query did not produce at all is null, and one malformed row
    // must not take a whole page of search results down with it.
    const row: unknown[] = [...montegoBay];
    row[3] = null;
    row[4] = null;
    row[5] = null;
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [row]));

    const found = await graphFor(fetch as never).get("Maine-Anjou", "402303");

    expect(found?.regNumber).toBe("402303");
    expect(found?.registrations).toBeUndefined();
    expect(found?.breedComposition).toBeUndefined();
    expect(found?.geneticTests).toBeUndefined();
  });

  it("reads F as free and C as a carrier", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [montegoBay]));

    const found = await graphFor(fetch as never).get("Maine-Anjou", "402303");

    expect(found?.geneticTests).toEqual([
      expect.objectContaining({ defect: "TH", status: "free" }),
      expect.objectContaining({ defect: "PHA", status: "carrier" }),
    ]);
  });

  it("never rounds an unrecognized defect code down to free", async () => {
    // The same rule the page parsers follow. On a place whose house rule is
    // that no carrier comes onto it, a code nobody recognized must not read
    // as "fine".
    const row = [...montegoBay];
    row[5] = [{ defect: "TH", status: "?" }];
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [row]));

    const found = await graphFor(fetch as never).get("Maine-Anjou", "402303");

    expect(found?.geneticTests?.[0]?.status).toBe("suspect");
  });

  it("says nothing for a number the graph does not hold", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, []));

    expect(await graphFor(fetch as never).get("Maine-Anjou", "000000")).toBeUndefined();
  });
});

describe("searching", () => {
  it("asks only for the page when told to, with no scans for the counts", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [montegoBay]));

    const result = await graphFor(fetch as never).search({ text: "montego", pageOnly: true });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.found.map((animal) => animal.name)).toEqual(["ZNT MONTEGO BAY 901W"]);
    expect(result.total).toBe(1);
  });

  it("looks a bull up by its indexed name in one query", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, [montegoBay]));

    const found = await graphFor(fetch as never).lookup!("Montego-Bay", 10);

    expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetch.mock.calls[0]![1] as { body: string }).body) as {
      statement: string;
      parameters: { norm: string; number: string };
    };
    expect(body.statement).toContain("a.name_norm CONTAINS $norm");
    expect(body.parameters.norm).toBe("MONTEGOBAY");
    expect(body.parameters.number).toBe("");
    expect(found.map((animal) => animal.name)).toEqual(["ZNT MONTEGO BAY 901W"]);
  });

  it("looks up a registration number when the text has digits", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(ANIMAL_FIELDS, []));

    await graphFor(fetch as never).lookup!("AAA 1234567", 10);

    const body = JSON.parse((fetch.mock.calls[0]![1] as { body: string }).body) as {
      parameters: { number: string };
    };
    expect(body.parameters.number).toBe("AAA1234567");
  });

  it("does not rewrite every name in the crawl to search it", async () => {
    // Five nested `replace` calls per field, per animal, over a hundred
    // thousand animals is what timed the search out.
    const fetch = vi.fn().mockResolvedValue(reply(["total"], [[0]]));
    await graphFor(fetch as never).search({ text: "Montego Bay", sex: "male" });

    for (const call of fetch.mock.calls) {
      const body = JSON.parse((call[1] as { body: string }).body) as { statement: string };
      expect(body.statement).not.toContain("replace(");
    }
  });

  it("leaves the words empty when nothing was typed", async () => {
    // In step with `text`, so the one guard in front of the OR chain covers
    // both and an empty box stays "no filter".
    const fetch = vi.fn().mockResolvedValue(reply(["total"], [[0]]));
    await graphFor(fetch as never).search({ text: "   " });

    const body = JSON.parse((fetch.mock.calls[0]?.[1] as { body: string }).body) as {
      parameters: Record<string, unknown>;
    };

    expect(body.parameters["text"]).toBeNull();
    expect(body.parameters["words"]).toEqual([]);
  });

  it("says what to do when the page itself times out", async () => {
    const fetch = vi.fn().mockRejectedValue(
      Object.assign(new Error("The operation was aborted due to timeout"), {
        name: "TimeoutError",
      }),
    );

    await expect(graphFor(fetch as never).search({ text: "bull" })).rejects.toThrow(
      /took longer than 15 seconds/,
    );
  });

  it("asks in the graph's vocabulary and its own spelling of sex", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply(["total"], [[0]]))
      .mockResolvedValueOnce(reply(ANIMAL_FIELDS, []))
      .mockResolvedValueOnce(reply(["total"], [[0]]))
      // Both filters are set, so the "what did the filters remove" count runs.
      .mockResolvedValueOnce(reply(["total"], [[0]]));

    await graphFor(fetch as never).search({ association: "Shorthorn", sex: "male" });

    const body = JSON.parse((fetch.mock.calls[0]?.[1] as { body: string }).body) as {
      parameters: Record<string, unknown>;
    };
    expect(body.parameters["association"]).toBe("SHORT");
    expect(body.parameters["sex"]).toBe("M");
  });

  it("treats an empty query as no filter rather than as an empty string", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply(["total"], [[0]]))
      .mockResolvedValueOnce(reply(ANIMAL_FIELDS, []))
      .mockResolvedValueOnce(reply(["total"], [[0]]));

    await graphFor(fetch as never).search({ text: "   ", association: "" });

    const body = JSON.parse((fetch.mock.calls[0]?.[1] as { body: string }).body) as {
      parameters: Record<string, unknown>;
    };
    expect(body.parameters["text"]).toBeNull();
    expect(body.parameters["association"]).toBeNull();
  });

  it("will not hand over more than a page however large a limit is asked for", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(reply(["total"], [[0]]))
      .mockResolvedValueOnce(reply(ANIMAL_FIELDS, []))
      .mockResolvedValueOnce(reply(["total"], [[0]]));

    await graphFor(fetch as never).search({ limit: 100_000 });

    const body = JSON.parse((fetch.mock.calls[1]?.[1] as { body: string }).body) as {
      parameters: Record<string, unknown>;
    };
    expect(body.parameters["limit"]).toBe(200);
  });
});

/** The one statement a typed search sends, and what it was sent with. */
const sent = (fetch: { mock: { calls: unknown[][] } }, at = 0) =>
  JSON.parse((fetch.mock.calls[at]![1] as { body: string }).body) as {
    statement: string;
    parameters: Record<string, unknown>;
  };

const SEARCH_FIELDS = ["scanned", "unpapered", "total", "excluded", ...ANIMAL_FIELDS];

/** A row of the typed search: the counts ride along on every row. */
const searchRow = (
  counts: { scanned: number; unpapered: number; total: number; excluded: number },
  animal: unknown[] | undefined,
) => [
  counts.scanned,
  counts.unpapered,
  counts.total,
  counts.excluded,
  ...(animal ?? ANIMAL_FIELDS.map(() => null)),
];

describe("what a search box's text means", () => {
  it("spells a name the way the crawler stores it", () => {
    const terms = catalogTerms("  znt  Montego-Bay ");
    expect(terms.norm).toBe("ZNT MONTEGO BAY");
    expect(terms.words).toEqual(["ZNT", "MONTEGO", "BAY"]);
  });

  it("asks the name index about the rarest word, the longest one", () => {
    expect(catalogTerms("znt montego").seed).toBe("MONTEGO");
  });

  it("does not ask the name index about a lone letter", () => {
    // CONTAINS "A" is most of the crawl.
    expect(catalogTerms("a").seed).toBe("");
  });

  it("tries a Chianina-style number with and without its letters", () => {
    expect(catalogTerms("MA400082").numbers).toEqual(["MA400082", "400082"]);
  });

  it("tries a bare number as typed first, then with MA in front", () => {
    expect(catalogTerms("400082").numbers).toEqual(["400082", "MA400082"]);
  });

  it("does not take a herd prefix off a name as if it were a registry's", () => {
    expect(catalogTerms("SUL4000").numbers).toEqual(["SUL4000"]);
  });

  it("has no number to look up when nothing typed has a digit", () => {
    expect(catalogTerms("montego bay").numbers).toEqual([]);
  });
});

describe("the breeds the catalog holds", () => {
  it("names the crawler's codes, new ones included, in alphabetical order", () => {
    expect(breedsFrom(["SIMM", "MAINE", "LIMI", "CHIA", "BRAUN"])).toEqual([
      "Braunvieh",
      "Chianina",
      "Limousin",
      "Maine-Anjou",
      "Simmental",
    ]);
  });

  it("shows a code nobody has named yet as itself rather than hiding it", () => {
    expect(breedsFrom(["WAGY", "ANGUS", ""])).toEqual(["Angus", "WAGY"]);
  });

  it("reads them off the association nodes, not every registration", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(["code"], [["SHORT"], ["SIMM"]]));

    const breeds = await graphFor(fetch as never).breeds!();

    expect(sent(fetch).statement).toContain("(a:Association)");
    expect(breeds).toEqual(["Shorthorn", "Simmental"]);
  });

  it("filters by a new breed in the crawler's own code", () => {
    expect(graphAssociation("Simmental")).toBe("SIMM");
  });
});

describe("searching by what was typed", () => {
  it("answers in one round trip, counts and all", async () => {
    // The old search ran the page and up to three counts, each a scan of the
    // whole crawl.
    const fetch = vi
      .fn()
      .mockResolvedValue(
        reply(SEARCH_FIELDS, [
          searchRow({ scanned: 9, unpapered: 2, total: 8, excluded: 0 }, montegoBay),
        ]),
      );

    const result = await graphFor(fetch as never).search({ text: "montego" });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.found.map((animal) => animal.name)).toEqual(["ZNT MONTEGO BAY 901W"]);
    expect(result.total).toBe(8);
    expect(result.unpapered).toBe(2);
    expect(result.atLeast).toBe(false);
  });

  it("goes through indexes, never by lowercasing the whole crawl", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({ text: "ZNT Montego 402303" });

    const { statement } = sent(fetch);
    expect(statement).not.toContain("toLower(coalesce(a.name");
    expect(statement).not.toContain("replace(");
    expect(statement).toContain("a.name_norm CONTAINS $seed");
    expect(statement).toContain("r.regNumber STARTS WITH number");
    expect(statement).toContain("a.tattoo STARTS WITH $tattoo");
  });

  it("leaves out the number lookup when nothing typed has a digit", async () => {
    // A branch guarded by `$numbers <> []` would still be planned; better not
    // to send it at all.
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({ text: "montego bay" });

    expect(sent(fetch).statement).not.toContain("regNumber STARTS WITH");
  });

  it("leaves out the contains-every-word lookup for a lone letter", async () => {
    // `CONTAINS ''` or `CONTAINS 'A'` would read most of the crawl.
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({ text: "a" });

    expect(sent(fetch).statement).not.toContain("CONTAINS $seed");
  });

  it("does not ask at all when only symbols were typed", async () => {
    const fetch = vi.fn();
    const result = await graphFor(fetch as never).search({ text: "-- !" });

    expect(fetch).not.toHaveBeenCalled();
    expect(result.found).toHaveLength(0);
  });

  it("says the total is a floor once the search stopped counting", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        reply(SEARCH_FIELDS, [
          searchRow(
            { scanned: SCAN_CEILING, unpapered: 0, total: SCAN_CEILING, excluded: 0 },
            montegoBay,
          ),
        ]),
      );

    const result = await graphFor(fetch as never).search({ text: "red" });

    expect(result.atLeast).toBe(true);
    expect(result.total).toBe(SCAN_CEILING);
  });

  it("keeps the counts when nothing is left to show", async () => {
    // The statement returns one row with no animal so the counts survive an
    // empty page: "3 hidden by Angus" is the whole answer then.
    const fetch = vi
      .fn()
      .mockResolvedValue(
        reply(SEARCH_FIELDS, [
          searchRow({ scanned: 5, unpapered: 2, total: 0, excluded: 3 }, undefined),
        ]),
      );

    const result = await graphFor(fetch as never).search({ text: "znt", association: "Angus" });

    expect(result.found).toHaveLength(0);
    expect(result.total).toBe(0);
    expect(result.unpapered).toBe(2);
    expect(result.excludedByFilters).toBe(3);
  });

  it("never reports a negative exclusion", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        reply(SEARCH_FIELDS, [
          searchRow({ scanned: 1, unpapered: 0, total: 1, excluded: -2 }, montegoBay),
        ]),
      );

    const result = await graphFor(fetch as never).search({ text: "znt", sex: "male" });

    expect(result.excludedByFilters).toBe(0);
  });

  it("shows a bull papered twice once, not once per paper", async () => {
    const counts = { scanned: 1, unpapered: 0, total: 1, excluded: 0 };
    const fetch = vi
      .fn()
      .mockResolvedValue(
        reply(SEARCH_FIELDS, [searchRow(counts, montegoBay), searchRow(counts, montegoBay)]),
      );

    const result = await graphFor(fetch as never).search({ text: "znt" });

    expect(result.found).toHaveLength(1);
  });

  it("keeps two different animals that happen to share a name", async () => {
    const other: unknown[] = [...montegoBay];
    other[0] = { ...(montegoBay[0] as object), uid: "USAM20090619Z002" };
    const counts = { scanned: 2, unpapered: 0, total: 2, excluded: 0 };
    const fetch = vi
      .fn()
      .mockResolvedValue(
        reply(SEARCH_FIELDS, [searchRow(counts, montegoBay), searchRow(counts, other)]),
      );

    const result = await graphFor(fetch as never).search({ text: "znt" });

    expect(result.found).toHaveLength(2);
  });

  it("puts what was typed in parameters, never in the Cypher", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({ text: "'; MATCH (n) DETACH DELETE n //" });

    const { statement, parameters } = sent(fetch);
    expect(statement).not.toContain("DETACH DELETE");
    expect(parameters["norm"]).toBe("MATCH N DETACH DELETE N");
  });

  it("asks for the next page down the same order", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({ text: "montego", offset: 25, limit: 25 });

    expect(sent(fetch).parameters["offset"]).toBe(25);
    expect(sent(fetch).parameters["limit"]).toBe(25);
    expect(sent(fetch).statement).toContain("SKIP $offset LIMIT $limit");
  });

  it("sends the extra filters as parameters, never in the Cypher", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({
      text: "montego",
      color: " Black ",
      horns: "scurred",
      bornFrom: 2015,
      bornTo: 2018,
      clean: true,
      breedShare: { breed: "Chianina", percent: 50 },
    });

    const { statement, parameters } = sent(fetch);
    expect(parameters).toMatchObject({
      color: "black",
      horn: "S",
      bornFrom: "2015",
      bornBefore: "2019",
      clean: true,
      percent: 50,
    });
    // Every code a page might use for Chianina.
    expect(parameters["breeds"]).toEqual(expect.arrayContaining(["CA", "CH", "CHIA"]));
    expect(statement).not.toContain("Black");
    expect(statement).toContain("$color");
  });

  it("leaves every extra filter off when none is asked for", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({ text: "montego" });

    expect(sent(fetch).parameters).toMatchObject({
      color: null,
      horn: null,
      bornFrom: null,
      bornBefore: null,
      clean: false,
      breeds: null,
    });
  });

  it("filters in the graph's vocabulary", async () => {
    const fetch = vi.fn().mockResolvedValue(reply(SEARCH_FIELDS, []));
    await graphFor(fetch as never).search({
      text: "montego",
      association: "Chianina",
      sex: "male",
    });

    expect(sent(fetch).parameters["association"]).toBe("CHIA");
    expect(sent(fetch).parameters["sex"]).toBe("M");
  });
});

/**
 * The same statement against a real Neo4j, when one is named.
 *
 * Skipped in CI, which has no database. Point `REGISTRY_GRAPH_TEST_URL` at a
 * local Neo4j with cattle-graph's `schema.cypher` applied to run it.
 */
describe.skipIf(process.env["REGISTRY_GRAPH_TEST_URL"] === undefined)(
  "against a live graph",
  () => {
    const live = () =>
      neo4jRegistryGraph({
        url: process.env["REGISTRY_GRAPH_TEST_URL"] as string,
        username: process.env["REGISTRY_GRAPH_TEST_USER"] ?? "neo4j",
        password: process.env["REGISTRY_GRAPH_TEST_PASSWORD"] ?? "",
        database: process.env["REGISTRY_GRAPH_TEST_DATABASE"] ?? "neo4j",
        fetch: ((url: string, init: RequestInit) =>
          globalThis.fetch(
            url.replace(/^https:\/\/(localhost|127\.0\.0\.1)\//, "http://$1:7474/"),
            init,
          )) as never,
      });

    it("runs every shape of typed search without a Cypher error", async () => {
      for (const text of ["montego bay", "MA400082", "400082", "a", "znt 901w"]) {
        const result = await live().search({ text, association: "Maine-Anjou", sex: "male" });
        expect(result.total).toBeGreaterThanOrEqual(result.found.length);
      }
    }, 30_000);
  },
);

describe("walking a pedigree", () => {
  it("names each slot the way a breeder says it", async () => {
    // The path is walked from the ancestor down to the subject, so the steps
    // come out reversed — `[SIRE_OF, DAM_OF]` is the dam's sire.
    const fetch = vi
      .fn()
      .mockResolvedValue(
        reply(
          [...ANIMAL_FIELDS, "steps", "generation"],
          [[...montegoBay, ["SIRE_OF", "DAM_OF"], 2]],
        ),
      );

    const found = await graphFor(fetch as never).pedigree("Maine-Anjou", "402303", 5);

    expect(found[0]?.position).toBe("dam's sire");
    expect(found[0]?.generation).toBe(2);
  });

  it("keeps an ancestor once, at his nearest slot, however many papers he holds", async () => {
    const otherPapers = [...montegoBay];
    otherPapers[1] = "Angus";
    otherPapers[2] = "AN111";
    const fetch = vi.fn().mockResolvedValue(
      reply(
        [...ANIMAL_FIELDS, "steps", "generation"],
        [
          [...montegoBay, ["SIRE_OF"], 1],
          [...otherPapers, ["SIRE_OF"], 1],
          [...montegoBay, ["SIRE_OF", "DAM_OF"], 2],
        ],
      ),
    );

    const found = await graphFor(fetch as never).pedigree("Maine-Anjou", "402303", 5);

    expect(found.map((entry) => entry.position)).toEqual(["sire"]);
  });

  it("never walks further than the catalog is asked to", async () => {
    // A mistyped registration can make an animal its own grandsire, and an
    // unbounded walk on that never returns.
    const fetch = vi.fn().mockResolvedValue(reply([...ANIMAL_FIELDS, "steps", "generation"], []));

    await graphFor(fetch as never).pedigree("Maine-Anjou", "402303", 99);

    const body = JSON.parse((fetch.mock.calls[0]?.[1] as { body: string }).body) as {
      statement: string;
    };
    expect(body.statement).toContain("*1..5");
  });
});

describe("when the graph will not answer", () => {
  it("surfaces the reason rather than a bare status", async () => {
    // Most failures here are a wrong database name or an expired password,
    // and a bare 401 sends somebody looking in the wrong place.
    const fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "Neo.ClientError.Security.Unauthorized",
      json: async () => ({}),
    });

    await expect(graphFor(fetch as never).get("Maine-Anjou", "1")).rejects.toThrow(
      /401.*Unauthorized/s,
    );
  });

  it("reports an error the query itself returned", async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ errors: [{ message: "Database does not exist" }] }),
      text: async () => "",
    });

    await expect(graphFor(fetch as never).get("Maine-Anjou", "1")).rejects.toThrow(
      "Database does not exist",
    );
  });
});
