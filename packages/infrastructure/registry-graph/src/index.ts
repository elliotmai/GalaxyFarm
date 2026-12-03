import {
  MAX_CATALOG_GENERATIONS,
  registryCode,
  type RegistryAnimal,
  type RegistryGraph,
  type RegistryQuery,
} from "@galaxy-farm/module-cattle";

/**
 * The crawled association graph, in Neo4j (spec §4.1, §5.2).
 *
 * The crawler builds one `(:Animal)` per real animal, deduplicated across
 * registries on its International ID, with a `(:Registration)` per association
 * hanging off it. That shape is why this is a graph and not a table: the same
 * bull appears in a Maine-Anjou pedigree and a Chianina one under different
 * numbers, and collapsing him onto one node is the thing that makes "walk five
 * generations up" a single query instead of thirty round trips.
 *
 * ## Over HTTP rather than the Bolt driver
 *
 * Aura serves a Query API over HTTPS, so this is `fetch` and nothing else — no
 * driver dependency, no connection pool to manage inside a serverless
 * function, and a `fetch` that can be handed in, which is what lets every
 * query below be tested against recorded responses with no network and no
 * database. The Resend adapter is built the same way for the same reasons.
 *
 * ## Credentials
 *
 * Passed in, never read from the environment here. The composition root owns
 * that (§4.1), and an adapter that reaches for `process.env` is one that
 * cannot be tested twice with two different instances.
 *
 * ## The two names for one registry
 *
 * The graph abbreviates associations — `MAINE`, `CHIA`, `SHORT`, `ANGUS` — and
 * this app names them by their breed, because association initials collide
 * (`ASA` is Shorthorn here and Simmental elsewhere) and a breed does not.
 * Translating at the boundary keeps one vocabulary in the field and one in the
 * crawler, so neither has to be rebuilt to suit the other.
 *
 * The crawler's own abbreviations are not immune to the same collision, which
 * is the reason this map is written out by hand rather than derived: `SHORT`
 * means the American Shorthorn Association *in this graph*, and that is a fact
 * about the crawl, not something to infer from a string.
 */

/** Graph code → the breed this app files that registry's numbers under. */
const TO_OURS: Record<string, string> = {
  MAINE: "Maine-Anjou",
  CHIA: "Chianina",
  SHORT: "Shorthorn",
  ANGUS: "Angus",
};

const TO_GRAPH: Record<string, string> = Object.fromEntries(
  Object.entries(TO_OURS).map(([graph, ours]) => [ours, graph]),
);

/**
 * Ours → the graph's. Anything unrecognized is passed through untranslated.
 *
 * Through `registryCode` first, so a filter carrying a registration's stored
 * spelling still translates when that record predates the rename.
 */
export const graphAssociation = (code: string): string => TO_GRAPH[registryCode(code)] ?? code;
export const ourAssociation = (code: string): string => TO_OURS[code] ?? code;

export interface RegistryGraphOptions {
  /** `neo4j+s://x.databases.neo4j.io` or the https form. Either is accepted. */
  readonly url: string;
  readonly username: string;
  readonly password: string;
  /** Aura names the database after the instance; it is not always `neo4j`. */
  readonly database: string;
  readonly fetch?: typeof globalThis.fetch;
  /** Long enough for a five-generation walk, short enough not to hang a page. */
  readonly timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * How long the side counts get before the page is shown without them.
 *
 * The page of animals is the answer; the counts around it — how many in all,
 * how many unpapered, how many the filters removed — are commentary. A count
 * is a scan of the whole crawl, and letting one hold the page hostage is how a
 * search for one bull came back as "aborted due to timeout".
 */
const COUNT_TIMEOUT_MS = 8_000;

/** A page of results. Enough to choose from, small enough to read. */
const DEFAULT_LIMIT = 25;

/**
 * `neo4j+s://host` is a Bolt address; the Query API is plain HTTPS on the same
 * host. Accepting either means nobody has to know that to paste a connection
 * string in.
 */
function queryEndpoint(url: string, database: string): string {
  const host = url.trim().replace(/^(neo4j(\+s|\+ssc)?|bolt(\+s|\+ssc)?):\/\//, "");
  const bare = host.replace(/\/+$/, "").replace(/:\d+$/, "");
  return `https://${bare}/db/${encodeURIComponent(database)}/query/v2`;
}

interface QueryResult {
  readonly data?: { fields: string[]; values: unknown[][] };
  readonly errors?: { message: string; code?: string }[];
}

/** One row, as a record keyed by the names the query returned. */
type Row = Record<string, unknown>;

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/**
 * A map from the graph, or nothing.
 *
 * Cypher's absent value is `null`, not `undefined`, and it arrives over JSON as
 * literal `null` — so `head([])` on an animal with no recorded sire returns a
 * field that is present and null. Checking for `undefined` alone lets that
 * through to be read as an object. Everything the graph might not have goes
 * through here, and `typeof null === "object"` is exactly the trap being shut.
 */
const asRow = (value: unknown): Row | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Row) : undefined;

/** A list from the graph, with anything unreadable in it dropped. */
const asRows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.map(asRow).filter((entry): entry is Row => entry !== undefined) : [];

const asNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** The graph stores `M`/`F`; every screen here says male and female. */
const asSex = (value: unknown): "male" | "female" | undefined => {
  const found = asString(value)?.toUpperCase();
  return found === "M" ? "male" : found === "F" ? "female" : undefined;
};

/**
 * `F` is free, `C` is a carrier.
 *
 * Anything else lands as `suspect` rather than being dropped or rounded down —
 * the same rule the page parsers follow, and for the same reason: on a place
 * whose house rule is that no carrier comes onto it, a code nobody recognized
 * must never read as "fine".
 */
const asDefectStatus = (value: unknown): "free" | "carrier" | "suspect" => {
  const found = asString(value)?.toUpperCase();
  return found === "F" ? "free" : found === "C" ? "carrier" : "suspect";
};

/**
 * One row per animal, keeping the first of any repeats.
 *
 * The query collapses this itself; this is the net under it. Any `MATCH` that
 * fans out over a relationship — and every one here does — returns the same
 * animal once per match unless something says otherwise, and the failure looks
 * exactly like a crawl that holds a bull twice. Keyed on the crawler's own id,
 * which is what makes one animal one animal across every registry it is
 * papered in.
 */
function oncePerAnimal(rows: readonly Row[]): Row[] {
  const seen = new Set<string>();

  return rows.filter((row) => {
    const uid = asString(asRow(row["animal"])?.["uid"]);
    // Without an id there is nothing safe to compare, and dropping a row on a
    // guess is worse than showing it.
    if (uid === undefined || seen.has(uid)) return uid === undefined;
    seen.add(uid);
    return true;
  });
}

function toAnimal(row: Row): RegistryAnimal | undefined {
  const animal = asRow(row["animal"]);
  const association = asString(row["association"]);
  const regNumber = asString(row["regNumber"]);
  if (animal === undefined || association === undefined || regNumber === undefined)
    return undefined;

  const registrations = asRows(row["registrations"])
    .map((entry) => ({
      association: ourAssociation(asString(entry["association"]) ?? ""),
      regNumber: asString(entry["regNumber"]) ?? "",
    }))
    .filter((entry) => entry.association !== "" && entry.regNumber !== "");

  const breedComposition = asRows(row["composition"])
    .map((entry) => ({
      breed: asString(entry["breed"]) ?? "",
      percent: asNumber(entry["percent"]) ?? 0,
    }))
    .filter((entry) => entry.breed !== "");

  const geneticTests = asRows(row["defects"])
    .map((entry) => ({
      defect: asString(entry["defect"]) ?? "",
      status: asDefectStatus(entry["status"]),
      notes: "From the association crawl",
    }))
    .filter((entry) => entry.defect !== "");

  /**
   * A parent, if the crawl has one on file.
   *
   * Absent far more often than not: every pedigree ends in animals whose own
   * parents were never crawled, so the top row of any five-generation walk is
   * all founders. Nothing is wrong with that, and it must not read as an error.
   */
  const parent = (key: string) => {
    const found = asRow(row[key]);
    if (found === undefined) return undefined;
    const parentAssociation = asString(found["association"]);
    const parentReg = asString(found["regNumber"]);
    if (parentAssociation === undefined || parentReg === undefined) return undefined;
    return { association: ourAssociation(parentAssociation), regNumber: parentReg };
  };

  const dob = asString(animal["dob"]);

  return {
    association: ourAssociation(association),
    regNumber,
    name: asString(animal["name"]) ?? `${ourAssociation(association)} ${regNumber}`,
    ...(registrations.length === 0 ? {} : { registrations }),
    ...(asString(animal["tattoo"]) === undefined ? {} : { tattoo: asString(animal["tattoo"]) }),
    ...(asSex(animal["sex"]) === undefined ? {} : { sex: asSex(animal["sex"]) }),
    ...(dob === undefined || Number.isNaN(new Date(dob).getTime()) ? {} : { dob: new Date(dob) }),
    ...(asString(animal["color"]) === undefined ? {} : { color: asString(animal["color"]) }),
    ...(asString(animal["horn_status"]) === undefined
      ? {}
      : { hornStatus: asString(animal["horn_status"]) }),
    ...(breedComposition.length === 0 ? {} : { breedComposition }),
    ...(geneticTests.length === 0 ? {} : { geneticTests }),
    ...(parent("sire") === undefined ? {} : { sire: parent("sire") }),
    ...(parent("dam") === undefined ? {} : { dam: parent("dam") }),
  } as RegistryAnimal;
}

/**
 * Everything about one animal, gathered in a single query.
 *
 * Written once and shared by all three calls, because a search that returned
 * less than a lookup would mean the row somebody clicked changed shape under
 * them.
 */
const RETURN_ANIMAL = `
  a { .* } AS animal,
  reg.association AS association,
  reg.regNumber AS regNumber,
  [(a)-[:HAS_REGISTRATION]->(other:Registration) |
    { association: other.association, regNumber: other.regNumber }] AS registrations,
  [(a)-[c:HAS_COMPOSITION]->(b:Breed) | { breed: b.code, percent: c.percent }] AS composition,
  [(a)-[t:TESTED]->(x:Defect) | { defect: x.code, status: t.status }] AS defects,
  head([(s:Animal)-[:SIRE_OF]->(a) |
    head([(s)-[:HAS_REGISTRATION]->(sr:Registration) |
      { association: sr.association, regNumber: sr.regNumber }])]) AS sire,
  head([(d:Animal)-[:DAM_OF]->(a) |
    head([(d)-[:HAS_REGISTRATION]->(dr:Registration) |
      { association: dr.association, regNumber: dr.regNumber }])]) AS dam`;

/**
 * How many animals each way of matching may hand over before the search stops
 * looking.
 *
 * The crawl holds about 1.4 million animals. A word like "red" or a herd prefix
 * like "ZNT" matches tens of thousands of them, and reading every one to count
 * and sort them is a scan of the whole crawl. Past this the total is reported
 * as a floor ("1,000+") and somebody narrows the search, which they would have
 * to do anyway to find one animal in a thousand.
 */
export const SCAN_CEILING = 1_000;

/** What a search box's text means to the catalog, worked out once. */
export interface CatalogTerms {
  /** The crawler's `name_norm` spelling: uppercase letters, digits, single spaces. */
  readonly norm: string;
  /** Each word of it. Every one has to appear in a name for the name to match. */
  readonly words: readonly string[];
  /**
   * The word that goes to the name index. The longest, since it is the rarest:
   * "ZNT MONTEGO" looks up MONTEGO and checks ZNT on the few hundred it finds,
   * instead of checking MONTEGO on every ZNT animal.
   */
  readonly seed: string;
  /**
   * Registration numbers to look up by their start.
   *
   * The Chianina herdbook files Maine-Anjou bulls as `MA402303` while the
   * Maine-Anjou herdbook calls the same animal `402303`, and people type
   * either. So a number with two letters in front is also tried without them,
   * and a bare number is also tried with `MA` in front. The number as typed
   * comes first and ranks above the variants.
   */
  readonly numbers: readonly string[];
  /** A tattoo, looked up by its start. Tattoos have no spaces. */
  readonly tattoo: string;
}

/** Shorter than this and a word matches too much of the crawl to be worth asking. */
const MIN_SEED = 2;

export function catalogTerms(text: string): CatalogTerms {
  // Same rules as the crawler's norm_name, a leading "[ZNT707T]" prefix aside.
  const norm = text
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = norm === "" ? [] : norm.split(" ");
  const longest = words.reduce((best, word) => (word.length > best.length ? word : best), "");
  const compact = norm.replace(/ /g, "");

  const numbers = new Set<string>();
  if (/[0-9]/.test(compact)) {
    numbers.add(compact);
    const lettered = /^[A-Z]{2}([0-9]+)$/.exec(compact);
    if (lettered?.[1] !== undefined) numbers.add(lettered[1]);
    if (/^[0-9]+$/.test(compact)) numbers.add(`MA${compact}`);
  }

  return {
    norm,
    words,
    seed: longest.length >= MIN_SEED ? longest : "",
    numbers: [...numbers],
    tattoo: compact.length >= MIN_SEED ? compact : "",
  };
}

/**
 * The search for typed text, as one statement and one round trip.
 *
 * Every way in is an index seek, never a scan:
 *
 * - an exact name and a name that starts with the words, on the range index
 *   on `name_norm`;
 * - a name that contains every word, on the text index on `name_norm`
 *   (cattle-graph `schema.cypher`), seeded with the rarest word;
 * - a registration number by its start, on the range index on `regNumber`;
 * - a tattoo by its start, on the range index on `tattoo`.
 *
 * The old search lowercased every name, tattoo and number in the crawl and
 * tested each one: a full scan of 1.4 million animals for the page, and up to
 * three more for the counts. On the live crawl it took seconds when it
 * answered at all.
 *
 * Each branch hands over at most `SCAN_CEILING` animals. Those are ranked:
 * an exact number or tattoo; an exact name; a name, number or tattoo that
 * starts with what was typed; a name holding every word as a whole word
 * ("SKY" in "BIG SKY 82Y"); one where every word starts a word ("82" in
 * "82Y"); one that merely contains them ("82" in "282A"); and last a number
 * that only matched with its prefix added or taken off. Then the registry and
 * sex filters are applied, and the counts the screen shows (how many in all,
 * how many unpapered, how many the filters removed) are taken from that same
 * set rather than three more scans.
 *
 * Branches are only included when they have something to look for. A branch
 * guarded by `$seed <> ''` still runs its index seek with an empty string, and
 * `CONTAINS ''` is every animal in the crawl.
 *
 * The statement is assembled from fixed fragments only. What was typed goes in
 * parameters, never into the text.
 */
function textSearchStatement(terms: CatalogTerms): string {
  const branches: string[] = [];

  if (terms.norm !== "") {
    branches.push(`
      MATCH (a:Animal) WHERE a.name_norm = $norm
      RETURN a, 1 AS rank LIMIT $scan`);
    branches.push(`
      MATCH (a:Animal) WHERE a.name_norm STARTS WITH $norm
      RETURN a, 2 AS rank LIMIT $scan`);
  }
  if (terms.seed !== "") {
    branches.push(`
      MATCH (a:Animal) WHERE a.name_norm CONTAINS $seed
      WITH a WHERE all(word IN $words WHERE a.name_norm CONTAINS word)
      WITH a LIMIT $scan
      RETURN a,
        CASE WHEN all(word IN $words WHERE (' ' + a.name_norm + ' ') CONTAINS (' ' + word + ' '))
               THEN 3
             WHEN all(word IN $words WHERE (' ' + a.name_norm) CONTAINS (' ' + word))
               THEN 4
             ELSE 5 END AS rank`);
  }
  if (terms.numbers.length > 0) {
    branches.push(`
      UNWIND $numbers AS number
      MATCH (r:Registration) WHERE r.regNumber STARTS WITH number
      WITH r, number LIMIT $scan
      MATCH (a:Animal)-[:HAS_REGISTRATION]->(r)
      RETURN a, CASE WHEN r.regNumber = number THEN 0
                     WHEN number = $numbers[0] THEN 2 ELSE 6 END AS rank`);
  }
  if (terms.tattoo !== "") {
    branches.push(`
      MATCH (a:Animal) WHERE a.tattoo STARTS WITH $tattoo
      RETURN a, CASE WHEN a.tattoo = $tattoo THEN 0 ELSE 2 END AS rank LIMIT $scan`);
  }

  return `
    CALL {${branches.join("\n      UNION")}
    }
    WITH a, min(rank) AS rank
    WITH a, rank, [(a)-[:HAS_REGISTRATION]->(r:Registration) | r] AS regs
    WITH collect({ a: a, rank: rank, regs: regs }) AS candidates
    WITH candidates,
         [x IN candidates WHERE size(x.regs) > 0] AS papered,
         size([x IN candidates WHERE size(x.regs) = 0
               AND ($sex IS NULL OR x.a.sex = $sex)]) AS unpapered
    WITH size(candidates) AS scanned, papered, unpapered,
         [x IN papered WHERE ($sex IS NULL OR x.a.sex = $sex)
            AND ($association IS NULL
                 OR any(r IN x.regs WHERE r.association = $association))] AS kept
    UNWIND CASE WHEN size(kept) = 0 THEN [null] ELSE kept END AS x
    WITH scanned, unpapered, size(kept) AS total, size(papered) - size(kept) AS excluded, x
    ORDER BY x.rank, x.a.name, x.a.uid
    SKIP $offset LIMIT $limit
    WITH scanned, unpapered, total, excluded, x.a AS a,
         head([r IN x.regs WHERE $association IS NULL OR r.association = $association
               | r]) AS reg
    RETURN scanned, unpapered, total, excluded,
           ${RETURN_ANIMAL}`;
}

export function neo4jRegistryGraph(options: RegistryGraphOptions): RegistryGraph {
  const doFetch = options.fetch ?? globalThis.fetch;
  const endpoint = queryEndpoint(options.url, options.database);
  const authorization = `Basic ${btoa(`${options.username}:${options.password}`)}`;

  async function run(
    statement: string,
    parameters: Record<string, unknown>,
    timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  ): Promise<Row[]> {
    let response: Response;
    try {
      response = await doFetch(endpoint, {
        method: "POST",
        headers: {
          authorization,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ statement, parameters }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      // The platform's own words here are "The operation was aborted due to
      // timeout", which says nothing about what to do next.
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(
          `The catalog took longer than ${Math.round(timeoutMs / 1000)} seconds to answer. ` +
            "Try a registration number or a longer part of the name.",
        );
      }
      throw error;
    }

    if (!response.ok) {
      // The body carries Neo4j's own reason, which is worth surfacing: most
      // failures here are a wrong database name or an expired password, and a
      // bare 401 sends somebody looking in the wrong place.
      const detail = await response.text().catch(() => "");
      throw new Error(`The registry graph answered ${response.status}: ${detail.slice(0, 400)}`);
    }

    const payload = (await response.json()) as QueryResult;
    if (payload.errors !== undefined && payload.errors.length > 0) {
      throw new Error(payload.errors.map((error) => error.message).join("; "));
    }

    const fields = payload.data?.fields ?? [];
    return (payload.data?.values ?? []).map((values) =>
      Object.fromEntries(fields.map((field, at) => [field, values[at]])),
    );
  }

  /**
   * A name match that does not care how the crawl spaced the words.
   *
   * `CONTAINS` is an exact substring test, and a crawled name is not exactly
   * what it looks like: a page that renders "ZNT MONTEGO BAY" can hold a
   * non-breaking space between the words, or two spaces, or a tab. Typing the
   * name as it appears on screen then matches nothing at all.
   *
   * So the name is matched word by word: every word typed has to appear in it,
   * and whatever separates them in the crawl never enters into it. This used
   * to squash the spaces out of both sides with five nested `replace` calls on
   * every field of every animal — correct, and slow enough on a hundred
   * thousand animals that the search timed out before it answered.
   *
   * The whole phrase is still tried first, as the cheap common case. Tattoos
   * and numbers have no spaces in them, so they get the plain test alone.
   */
  const matches = (property: string): string => `toLower(coalesce(${property}, '')) CONTAINS $text`;

  const nameMatches = `(${matches("a.name")}
           OR all(word IN $words WHERE toLower(coalesce(a.name, '')) CONTAINS word))`;

  /**
   * The `WHERE` every search shares.
   *
   * Nulls mean "no filter", which keeps one statement rather than assembling
   * Cypher by string concatenation — a query built by pasting user input into
   * a string is how somebody's search box becomes a way to run anything.
   */
  const WHERE = `
    WHERE ($association IS NULL OR reg.association = $association)
      AND ($sex IS NULL OR a.sex = $sex)
      AND ($text IS NULL
           OR ${nameMatches}
           OR ${matches("a.tattoo")}
           OR ${matches("reg.regNumber")})`;

  /**
   * The same text match, against an animal with no papers at all.
   *
   * The search proper is an inner match on `HAS_REGISTRATION`, so an animal
   * with no `(:Registration)` cannot come back from it however well it
   * matches — and that is not a rare shape. A pedigree walk creates a sire the
   * moment somebody's papers name him, and his own registration only appears
   * when the crawl reaches him.
   *
   * Those animals cannot be opened or brought across, because everything
   * downstream identifies a catalog animal by association and number. What
   * they can be is *counted*, so the screen says "two more match but have no
   * papers yet" instead of "nothing matched" — which is false, and sends
   * somebody who has just seen the animal in the database looking for a fault
   * in the app.
   *
   * No association clause: these have no registration for one to apply to.
   */
  /**
   * The words alone, with the registry and sex filters taken off.
   *
   * So the screen can tell "the catalog does not hold this" from "your
   * filters removed it", which look identical — an empty table — and are fixed
   * in completely different places.
   */
  const TEXT_ONLY = `
    MATCH (a:Animal)-[:HAS_REGISTRATION]->(reg:Registration)
    WHERE ($text IS NULL
           OR ${nameMatches}
           OR ${matches("a.tattoo")}
           OR ${matches("reg.regNumber")})
    RETURN count(DISTINCT a) AS total`;

  const UNPAPERED = `
    MATCH (a:Animal)
    WHERE ($sex IS NULL OR a.sex = $sex)
      AND ($text IS NULL
           OR ${nameMatches}
           OR ${matches("a.tattoo")})
      AND NOT (a)-[:HAS_REGISTRATION]->(:Registration)
    RETURN count(a) AS total`;

  const parametersFor = (query: RegistryQuery) => ({
    association:
      query.association === undefined || query.association === ""
        ? null
        : graphAssociation(query.association),
    sex: query.sex === undefined ? null : query.sex === "male" ? "M" : "F",
    text:
      query.text === undefined || query.text.trim() === "" ? null : query.text.trim().toLowerCase(),
    // The same words one by one, to match a name the crawl spaced differently.
    // Empty in step with `text` being null, so the guard in front of the OR
    // chain covers both.
    words:
      query.text === undefined || query.text.trim() === ""
        ? []
        : query.text.trim().toLowerCase().split(/\s+/u),
  });

  return {
    async search(query) {
      const parameters = parametersFor(query);
      const limit = Math.max(1, Math.min(query.limit ?? DEFAULT_LIMIT, 200));

      if (parameters.text !== null) {
        const terms = catalogTerms(query.text ?? "");
        // Only symbols: nothing an index can be asked about.
        if (terms.norm === "") {
          return { found: [], total: 0, unpapered: 0, excludedByFilters: 0 };
        }

        const rows = await run(textSearchStatement(terms), {
          association: parameters.association,
          sex: parameters.sex,
          norm: terms.norm,
          words: terms.words,
          seed: terms.seed,
          numbers: terms.numbers,
          tattoo: terms.tattoo,
          scan: SCAN_CEILING,
          offset: Math.max(0, Math.floor(query.offset ?? 0)),
          limit,
        });

        const first = rows[0] ?? {};
        const found = oncePerAnimal(rows.filter((row) => asRow(row["animal"]) !== undefined))
          .map(toAnimal)
          .filter((entry): entry is RegistryAnimal => entry !== undefined);

        return {
          found,
          total: asNumber(first["total"]) ?? found.length,
          unpapered: asNumber(first["unpapered"]) ?? 0,
          excludedByFilters: Math.max(0, asNumber(first["excluded"]) ?? 0),
          atLeast: (asNumber(first["scanned"]) ?? 0) >= SCAN_CEILING,
        };
      }

      // Counted separately rather than by collecting everything and measuring
      // it: a match on a common name is tens of thousands of animals, and
      // materializing them to learn how many there were is how a search box
      // takes a database down.
      // Only worth asking when something could have excluded a row. With no
      // filters set it is the same query as the count, and a round trip to
      // learn nothing is a round trip on somebody's phone.
      const filtered = parameters.association !== null || parameters.sex !== null;

      // Only the page is required. A count that times out or fails leaves its
      // figure at what the page itself shows, rather than failing the search.
      const count = (statement: string): Promise<Row[]> =>
        query.pageOnly === true
          ? Promise.resolve([])
          : run(statement, parameters, COUNT_TIMEOUT_MS).catch(() => []);

      const [counted, page, unpapered, textOnly] = await Promise.all([
        count(
          `MATCH (a:Animal)-[:HAS_REGISTRATION]->(reg:Registration) ${WHERE}
           RETURN count(DISTINCT a) AS total`,
        ),
        run(
          // One row per animal, not per paper. The match fans out over
          // registrations, so a bull papered in two associations came back
          // twice — and the count above says `DISTINCT a`, so the header and
          // the table disagreed about how many animals there were.
          //
          // Collapsed by keeping the first registration that satisfied the
          // filter, ordered so the choice is the same on every run rather than
          // whichever the planner reached first. `LIMIT` then bounds animals,
          // which is what a page of results is measured in.
          `MATCH (a:Animal)-[:HAS_REGISTRATION]->(reg:Registration) ${WHERE}
           WITH a, reg ORDER BY reg.association, reg.regNumber
           WITH a, head(collect(reg)) AS reg
           ORDER BY a.name, reg.regNumber
           LIMIT $limit
           RETURN ${RETURN_ANIMAL}`,
          { ...parameters, limit },
        ),
        count(UNPAPERED),
        filtered ? count(TEXT_ONLY) : Promise.resolve([]),
      ]);

      const found = oncePerAnimal(page)
        .map(toAnimal)
        .filter((entry): entry is RegistryAnimal => entry !== undefined);
      const total = asNumber(counted[0]?.["total"]) ?? found.length;

      return {
        found,
        total,
        unpapered: asNumber(unpapered[0]?.["total"]) ?? 0,
        // Never negative: the unfiltered count can only be the larger of the
        // two, but a graph changing between two concurrent queries could make
        // it look otherwise, and a negative "excluded" is nonsense on screen.
        // And nothing at all when the count it is measured against did not come
        // back: a page length is not a total to subtract from.
        excludedByFilters:
          counted.length === 0
            ? 0
            : Math.max(0, (asNumber(textOnly[0]?.["total"]) ?? total) - total),
      };
    },

    async lookup(text, limit) {
      // The crawler's `name_norm`: uppercase letters, digits and single spaces,
      // indexed. Comparing it as stored, with no function wrapped round it, is
      // what keeps this off the whole-crawl scan `search` pays for, and the
      // animals are narrowed before their registrations are expanded.
      const norm = text
        .toUpperCase()
        .replace(/[^A-Z0-9 ]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const compact = text.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
      const number = /[0-9]/.test(compact) ? compact : "";
      if (norm === "" && number === "") return [];
      const cap = Math.max(1, Math.min(limit, 50));
      const rows = await run(
        `CALL {
           MATCH (a:Animal) WHERE $norm <> '' AND a.name_norm CONTAINS $norm
           RETURN a LIMIT $cap
           UNION
           MATCH (a:Animal)-[:HAS_REGISTRATION]->(:Registration { regNumber: $number })
           WHERE $number <> ''
           RETURN a LIMIT $cap
         }
         MATCH (a)-[:HAS_REGISTRATION]->(reg:Registration)
         WITH a, reg ORDER BY reg.association, reg.regNumber
         WITH a, head(collect(reg)) AS reg
         ORDER BY a.name
         LIMIT $cap
         RETURN ${RETURN_ANIMAL}`,
        { norm, number, cap },
      );
      return oncePerAnimal(rows)
        .map(toAnimal)
        .filter((entry): entry is RegistryAnimal => entry !== undefined);
    },

    async get(association, regNumber) {
      const rows = await run(
        `MATCH (a:Animal)-[:HAS_REGISTRATION]->(reg:Registration
           { association: $association, regNumber: $regNumber })
         RETURN ${RETURN_ANIMAL}`,
        { association: graphAssociation(association), regNumber },
      );
      return rows.length === 0 ? undefined : toAnimal(rows[0] as Row);
    },

    async pedigree(association, regNumber, generations) {
      const depth = Math.max(1, Math.min(generations, MAX_CATALOG_GENERATIONS));

      // The one query a graph is genuinely better at. `SIRE_OF|DAM_OF` walked
      // backwards from the subject, bounded — bounded because a mistyped
      // registration can make an animal its own grandsire, and an unbounded
      // walk on that never returns.
      const rows = await run(
        `MATCH (subject:Animal)-[:HAS_REGISTRATION]->(:Registration
           { association: $association, regNumber: $regNumber })
         MATCH path = (a:Animal)-[:SIRE_OF|DAM_OF*1..${depth}]->(subject)
         WITH a, subject, path,
              [rel IN relationships(path) | type(rel)] AS steps
         MATCH (a)-[:HAS_REGISTRATION]->(reg:Registration)
         RETURN ${RETURN_ANIMAL}, steps, length(path) AS generation
         ORDER BY generation, a.name`,
        { association: graphAssociation(association), regNumber },
      );

      // One row per registration the ancestor holds; the query orders by
      // generation, so keeping the first keeps his nearest position.
      return oncePerAnimal(rows)
        .map((row) => {
          const animal = toAnimal(row);
          if (animal === undefined) return undefined;
          const steps = (row["steps"] as string[] | undefined) ?? [];
          return {
            ...animal,
            // `[SIRE_OF, DAM_OF]` read from the subject outwards is "the dam's
            // sire" — the path is walked from the ancestor down, so the words
            // come out in the order a breeder says them when reversed.
            position: [...steps]
              .reverse()
              .map((step) => (step === "SIRE_OF" ? "sire" : "dam"))
              .join("'s "),
            generation: asNumber(row["generation"]) ?? steps.length,
          };
        })
        .filter(
          (entry): entry is RegistryAnimal & { position: string; generation: number } =>
            entry !== undefined,
        );
    },
  };
}
