import {
  ageInDays,
  assignmentInSlot,
  DEFAULT_WEANING_BATCH_WINDOW_DAYS,
  DEFAULT_WEANING_EARLIEST_DAYS,
  DEFAULT_WEANING_LATEST_DAYS,
  DEFAULT_WEANING_LEAD_DAYS,
  displayName,
  isOnFarm,
  type Animal,
  type Ulid,
  type ZoneAssignment,
} from "@galaxy-farm/core";

import { calfIdsOf } from "./calving-record.js";
import type { CattleProfile } from "./cattle-profile.js";

/**
 * When to wean (spec §6).
 *
 * §6 lists twenty-two default notification triggers and weaning was not among
 * them, so "wean" existed in this app only as a label on a weight and as the
 * 205-day figure computed from one. A calf could be weighed at weaning; nothing
 * ever said one was due.
 *
 * ## A window, not a birthday
 *
 * Weaning is not a thing that happens on one correct day. Here a calf **may**
 * come off from 120 days and **must** be off by 150, and everything between is
 * a judgment about what else is going on that week. So the watch carries two
 * dates rather than one: the day a calf becomes eligible, and the day it runs
 * out of road.
 *
 * A single figure could only be one of those, and either choice is wrong. Set
 * at the early end it nags for a month about work that is not late; set at the
 * late end it never warns until it already is.
 *
 * 205 days, which the app computes elsewhere, is neither. It is a *measurement*
 * standard — the age every adjusted weaning weight is projected to so that two
 * calves born a month apart can be compared — and taking it as a management
 * instruction would put these calves two months late.
 *
 * ## Batches, not calves
 *
 * Calves born within a few weeks of each other are weaned together, in one
 * morning's work, so the watch groups them and stays quiet until the **youngest
 * in the group** is ready. Alerting per calf would raise the same job four
 * times over three weeks, and the first three raisings would all be answered by
 * doing nothing — which is exactly how an alert stops being read.
 *
 * That means the group is deliberately held past the day its oldest member
 * became eligible. Waiting a fortnight to wean a calf with its contemporaries
 * costs nothing; splitting a pen twice costs a morning and unsettles the ones
 * left behind.
 *
 * The 150-day deadline is what stops that being open-ended, and the two rules
 * can genuinely conflict: if a batch were spread wider than the thirty days
 * between the two ages, its oldest calf would pass its deadline before its
 * youngest became eligible. The watch says so rather than silently breaking
 * whichever rule is cheaper to break — with the default three-week window it
 * cannot arise, but the window is a setting.
 *
 * ## Calves run with their dams until this happens
 *
 * Which is what makes weaning a *move* rather than a flag: the pair is standing
 * in one pen, and the job is to put the calves somewhere the dams are not.
 * `weanedOn` and the new assignment are written in the same action for that
 * reason — a calf marked weaned but still in with its dam is not weaned.
 *
 * ## The cow to separate it from is not always its dam
 *
 * On an embryo-transfer calf the recipient carried and raised it while the
 * pedigree names the donor, who may be in another state. On a grafted calf the
 * genetic dam may be dead. In both cases the pedigree dam is the wrong answer
 * to "which pen", and following it would send somebody to split a pair that is
 * not there.
 *
 * So the cow raising a calf is resolved in this order, most specific first:
 *
 * 1. `raisedById` on the profile — a graft, recorded because nothing else can
 *    know it. It happens after the birth, so no earlier record shows it.
 * 2. The dam on the **calving record** for this calf — the cow who actually
 *    calved. That is the recipient on an ET calf, which is why ET needs no
 *    field of its own.
 * 3. The pedigree dam, which is right for an ordinary calf and is the last
 *    resort for one whose calving was never recorded.
 *
 * When the two differ the watch carries both, because "off Dolly" is worth
 * seeing beside "out of Jenna" — one is the pen and the other is the papers.
 */

/**
 * Re-exported, not redeclared.
 *
 * The figures live in the kernel beside the rest of the watch settings, because
 * they are property-wide and the poller that will eventually read them is not
 * cattle code (§4.1) — the same reason `WATCH_SIGNALS` lives there. A caller
 * holding a weaning batch should not have to know that.
 *
 * Every one of them is a *default*: what a property gets until somebody sets it
 * under Settings → Watch. Nothing here reads the settings itself; they arrive
 * as arguments, which is what keeps this testable against a farm that weans at
 * any age.
 */
export {
  DEFAULT_WEANING_BATCH_WINDOW_DAYS,
  DEFAULT_WEANING_EARLIEST_DAYS,
  DEFAULT_WEANING_LATEST_DAYS,
  DEFAULT_WEANING_LEAD_DAYS,
};

export interface WeaningCandidate {
  readonly calfId: Ulid;
  readonly calfName: string;
  /**
   * The cow this calf is actually on — the pen to split.
   *
   * Not necessarily the pedigree dam: see the resolution order above.
   */
  readonly damId?: Ulid | undefined;
  /** The pedigree dam, when she is a different cow from the one raising it. */
  readonly geneticDamId?: Ulid | undefined;
  /** Why they differ, when they do — "recipient dam" or "grafted on". */
  readonly raisedByOther?: "recipient" | "grafted" | undefined;
  readonly bornOn: Date;
  readonly ageDays: number;
  /** The day it becomes eligible — 120 days. */
  readonly readyOn: Date;
  /** Negative once it is old enough. */
  readonly daysUntilReady: number;
  /** The day it must be off by — 150 days. */
  readonly mustGoBy: Date;
  /** Negative once that day has passed. */
  readonly daysUntilDeadline: number;
}

export interface WeaningBatch {
  /** Oldest first, which is the order they are looked at in the pen. */
  readonly calves: readonly WeaningCandidate[];
  /** When the whole batch may come off — set by the *youngest* calf. */
  readonly readyOn: Date;
  readonly daysUntilReady: number;
  /** Every calf in it is old enough now. */
  readonly ready: boolean;
  /** When it must be off by — set by the *oldest* calf, who runs out first. */
  readonly mustGoBy: Date;
  readonly daysUntilDeadline: number;
  /** A calf in it is past 150 days. */
  readonly overdue: boolean;
  /**
   * The two rules cannot both be kept for this group.
   *
   * Its oldest calf passes its deadline before its youngest becomes eligible,
   * which can only happen if the batch is spread wider than the thirty days
   * between the two ages. Said out loud rather than silently breaking whichever
   * rule is cheaper: the answer is to wean the older ones now and the rest
   * later, and that is a decision, not a default.
   */
  readonly splitNeeded: boolean;
}

export interface WeaningWatchInput {
  readonly animals: readonly Animal[];
  /** Profiles carry `weanedOn` and `raisedById`. */
  readonly profiles: readonly Pick<CattleProfile, "animalId" | "weanedOn" | "dam" | "raisedById">[];
  /**
   * Calvings, so the cow who actually calved can be found.
   *
   * Optional only so an existing caller keeps working. Without them an ET
   * calf resolves to its donor, which is the wrong pen.
   */
  readonly calvings?: readonly {
    readonly damId: Ulid;
    readonly calfAnimalId?: Ulid | undefined;
    /** The second calf of twins: it runs with the same cow. */
    readonly twin?: { readonly animalId?: Ulid | undefined } | undefined;
  }[];
  readonly asOf: Date;
  /** Old enough to come off. Defaults to 120 days. */
  readonly earliestDays?: number | undefined;
  /** Must be off by. Defaults to 150 days. */
  readonly latestDays?: number | undefined;
  readonly leadDays?: number | undefined;
  readonly batchWindowDays?: number | undefined;
}

/** Older than this, an animal is weaned whether or not anybody wrote it down. */
export const WEANED_BY_DAYS = 365;

const addDays = (from: Date, days: number): Date => new Date(from.getTime() + days * 86_400_000);

const daysApart = (left: Date, right: Date): number =>
  Math.abs(left.getTime() - right.getTime()) / 86_400_000;

/**
 * Every calf still on its dam, oldest first — whatever its age.
 *
 * Not filtered by how close it is to weaning, deliberately: a batch is held
 * until its youngest member is ready, so the calves that are *not* yet due are
 * exactly the ones that decide when the batch is.
 *
 * Five things keep a calf off this list, each a real state rather than an
 * oversight to paper over:
 *
 * - **Already weaned.** `weanedOn` is set and the job is done.
 * - **Not here.** Sold, dead, or otherwise off the place — §5.1's `isOnFarm`.
 * - **No birthday.** There is no honest countdown without one, and a guessed
 *   weaning date on a calf whose age nobody knows would be acted on.
 * - **Not cattle.** One Animal model serves every species (§2).
 * - **Past a year old.** Nothing that age is still on its dam; a grown cow
 *   with no weaning date is a record nobody back-filled, not a calf. Without
 *   this every cow entered on the first day lit "calves to wean" forever.
 */
export function weaningCandidates(input: WeaningWatchInput): WeaningCandidate[] {
  const earliest = input.earliestDays ?? DEFAULT_WEANING_EARLIEST_DAYS;
  const latest = input.latestDays ?? DEFAULT_WEANING_LATEST_DAYS;
  const profileFor = new Map(input.profiles.map((profile) => [profile.animalId, profile]));

  const calvedBy = new Map<Ulid, Ulid>();
  for (const calving of input.calvings ?? []) {
    for (const calfId of calfIdsOf(calving)) calvedBy.set(calfId, calving.damId);
  }

  const found: WeaningCandidate[] = [];

  for (const animal of input.animals) {
    if (animal.species !== "cattle" || !isOnFarm(animal)) continue;

    const profile = profileFor.get(animal.id);
    if (profile?.weanedOn !== undefined) continue;

    const ageDays = ageInDays(animal, input.asOf);
    if (ageDays === undefined || animal.dob === undefined) continue;
    if (ageDays > WEANED_BY_DAYS) continue;

    // The pedigree dam, which is only the right answer for an ordinary calf.
    const pedigreeDam =
      profile?.dam !== undefined && profile.dam.kind === "animal" ? profile.dam.id : undefined;
    const calvedByDam = calvedBy.get(animal.id);

    // Most specific first: a graft, then whoever actually calved, then papers.
    const raising = profile?.raisedById ?? calvedByDam ?? pedigreeDam;
    const differs = raising !== undefined && pedigreeDam !== undefined && raising !== pedigreeDam;

    found.push({
      calfId: animal.id,
      calfName: displayName(animal),
      ...(raising === undefined ? {} : { damId: raising }),
      ...(differs ? { geneticDamId: pedigreeDam } : {}),
      ...(differs
        ? { raisedByOther: profile?.raisedById !== undefined ? "grafted" : "recipient" }
        : {}),
      bornOn: animal.dob,
      ageDays,
      readyOn: addDays(animal.dob, earliest),
      daysUntilReady: earliest - ageDays,
      mustGoBy: addDays(animal.dob, latest),
      daysUntilDeadline: latest - ageDays,
    });
  }

  return found.sort((left, right) => left.bornOn.getTime() - right.bornOn.getTime());
}

/**
 * The calving groups, whether or not they are ready.
 *
 * Each batch spans at most `batchWindowDays` from its earliest calf. Measured
 * from the earliest rather than from the previous calf on purpose: chaining
 * would let calves born a fortnight apart all season form one batch whose
 * youngest member keeps moving, and a batch that is never ready never weans.
 */
export function groupIntoBatches(
  candidates: readonly WeaningCandidate[],
  batchWindowDays: number = DEFAULT_WEANING_BATCH_WINDOW_DAYS,
): WeaningCandidate[][] {
  const batches: WeaningCandidate[][] = [];

  for (const calf of candidates) {
    const current = batches[batches.length - 1];
    const anchor = current?.[0];

    if (current !== undefined && anchor !== undefined) {
      if (daysApart(calf.bornOn, anchor.bornOn) <= batchWindowDays) {
        current.push(calf);
        continue;
      }
    }
    batches.push([calf]);
  }

  return batches;
}

/**
 * Batches at or approaching weaning, nearest deadline first.
 *
 * A batch is ready when its **youngest** calf reaches weaning age, which is
 * what holds the older ones back until the whole pen can be split in one go.
 */
export function weaningBatches(input: WeaningWatchInput): WeaningBatch[] {
  const lead = input.leadDays ?? DEFAULT_WEANING_LEAD_DAYS;
  const candidates = weaningCandidates(input);

  return groupIntoBatches(candidates, input.batchWindowDays ?? DEFAULT_WEANING_BATCH_WINDOW_DAYS)
    .map((calves) => {
      // Candidates are sorted oldest first, so the last is the youngest. The
      // youngest sets when the group *may* go; the oldest sets when it must.
      const youngest = calves[calves.length - 1] as WeaningCandidate;
      const oldest = calves[0] as WeaningCandidate;

      return {
        calves,
        readyOn: youngest.readyOn,
        daysUntilReady: youngest.daysUntilReady,
        ready: youngest.daysUntilReady <= 0,
        mustGoBy: oldest.mustGoBy,
        daysUntilDeadline: oldest.daysUntilDeadline,
        overdue: oldest.daysUntilDeadline < 0,
        // Kept together would put the oldest past its deadline. Only reachable
        // when the batch window is set wider than the weaning range.
        splitNeeded: youngest.readyOn.getTime() > oldest.mustGoBy.getTime(),
      };
    })
    .filter(
      (batch) =>
        // Approaching eligibility, so the pens can be got ready; or eligible
        // now; or running out of road, which must be said whatever else is true.
        batch.daysUntilReady <= lead || batch.overdue || batch.splitNeeded,
    )
    .sort((left, right) => {
      // The deadline is the hard constraint, so it orders the list: the batch
      // with the least road left is the one to deal with first, whether or not
      // it is the one that became eligible earliest.
      if (left.daysUntilDeadline !== right.daysUntilDeadline) {
        return left.daysUntilDeadline - right.daysUntilDeadline;
      }
      return left.daysUntilReady - right.daysUntilReady;
    });
}

/** Just the batches already past the day, which the dashboard leads with. */
export function overdueToWean(batches: readonly WeaningBatch[]): WeaningBatch[] {
  return batches.filter((batch) => batch.overdue);
}

/**
 * One line, phrased the way somebody planning the week's work would say it.
 *
 * The batch is named by its size and by the youngest calf's countdown, because
 * that is the date the work actually happens on. The oldest calf's age comes
 * with it so the spread is visible — a batch spanning three weeks is a
 * different morning from four calves born on the same day.
 */
export function describeBatch(batch: WeaningBatch): string {
  const head = batch.calves.length;
  const subject = head === 1 ? "1 calf" : `${head} calves`;

  const spread = (() => {
    if (head === 1) return "";
    const oldest = batch.calves[0] as WeaningCandidate;
    const youngest = batch.calves[head - 1] as WeaningCandidate;
    const days = Math.round(daysApart(oldest.bornOn, youngest.bornOn));
    return `, born ${days} ${days === 1 ? "day" : "days"} apart`;
  })();

  const late = (() => {
    const over = Math.abs(batch.daysUntilDeadline);
    return `${over} ${over === 1 ? "day" : "days"} past the day ${
      head === 1 ? "it" : "the oldest"
    } had to be off`;
  })();

  // Checked before overdue, and usually true alongside it: a group only ends up
  // spread this wide by having been left, so both are nearly always the case.
  // This one goes first because it changes what somebody *does* — the deadline
  // says hurry, this says the group cannot go in one piece.
  if (batch.splitNeeded) {
    return `${subject}${spread} — too spread out to come off together${
      batch.overdue ? `, and ${late}` : ""
    }. The oldest runs out before the youngest is old enough.`;
  }

  if (batch.overdue) return `${subject}${spread} — ${late}.`;

  if (batch.ready) {
    const left = batch.daysUntilDeadline;
    return `${subject}${spread} — ready now, and the oldest must be off within ${left} ${
      left === 1 ? "day" : "days"
    }.`;
  }

  const wait = batch.daysUntilReady;
  return `${subject}${spread} — old enough in ${wait} ${
    wait === 1 ? "day" : "days"
  }, once the youngest is 120.`;
}

/**
 * The calves that go where she goes.
 *
 * An unweaned calf runs with the cow raising it, so moving her without it is
 * not a move anybody makes on purpose — it is half a move, and the record then
 * says the calf is standing in a pen its mother left. Every screen that moves
 * an animal asks this and moves the calves with her, which is the same pair
 * the weaning watch eventually splits.
 *
 * "The cow raising it" is the weaning watch's answer, not the pedigree's: a
 * recipient cow brings her ET calf, a graft follows the cow it was grafted on,
 * and the donor named on the papers brings nothing.
 *
 * ## A calf already standing somewhere else stays
 *
 * A calf known to be in a different outside zone from her has been separated
 * by somebody, for a reason — a sick pen, early weaning nobody has written
 * down — and dragging it back across the place would undo a decision this
 * cannot see. A calf with no outside placement at all has nowhere to be left
 * in, so it follows. When she has no outside placement either, there is
 * nothing to compare, and the calf follows.
 */
export function calvesAtFoot(
  damId: Ulid,
  input: Pick<WeaningWatchInput, "animals" | "profiles" | "calvings" | "asOf"> & {
    readonly assignments: readonly ZoneAssignment[];
    readonly indoorZoneIds: ReadonlySet<Ulid>;
  },
): WeaningCandidate[] {
  const outsideOf = (animalId: Ulid) =>
    assignmentInSlot(input.assignments, animalId, "outside", input.indoorZoneIds)?.zoneId;
  const hers = outsideOf(damId);

  return weaningCandidates(input).filter((calf) => {
    if (calf.damId !== damId || calf.calfId === damId) return false;
    const its = outsideOf(calf.calfId);
    return hers === undefined || its === undefined || its === hers;
  });
}

/** An animal to move, and the cow it is going with when it is a calf at foot. */
export interface MoveParty {
  readonly animalId: Ulid;
  /** Set when this calf was added because its dam is moving. */
  readonly withDamId?: Ulid | undefined;
}

/**
 * Who actually moves when these animals are moved: them, and their calves.
 *
 * The animals asked for come first and in order; calves follow their dam.
 * A calf that was asked for itself is not listed twice, and is not marked as
 * following — somebody chose it.
 */
export function withCalvesAtFoot(
  animalIds: readonly Ulid[],
  input: Parameters<typeof calvesAtFoot>[1],
): MoveParty[] {
  const party: MoveParty[] = [];
  const seen = new Set<Ulid>();

  for (const animalId of animalIds) {
    if (seen.has(animalId)) continue;
    seen.add(animalId);
    party.push({ animalId });
  }

  for (const damId of animalIds) {
    for (const calf of calvesAtFoot(damId, input)) {
      if (seen.has(calf.calfId)) continue;
      seen.add(calf.calfId);
      party.push({ animalId: calf.calfId, withDamId: damId });
    }
  }

  return party;
}
