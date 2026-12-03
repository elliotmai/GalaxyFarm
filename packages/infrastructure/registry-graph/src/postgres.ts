import postgres from "postgres";

import {
  MAX_CATALOG_GENERATIONS,
  type RegistryAnimal,
  type RegistryGraph,
  type RegistryQuery,
} from "@galaxy-farm/module-cattle";

import {
  breedsFrom,
  catalogFilters,
  catalogTerms,
  graphAssociation,
  ourAssociation,
  SCAN_CEILING,
} from "./terms.js";

/**
 * The crawled association catalog, in Postgres (spec §4.1, §5.2).
 *
 * The same catalog the Neo4j adapter reads, moved to the `catalog` schema in
 * the Hive Supabase project: `animal` (one row per real animal, with
 * `sire_uid` / `dam_uid` as the pedigree), `registration` (one per
 * association and number), `composition`, `defect_test`, and the
 * `catalog.ancestors(uid, generations)` function for pedigree walks.
 *
 * It answers the same port, the same way: the screen, the API routes and the
 * tank matcher cannot tell which one is behind them. The search terms
 * (`catalogTerms`) and the ranking are shared with the Neo4j adapter, so a
 * search for "MA400082" lands on the same bull first in either.
 *
 * ## Why search is better here
 *
 * Trigram indexes (`pg_trgm`) answer `LIKE '%...%'` directly, on names,
 * tattoos *and* registration numbers. So a number matches from anywhere
 * inside it ("0082" finds MA400082), which Neo4j could only do with a further
 * index on the live crawl.
 *
 * ## Credentials
 *
 * A connection string handed in by the composition root, for the read-only
 * `catalog_reader` role. Through Supabase's pooler in transaction mode, so no
 * prepared statements, and one connection: this runs in a serverless function.
 */

export interface PostgresRegistryOptions {
  /** `postgres://catalog_reader:…@…pooler.supabase.com:6543/postgres`. */
  readonly url: string;
  /** For tests: an already-open client, which this then never closes. */
  readonly sql?: postgres.Sql;
}

/** A page of results. Enough to choose from, small enough to read. */
const DEFAULT_LIMIT = 25;

/**
 * Trigrams need three characters to narrow anything. A shorter "contains"
 * pattern makes Postgres read every row, so two-letter words and numbers are
 * matched by their start only.
 */
const MIN_TRIGRAM = 3;

/** The columns every animal comes back with, as one row each. */
interface AnimalRow {
  readonly uid: string;
  readonly name: string | null;
  readonly sex: string | null;
  readonly dob: string | null;
  readonly tattoo: string | null;
  readonly color: string | null;
  readonly horn_status: string | null;
  readonly registrations: { association: string; regNumber: string }[] | null;
  readonly composition: { breed: string; percent: number | string | null }[] | null;
  readonly defects: { defect: string; status: string }[] | null;
  readonly sire: { association: string; regNumber: string } | null;
  readonly dam: { association: string; regNumber: string } | null;
}

const text = (value: string | null | undefined): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/** The catalog stores `M`/`F`; every screen here says male and female. */
const asSex = (value: string | null): "male" | "female" | undefined => {
  const found = text(value)?.toUpperCase();
  return found === "M" ? "male" : found === "F" ? "female" : undefined;
};

/**
 * `Free` or `F` is free, `Carrier` or `C` a carrier.
 *
 * Anything else lands as `suspect` rather than being dropped or rounded down:
 * on a place whose house rule is that no carrier comes onto it, a code nobody
 * recognized must never read as "fine".
 */
const asDefectStatus = (value: string): "free" | "carrier" | "suspect" => {
  const found = value.trim().toUpperCase();
  return found === "F" || found === "FREE"
    ? "free"
    : found === "C" || found === "CARRIER"
      ? "carrier"
      : "suspect";
};

/**
 * One catalog animal in the port's shape, papered under `registration`.
 *
 * `registration` is the paper the row is keyed by: the one the search matched
 * under the registry filter, or the first by association and number.
 */
function toAnimal(
  row: AnimalRow,
  registration: { association: string; regNumber: string },
): RegistryAnimal {
  const registrations = (row.registrations ?? []).map((entry) => ({
    association: ourAssociation(entry.association),
    regNumber: entry.regNumber,
  }));
  const breedComposition = (row.composition ?? [])
    .map((entry) => ({ breed: entry.breed, percent: Number(entry.percent ?? 0) }))
    .filter((entry) => entry.breed !== "");
  const geneticTests = (row.defects ?? [])
    .filter((entry) => entry.defect !== "")
    .map((entry) => ({
      defect: entry.defect,
      status: asDefectStatus(entry.status),
      notes: "From the association crawl",
    }));
  const parent = (found: { association: string; regNumber: string } | null) =>
    found === null
      ? undefined
      : { association: ourAssociation(found.association), regNumber: found.regNumber };
  const dob = text(row.dob);
  const association = ourAssociation(registration.association);

  return {
    association,
    regNumber: registration.regNumber,
    name: text(row.name) ?? `${association} ${registration.regNumber}`,
    ...(registrations.length === 0 ? {} : { registrations }),
    ...(text(row.tattoo) === undefined ? {} : { tattoo: text(row.tattoo) }),
    ...(asSex(row.sex) === undefined ? {} : { sex: asSex(row.sex) }),
    ...(dob === undefined || Number.isNaN(new Date(dob).getTime()) ? {} : { dob: new Date(dob) }),
    ...(text(row.color) === undefined ? {} : { color: text(row.color) }),
    ...(text(row.horn_status) === undefined ? {} : { hornStatus: text(row.horn_status) }),
    ...(breedComposition.length === 0 ? {} : { breedComposition }),
    ...(geneticTests.length === 0 ? {} : { geneticTests }),
    ...(parent(row.sire) === undefined ? {} : { sire: parent(row.sire) }),
    ...(parent(row.dam) === undefined ? {} : { dam: parent(row.dam) }),
  } as RegistryAnimal;
}

/**
 * The registration a row is keyed by.
 *
 * The number that was searched for, exactly or in part, when one was; else the registry filtered
 * for; else the first paper. A bull found by typing his Maine-Anjou number
 * should open as that number, not as his Chianina one.
 */
function keyPaper(
  row: AnimalRow,
  association: string | null,
  numbers: readonly string[] = [],
): { association: string; regNumber: string } | undefined {
  const papers = (row.registrations ?? []).filter(
    (paper) => association === null || paper.association === association,
  );
  const all = row.registrations ?? [];
  return (
    papers.find((paper) => numbers.includes(paper.regNumber.toUpperCase())) ??
    papers.find((paper) =>
      numbers.some((number) => paper.regNumber.toUpperCase().includes(number)),
    ) ??
    papers[0] ??
    all[0]
  );
}

export function postgresRegistryGraph(options: PostgresRegistryOptions): RegistryGraph {
  const sql =
    options.sql ??
    postgres(options.url, {
      max: 1,
      connect_timeout: 10,
      idle_timeout: 20,
      // Supabase's pooler is in transaction mode and cannot carry a prepared
      // statement to whichever connection it hands over next.
      prepare: false,
      onnotice: () => {},
    });

  /**
   * The sex and the extra filters, as `and ...` clauses on an animal row.
   *
   * Written against the bare column names of `catalog.animal` (`uid`, `sex`,
   * `color`, `horn_status`, `dob`) so the same clauses serve the search's
   * candidate rows and the browse-with-no-words query.
   */
  function animalFilters(query: RegistryQuery): postgres.PendingQuery<postgres.Row[]> {
    const filters = catalogFilters(query);
    const sex = query.sex === undefined ? null : query.sex === "male" ? "M" : "F";
    const clauses: postgres.PendingQuery<postgres.Row[]>[] = [];
    if (sex !== null) clauses.push(sql`and sex = ${sex}`);
    if (filters.color !== null) {
      clauses.push(sql`and position(${filters.color} in lower(coalesce(color, ''))) > 0`);
    }
    if (filters.horn !== null) {
      clauses.push(sql`and upper(left(coalesce(horn_status, ''), 1)) = ${filters.horn}`);
    }
    if (filters.bornFrom !== null) clauses.push(sql`and dob >= ${filters.bornFrom}`);
    if (filters.bornBefore !== null) clauses.push(sql`and dob < ${filters.bornBefore}`);
    if (filters.clean) {
      clauses.push(sql`and exists (select 1 from catalog.defect_test d where d.animal_uid = uid)
        and not exists (select 1 from catalog.defect_test d where d.animal_uid = uid
                        and upper(d.status) not in ('F', 'FREE'))`);
    }
    if (filters.breeds !== null) {
      clauses.push(sql`and exists (select 1 from catalog.composition c
                                   where c.animal_uid = uid and c.breed = any(${filters.breeds as string[]})
                                   and c.percent >= ${filters.percent ?? 0})`);
    }
    return clauses.reduce((all, clause) => sql`${all} ${clause}`, sql``);
  }

  /** Everything about some animals, in one query, in the order asked for. */
  async function animals(uids: readonly string[]): Promise<AnimalRow[]> {
    if (uids.length === 0) return [];
    const rows = await sql<AnimalRow[]>`
      select a.uid, a.name, a.sex, a.dob, a.tattoo, a.color, a.horn_status,
        (select json_agg(json_build_object('association', r.association, 'regNumber', r.reg_number)
                         order by r.association, r.reg_number)
           from catalog.registration r where r.animal_uid = a.uid) as registrations,
        (select json_agg(json_build_object('breed', c.breed, 'percent', c.percent))
           from catalog.composition c where c.animal_uid = a.uid) as composition,
        (select json_agg(json_build_object('defect', d.defect, 'status', d.status))
           from catalog.defect_test d where d.animal_uid = a.uid) as defects,
        (select json_build_object('association', r.association, 'regNumber', r.reg_number)
           from catalog.registration r where r.animal_uid = a.sire_uid
           order by r.association, r.reg_number limit 1) as sire,
        (select json_build_object('association', r.association, 'regNumber', r.reg_number)
           from catalog.registration r where r.animal_uid = a.dam_uid
           order by r.association, r.reg_number limit 1) as dam
      from catalog.animal a
      where a.uid = any(${uids as string[]})`;
    const byUid = new Map(rows.map((row) => [row.uid, row]));
    return uids.map((uid) => byUid.get(uid)).filter((row): row is AnimalRow => row !== undefined);
  }

  /**
   * The search for typed text: every way in is an index lookup.
   *
   * Same branches and ranking as the Neo4j adapter (see `textSearchStatement`
   * there), on Postgres indexes: btree `text_pattern_ops` for exact and
   * starts-with, trigram GIN for contains. Each branch is capped at
   * `SCAN_CEILING`, the counts come from that same capped set, and past the
   * ceiling the total is reported as a floor.
   *
   * Branches are fixed SQL fragments chosen by what was typed; what was typed
   * itself only ever travels as a parameter. Every pattern is built from
   * `catalogTerms`, which keeps only A-Z, 0-9 and spaces, so nothing typed can
   * smuggle a `%` or `_` into a LIKE.
   */
  async function searchText(query: RegistryQuery, limit: number) {
    const terms = catalogTerms(query.text ?? "");
    if (terms.norm === "") return { found: [], total: 0, unpapered: 0, excludedByFilters: 0 };

    const association =
      query.association === undefined || query.association === ""
        ? null
        : graphAssociation(query.association);
    const offset = Math.max(0, Math.floor(query.offset ?? 0));
    const typed = terms.numbers[0] ?? "";

    const branches: postgres.PendingQuery<postgres.Row[]>[] = [
      sql`(select a.uid, 1 as rank from catalog.animal a
           where a.name_norm = ${terms.norm} limit ${SCAN_CEILING})`,
      sql`(select a.uid, 2 as rank from catalog.animal a
           where a.name_norm like ${`${terms.norm}%`} limit ${SCAN_CEILING})`,
    ];

    if (terms.seed.length >= MIN_TRIGRAM) {
      const likes = terms.words.map((word) => `%${word}%`);
      const whole = terms.words.map((word) => `% ${word} %`);
      const starts = terms.words.map((word) => `% ${word}%`);
      branches.push(sql`(select c.uid,
          case when ' ' || c.name_norm || ' ' like all(${whole}) then 3
               when ' ' || c.name_norm like all(${starts}) then 4
               else 5 end as rank
        from (select a.uid, a.name_norm from catalog.animal a
              where a.name_norm like ${`%${terms.seed}%`} and a.name_norm like all(${likes})
              limit ${SCAN_CEILING}) c)`);
    }

    for (const number of terms.numbers) {
      const contains = number.length >= MIN_TRIGRAM;
      // Starts with the number as typed ranks with the names that start with
      // it; a variant (MA added or taken off), or a match further in, ranks last.
      const prefixRank = number === typed ? 2 : 6;
      branches.push(sql`(select r.animal_uid as uid,
          case when r.reg_number = ${number} then 0
               when r.reg_number like ${`${number}%`} then ${prefixRank}::int
               else 6 end as rank
        from catalog.registration r
        where ${contains ? sql`r.reg_number like ${`%${number}%`}` : sql`r.reg_number like ${`${number}%`}`}
        limit ${SCAN_CEILING})`);
    }

    if (terms.tattoo !== "") {
      const contains = terms.tattoo.length >= MIN_TRIGRAM;
      branches.push(sql`(select a.uid,
          case when a.tattoo = ${terms.tattoo} then 0
               when a.tattoo like ${`${terms.tattoo}%`} then 2
               else 6 end as rank
        from catalog.animal a
        where ${contains ? sql`a.tattoo like ${`%${terms.tattoo}%`}` : sql`a.tattoo like ${`${terms.tattoo}%`}`}
        limit ${SCAN_CEILING})`);
    }

    const union = branches.reduce((all, branch) => sql`${all} union all ${branch}`);

    const rows = await sql<
      {
        scanned: number;
        unpapered: number;
        total: number;
        excluded: number;
        uid: string | null;
      }[]
    >`
      with candidates as (${union}),
      best as (select uid, min(rank) as rank from candidates group by uid),
      info as (
        select b.uid, b.rank, a.name_norm, a.sex, a.color, a.horn_status, a.dob,
          exists (select 1 from catalog.registration r where r.animal_uid = b.uid) as papered,
          ${
            association === null
              ? sql`true`
              : sql`exists (select 1 from catalog.registration r
                            where r.animal_uid = b.uid and r.association = ${association})`
          } as in_registry
        from best b join catalog.animal a on a.uid = b.uid
      ),
      kept as (
        select * from info
        where papered and in_registry ${animalFilters(query)}
      ),
      counts as (
        select
          (select count(*)::int from info) as scanned,
          (select count(*)::int from info
             where not papered ${animalFilters(query)}) as unpapered,
          (select count(*)::int from kept) as total,
          (select count(*)::int from info where papered) - (select count(*)::int from kept) as excluded
      ),
      page as (
        select uid, rank, name_norm from kept
        order by rank, name_norm, uid
        offset ${offset} limit ${limit}
      )
      select counts.*, page.uid
      from counts left join page on true
      order by page.rank, page.name_norm, page.uid`;

    const first = rows[0];
    const uids = rows.map((row) => row.uid).filter((uid): uid is string => uid !== null);
    const found = (await animals(uids))
      .map((row) => {
        const paper = keyPaper(row, association, terms.numbers);
        return paper === undefined ? undefined : toAnimal(row, paper);
      })
      .filter((animal): animal is RegistryAnimal => animal !== undefined);

    return {
      found,
      total: first?.total ?? found.length,
      unpapered: first?.unpapered ?? 0,
      excludedByFilters: Math.max(0, first?.excluded ?? 0),
      atLeast: (first?.scanned ?? 0) >= SCAN_CEILING,
    };
  }

  return {
    async search(query) {
      const limit = Math.max(1, Math.min(query.limit ?? DEFAULT_LIMIT, 200));
      if ((query.text ?? "").trim() !== "") return searchText(query, limit);

      // Nothing typed: a page of what the filters ask for ("polled black
      // Simmental bulls born since 2018"), in key order. Uncounted, since
      // counting a whole registry is a scan of it.
      const association =
        query.association === undefined || query.association === ""
          ? null
          : graphAssociation(query.association);
      const offset = Math.max(0, Math.floor(query.offset ?? 0));
      const rows = await sql<{ uid: string }[]>`
        select uid from catalog.animal
        where exists (select 1 from catalog.registration r where r.animal_uid = uid
                      ${association === null ? sql`` : sql`and r.association = ${association}`})
          ${animalFilters(query)}
        order by uid offset ${offset} limit ${limit}`;
      const found = (await animals(rows.map((row) => row.uid)))
        .map((row) => {
          const paper = keyPaper(row, association);
          return paper === undefined ? undefined : toAnimal(row, paper);
        })
        .filter((animal): animal is RegistryAnimal => animal !== undefined);
      return { found, total: found.length, unpapered: 0, excludedByFilters: 0 };
    },

    async lookup(textTyped, limit) {
      // The indexed search is already cheap here; there is no separate path.
      const result = await searchText({ text: textTyped }, Math.max(1, Math.min(limit, 50)));
      return result.found;
    },

    async breeds() {
      // Distinct associations by skipping through the (association,
      // reg_number) primary key one association at a time: a dozen index
      // lookups instead of reading 1.4 million registrations.
      const rows = await sql<{ association: string }[]>`
        with recursive codes(association) as (
          (select association from catalog.registration order by association limit 1)
          union all
          select (select r.association from catalog.registration r
                  where r.association > codes.association
                  order by r.association limit 1)
          from codes where codes.association is not null
        )
        select association from codes where association is not null`;
      return breedsFrom(rows.map((row) => row.association));
    },

    async get(association, regNumber) {
      const graphCode = graphAssociation(association);
      const rows = await sql<{ uid: string }[]>`
        select animal_uid as uid from catalog.registration
        where association = ${graphCode} and reg_number = ${regNumber}`;
      const [row] = await animals(rows.map((entry) => entry.uid));
      return row === undefined ? undefined : toAnimal(row, { association: graphCode, regNumber });
    },

    async pedigree(association, regNumber, generations) {
      const depth = Math.max(1, Math.min(generations, MAX_CATALOG_GENERATIONS));
      const walk = await sql<{ uid: string; generation: number; path: string[] }[]>`
        select w.uid, w.generation, w.path
        from catalog.registration r
        cross join lateral catalog.ancestors(r.animal_uid, ${depth}) w
        where r.association = ${graphAssociation(association)} and r.reg_number = ${regNumber}
        order by w.generation, w.path`;

      // Nearest slot first, so an ancestor who appears twice (linebreeding)
      // keeps the closer one, as the Neo4j adapter does.
      const nearest = new Map<string, { generation: number; path: string[] }>();
      for (const step of walk) if (!nearest.has(step.uid)) nearest.set(step.uid, step);

      const rows = await animals([...nearest.keys()]);
      return rows
        .map((row) => {
          const paper = keyPaper(row, null);
          const step = nearest.get(row.uid);
          if (paper === undefined || step === undefined) return undefined;
          return {
            ...toAnimal(row, paper),
            // `path` reads from the subject outwards: {sire,dam} is the sire's dam.
            position: step.path.join("'s "),
            generation: step.generation,
          };
        })
        .filter(
          (entry): entry is RegistryAnimal & { position: string; generation: number } =>
            entry !== undefined,
        );
    },
  };
}
