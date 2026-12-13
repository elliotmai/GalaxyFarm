import type { Ulid } from "@galaxy-farm/core";
import type { Database } from "@galaxy-farm/infra-db";
import {
  HEAT_CHECK_DAYS_AFTER_SHOT,
  STEP_DAYS,
  type GroupPhase,
  type GroupService,
} from "@galaxy-farm/module-cattle";

import { boardGroups } from "@/lib/board-groups";
import { database } from "@/lib/credential-store";

/**
 * The open breeding groups as the breeder's link shows them (spec §5.2; Eli,
 * 2026-12-10: "create groups, add owners and number of cattle they're
 * bringing and which protocol they'll be following with notes").
 *
 * The same read Hive's chatbot gets (`boardGroups`), cut down to what he sets
 * up: each group, who is coming with how many head, what the farm does for
 * them, and the notes. A customer is a name to pick and nothing more. Nothing
 * off their card leaves the server (no phone number, email or address), except
 * the last four digits that tell two customers of one name apart. Where the
 * farm goes to breed at theirs does: it was put down for the visit, and he is
 * the one driving there.
 */

export interface BreederGroupOwner {
  readonly dropOffId: string;
  readonly ownerId: string;
  readonly owner: string;
  /** What the farm does for them, in the group screen's words. */
  readonly service: string;
  /** The same, and what goes with it, as his form sends it back. */
  readonly serviceKey: GroupService;
  readonly ownerPullsCidrs: boolean;
  /** `YYYY-MM-DD`. */
  readonly droppedOffOn: string;
  readonly breedingOn?: string | undefined;
  readonly site?: string | undefined;
  readonly head: number;
  readonly pickedUp: boolean;
  readonly notes?: string | undefined;
}

export interface BreederGroup {
  readonly id: string;
  readonly name: string;
  /** Day 0, `YYYY-MM-DD`: the day the CIDRs go in. */
  readonly startsOn: string;
  /** The day an owner who does the shots at home brings their cows (a Friday for a Wednesday start). */
  readonly ownerDropDay: string;
  readonly phase: GroupPhase;
  readonly day: number;
  /** The group the breeding page is on. */
  readonly current: boolean;
  readonly headCount: number;
  readonly owners: readonly BreederGroupOwner[];
  readonly notes?: string | undefined;
}

export interface BreederGroupsView {
  /** Today on the farm's clock, `YYYY-MM-DD`. */
  readonly today: string;
  readonly groups: readonly BreederGroup[];
  readonly customers: readonly { readonly id: string; readonly label: string }[];
}

export const EMPTY_BREEDER_GROUPS: BreederGroupsView = { today: "", groups: [], customers: [] };

/** `YYYY-MM-DD`, `days` later. Calendar math only, so no clock or zone is read. */
export function dayAfter(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export async function breederGroups(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<BreederGroupsView> {
  const read = await boardGroups({ propertyId }, now, db);
  const named = new Map<string, number>();
  for (const customer of read.customers) {
    const key = customer.name.trim().toLowerCase();
    named.set(key, (named.get(key) ?? 0) + 1);
  }
  return {
    today: read.today,
    groups: read.groups.map((group) => ({
      id: group.id,
      name: group.name,
      startsOn: group.startsOn,
      ownerDropDay: dayAfter(group.startsOn, STEP_DAYS.lutalyse + HEAT_CHECK_DAYS_AFTER_SHOT),
      phase: group.phase as GroupPhase,
      day: group.day,
      current: group.current,
      headCount: group.headCount,
      owners: group.owners.map((owner) => ({
        dropOffId: owner.dropOffId,
        ownerId: owner.ownerId,
        owner: owner.owner,
        service: owner.service,
        serviceKey: owner.serviceKey,
        ownerPullsCidrs: owner.ownerPullsCidrs === true,
        droppedOffOn: owner.droppedOffOn,
        ...(owner.breedingOn === undefined ? {} : { breedingOn: owner.breedingOn }),
        ...(owner.site === undefined ? {} : { site: owner.site }),
        head: owner.head,
        pickedUp: owner.pickedUpOn !== undefined,
        ...(owner.notes === undefined ? {} : { notes: owner.notes }),
      })),
      ...(group.notes === undefined ? {} : { notes: group.notes }),
    })),
    customers: read.customers.map((customer) => {
      const shared = (named.get(customer.name.trim().toLowerCase()) ?? 0) > 1;
      const digits = (customer.phone ?? "").replace(/\D/g, "").slice(-4);
      return {
        id: customer.id,
        label:
          shared && digits.length === 4
            ? `${customer.name} (phone ending ${digits})`
            : customer.name,
      };
    }),
  };
}
