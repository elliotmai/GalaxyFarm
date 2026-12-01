import type { BaseRecord } from "../entities/record.js";
import { err, ok, type Result } from "../types/result.js";
import type { Ulid } from "../types/ids.js";

/**
 * Planned becomes actual, once.
 *
 * Three features need this and it would otherwise be written three times:
 * PlannedMating → BreedingRecord (§5.2), PlannedPlanting → Planting (§5.5), and
 * PurchaseCandidate → Equipment or Animal (§5.1). In every case the plan is
 * kept rather than consumed — what you intended is worth reading next season
 * alongside what actually happened.
 */

export type PlanStatus = "open" | "realized" | "abandoned";

/**
 * Plans saved before the switch to American spelling say "realised". The
 * database was rewritten by migration 0055, but a device that has not synced
 * since, or a change still waiting in its outbox, can still carry the old
 * word. Read it as "realized" so nothing is rejected over a spelling.
 */
export const fromLegacyPlanStatus = (value: unknown): unknown =>
  value === "realised" ? "realized" : value;

export interface PlannedRecord extends BaseRecord {
  readonly planStatus: PlanStatus;
  /** Set once realized — the record this plan became. */
  readonly realizedAs?: Ulid | undefined;
  readonly realizedAt?: Date | undefined;
  /** Set when abandoned. The reason is required; "why not" is the useful part. */
  readonly abandonedReason?: string | undefined;
}

export type ConversionError =
  | { readonly kind: "already-realized"; readonly realizedAs: Ulid }
  | { readonly kind: "abandoned" }
  | { readonly kind: "invariant"; readonly message: string };

export interface Conversion<TPlan extends PlannedRecord, TActual extends BaseRecord> {
  readonly plan: TPlan;
  readonly actual: TActual;
}

/**
 * Convert a plan into the real record.
 *
 * `build` carries the plan's data across — price, seller, photos, rationale —
 * so nothing is typed twice. The returned plan is updated, not deleted.
 */
export function realize<TPlan extends PlannedRecord, TActual extends BaseRecord>(
  plan: TPlan,
  at: Date,
  build: (plan: TPlan) => TActual,
): Result<Conversion<TPlan, TActual>, ConversionError> {
  if (plan.planStatus === "realized" && plan.realizedAs !== undefined) {
    return err({ kind: "already-realized", realizedAs: plan.realizedAs });
  }
  if (plan.planStatus === "abandoned") {
    return err({ kind: "abandoned" });
  }

  const actual = build(plan);
  const realizedPlan: TPlan = {
    ...plan,
    planStatus: "realized",
    realizedAs: actual.id,
    realizedAt: at,
    updatedAt: at,
  };

  return ok({ plan: realizedPlan, actual });
}

/**
 * Abandon a plan, keeping it. A reason is required — the record of what you
 * turned down and why is worth as much as the record of what you chose.
 */
export function abandon<TPlan extends PlannedRecord>(
  plan: TPlan,
  at: Date,
  reason: string,
): Result<TPlan, ConversionError> {
  if (plan.planStatus === "realized" && plan.realizedAs !== undefined) {
    return err({ kind: "already-realized", realizedAs: plan.realizedAs });
  }
  if (reason.trim() === "") {
    return err({ kind: "invariant", message: "Abandoning a plan requires a reason" });
  }

  return ok({ ...plan, planStatus: "abandoned", abandonedReason: reason.trim(), updatedAt: at });
}

export function isPlanOpen(plan: Pick<PlannedRecord, "planStatus">): boolean {
  return plan.planStatus === "open";
}
