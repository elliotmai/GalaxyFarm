import { dayKey } from "@galaxy-farm/core";

/**
 * Eggs already logged on a calendar day, for one flock or for all of them.
 *
 * `day` is the date field's `YYYY-MM-DD`, which is a day on this device. The
 * logs are compared by the same device day: `toISOString().slice(0, 10)` is
 * UTC, so a 6 PM basket in Texas counted toward tomorrow (audit A6).
 */
export function eggsLoggedOn(
  logs: readonly {
    readonly collectedOn: Date;
    readonly total: number;
    readonly flockId?: string;
  }[],
  day: string,
  flockId: string,
): number {
  return logs
    .filter((log) => dayKey(log.collectedOn) === day && (flockId === "" || log.flockId === flockId))
    .reduce((sum, log) => sum + log.total, 0);
}
