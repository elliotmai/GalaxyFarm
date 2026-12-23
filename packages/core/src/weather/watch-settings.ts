import { z } from "zod";

import {
  DEFAULT_CALF_CHILL_F,
  DEFAULT_FROST_F,
  DEFAULT_FAUCET_DRIP_F,
  DEFAULT_HARD_FREEZE_F,
  DEFAULT_PROLONGED_FREEZE_HOURS,
  DEFAULT_PRESSURE_FALL_HPA,
} from "./thresholds.js";

/**
 * What the farm has decided the weather means (spec §6).
 *
 * §6 asks for "configurable thresholds, per-trigger opt-out, and lead time",
 * and the reason all three are needed is the same reason: an alert that fires
 * when nothing needs doing is worse than no alert, because it is the one that
 * teaches somebody to swipe the next one away. The full moon is the clearest
 * case — it is in the spec, people weigh it, and it will be the first thing
 * somebody wants switched off.
 *
 * The signal names live here rather than in the cattle module because the
 * settings are property-wide and the poller that reads them is not cattle
 * code. `@galaxy-farm/module-cattle` re-exports them so a caller holding a
 * watch card does not have to know that.
 */

export const WATCH_SIGNALS = ["cold_snap", "pressure_fall", "full_moon"] as const;
export type WatchSignal = (typeof WATCH_SIGNALS)[number];

/**
 * When calves come off (spec §6), in days.
 *
 * Here rather than in the cattle module for the same reason the signal names
 * are: these are property-wide settings, and the thing that will eventually
 * poll them and send an email is not cattle code (§4.1).
 * `@galaxy-farm/module-cattle` re-exports them so a caller holding a weaning
 * batch does not have to know that.
 *
 * A window rather than one age. Weaning is not a thing that happens on one
 * correct day: a calf **may** come off from the earlier figure and **must** be
 * off by the later one, and everything between is a judgment about what else
 * is on that week. A single number could only be one of the two, and either
 * choice is wrong — the early one nags for a month about work that is not late,
 * the late one never warns until it already is.
 *
 * Not to be confused with 205 days, which the app also computes. That is a
 * measurement standard for comparing calves born a month apart, and taking it
 * as a management instruction would put a show calf two months late.
 */
export const DEFAULT_WEANING_EARLIEST_DAYS = 120;
export const DEFAULT_WEANING_LATEST_DAYS = 150;

/** How far ahead of eligibility to speak up, so the pens can be got ready. */
export const DEFAULT_WEANING_LEAD_DAYS = 14;

/**
 * How far apart two calves can be born and still come off together.
 *
 * Three weeks — roughly one heat cycle, which is the natural width of a calving
 * group when the cows were bred together.
 */
export const DEFAULT_WEANING_BATCH_WINDOW_DAYS = 21;

/** Once a quarter, which is how often the owner reads the semen tank (question 11). */
export const DEFAULT_TANK_CHECK_DAYS = 91;

/**
 * The depth a tank is flagged below until the maker's own number is entered
 * (question 11 and AI-R6: "the higher of 6 inches and the maker's minimum").
 */
export const DEFAULT_TANK_MINIMUM_INCHES = 6;

/** The three ways this farm checks a cow (question 6). "Visual" is not one of them. */
export const PREG_CHECK_WAYS = ["blood", "ultrasound", "palpation"] as const;
export type PregCheckWay = (typeof PREG_CHECK_WAYS)[number];

/**
 * The earliest day after breeding each way reads a pregnancy reliably. The
 * app's figures until the vet, or the lab for a blood test, gives the farm its
 * own: then the farm's day wins (AI-R10). Checking earlier reads open on a
 * bred cow, the expensive direction of the mistake.
 */
export const DEFAULT_PREG_CHECK_DAYS: Readonly<Record<PregCheckWay, number>> = {
  blood: 30,
  ultrasound: 35,
  palpation: 45,
};

export interface WatchTrigger {
  readonly enabled: boolean;
  /**
   * How far ahead of the event to say something, in hours.
   *
   * Zero means "when it happens", which is right for a full moon and wrong for
   * a cold snap — somebody who finds out at 20 °F that it is 20 °F has already
   * lost the evening they needed to bed a pen down.
   */
  readonly leadHours: number;
}

export interface WatchSettings {
  /** Below this, a wet newborn chills. §6's default is 20 °F. */
  readonly calfChillF: number;
  /** §6: "≥ 4 hPa / ~0.12 inHg within 24 h". */
  readonly pressureFallHpa: number;
  /** How near a full moon still counts. §6 says ± 1 day. */
  readonly fullMoonDays: number;
  /** The fortnight either side of the due date, per §6. */
  readonly calvingWindowDays: number;
  /** §12 decision 2: a flat 283 days, editable here. */
  readonly gestationDays: number;
  /** A calf may be weaned from this age. */
  readonly weaningEarliestDays: number;
  /** A calf must be weaned by this age. Always the later of the two. */
  readonly weaningLatestDays: number;
  /** Days of warning before the youngest in a group becomes eligible. */
  readonly weaningLeadDays: number;
  /** How far apart calves can be born and still be weaned as one group. */
  readonly weaningBatchWindowDays: number;
  readonly frostF: number;
  readonly hardFreezeF: number;
  /** Drip the faucets whenever the forecast reaches this or below. Eli, 2026-12-23: freezing. */
  readonly faucetDripF: number;
  /**
   * A freeze that lasts this many hours in a row (at or below the sustained
   * threshold) counts as prolonged, so the tanks get covered even if the low
   * never reaches the hard-freeze figure.
   */
  readonly prolongedFreezeHours: number;
  /** How often the semen tank's nitrogen is read, in days (AI-R5). */
  readonly tankCheckDays: number;
  /**
   * The tank maker's minimum nitrogen depth, in inches (AI-R6).
   *
   * Unset until the owner enters it. Until then the tank is flagged below
   * `DEFAULT_TANK_MINIMUM_INCHES`, and once it is set the higher of the two
   * wins, as the 12-10 answers say.
   */
  readonly tankMinimumInches?: number | undefined;
  /**
   * The maker's holding time for a full tank, in days (question 11). The owner
   * reads the tank quarterly; with this on record the screens can say whether
   * a gap that long is safe for this tank.
   */
  readonly tankHoldingDays?: number | undefined;
  /** How the vet usually checks here: what the due list dates a check from. */
  readonly pregCheckMethod: PregCheckWay;
  /** The day after breeding each way can first be read, as the farm was told. */
  readonly pregCheckDays: Readonly<Record<PregCheckWay, number>>;
  readonly triggers: Readonly<Record<WatchSignal, WatchTrigger>>;
}

/**
 * The spec's numbers, which is what a property gets until somebody changes one.
 *
 * Lead times differ by what the person can actually do about it. A cold snap
 * gets a full day because bedding a pen and moving a close-up cow takes an
 * evening. A pressure fall gets twelve hours because that is about as far
 * ahead as the fall is legible in a forecast. A full moon gets none — it is on
 * the calendar and nobody needs warning about it.
 */
export const DEFAULT_WATCH_SETTINGS: WatchSettings = {
  calfChillF: DEFAULT_CALF_CHILL_F,
  pressureFallHpa: DEFAULT_PRESSURE_FALL_HPA,
  fullMoonDays: 1,
  calvingWindowDays: 14,
  gestationDays: 283,
  weaningEarliestDays: DEFAULT_WEANING_EARLIEST_DAYS,
  weaningLatestDays: DEFAULT_WEANING_LATEST_DAYS,
  weaningLeadDays: DEFAULT_WEANING_LEAD_DAYS,
  weaningBatchWindowDays: DEFAULT_WEANING_BATCH_WINDOW_DAYS,
  frostF: DEFAULT_FROST_F,
  hardFreezeF: DEFAULT_HARD_FREEZE_F,
  faucetDripF: DEFAULT_FAUCET_DRIP_F,
  prolongedFreezeHours: DEFAULT_PROLONGED_FREEZE_HOURS,
  tankCheckDays: DEFAULT_TANK_CHECK_DAYS,
  pregCheckMethod: "ultrasound",
  pregCheckDays: DEFAULT_PREG_CHECK_DAYS,
  triggers: {
    cold_snap: { enabled: true, leadHours: 24 },
    pressure_fall: { enabled: true, leadHours: 12 },
    full_moon: { enabled: true, leadHours: 0 },
  },
};

const triggerSchema = z.object({
  enabled: z.boolean(),
  leadHours: z.number().int().min(0).max(168),
});

export const watchSettingsSchema = z
  .object({
    calfChillF: z.number().min(-40).max(80),
    pressureFallHpa: z.number().min(0.5).max(50),
    fullMoonDays: z.number().int().min(0).max(7),
    calvingWindowDays: z.number().int().min(1).max(45),
    gestationDays: z.number().int().min(240).max(320),
    // Floors and ceilings rather than opinions: below about two months a calf
    // is not ready to be off milk at all, and past a year it is not a calf.
    weaningEarliestDays: z.number().int().min(60).max(365),
    weaningLatestDays: z.number().int().min(60).max(365),
    weaningLeadDays: z.number().int().min(0).max(90),
    weaningBatchWindowDays: z.number().int().min(0).max(120),
    frostF: z.number().min(-40).max(80),
    hardFreezeF: z.number().min(-40).max(80),
    // Optional in what is stored: older properties lack them and get the defaults on read.
    faucetDripF: z.number().min(-40).max(80).optional(),
    prolongedFreezeHours: z.number().int().min(1).max(168).optional(),
    // Optional in what is stored, unlike the rest: a property saved before the
    // tank settings existed must still pass when its name is edited, and
    // `resolveWatchSettings` fills the interval from the default on read.
    tankCheckDays: z.number().int().min(1).max(366).optional(),
    tankMinimumInches: z.number().min(0.5).max(60).optional(),
    tankHoldingDays: z.number().int().min(1).max(1000).optional(),
    // Optional for the same reason as the tank interval.
    pregCheckMethod: z.enum(PREG_CHECK_WAYS).optional(),
    pregCheckDays: z
      .object({
        blood: z.number().int().min(14).max(120),
        ultrasound: z.number().int().min(14).max(120),
        palpation: z.number().int().min(14).max(120),
      })
      // Partial, as the resolver merges it day by day.
      .partial()
      .optional(),
    triggers: z.object({
      cold_snap: triggerSchema,
      pressure_fall: triggerSchema,
      full_moon: triggerSchema,
    }),
  })
  // Checked across the pair, because neither figure is wrong on its own and
  // the combination is: a deadline before the earliest eligible day would make
  // every calf overdue the moment it appeared, and no calf could ever be weaned
  // in time.
  .refine((settings) => settings.weaningLatestDays > settings.weaningEarliestDays, {
    message: "Calves must be weaned by a later age than the one they may be weaned from",
    path: ["weaningLatestDays"],
  });

/**
 * Fill the gaps from the defaults.
 *
 * Stored settings are `jsonb`, so a property saved before a setting existed
 * simply does not have it. Merging rather than replacing means adding a
 * threshold in a later version does not silently reset the two somebody had
 * already tuned — which is what a whole-object read would do.
 */
export function resolveWatchSettings(stored: unknown): WatchSettings {
  if (stored === null || typeof stored !== "object") return DEFAULT_WATCH_SETTINGS;

  const partial = stored as Partial<WatchSettings>;
  const triggers = { ...DEFAULT_WATCH_SETTINGS.triggers };

  for (const signal of WATCH_SIGNALS) {
    const override = partial.triggers?.[signal];
    if (override !== undefined) {
      triggers[signal] = {
        enabled: override.enabled ?? DEFAULT_WATCH_SETTINGS.triggers[signal].enabled,
        leadHours: override.leadHours ?? DEFAULT_WATCH_SETTINGS.triggers[signal].leadHours,
      };
    }
  }

  // Day by day, so a farm that set one way's day keeps the others' defaults.
  const pregCheckDays = { ...DEFAULT_PREG_CHECK_DAYS, ...partial.pregCheckDays };
  const pregCheckMethod = PREG_CHECK_WAYS.includes(partial.pregCheckMethod as PregCheckWay)
    ? (partial.pregCheckMethod as PregCheckWay)
    : DEFAULT_WATCH_SETTINGS.pregCheckMethod;
  return { ...DEFAULT_WATCH_SETTINGS, ...partial, triggers, pregCheckDays, pregCheckMethod };
}

/** Whether this signal is worth computing at all for this property. */
export function isTriggerEnabled(settings: WatchSettings, signal: WatchSignal): boolean {
  return settings.triggers[signal].enabled;
}

/**
 * Is it time to say something about an event at `at`?
 *
 * The lead time is a window opening, not a delay: a trigger with 24 hours of
 * lead fires from a day out and keeps firing until the event passes. Treating
 * it as a single moment would mean a poll that ran at the wrong hour missed it
 * entirely, and the poll runs on a schedule nobody controls to the minute.
 */
export function isWithinLead(
  settings: WatchSettings,
  signal: WatchSignal,
  at: Date,
  now: Date,
): boolean {
  if (!isTriggerEnabled(settings, signal)) return false;

  const leadMs = settings.triggers[signal].leadHours * 3_600_000;
  const opens = at.getTime() - leadMs;
  // Half-open at the far end, like every other range in the kernel. An event
  // exactly now is still in front of you.
  return now.getTime() >= opens && now.getTime() <= at.getTime();
}
