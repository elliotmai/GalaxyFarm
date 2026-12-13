import { ownedName, type Animal, type Contact } from "@galaxy-farm/core";
import {
  breedingBatches,
  catchList,
  groupCattle,
  needsBred,
  phaseOf,
  type BreedingGroup,
  type GroupFacts,
  type GroupPhase,
} from "@galaxy-farm/module-cattle";

import { ownerNamesOf } from "@/lib/cattle-names";

/**
 * The running group as Business says it, worked out from the device's own
 * records (the same ones the group page draws from), so the block is on screen
 * before any server answers and still there when none does.
 */
export interface RunningGroup {
  readonly name: string;
  readonly startsOn: Date;
  readonly phase: GroupPhase;
  readonly day: number;
  readonly ours: number;
  readonly theirs: number;
  /** Cows to breed now, each called the way the farm says her. */
  readonly breedNow: readonly string[];
  /**
   * The rest of the catch list (AI-R1): protocol steps due and pick-ups due,
   * each with how many head. The breeding is `breedNow`.
   */
  readonly catches: readonly CatchCount[];
}

export interface CatchCount {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  /** A step whose day has passed. */
  readonly late: boolean;
}

/** "CIDR in and GnRH 4 (late), Pick up 2". */
export function catchWords(catches: readonly CatchCount[]): string {
  return catches.map((job) => `${job.label} ${job.count}${job.late ? " (late)" : ""}`).join(", ");
}

export function runningGroup(
  found: {
    readonly group: BreedingGroup | undefined;
    readonly facts: GroupFacts<Animal> | undefined;
    readonly contacts: readonly Contact[];
  },
  now: Date,
): RunningGroup | undefined {
  const { group, facts, contacts } = found;
  if (group === undefined || facts === undefined) return undefined;

  const { phase, day } = phaseOf(group, now);
  const cows = groupCattle(facts);
  const ours = cows.filter((cow) => cow.ownership !== "client").length;
  const called = (cow: Animal) => {
    const owner = contacts.find((contact) => contact.id === cow.ownerId);
    return ownedName(cow, owner === undefined ? undefined : ownerNamesOf(owner));
  };

  return {
    name: group.name,
    startsOn: group.startsOn,
    phase,
    day,
    ours,
    theirs: cows.length - ours,
    breedNow: breedingBatches(needsBred(facts, now).inHeat, now).flatMap((batch) =>
      batch.cows.map(({ cow }) => called(cow)),
    ),
    catches: catchList(facts, now).flatMap((job) =>
      job.kind === "breed"
        ? []
        : [
            {
              key: job.key,
              label: job.label,
              count: job.cows.length,
              late: job.kind === "steps" && job.late,
            },
          ],
    ),
  };
}
