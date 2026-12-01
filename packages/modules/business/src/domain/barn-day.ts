/**
 * The GLXY barn day (Eli, 2026-12-01): what each calf in the show string gets,
 * part of the day by part of the day, as it actually runs at the barn.
 *
 * Every day: in to the barn in the morning for breakfast under the fans; a
 * washrack rinse at midday (a calf that cannot lead yet is rinsed tied in the
 * chute); in the evening tied in the barn, Revive brushed in, and walked to
 * the outside pen. Summer adds the spray on the way in, misters, and tying wet
 * under the fans to build stamina, with dinner inside; winter skips the
 * morning spray, dries them completely after the rinse, and feeds dinner
 * outside. Weekends add the full wash, setting up with the show stick and
 * halter, trailer loading and ring walking. A calf's first days are the halter
 * going on and being dragged.
 *
 * Steps are code rather than a stored schedule: this is one barn's routine,
 * named once, and a step's key is what a tick is stored under, so it has to
 * stay put while the wording around it changes.
 */

export const BARN_PARTS = ["morning", "midday", "evening"] as const;
export type BarnPart = (typeof BARN_PARTS)[number];

export const BARN_PART_LABELS: Readonly<Record<BarnPart, string>> = {
  morning: "Morning",
  midday: "Midday",
  evening: "Evening",
};

export type BarnSeason = "summer" | "winter";

export interface BarnStep {
  /** Stored on the tick (`TrainingLog.routineStep`). Never reworded. */
  readonly key: string;
  readonly label: string;
  readonly part: BarnPart;
  /** A line under the label, where the how matters. */
  readonly detail?: string | undefined;
}

/** What a calf's day depends on. */
export interface BarnCalf {
  readonly startDate: Date;
  /** Leads from the barn to the washrack. Undefined reads as yes. */
  readonly walks?: boolean | undefined;
}

/** Days with the halter dragging before it is ordinary. */
export const HALTER_DRAG_DAYS = 3;

/** Summer runs May through September: the months the misters go on. */
export function seasonOn(date: Date): BarnSeason {
  const month = date.getMonth();
  return month >= 4 && month <= 8 ? "summer" : "winter";
}

const startOfDay = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

function dayOnProgramme(calf: BarnCalf, date: Date): number {
  const ms = startOfDay(date).getTime() - startOfDay(calf.startDate).getTime();
  return Math.round(ms / 86_400_000);
}

export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

/** One calf's steps for a date, in the order they are done. */
export function barnStepsFor(calf: BarnCalf, date: Date): BarnStep[] {
  const season = seasonOn(date);
  const summer = season === "summer";
  const walks = calf.walks !== false;
  const day = dayOnProgramme(calf, date);
  const steps: BarnStep[] = [];

  if (day >= 0 && day < HALTER_DRAG_DAYS) {
    steps.push({
      key: "halter_drag",
      label: day === 0 ? "Halter on" : "Halter check",
      part: "morning",
      detail: "Let them drag it for the first few days.",
    });
  }

  steps.push({
    key: "in",
    label: summer ? "In to the barn, sprayed" : "In to the barn",
    part: "morning",
    ...(summer ? { detail: "Spray or washrack rinse on the way in." } : {}),
  });
  steps.push({ key: "breakfast", label: "Breakfast inside", part: "morning" });
  steps.push({ key: "fans", label: summer ? "Fans and misters on" : "Fans on", part: "morning" });

  steps.push(
    walks
      ? { key: "rinse", label: "Washrack rinse", part: "midday" }
      : {
          key: "rinse",
          label: "Rinse in the chute",
          part: "midday",
          detail: "Not leading yet: through the chute and tied there.",
        },
  );
  steps.push(
    summer
      ? {
          key: "hair",
          label: "Brush forward, tie wet under fans",
          part: "midday",
          detail: "A little longer each day, for stamina.",
        }
      : { key: "hair", label: "Brush forward, dry completely", part: "midday" },
  );

  if (isWeekend(date)) {
    steps.push({ key: "wash", label: "Full soap wash", part: "midday" });
    steps.push({
      key: "set_up",
      label: "Set up with show stick and halter",
      part: "midday",
    });
    steps.push({ key: "trailer", label: "Trailer loading, haltered", part: "midday" });
    steps.push({ key: "ring", label: "Ring walking", part: "midday" });
  }

  steps.push({ key: "tie", label: "Tie in the barn", part: "evening" });
  steps.push({ key: "revive", label: "Revive, brushed in", part: "evening" });
  steps.push({ key: "out", label: "Walk to the outside pen", part: "evening" });
  steps.push({
    key: "dinner",
    label: summer ? "Dinner inside" : "Dinner outside",
    part: "evening",
  });

  return steps;
}

/** Every step key the board can store, for checking a tick that arrives. */
export const BARN_STEP_KEYS: readonly string[] = [
  "halter_drag",
  "in",
  "breakfast",
  "fans",
  "rinse",
  "hair",
  "wash",
  "set_up",
  "trailer",
  "ring",
  "tie",
  "revive",
  "out",
  "dinner",
];

/** The day a tick belongs to, as a stable string: "2026-12-01". */
export function barnDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
