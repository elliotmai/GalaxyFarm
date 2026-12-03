import type { Contact, Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  breedsFromNote,
  canBe,
  catalogKey,
  catalogParentPatch,
  catalogRecord,
  externalAnimalSchema,
  inferAncestorSexes,
  MAX_CATALOG_GENERATIONS,
  mergeRegistration,
  normalizeBreed,
  normalizeRegistration,
  planCatalogImport,
  sireBreedsOf,
  tankLocation,
  type CatalogRow,
  type CattleProfile,
  type RegistryAnimal,
  type ExternalAnimal,
  type RegistryGraph,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";

import { apiTokenDeviceId, type ApiToken } from "@/lib/api-token-store";
import { keyedId, type GroupWriteOutcome } from "@/lib/board-groups";
import { database } from "@/lib/credential-store";
import { registryGraph } from "@/lib/registry";
import { writeRecords, type RecordWrite } from "@/lib/server-write";

/**
 * The semen tank through the board API (Eli, 2026-12-02), so a Claude chat
 * can do what Eli asked of one: "look on my semen tanks and the records in my
 * cattle graph, and link the bulls we have pulled records on to their straws,
 * if it's a breed we have".
 *
 * Three steps, the same three a person takes on the catalog screen:
 *
 * - **The tank**: every straw line, grouped by bull, linked or not.
 * - **Matches**: for each unlinked bull, the ancestors on file and the catalog
 *   animals that could be him, by registration number first and name second,
 *   and only where his breed is the straw's (or, when the straw says no breed,
 *   a breed somewhere in our tanks). Each comes with how sure it is and why.
 * - **Link**: bring the bull and his pedigree across from the catalog (or use
 *   the record already on file) and point every straw line of that bull at
 *   him. `dryRun` answers with exactly that, so the chat shows it first.
 *
 * The links live here, on the straw lines, not as edges in the catalog: the
 * catalog is read-only, and the breeding desk reads the tank from here.
 */

const live = <T extends { readonly deletedAt?: Date | undefined }>(record: T) =>
  record.deletedAt === undefined;

/** "Montego Bay", "MONTEGO  BAY" and "Montego-Bay" are one name. */
export const nameKey = (value: string | undefined) =>
  (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** How many bulls one matches call looks up, so the catalog is asked a bounded number of times. */
const MATCH_BULLS = 8;
const PER_BULL = 5;
/** How long the catalog gets, all bulls together, before answering without it. */
export const CATALOG_DEADLINE_MS = 6_000;

const numbersOf = (bull: TankBull) => [
  ...registrationsIn(bull.sire),
  ...bull.lines.flatMap((line) => registrationsIn(line.note)),
];

/* ------------------------------------------------------------------------
 * The tank, by bull
 * ---------------------------------------------------------------------- */

export interface TankBull {
  /** The straw name as written on the sheet; what `link` is called with. */
  readonly sire: string;
  readonly breeds: readonly string[];
  readonly straws: number;
  readonly lines: readonly {
    readonly id: string;
    readonly straws: number;
    readonly where?: string | undefined;
    readonly owner?: string | undefined;
    readonly note?: string | undefined;
  }[];
  /** The record his straws point at, when they do. */
  readonly linkedTo?: { readonly id: string; readonly name: string; readonly regNumber?: string };
  /** Some lines point at one record and some at none, or at another. */
  readonly partlyLinked: boolean;
}

interface TankData {
  readonly lines: readonly SemenInventory[];
  readonly outsiders: readonly ExternalAnimal[];
  readonly profiles: readonly CattleProfile[];
  readonly contacts: readonly Contact[];
}

async function loadTank(propertyId: Ulid, db: Database): Promise<TankData> {
  const [lines, outsiders, profiles, contacts] = await Promise.all([
    repositoryFor<SemenInventory>(db, "semenInventory").list({ propertyId }),
    repositoryFor<ExternalAnimal>(db, "externalAnimals").list({ propertyId }),
    repositoryFor<CattleProfile>(db, "cattleProfiles").list({ propertyId }),
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
  ]);
  return {
    lines: lines.filter(live),
    outsiders: outsiders.filter(live),
    profiles: profiles.filter(live),
    contacts: contacts.filter(live),
  };
}

/** A straw's breeds: the linked record's papers, else what the sheet's note says. */
function strawBreeds(line: SemenInventory, outsiders: ReadonlyMap<string, ExternalAnimal>) {
  const linked = line.sireExternalId === undefined ? undefined : outsiders.get(line.sireExternalId);
  const fromPapers = linked === undefined ? [] : breedsOfRecord(linked);
  return fromPapers.length > 0 ? fromPapers : breedsFromNote(line.notes);
}

/** A record's breeds, from its papers or, failing those, the registry it is filed in. */
function breedsOfRecord(record: {
  readonly breed?: readonly string[] | undefined;
  readonly breedComposition?: ExternalAnimal["breedComposition"];
  readonly association?: string | undefined;
  readonly registrations?: ExternalAnimal["registrations"];
}): string[] {
  const papers = sireBreedsOf(record);
  if (papers.length > 0) return papers;
  const registries = [
    record.association,
    ...(record.registrations ?? []).map((entry) => entry.association),
  ]
    .map((association) => (association === undefined ? undefined : normalizeBreed(association)))
    .filter((breed): breed is string => breed !== undefined);
  return [...new Set(registries)];
}

function groupTank(data: TankData): TankBull[] {
  const outsiders = new Map(data.outsiders.map((outsider) => [outsider.id, outsider]));
  const owners = new Map(data.contacts.map((contact) => [contact.id, contact.name]));
  const byName = new Map<string, SemenInventory[]>();
  for (const line of data.lines) {
    const key = nameKey(line.sireName);
    byName.set(key, [...(byName.get(key) ?? []), line]);
  }
  return [...byName.values()]
    .map((lines) => {
      const sorted = [...lines].sort((a, b) => b.strawsOnHand - a.strawsOnHand);
      const first = sorted[0] as SemenInventory;
      const targets = new Set(sorted.map((line) => line.sireExternalId ?? ""));
      const target =
        first.sireExternalId === undefined ? undefined : outsiders.get(first.sireExternalId);
      const breeds = [...new Set(sorted.flatMap((line) => strawBreeds(line, outsiders)))];
      return {
        sire: first.sireName,
        breeds,
        straws: sorted.reduce((sum, line) => sum + line.strawsOnHand, 0),
        lines: sorted.map((line) => {
          const where = tankLocation(line);
          const owner =
            line.ownerContactId === undefined ? undefined : owners.get(line.ownerContactId);
          return {
            id: line.id,
            straws: line.strawsOnHand,
            ...(where === undefined ? {} : { where }),
            ...(owner === undefined ? {} : { owner }),
            ...(line.notes === undefined || line.notes.trim() === ""
              ? {}
              : { note: line.notes.trim().slice(0, 120) }),
          };
        }),
        ...(target === undefined
          ? {}
          : {
              linkedTo: {
                id: target.id,
                name: target.name,
                ...(target.regNumber === undefined ? {} : { regNumber: target.regNumber }),
              },
            }),
        partlyLinked: targets.size > 1,
      } satisfies TankBull;
    })
    .sort((a, b) => b.straws - a.straws || a.sire.localeCompare(b.sire));
}

export interface BoardTankResult {
  readonly bulls: readonly TankBull[];
  readonly lines: number;
  readonly linked: number;
  readonly unlinked: number;
  /** Every breed in the tanks, which is what "a breed we have" means. */
  readonly breeds: readonly string[];
}

export async function boardTank(
  token: ApiToken,
  input: { readonly unlinkedOnly?: boolean | undefined },
  db: Database = database(),
): Promise<BoardTankResult> {
  const bulls = groupTank(await loadTank(token.propertyId, db));
  const linked = bulls.filter((bull) => bull.linkedTo !== undefined && !bull.partlyLinked);
  return {
    bulls:
      input.unlinkedOnly === true
        ? bulls.filter((bull) => bull.linkedTo === undefined || bull.partlyLinked)
        : bulls,
    lines: bulls.reduce((sum, bull) => sum + bull.lines.length, 0),
    linked: linked.length,
    unlinked: bulls.length - linked.length,
    breeds: [...new Set(bulls.flatMap((bull) => bull.breeds))].sort(),
  };
}

/* ------------------------------------------------------------------------
 * Who each unlinked bull could be
 * ---------------------------------------------------------------------- */

export type MatchConfidence = "certain" | "likely" | "possible";

export interface TankMatch {
  readonly source: "on_file" | "catalog";
  /** For a record on file. */
  readonly id?: string | undefined;
  /** For a catalog animal: what `link` is called with. */
  readonly association: string | undefined;
  readonly regNumber: string | undefined;
  readonly name: string;
  readonly breeds: readonly string[];
  readonly confidence: MatchConfidence;
  readonly reason: string;
  /** Defect tests on his papers, as "TH free". */
  readonly tests: readonly string[];
}

export interface TankMatches {
  readonly sire: string;
  readonly breeds: readonly string[];
  readonly straws: number;
  readonly matches: readonly TankMatch[];
  /** Candidates dropped for being a breed we don't have, by name. */
  readonly otherBreeds: readonly string[];
  /** False when the catalog didn't answer for him in time: matches on file only. */
  readonly catalogSearched: boolean;
}

export interface BoardTankMatchesResult {
  readonly bulls: readonly TankMatches[];
  /** "partial": the catalog answered for some bulls before the deadline. */
  readonly catalog: "searched" | "partial" | "not_connected" | "failed";
  /** Unlinked bulls not looked up this call; ask again naming them. */
  readonly notLookedUp: readonly string[];
}

/** Numbers written into a straw's name or note: "Montego Bay MA364424". */
export function registrationsIn(text: string | undefined): string[] {
  return [...new Set((text ?? "").match(/\b[A-Za-z]{0,3}\*?\d{5,10}\b/g) ?? [])].map(
    normalizeRegistration,
  );
}

/** The straw's name with a registration number taken out of it. */
const bareName = (sire: string) =>
  nameKey(sire.replace(/\b[A-Za-z]{0,3}\*?\d{5,10}\b/g, " ")) || nameKey(sire);

/** How sure a candidate is, or undefined when he isn't one. */
export function judge(
  sire: string,
  numbers: readonly string[],
  candidate: Pick<ExternalAnimal, "name" | "regNumber" | "association" | "registrations">,
): { confidence: MatchConfidence; reason: string } | undefined {
  const theirs = [
    candidate.regNumber,
    ...(candidate.registrations ?? []).map((entry) => entry.regNumber),
  ]
    .filter((value): value is string => value !== undefined && value !== "")
    .map(normalizeRegistration);
  const number = numbers.find((value) => theirs.includes(value));
  if (number !== undefined) {
    return { confidence: "certain", reason: `Registration ${number} is on the straw.` };
  }
  const want = bareName(sire);
  const name = nameKey(candidate.name);
  if (want === "" || name === "") return undefined;
  if (name === want) return { confidence: "likely", reason: "Same name, no number to confirm." };
  // "ZNT Montego Bay" on papers for "Montego Bay" on the sheet: a herd prefix.
  if (name.endsWith(` ${want}`) || want.endsWith(` ${name}`)) {
    return { confidence: "likely", reason: "Same name apart from a herd prefix." };
  }
  if (want.length >= 4 && (name.includes(want) || want.includes(name))) {
    return { confidence: "possible", reason: "Part of the name matches. Check the papers." };
  }
  return undefined;
}

const RANK: Record<MatchConfidence, number> = { certain: 0, likely: 1, possible: 2 };

function testsOf(record: Pick<ExternalAnimal, "geneticTests">): string[] {
  return (record.geneticTests ?? []).map((test) => `${test.defect} ${test.status}`);
}

/**
 * Breed rule: a candidate counts when he shares a breed with the straw. A
 * straw with no breed on its line takes any breed in our tanks. A candidate
 * whose papers name no breed is kept, and the reason says so.
 */
function breedFits(
  straw: readonly string[],
  tank: readonly string[],
  candidate: readonly string[],
): "fits" | "unknown" | "other" {
  if (candidate.length === 0) return "unknown";
  const wanted = straw.length > 0 ? straw : tank;
  if (wanted.length === 0) return "fits";
  return candidate.some((breed) => wanted.includes(breed)) ? "fits" : "other";
}

export async function boardTankMatches(
  token: ApiToken,
  input: { readonly sire?: string | undefined },
  db: Database = database(),
  graph: RegistryGraph | undefined = registryGraph(),
): Promise<BoardTankMatchesResult> {
  const data = await loadTank(token.propertyId, db);
  const bulls = groupTank(data);
  const tankBreeds = [...new Set(bulls.flatMap((bull) => bull.breeds))];
  const unlinked = bulls.filter((bull) => bull.linkedTo === undefined || bull.partlyLinked);
  const asked =
    input.sire === undefined
      ? unlinked
      : bulls.filter((bull) => nameKey(bull.sire).includes(nameKey(input.sire)));
  const todo = asked.slice(0, MATCH_BULLS);

  // Cows are never offered for a straw. Sex comes from where an ancestor sits
  // in the pedigrees on file, since a certificate has no sex field.
  const sexes = inferAncestorSexes(data.outsiders, [...data.profiles, ...data.outsiders]);
  const onFile = data.outsiders.filter((outsider) => canBe(sexes.get(outsider.id), "male"));
  const onFileNumbers = new Set(
    onFile.flatMap((record) =>
      [record.regNumber, ...(record.registrations ?? []).map((r) => r.regNumber)]
        .filter((value): value is string => value !== undefined && value !== "")
        .map(normalizeRegistration),
    ),
  );

  // The catalog first, every bull at once and against a deadline: each search
  // is a scan of the whole crawl, and a board call that waits on a dozen in a
  // row outlives the chat that asked. Bulls it didn't reach in time still get
  // their matches on file, and are named so the chat can ask again for them.
  const found = new Map<string, RegistryAnimal[]>();
  let catalog: BoardTankMatchesResult["catalog"] = "not_connected";
  if (graph !== undefined) {
    const searches = todo.map((bull) => {
      const queries = [...new Set([...numbersOf(bull), bareName(bull.sire)])].filter(
        (q) => q !== "",
      );
      return Promise.all(
        queries.map((text) =>
          graph.lookup === undefined
            ? graph.search({ text, limit: 10, pageOnly: true }).then((page) => page.found)
            : graph.lookup(text, 10),
        ),
      ).then((pages) => {
        found.set(bull.sire, pages.flat());
      });
    });
    const outcome = await Promise.race([
      Promise.allSettled(searches).then((settled) =>
        settled.every((s) => s.status === "rejected") && settled.length > 0 ? "failed" : "done",
      ),
      new Promise<"late">((resolve) => setTimeout(() => resolve("late"), CATALOG_DEADLINE_MS)),
    ]);
    catalog =
      outcome === "failed"
        ? "failed"
        : todo.every((bull) => found.has(bull.sire))
          ? "searched"
          : "partial";
    if (outcome === "failed") console.error("[board:tank:matches] every catalog search failed");
  }

  const results: TankMatches[] = todo.map((bull) => {
    const numbers = numbersOf(bull);
    const matches: TankMatch[] = [];
    const otherBreeds: string[] = [];
    const consider = (
      record: Pick<
        ExternalAnimal,
        | "name"
        | "regNumber"
        | "association"
        | "registrations"
        | "breed"
        | "breedComposition"
        | "geneticTests"
        | "sex"
      >,
      source: TankMatch["source"],
      id?: string,
    ) => {
      if (record.sex === "female") return;
      const verdict = judge(bull.sire, numbers, record);
      if (verdict === undefined) return;
      const breeds = breedsOfRecord(record);
      const fit = breedFits(bull.breeds, tankBreeds, breeds);
      if (fit === "other") {
        otherBreeds.push(`${record.name} (${breeds.join(", ")})`);
        return;
      }
      matches.push({
        source,
        ...(id === undefined ? {} : { id }),
        association: record.association,
        regNumber: record.regNumber,
        name: record.name,
        breeds,
        confidence: verdict.confidence,
        reason: fit === "unknown" ? `${verdict.reason} No breed on his papers.` : verdict.reason,
        tests: testsOf(record),
      });
    };

    for (const record of onFile) consider(record, "on_file", record.id);

    const seen = new Set<string>();
    for (const animal of found.get(bull.sire) ?? []) {
      const key = `${animal.association}:${normalizeRegistration(animal.regNumber)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // Already on file under this number: the on-file match covers him.
      if (!onFileNumbers.has(normalizeRegistration(animal.regNumber))) consider(animal, "catalog");
    }

    return {
      sire: bull.sire,
      breeds: bull.breeds,
      straws: bull.straws,
      catalogSearched: found.has(bull.sire),
      matches: matches
        .sort(
          (a, b) =>
            RANK[a.confidence] - RANK[b.confidence] ||
            (a.source === b.source ? 0 : a.source === "on_file" ? -1 : 1) ||
            a.name.localeCompare(b.name),
        )
        .slice(0, PER_BULL),
      otherBreeds: [...new Set(otherBreeds)].slice(0, 5),
    };
  });

  return {
    bulls: results,
    catalog,
    notLookedUp: asked.slice(MATCH_BULLS).map((bull) => bull.sire),
  };
}

/* ------------------------------------------------------------------------
 * Linking a bull's straws to his record
 * ---------------------------------------------------------------------- */

export interface TankLinkInput {
  /** The straw name, as the tank lists it. */
  readonly sire: string;
  /** A record already on file... */
  readonly id?: string | undefined;
  /** ...or a catalog animal, brought across with his pedigree. */
  readonly association?: string | undefined;
  readonly regNumber?: string | undefined;
  /** Merge pedigree rows that only look like records on file (name + birthday). */
  readonly mergeSuggested?: boolean | undefined;
  readonly key?: string | undefined;
  readonly at?: number | undefined;
  readonly dryRun?: boolean | undefined;
}

export interface TankLinkResult {
  readonly sire: string;
  readonly bull: { readonly id: string; readonly name: string; readonly regNumber?: string };
  /** Straw lines that will point at him (or now do). */
  readonly lines: readonly { readonly id: string; readonly straws: number }[];
  /** Lines already pointing at another record, left alone. */
  readonly linkedElsewhere: readonly string[];
  /** Pedigree records created, and those already on file that were reused. */
  readonly created: readonly string[];
  readonly reused: readonly string[];
  /** Pedigree rows that look like a record on file but weren't merged. */
  readonly suggested: readonly string[];
}

export async function linkBoardTank(
  token: ApiToken,
  input: TankLinkInput,
  now: Date,
  db: Database = database(),
  graph: RegistryGraph | undefined = registryGraph(),
): Promise<GroupWriteOutcome<TankLinkResult>> {
  const sire = (input.sire ?? "").trim();
  if (sire === "" || sire.length > 160) return { ok: false, error: "Name the bull's straws." };
  if (input.key !== undefined && !/^[A-Za-z0-9_-]{8,80}$/.test(input.key))
    return { ok: false, error: "That key will not do." };
  if (
    input.at !== undefined &&
    (!Number.isInteger(input.at) || input.at < 0 || input.at > 0xffffffffffff)
  ) {
    return { ok: false, error: "That time will not do." };
  }
  const fromCatalog = input.association !== undefined && input.regNumber !== undefined;
  if ((input.id === undefined) === !fromCatalog) {
    return {
      ok: false,
      error: "Say which bull: the id of a record on file, or a catalog association and number.",
    };
  }

  const propertyId = token.propertyId;
  const data = await loadTank(propertyId, db);
  const want = nameKey(sire);
  const lines = data.lines.filter((line) => nameKey(line.sireName) === want);
  if (lines.length === 0) {
    return { ok: false, error: `No straws called ${sire} in the tank. Read the tank again.` };
  }

  const at = input.at ?? now.getTime();
  const writes: RecordWrite[] = [];
  const created: string[] = [];
  const reused: string[] = [];
  const suggested: string[] = [];
  let bull: ExternalAnimal | undefined;

  if (input.id !== undefined) {
    bull = data.outsiders.find((outsider) => outsider.id === input.id);
    if (bull === undefined) return { ok: false, error: "No such record on file." };
    if (bull.sex === "female") return { ok: false, error: `${bull.name} is a cow.` };
  } else {
    if (graph === undefined) {
      return { ok: false, error: "The breed catalog is not connected on the farm's server." };
    }
    const association = (input.association as string).trim();
    const regNumber = (input.regNumber as string).trim();
    const subject = await graph.get(association, regNumber);
    if (subject === undefined) {
      return { ok: false, error: `Nothing in the catalog at ${association} ${regNumber}.` };
    }
    if (subject.sex === "female") return { ok: false, error: `${subject.name} is a cow.` };
    const pedigree = await graph.pedigree(association, regNumber, MAX_CATALOG_GENERATIONS);
    const plan = planCatalogImport(subject, pedigree, data.outsiders);
    const built = buildImport(plan.rows, data.outsiders, {
      at,
      key: input.key ?? `${association}-${normalizeRegistration(regNumber)}`.slice(0, 80),
      mergeSuggested: input.mergeSuggested === true,
      now,
      propertyId,
    });
    if ("error" in built) return { ok: false, error: built.error };
    writes.push(...built.writes);
    created.push(...built.created);
    reused.push(...built.reused);
    suggested.push(...built.suggested);
    bull = built.subject;
  }

  const target = bull.id;
  const relink = lines.filter(
    (line) => line.sireExternalId === undefined || line.sireExternalId === target,
  );
  const elsewhere = lines.filter(
    (line) => line.sireExternalId !== undefined && line.sireExternalId !== target,
  );
  for (const line of relink) {
    if (line.sireExternalId === target) continue;
    writes.push({
      entity: "semenInventory",
      operation: "update",
      recordId: line.id,
      before: line,
      after: { ...line, sireExternalId: target, updatedAt: now },
    });
  }

  const out: TankLinkResult = {
    sire: lines[0]?.sireName ?? sire,
    bull: {
      id: bull.id,
      name: bull.name,
      ...(bull.regNumber === undefined ? {} : { regNumber: bull.regNumber }),
    },
    lines: relink.map((line) => ({ id: line.id, straws: line.strawsOnHand })),
    linkedElsewhere: elsewhere.map((line) => `${line.id} (${line.strawsOnHand} straws)`),
    created,
    reused,
    suggested,
  };
  if (input.dryRun === true || writes.length === 0) return { ok: true, saved: false, ...out };
  const saved = await writeRecords(db, propertyId, apiTokenDeviceId(token), writes, now);
  return saved.ok ? { ok: true, saved: true, ...out } : saved;
}

/**
 * The catalog bull and his pedigree as writes: rows certainly on file reuse
 * that record (adding the number if it's new to it), the rest are created with
 * ids worked out from the key, parents filled in, deepest generation first so a
 * parent exists before its calf points at it.
 */
export function buildImport(
  rows: readonly CatalogRow[],
  existing: readonly ExternalAnimal[],
  options: {
    readonly at: number;
    readonly key: string;
    readonly mergeSuggested: boolean;
    readonly now: Date;
    readonly propertyId: Ulid;
  },
):
  | {
      readonly writes: RecordWrite[];
      readonly created: string[];
      readonly reused: string[];
      readonly suggested: string[];
      readonly subject: ExternalAnimal;
    }
  | { readonly error: string } {
  const byId = new Map(existing.map((record) => [record.id, record]));
  const ids = new Map<string, Ulid>();
  const reusedRecord = new Map<string, ExternalAnimal>();
  const suggested: string[] = [];
  // A calf names its parent by whichever of his numbers the catalog lists
  // first, which need not be the one his row is keyed by, so every number he
  // holds points at the same record.
  const remember = (row: (typeof rows)[number], id: Ulid): void => {
    ids.set(row.key, id);
    for (const entry of row.animal.registrations ?? []) {
      const key = catalogKey(entry.association, entry.regNumber);
      if (!ids.has(key)) ids.set(key, id);
    }
    for (const key of row.aliases ?? []) if (!ids.has(key)) ids.set(key, id);
  };
  rows.forEach((row, n) => {
    const match = row.match;
    const agreed =
      match !== undefined && (match.confidence === "certain" || options.mergeSuggested);
    const record = agreed ? byId.get(match.existingId) : undefined;
    if (record !== undefined) {
      remember(row, record.id);
      reusedRecord.set(row.key, record);
      return;
    }
    if (match !== undefined) suggested.push(`${row.animal.name} looks like ${match.existingName}`);
    remember(row, keyedId(options.key, options.at, n));
  });

  const writes: RecordWrite[] = [];
  const created: string[] = [];
  const reused: string[] = [];
  let subject: ExternalAnimal | undefined;
  for (const row of [...rows].reverse()) {
    const id = ids.get(row.key) as Ulid;
    const record = reusedRecord.get(row.key);
    if (record !== undefined) {
      const patch = {
        ...mergeRegistration(record, {
          association: row.animal.association,
          regNumber: row.animal.regNumber,
        }),
        ...catalogParentPatch(row, ids, record),
      };
      const after = { ...record, ...patch };
      if (Object.keys(patch).length > 0) {
        writes.push({
          entity: "externalAnimals",
          operation: "update",
          recordId: id,
          before: record,
          after: { ...after, updatedAt: options.now },
        });
      }
      reused.push(record.name);
      if (row.generation === 0) subject = after;
      continue;
    }
    const after = {
      ...catalogRecord(row),
      ...catalogParentPatch(row, ids),
      ...(row.generation === 0 && row.animal.sex === undefined ? { sex: "male" as const } : {}),
      id,
      propertyId: options.propertyId,
      createdAt: options.now,
      updatedAt: options.now,
    } as ExternalAnimal;
    const checked = externalAnimalSchema.safeParse(after);
    if (!checked.success) {
      const field = checked.error.issues[0]?.path.join(".") ?? "a field";
      return { error: `${row.animal.name} from the catalog could not be saved (${field}).` };
    }
    writes.push({ entity: "externalAnimals", operation: "create", recordId: id, after });
    created.push(
      row.position === undefined ? row.animal.name : `${row.animal.name} (${row.position})`,
    );
    if (row.generation === 0) subject = after;
  }
  if (subject === undefined) return { error: "The catalog sent nothing to bring across." };
  return { writes, created, reused, suggested, subject };
}
