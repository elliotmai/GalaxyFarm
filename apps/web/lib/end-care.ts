"use client";

import { useMemo, useRef } from "react";

import {
  choreTemplateSchema,
  feedingPlanSchema,
  type ChoreTemplate,
  type FeedingPlan,
  type Ulid,
} from "@galaxy-farm/core";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * What ends when an animal dies (PETS-R16, Q15: "chores end, offered on the
 * confirm sheet"): her own chores switch off, and she comes off every feeding
 * plan she is on. A plan left feeding nobody switches off too, so it is not
 * left on the feed board and the sitter's list.
 *
 * Shared by the two places a death is written, the Log and the pet's own
 * form, so both offer the same thing in the same words and undo it the same
 * way.
 */

export interface CareToEnd {
  readonly chores: readonly ChoreTemplate[];
  readonly plans: readonly FeedingPlan[];
}

/** "2 chores and 1 feeding", or undefined when there is nothing to end. */
export function careWords(care: CareToEnd): string | undefined {
  const parts = [
    care.chores.length === 0
      ? undefined
      : `${care.chores.length} chore${care.chores.length === 1 ? "" : "s"}`,
    care.plans.length === 0
      ? undefined
      : `${care.plans.length} feeding${care.plans.length === 1 ? "" : "s"}`,
  ].filter((part): part is string => part !== undefined);
  return parts.length === 0 ? undefined : parts.join(" and ");
}

/** Her chores and feedings still running. */
export function careOf(
  ids: readonly Ulid[],
  chores: readonly ChoreTemplate[],
  plans: readonly FeedingPlan[],
): CareToEnd {
  const of = new Set<string>(ids);
  return {
    chores: chores.filter(
      (chore) =>
        chore.active &&
        chore.deletedAt === undefined &&
        chore.animalId !== undefined &&
        of.has(chore.animalId),
    ),
    plans: plans.filter(
      (plan) =>
        plan.active && plan.deletedAt === undefined && plan.animalIds.some((id) => of.has(id)),
    ),
  };
}

export function useEndCare(propertyId: Ulid, actorId: Ulid) {
  const query = { propertyId };
  const { records: chores } = useRecords<ChoreTemplate>("choreTemplates", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  // Undo reads the plans as they are then, not as they were at the death, so
  // an animal added to a plan in between is not dropped by putting hers back.
  const latestPlans = useRef(plans);
  latestPlans.current = plans;
  const choreApi = useMutations<ChoreTemplate>(
    "choreTemplates",
    "choreTemplates",
    choreTemplateSchema,
    propertyId,
    actorId,
  );
  const planApi = useMutations<FeedingPlan>(
    "feedingPlans",
    "feedingPlans",
    feedingPlanSchema,
    propertyId,
    actorId,
  );

  return useMemo(() => {
    const find = (ids: readonly Ulid[]) => careOf(ids, chores, plans);

    /**
     * End it, and return the way back: each chore and plan put back as it was.
     * `ok` is false when any write failed; what did go through is still undone
     * by the returned function.
     */
    async function end(
      ids: readonly Ulid[],
      care: CareToEnd = find(ids),
    ): Promise<{ ok: boolean; undo: () => Promise<void> }> {
      const gone = new Set<string>(ids);
      const done: (() => Promise<unknown>)[] = [];
      let ok = true;

      for (const chore of care.chores) {
        const result = await choreApi.update(chore.id, { active: false });
        if (result.ok) done.push(() => choreApi.update(chore.id, { active: true }));
        else ok = false;
      }
      for (const plan of care.plans) {
        const animalIds = plan.animalIds.filter((id) => !gone.has(id));
        const removed = plan.animalIds.filter((id) => gone.has(id));
        // A plan must feed someone (feeding-plan.ts), so one left feeding
        // nobody keeps her on it and is switched off instead.
        const feedsNobody = animalIds.length === 0 && plan.flockIds.length === 0;
        const result = await planApi.update(
          plan.id,
          feedsNobody ? { active: false } : { animalIds },
        );
        if (!result.ok) {
          ok = false;
          continue;
        }
        done.push(() => {
          if (feedsNobody) return planApi.update(plan.id, { active: true });
          const now = latestPlans.current.find((held) => held.id === plan.id)?.animalIds ?? [];
          return planApi.update(plan.id, {
            animalIds: [...now, ...removed.filter((id) => !now.includes(id))],
          });
        });
      }

      return {
        ok,
        undo: async () => {
          for (const back of done) await back();
        },
      };
    }

    return { find, end };
  }, [chores, plans, choreApi, planApi]);
}
