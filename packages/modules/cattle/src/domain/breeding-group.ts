import { z } from "zod";

import {
  baseRecordSchema,
  isOnFarm,
  MS_PER_DAY,
  ulidSchema,
  type Animal,
  type BaseRecord,
  type Ulid,
} from "@galaxy-farm/core";

import type { BreedingRecord } from "./breeding-record.js";
import type { CalvingRecord } from "./calving-record.js";
import type { HeatRecord } from "./heat-record.js";

/**
 * A breeding group (spec §5.2, "Breeding groups"): one round of the synch
 * protocol, worked by two people.
 *
 * Owners bring cows for it. Each drop-off is a `GroupDropOff` naming the
 * owner (a contact), the day they came and the day they are to be picked up,
 * and the cows, which are ordinary animals here with `ownership: "client"`
 * and status `boarding` while they are on the place. The farm's own cows join
 * the group by being listed on it.
 *
 * The protocol is the farm's: CIDRs in on day 0, out with the Lutalyse shot on
 * day 7, and the cows bred on heat over days 9 to 11. What is stored is only
 * what happened: a step done for a cow (`ProtocolStepLog`), a heat seen
 * (`HeatRecord`), a breeding (`BreedingRecord`, carrying the group), a calving
 * (`CalvingRecord`), a pick-up. Everything a screen asks (who needs catching
 * today, who needs bred, who is bred) is worked out here, so the two people
 * working the group always see the same list.
 */

/* ------------------------------------------------------------------------
 * Records
 * ---------------------------------------------------------------------- */

export interface BreedingGroup extends BaseRecord {
  readonly name: string;
  /** Day 0: the day the CIDRs go in. */
  readonly startsOn: Date;
  /** The farm's own cows in the group. Client cows come in on drop-offs. */
  readonly animalIds: readonly Ulid[];
  /** The feeding plan the group's client cows are fed on, once there is one. */
  readonly feedingPlanId?: Ulid | undefined;
  /** Set when the group is over and should leave Today. */
  readonly closedOn?: Date | undefined;
  readonly notes?: string | undefined;
  /**
   * The bull planned for each of our own cows. A customer's cow keeps hers
   * on her drop-off instead. See migration 0051.
   */
  readonly cows?: readonly GroupCowPlan[] | undefined;
}

export const breedingGroupSchema = baseRecordSchema.extend({
  name: z.string().trim().min(1, "Name the group").max(120),
  startsOn: z.coerce.date(),
  animalIds: z.array(ulidSchema).default([]),
  feedingPlanId: ulidSchema.optional(),
  closedOn: z.coerce.date().optional(),
  notes: z.string().max(5000).optional(),
  cows: z.lazy(() => z.array(groupCowPlanSchema)).optional(),
}) as unknown as z.ZodType<BreedingGroup>;

/**
 * What the farm does for an owner's cows in a group (Eli, 2026-11-30). Some
 * owners put their own CIDRs in, some do the CIDRs and the Lutalyse, and some
 * do all the setup at home and have the farm come and breed the lot there on
 * one day.
 */
export const GROUP_SERVICES = ["full", "own_cidr", "own_cidr_lutalyse", "on_site"] as const;
export type GroupService = (typeof GROUP_SERVICES)[number];

export const GROUP_SERVICE_LABELS: Readonly<Record<GroupService, string>> = {
  full: "Everything here",
  own_cidr: "They do CIDRs",
  own_cidr_lutalyse: "They do CIDRs and Lutalyse",
  on_site: "Breeding at their farm",
};

/**
 * The protocol steps the owner does themselves, so the farm's catch list
 * leaves them out. When an owner puts the CIDRs in, the farm pulls them with
 * the Lutalyse shot unless the drop-off says the owner pulls them too
 * (`ownerSteps`). The GnRH shot goes in with the CIDR, so whoever puts the
 * CIDR in gives it.
 */
export const OWNER_STEPS: Readonly<Record<GroupService, readonly ProtocolStepKey[]>> = {
  full: [],
  own_cidr: ["cidr_in", "gnrh"],
  own_cidr_lutalyse: ["cidr_in", "gnrh", "cidr_out", "lutalyse"],
  on_site: ["cidr_in", "gnrh", "cidr_out", "lutalyse"],
};

export function ownerSteps(
  drop: Partial<Pick<GroupDropOff, "service" | "ownerPullsCidrs">> | undefined,
): readonly ProtocolStepKey[] {
  const service = drop?.service ?? "full";
  if (service === "own_cidr" && drop?.ownerPullsCidrs === true)
    return ["cidr_in", "gnrh", "cidr_out"];
  return OWNER_STEPS[service];
}

export const SEMEN_SOURCES = ["order", "owner", "stock"] as const;
export type SemenSource = (typeof SEMEN_SOURCES)[number];

export const SEMEN_SOURCE_LABELS: Readonly<Record<SemenSource, string>> = {
  order: "We order it",
  owner: "Owner provides it",
  stock: "From our stock",
};

/**
 * One cow's plan for this group: the sire she is to be bred to, where the
 * straw comes from, and the calf at her side this time. The calf is tied to
 * the cow per group because a calf can be born or weaned between groups.
 */
export interface GroupCowPlan {
  readonly animalId: Ulid;
  readonly sireName?: string | undefined;
  readonly semenSource?: SemenSource | undefined;
  /** The straw in our tank, when the semen comes from our stock. */
  readonly semenInventoryId?: Ulid | undefined;
  readonly calfId?: Ulid | undefined;
  /**
   * When this cow went home (Eli, 2026-12-07). A pick-up can take some of an
   * owner's cows and keep the rest on the same drop-off, so the date is kept
   * per cow. The drop-off's own `pickedUpOn` is set only when the last one goes.
   */
  readonly pickedUpOn?: Date | undefined;
}

export const groupCowPlanSchema = z.object({
  animalId: ulidSchema,
  sireName: z.string().trim().max(120).optional(),
  semenSource: z.enum(SEMEN_SOURCES).optional(),
  semenInventoryId: ulidSchema.optional(),
  calfId: ulidSchema.optional(),
  pickedUpOn: z.coerce.date().optional(),
});

export interface GroupDropOff extends BaseRecord {
  readonly groupId: Ulid;
  /** The owner, a contact. */
  readonly ownerId: Ulid;
  readonly droppedOffOn: Date;
  /** When the owner means to come back for them, if they said. */
  readonly pickUpOn?: Date | undefined;
  /** When they actually went home. */
  readonly pickedUpOn?: Date | undefined;
  /**
   * Their cattle once each one is identified: picked from their herd, or
   * added as a new cow of theirs at the trailer.
   */
  readonly animalIds: readonly Ulid[];
  /**
   * How many head they said they are bringing (Eli, 2026-12-01). The group
   * counts this many before anybody knows which cows they are, and nobody
   * makes stand-in cows for them: at the trailer each one is identified.
   */
  readonly expectedHead?: number | undefined;
  /** What the farm does for these cows. Older drop-offs are all "full". */
  readonly service?: GroupService | undefined;
  /**
   * When the owner puts the CIDRs in, either they or the farm pull them
   * (Eli). True: the owner pulls them too, so the farm only gives Lutalyse.
   */
  readonly ownerPullsCidrs?: boolean | undefined;
  /** For breeding at their farm: the day the farm goes, and where. */
  readonly breedingOn?: Date | undefined;
  readonly site?: string | undefined;
  /** Each cow's sire, semen and calf for this group. */
  readonly cows?: readonly GroupCowPlan[] | undefined;
  readonly notes?: string | undefined;
}

/** The most head one owner can bring to one group. */
export const MAX_DROP_HEAD = 200;

/**
 * An owner's head in the group: what they said they are bringing, or the
 * cattle identified, whichever is more (one extra off the trailer counts).
 */
export function dropHead(drop: Pick<GroupDropOff, "animalIds" | "expectedHead">): number {
  return Math.max(drop.expectedHead ?? 0, drop.animalIds.length);
}

/** Head they said they are bringing that nobody has identified yet. */
export function unidentifiedHead(drop: Pick<GroupDropOff, "animalIds" | "expectedHead">): number {
  return Math.max(0, (drop.expectedHead ?? 0) - drop.animalIds.length);
}

/**
 * The calves at side on a drop-off, by their dam (Eli, 2026-12-02). A calf is
 * not one of the drop-off's `animalIds`: a pair is one head, fed and counted
 * as her, and the calf is never caught for a heat or a breeding. It comes and
 * goes with her.
 */
export function calvesAtSide(drop: Pick<GroupDropOff, "cows">): ReadonlyMap<Ulid, Ulid> {
  const calves = new Map<Ulid, Ulid>();
  for (const plan of drop.cows ?? []) {
    if (plan.calfId !== undefined) calves.set(plan.animalId, plan.calfId);
  }
  return calves;
}

/** The per-cow plans, with a plan (possibly empty) for every cow on the drop-off. */
function plansFor(drop: Pick<GroupDropOff, "animalIds" | "cows">): GroupCowPlan[] {
  const plans = [...(drop.cows ?? [])];
  for (const id of drop.animalIds) {
    if (!plans.some((plan) => plan.animalId === id)) plans.push({ animalId: id });
  }
  return plans;
}

/**
 * When this cow went home, or undefined while she is still here. An older
 * drop-off picked up whole has only its own `pickedUpOn`, and that is the day
 * for every cow on it.
 */
export function cowPickedUpOn(
  drop: Pick<GroupDropOff, "cows" | "pickedUpOn">,
  cowId: Ulid,
): Date | undefined {
  const plan = drop.cows?.find((entry) => entry.animalId === cowId);
  return plan?.pickedUpOn ?? drop.pickedUpOn;
}

/** The cows on a drop-off who are still on the place, in the drop-off's order. */
export function cowsStillHere(
  drop: Pick<GroupDropOff, "animalIds" | "cows" | "pickedUpOn">,
): Ulid[] {
  return drop.animalIds.filter((id) => cowPickedUpOn(drop, id) === undefined);
}

/**
 * The pick-up count against the whole herd, unidentified head included: how
 * many of the owner's head went home, and how many are still here.
 */
export function pickUpTally(
  drop: Pick<GroupDropOff, "animalIds" | "cows" | "pickedUpOn" | "expectedHead">,
): {
  readonly picked: number;
  readonly head: number;
  readonly here: number;
} {
  const picked = drop.animalIds.length - cowsStillHere(drop).length;
  const head = dropHead(drop);
  return { picked, head, here: head - picked };
}

/**
 * The drop-off once `cowIds` have gone home on `on` (Eli, 2026-12-07). Each
 * cow keeps her own date; the drop-off is picked up only when every cow on it
 * has gone, so a partial pick-up keeps one group open for the rest. Head they
 * said they are bringing that nobody has identified yet keep it open too: it
 * closes only once every head is identified and home.
 */
export function markCowsPickedUp(
  drop: Pick<GroupDropOff, "animalIds" | "cows" | "pickedUpOn" | "expectedHead">,
  on: Date,
  cowIds: readonly Ulid[],
): { readonly cows: GroupCowPlan[]; readonly pickedUpOn: Date | undefined } {
  const picked = new Set(cowIds.filter((id) => drop.animalIds.includes(id)));
  // An older whole pick-up is written out cow by cow first, so it can be undone cow by cow.
  const plans = plansFor(drop).map((plan) => {
    const known = cowPickedUpOn(drop, plan.animalId);
    if (picked.has(plan.animalId)) return { ...plan, pickedUpOn: on };
    return known === undefined || plan.pickedUpOn !== undefined
      ? plan
      : { ...plan, pickedUpOn: known };
  });
  const everyone = drop.animalIds.every(
    (id) => picked.has(id) || cowPickedUpOn(drop, id) !== undefined,
  );
  const identified = unidentifiedHead(drop) === 0;
  return { cows: plans, pickedUpOn: everyone && identified ? on : undefined };
}

/**
 * The drop-off with `cowIds` back on the place: their pick-up dates taken off,
 * and the drop-off open again. The other cows keep theirs.
 */
export function unmarkCowsPickedUp(
  drop: Pick<GroupDropOff, "animalIds" | "cows" | "pickedUpOn">,
  cowIds: readonly Ulid[],
): { readonly cows: GroupCowPlan[]; readonly pickedUpOn: undefined } {
  const back = new Set(cowIds);
  const cows = plansFor(drop).map((plan) => {
    const known = cowPickedUpOn(drop, plan.animalId);
    if (!back.has(plan.animalId))
      return known === undefined ? plan : { ...plan, pickedUpOn: known };
    const next: GroupCowPlan = { ...plan };
    delete (next as { pickedUpOn?: Date }).pickedUpOn;
    return next;
  });
  return { cows, pickedUpOn: undefined };
}

/** These cows and their calves at side: what goes on and off the trailer together. */
export function withCalves(drop: Pick<GroupDropOff, "cows">, cowIds: readonly Ulid[]): Ulid[] {
  const calves = calvesAtSide(drop);
  return cowIds.flatMap((id) => {
    const calf = calves.get(id);
    return calf === undefined ? [id] : [id, calf];
  });
}

/**
 * The drop-off's plans with this cow's calf set, or taken off with
 * `undefined`. A cow identified at the trailer gets a plan of her own.
 */
export function planWithCalf(
  drop: Pick<GroupDropOff, "cows">,
  cowId: Ulid,
  calfId: Ulid | undefined,
): GroupCowPlan[] {
  const plans = [...(drop.cows ?? [])];
  const at = plans.findIndex((plan) => plan.animalId === cowId);
  const before: GroupCowPlan = at === -1 ? { animalId: cowId } : plans[at]!;
  const next: GroupCowPlan = { ...before, calfId };
  if (calfId === undefined) delete (next as { calfId?: Ulid }).calfId;
  if (at === -1) plans.push(next);
  else plans[at] = next;
  return plans;
}

export const groupDropOffSchema = baseRecordSchema
  .extend({
    groupId: ulidSchema,
    ownerId: ulidSchema,
    droppedOffOn: z.coerce.date(),
    pickUpOn: z.coerce.date().optional(),
    pickedUpOn: z.coerce.date().optional(),
    animalIds: z.array(ulidSchema).default([]),
    expectedHead: z.number().int().min(0).max(MAX_DROP_HEAD).optional(),
    service: z.enum(GROUP_SERVICES).optional(),
    ownerPullsCidrs: z.boolean().optional(),
    breedingOn: z.coerce.date().optional(),
    site: z.string().trim().max(500).optional(),
    cows: z.array(groupCowPlanSchema).optional(),
    notes: z.string().max(5000).optional(),
  })
  .refine((drop) => drop.pickUpOn === undefined || drop.pickUpOn >= startOfDay(drop.droppedOffOn), {
    message: "The pick-up cannot be before the drop-off",
    path: ["pickUpOn"],
  }) as unknown as z.ZodType<GroupDropOff>;

/**
 * The steps the farm catches a cow for, in the order they happen. GnRH
 * (Cystorelin) goes in with the CIDR on day 0 (AI-R8; the owner, 2026-12-10):
 * it is billed, so it is ticked, and the catch list and the bill read the same
 * ticks.
 */
export const PROTOCOL_STEPS = ["cidr_in", "gnrh", "cidr_out", "lutalyse"] as const;
export type ProtocolStepKey = (typeof PROTOCOL_STEPS)[number];

export interface ProtocolStepLog extends BaseRecord {
  readonly groupId: Ulid;
  readonly animalId: Ulid;
  readonly step: ProtocolStepKey;
  readonly doneAt: Date;
}

export const protocolStepLogSchema = baseRecordSchema.extend({
  groupId: ulidSchema,
  animalId: ulidSchema,
  step: z.enum(PROTOCOL_STEPS),
  doneAt: z.coerce.date(),
}) as unknown as z.ZodType<ProtocolStepLog>;

/* ------------------------------------------------------------------------
 * The protocol
 * ---------------------------------------------------------------------- */

export const STEP_DAYS: Readonly<Record<ProtocolStepKey, number>> = {
  cidr_in: 0,
  gnrh: 0,
  cidr_out: 7,
  lutalyse: 7,
};

export const STEP_LABELS: Readonly<Record<ProtocolStepKey, string>> = {
  cidr_in: "CIDR in",
  gnrh: "GnRH",
  cidr_out: "CIDR out",
  lutalyse: "Lutalyse",
};

/**
 * Until GnRH had a tick of its own, one tick for CIDR in stood for the shot
 * given with it, and the bill counted a Cystorelin for every CIDR. A CIDR-in
 * tick from before this day still does, so a group that was underway is not
 * asked for a shot it already got and its bill does not lose it.
 *
 * It is midnight at the farm (Central), not UTC, so a tick on the last evening
 * of the year is still on the old side.
 *
 * shortcut: a date, not a backfill of the old ticks. It is set after the day
 * the step shipped, which costs nothing: from then on one tap ticks both, so
 * the rule only ever reads a CIDR-in tick that has no GnRH beside it. Drop it
 * once no open group has ticks that old.
 */
export const GNRH_TICKED_FROM = new Date("2027-01-01T06:00:00Z");

type StepTick = Pick<ProtocolStepLog, "groupId" | "animalId" | "step" | "doneAt">;

/**
 * The tick that says this cow got her GnRH in this group: her own, or her
 * CIDR-in tick from before GnRH had one (`GNRH_TICKED_FROM`).
 */
export function gnrhTick<L extends StepTick>(
  steps: readonly L[],
  groupId: Ulid,
  animalId: Ulid,
): L | undefined {
  const hers = steps.filter((log) => log.groupId === groupId && log.animalId === animalId);
  return (
    hers.find((log) => log.step === "gnrh") ??
    hers.find(
      (log) =>
        log.step === "cidr_in" && new Date(log.doneAt).getTime() < GNRH_TICKED_FROM.getTime(),
    )
  );
}

/**
 * Heat checking starts the morning this many days after the Lutalyse shot day
 * (Eli, 2026-12-09: shot Wednesday afternoon, heat checks start Friday morning).
 */
export const HEAT_CHECK_DAYS_AFTER_SHOT = 2;

/** Days 9 to 11: the cows are bred on heat. */
export const BREEDING_DAYS = { from: 9, to: 11 } as const;

/** A standing heat is worth breeding on for about a day. */
export const HEAT_GOOD_FOR_MS = MS_PER_DAY;
/** The AM/PM rule: breed about twelve hours after standing heat is first seen. */
export const BREED_AFTER_HEAT_MS = 12 * 60 * 60 * 1000;

/** Pounds of cubes an adult head in the pasture gets a day. */
export const LBS_PER_HEAD = 5;

export type GroupPhase = "before" | "cidr" | "heat_watch" | "breeding" | "after";

export function startOfDay(date: Date): Date {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

/** Whole calendar days from `from` to `to`, local time, safe across DST. */
export function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / MS_PER_DAY);
}

/** The day `offset` days after the group starts, at local noon. */
export function groupDay(group: Pick<BreedingGroup, "startsOn">, offset: number): Date {
  const day = startOfDay(group.startsOn);
  day.setDate(day.getDate() + offset);
  day.setHours(12);
  return day;
}

export function phaseOf(
  group: Pick<BreedingGroup, "startsOn">,
  now: Date,
): { readonly phase: GroupPhase; readonly day: number } {
  const day = daysBetween(group.startsOn, now);
  if (day < 0) return { phase: "before", day };
  if (day < STEP_DAYS.cidr_out) return { phase: "cidr", day };
  if (day < BREEDING_DAYS.from) return { phase: "heat_watch", day };
  if (day <= BREEDING_DAYS.to) return { phase: "breeding", day };
  return { phase: "after", day };
}

/** The slice of a drop-off that says whether the owner's cattle are still here. */
export type FinishDrop = Pick<GroupDropOff, "groupId" | "animalIds" | "cows" | "pickedUpOn"> &
  Partial<Pick<GroupDropOff, "expectedHead">>;

/**
 * A group is finished (Eli, 2026-12-15) when it was closed by hand, or when
 * the breeding days are past (day 12 on) and no drop-off of it still has
 * cattle on the place. Own cows do not hold a group open: they are ours and
 * live in the herd. A finished group leaves every quick-access place (Today,
 * Business, boards, pickers, the calendar) and stays in the past-groups list.
 */
export function isFinished(
  group: Pick<BreedingGroup, "startsOn" | "closedOn"> & { readonly id?: Ulid },
  dropOffs: readonly FinishDrop[],
  now: Date,
): boolean {
  if (group.closedOn !== undefined && group.closedOn <= now) return true;
  if (phaseOf(group, now).day <= BREEDING_DAYS.to) return false;
  return !dropOffs.some(
    (drop) =>
      drop.groupId === group.id &&
      drop.pickedUpOn === undefined &&
      pickUpTally({ expectedHead: undefined, ...drop }).here > 0,
  );
}

/** The groups still worth quick access: not finished. Order is kept. */
export function liveGroups<
  G extends Pick<BreedingGroup, "startsOn" | "closedOn"> & { readonly id?: Ulid },
>(groups: readonly G[], now: Date, dropOffs: readonly FinishDrop[]): G[] {
  return groups.filter(
    (group) =>
      // closedOn set later than now is unusual; it has always counted as closed here.
      group.closedOn === undefined && !isFinished(group, dropOffs, now),
  );
}

/**
 * The group being worked now. One underway beats one coming; of two underway,
 * the one further along, so a new group's CIDRs going in does not take the
 * screens away from an older group still being bred.
 */
export function currentGroup<
  G extends Pick<BreedingGroup, "startsOn" | "closedOn"> & { readonly id?: Ulid },
>(groups: readonly G[], now: Date, dropOffs: readonly FinishDrop[] = []): G | undefined {
  const open = liveGroups(groups, now, dropOffs);
  const score = (group: G) => {
    const { day } = phaseOf(group, now);
    return day >= 0 && day <= 14 ? -1000 - day : Math.abs(day);
  };
  return [...open].sort((a, b) => score(a) - score(b))[0];
}

/* ------------------------------------------------------------------------
 * Who is in it
 * ---------------------------------------------------------------------- */

export type GroupCow = Pick<
  Animal,
  "id" | "tagNumber" | "name" | "status" | "ownership" | "ownerId"
>;

export interface GroupFacts<A extends GroupCow = GroupCow> {
  readonly group: Pick<BreedingGroup, "id" | "startsOn" | "animalIds">;
  readonly dropOffs: readonly (Pick<
    GroupDropOff,
    "id" | "groupId" | "ownerId" | "animalIds" | "pickUpOn" | "pickedUpOn"
  > &
    Partial<Pick<GroupDropOff, "service" | "ownerPullsCidrs" | "cows" | "droppedOffOn">>)[];
  readonly animals: readonly A[];
  readonly steps: readonly Pick<
    ProtocolStepLog,
    "id" | "groupId" | "animalId" | "step" | "doneAt"
  >[];
  readonly heats: readonly Pick<HeatRecord, "id" | "animalId" | "observedAt" | "intensity">[];
  readonly breedings: readonly Pick<
    BreedingRecord,
    "id" | "damId" | "date" | "groupId" | "pregCheck"
  >[];
  readonly calvings: readonly Pick<CalvingRecord, "damId" | "date">[];
}

export function byTag(
  a: Pick<Animal, "tagNumber" | "name">,
  b: Pick<Animal, "tagNumber" | "name">,
): number {
  return String(a.tagNumber ?? a.name ?? "").localeCompare(
    String(b.tagNumber ?? b.name ?? ""),
    undefined,
    {
      numeric: true,
    },
  );
}

/** The group's cows still on the place: its drop-offs' and the farm's own. */
export function groupCattle<A extends GroupCow>(facts: GroupFacts<A>): A[] {
  const ids = new Set<Ulid>(facts.group.animalIds);
  for (const drop of facts.dropOffs) {
    if (drop.groupId !== facts.group.id || drop.pickedUpOn !== undefined) continue;
    for (const id of cowsStillHere(drop)) ids.add(id);
  }
  return facts.animals.filter((animal) => ids.has(animal.id) && isOnFarm(animal)).sort(byTag);
}

/** The drop-off a client cow came in on, if any. */
export function dropOffOf<D extends Pick<GroupDropOff, "animalIds">>(
  dropOffs: readonly D[],
  animalId: Ulid,
): D | undefined {
  return dropOffs.find((drop) => drop.animalIds.includes(animalId));
}

/**
 * The steps the farm does for this cow in this group: all of them for our own
 * cows and full-service drop-offs, fewer when the owner does some at home.
 */
export function farmSteps(
  facts: Pick<GroupFacts, "group" | "dropOffs">,
  animalId: Ulid,
): readonly ProtocolStepKey[] {
  const drop = facts.dropOffs.find(
    (candidate) =>
      candidate.groupId === facts.group.id &&
      candidate.animalIds.includes(animalId) &&
      cowPickedUpOn(candidate, animalId) === undefined,
  );
  const theirs = ownerSteps(drop);
  return PROTOCOL_STEPS.filter((step) => !theirs.includes(step));
}

/**
 * When the Lutalyse went in: the first time it was marked given for this
 * group. Never assumed from the protocol's day: until somebody marks it, it
 * has not gone in as far as the app knows.
 */
export function lutalyseGivenAt(facts: Pick<GroupFacts, "group" | "steps">): Date | undefined {
  return facts.steps
    .filter((log) => log.groupId === facts.group.id && log.step === "lutalyse")
    .map((log) => log.doneAt)
    .sort((a, b) => a.getTime() - b.getTime())[0];
}

/**
 * The day an owner who does their own CIDRs and Lutalyse is due to bring cows:
 * the Friday, the first heat-check morning (Eli, 2026-12-09). Their shot is
 * the owner's business, so it is never marked here; the drop-off is what says
 * the cows are in the program. A drop-off dated before that day still starts
 * on it, since no heat can be checked sooner than the protocol allows.
 */
export function ownerDropDay(group: Pick<BreedingGroup, "startsOn">): Date {
  return startOfDay(groupDay(group, STEP_DAYS.lutalyse + HEAT_CHECK_DAYS_AFTER_SHOT));
}

/**
 * The morning heat checking starts for one cow. A cow whose owner did her
 * Lutalyse at home starts the morning she arrives (never before the Friday);
 * any other starts two days after the farm's shot, and not at all until that
 * shot is marked given.
 */
export function heatWatchStartFor(
  facts: Pick<GroupFacts, "group" | "steps" | "dropOffs">,
  animalId: Ulid,
): Date | undefined {
  const drop = facts.dropOffs.find(
    (candidate) =>
      candidate.groupId === facts.group.id &&
      candidate.animalIds.includes(animalId) &&
      cowPickedUpOn(candidate, animalId) === undefined,
  );
  if (drop !== undefined && ownerSteps(drop).includes("lutalyse")) {
    const friday = ownerDropDay(facts.group);
    const arrived = drop.droppedOffOn === undefined ? friday : startOfDay(drop.droppedOffOn);
    return arrived.getTime() > friday.getTime() ? arrived : friday;
  }
  return heatWatchStart(facts);
}

/**
 * The morning heat checking starts: the day two days after the shot day, from
 * its first morning on. Undefined until the Lutalyse is marked given.
 */
export function heatWatchStart(facts: Pick<GroupFacts, "group" | "steps">): Date | undefined {
  const shot = lutalyseGivenAt(facts);
  if (shot === undefined) return undefined;
  const day = startOfDay(shot);
  day.setDate(day.getDate() + HEAT_CHECK_DAYS_AFTER_SHOT);
  return day;
}

export function stepDone(
  facts: Pick<GroupFacts, "group" | "steps">,
  animalId: Ulid,
  step: ProtocolStepKey,
): Pick<ProtocolStepLog, "id" | "doneAt"> | undefined {
  if (step === "gnrh") return gnrhTick(facts.steps, facts.group.id, animalId);
  return facts.steps.find(
    (log) => log.groupId === facts.group.id && log.animalId === animalId && log.step === step,
  );
}

/* ------------------------------------------------------------------------
 * Bred, and no longer bred
 * ---------------------------------------------------------------------- */

/**
 * Is she carrying, by the records? (Not used to decide who is bred in a group:
 * a cow in the program is assumed open unless bred in that group's own cycle,
 * because last year's breeding with a calf at side is rarely logged as a calving.)
 *
 * Her latest breeding counts until a calving after it, or a pregnancy check
 * that found her open. A calving ends it, which is how a cow of ours comes
 * back into the next group without anybody clearing a flag.
 */
export function currentBreeding<B extends Pick<BreedingRecord, "damId" | "date" | "pregCheck">>(
  animalId: Ulid,
  breedings: readonly B[],
  calvings: readonly Pick<CalvingRecord, "damId" | "date">[],
): B | undefined {
  const latest = breedings
    .filter((breeding) => breeding.damId === animalId)
    .sort((a, b) => b.date.getTime() - a.date.getTime())[0];
  if (latest === undefined) return undefined;
  if (latest.pregCheck?.result === "open") return undefined;
  const calvedSince = calvings.some(
    (calving) => calving.damId === animalId && calving.date.getTime() >= latest.date.getTime(),
  );
  return calvedSince ? undefined : latest;
}

/** Her breeding in this group, if she has been bred in it. */
export function bredInGroup<B extends Pick<BreedingRecord, "id" | "damId" | "date" | "groupId">>(
  facts: { readonly group: Pick<BreedingGroup, "id"> },
  animalId: Ulid,
  breedings: readonly B[],
): B | undefined {
  return breedings
    .filter((breeding) => breeding.damId === animalId && breeding.groupId === facts.group.id)
    .sort((a, b) => b.date.getTime() - a.date.getTime())[0];
}

/* ------------------------------------------------------------------------
 * Heats, and who needs bred
 * ---------------------------------------------------------------------- */

const STANDING = new Set(["standing"]);

export interface LiveHeat {
  readonly first: Date;
  readonly last: Date;
  readonly standing: boolean;
  readonly count: number;
}

/** The heat that counts now: sightings in the last day, first one first. */
export function liveHeat(
  facts: Pick<GroupFacts, "heats">,
  animalId: Ulid,
  now: Date,
): LiveHeat | undefined {
  const recent = facts.heats
    .filter(
      (heat) =>
        heat.animalId === animalId &&
        now.getTime() - heat.observedAt.getTime() <= HEAT_GOOD_FOR_MS &&
        heat.observedAt.getTime() <= now.getTime() + 60_000,
    )
    .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  const first = recent[0];
  const last = recent[recent.length - 1];
  if (first === undefined || last === undefined) return undefined;
  return {
    first: first.observedAt,
    last: last.observedAt,
    standing: recent.some((heat) => STANDING.has(heat.intensity)),
    count: recent.length,
  };
}

/**
 * The heat a cow is still showing, if she is still open to breeding.
 *
 * A cow bred in this round is not in heat for the farm any more, whatever her
 * last sighting said: "Standing" stops the moment she is bred. Carrying from
 * before does not count: a cow in the program is open unless bred in this group.
 */
export function openHeat(facts: GroupFacts, animalId: Ulid, now: Date): LiveHeat | undefined {
  if (bredInGroup(facts, animalId, facts.breedings) !== undefined) return undefined;
  return liveHeat(facts, animalId, now);
}

export interface InHeat<A> {
  readonly cow: A;
  readonly heat: LiveHeat;
  readonly breedBy: Date;
}

function isWatched(start: Date | undefined, now: Date): boolean {
  return start !== undefined && now.getTime() >= start.getTime();
}

/**
 * Who needs bred, best first: in heat now (standing first, then the earliest
 * seen, since she is due first), then during the breeding days the rest of
 * the group not yet bred, as cows to watch.
 */
export function needsBred<A extends GroupCow>(
  facts: GroupFacts<A>,
  now: Date,
): { readonly inHeat: InHeat<A>[]; readonly watch: A[] } {
  const herd = groupCattle(facts).filter(
    (cow) => bredInGroup(facts, cow.id, facts.breedings) === undefined,
  );
  const { phase } = phaseOf(facts.group, now);
  const inHeat: InHeat<A>[] = [];
  const watch: A[] = [];
  for (const cow of herd) {
    const heat = liveHeat(facts, cow.id, now);
    if (heat !== undefined) {
      inHeat.push({ cow, heat, breedBy: new Date(heat.first.getTime() + BREED_AFTER_HEAT_MS) });
    } else if (
      (phase === "heat_watch" || phase === "breeding") &&
      isWatched(heatWatchStartFor(facts, cow.id), now)
    ) {
      watch.push(cow);
    }
  }
  inHeat.sort(
    (a, b) =>
      Number(b.heat.standing) - Number(a.heat.standing) ||
      a.heat.first.getTime() - b.heat.first.getTime(),
  );
  return { inHeat, watch };
}

/* ------------------------------------------------------------------------
 * Breeding batches
 * ---------------------------------------------------------------------- */

/**
 * When a cow can be bred, from when her heat was first seen: 6 to 18 hours
 * after, best at 12 (the AM/PM rule's middle). A breeding time inside every
 * cow's window catches them all.
 */
export const BREED_WINDOW_MS = { from: 6 * 60 * 60 * 1000, to: 18 * 60 * 60 * 1000 } as const;

export interface BreedingBatch<A> {
  /** When to breed this batch: as near each cow's best time as the batch allows. */
  readonly at: Date;
  /** Past the end of at least one cow's window: breed now. */
  readonly late: boolean;
  readonly cows: readonly InHeat<A>[];
}

/**
 * The fewest breeding times that still catch every cow in heat (Eli: "grouped
 * by when they came into heat, trying to minimize breeding batches while not
 * missing any cows").
 *
 * Each cow's window runs from 6 to 18 hours after her heat was first seen,
 * never earlier than now. Taking the cow whose window closes first and putting
 * every cow whose window is already open by then in her batch gives the fewest
 * batches (the classic earliest-deadline cover). Within a batch the time is
 * the cows' best time (12 hours after heat) on average, pulled inside the
 * batch's shared window. A cow whose window has already closed is bred now.
 */
export function breedingBatches<A>(inHeat: readonly InHeat<A>[], now: Date): BreedingBatch<A>[] {
  const windows = inHeat
    .map((hot) => {
      const first = hot.heat.first.getTime();
      const end = first + BREED_WINDOW_MS.to;
      return {
        hot,
        start: Math.max(first + BREED_WINDOW_MS.from, now.getTime()),
        end: Math.max(end, now.getTime()),
        late: end < now.getTime(),
        best: first + BREED_AFTER_HEAT_MS,
      };
    })
    .sort((a, b) => a.end - b.end || a.start - b.start);

  const batches: BreedingBatch<A>[] = [];
  let left = windows;
  while (left.length > 0) {
    const closesFirst = left[0]!.end;
    const batch = left.filter((cow) => cow.start <= closesFirst);
    left = left.filter((cow) => cow.start > closesFirst);
    const from = Math.max(...batch.map((cow) => cow.start));
    const to = Math.min(...batch.map((cow) => cow.end));
    const best = batch.reduce((sum, cow) => sum + cow.best, 0) / batch.length;
    batches.push({
      at: new Date(Math.min(to, Math.max(from, best))),
      late: batch.some((cow) => cow.late),
      cows: batch.map((cow) => cow.hot),
    });
  }
  return batches.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/* ------------------------------------------------------------------------
 * The catch list
 * ---------------------------------------------------------------------- */

export type CatchJob<A> =
  | {
      readonly kind: "steps";
      readonly key: string;
      readonly steps: readonly ProtocolStepKey[];
      readonly label: string;
      readonly cows: readonly A[];
      /** The steps still to do for this cow. */
      readonly left: (cow: A) => ProtocolStepKey[];
      readonly dueOn: Date;
      readonly late: boolean;
    }
  | {
      readonly kind: "breed";
      readonly key: "breed";
      readonly label: string;
      readonly cows: readonly InHeat<A>[];
    }
  | {
      readonly kind: "pickup";
      readonly key: "pickup";
      readonly label: string;
      readonly cows: readonly A[];
    };

/**
 * Who needs catching today, and for what: the protocol steps due or overdue
 * and not done (steps on the same day are one catch, so CIDR in and GnRH go
 * together, and CIDR out and Lutalyse), the cows to breed, and the pick-ups due. Each job lists its
 * cows, so the catch pen is filled once.
 */
export function catchList<A extends GroupCow>(facts: GroupFacts<A>, now: Date): CatchJob<A>[] {
  const jobs: CatchJob<A>[] = [];
  const herd = groupCattle(facts);
  const { phase, day } = phaseOf(facts.group, now);

  if (phase !== "before") {
    const byDay = new Map<number, ProtocolStepKey[]>();
    for (const step of PROTOCOL_STEPS) {
      if (day < STEP_DAYS[step]) continue;
      byDay.set(STEP_DAYS[step], [...(byDay.get(STEP_DAYS[step]) ?? []), step]);
    }
    for (const [stepDay, steps] of byDay) {
      const left = (cow: A) => {
        const ours = farmSteps(facts, cow.id);
        return steps.filter(
          (step) => ours.includes(step) && stepDone(facts, cow.id, step) === undefined,
        );
      };
      const due = herd.filter((cow) => left(cow).length > 0);
      if (due.length === 0) continue;
      const dueOn = groupDay(facts.group, stepDay);
      jobs.push({
        kind: "steps",
        key: steps.join("+"),
        steps,
        label: steps.map((step) => STEP_LABELS[step]).join(" and "),
        cows: due,
        left,
        dueOn,
        late: daysBetween(dueOn, now) > 0,
      });
    }
  }

  const { inHeat } = needsBred(facts, now);
  if (inHeat.length > 0) jobs.push({ kind: "breed", key: "breed", label: "Breed", cows: inHeat });

  const pickups = pickupsDue(facts, now);
  if (pickups.length > 0)
    jobs.push({ kind: "pickup", key: "pickup", label: "Pick up", cows: pickups });
  return jobs;
}

/** Client cows whose owner is due to pick them up today or before. */
export function pickupsDue<A extends GroupCow>(facts: GroupFacts<A>, now: Date): A[] {
  const due = new Set<Ulid>();
  for (const drop of facts.dropOffs) {
    if (
      drop.groupId !== facts.group.id ||
      drop.pickedUpOn !== undefined ||
      drop.pickUpOn === undefined
    )
      continue;
    if (daysBetween(drop.pickUpOn, now) >= 0) for (const id of cowsStillHere(drop)) due.add(id);
  }
  return groupCattle(facts).filter((cow) => due.has(cow.id));
}

/** The protocol's days, for a timeline. */
export function protocolTimeline(
  group: Pick<BreedingGroup, "startsOn">,
): readonly { readonly label: string; readonly from: Date; readonly to?: Date }[] {
  return [
    { label: "CIDR in and GnRH", from: groupDay(group, STEP_DAYS.cidr_in) },
    { label: "CIDR out and Lutalyse", from: groupDay(group, STEP_DAYS.cidr_out) },
    // The same day `heatWatchStart` gives when the shot goes in on its day, so
    // the run sheet and Today's card print one date (audit A3).
    {
      label: "Heat watch",
      from: groupDay(group, STEP_DAYS.lutalyse + HEAT_CHECK_DAYS_AFTER_SHOT),
    },
    {
      label: "Breed on heat",
      from: groupDay(group, BREEDING_DAYS.from),
      to: groupDay(group, BREEDING_DAYS.to),
    },
  ];
}
