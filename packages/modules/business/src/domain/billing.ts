import type { Money } from "@galaxy-farm/core";

/**
 * A calf's running bill (Eli, 2026-12-01): feed and the service, each per day
 * on the programme, the service priced by the package agreed.
 *
 * Days are counted inclusive of the day the calf came and, once it has left,
 * of the day it went, because both are days it was fed and worked.
 */

export interface BillableEnrollment {
  readonly startDate: Date;
  readonly endedOn?: Date | undefined;
  readonly dailyFeedRate?: Money | undefined;
  readonly dailyServiceRate?: Money | undefined;
}

export interface RunningBill {
  readonly days: number;
  readonly feed: Money;
  readonly service: Money;
  readonly total: Money;
  /** True when neither rate has been set, so the figures are not a bill yet. */
  readonly unpriced: boolean;
}

const startOfDay = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export function daysOnProgramme(enrollment: BillableEnrollment, asOf: Date): number {
  const end =
    enrollment.endedOn !== undefined && enrollment.endedOn < asOf ? enrollment.endedOn : asOf;
  const days = Math.round((startOfDay(end) - startOfDay(enrollment.startDate)) / 86_400_000) + 1;
  return Math.max(0, days);
}

export function runningBill(enrollment: BillableEnrollment, asOf: Date): RunningBill {
  const days = daysOnProgramme(enrollment, asOf);
  const feed = (enrollment.dailyFeedRate?.cents ?? 0) * days;
  const service = (enrollment.dailyServiceRate?.cents ?? 0) * days;
  return {
    days,
    feed: { cents: feed },
    service: { cents: service },
    total: { cents: feed + service },
    unpriced: enrollment.dailyFeedRate === undefined && enrollment.dailyServiceRate === undefined,
  };
}
