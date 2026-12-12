import { ageInDays, type Animal, type AnimalStatus, type Sex } from "@galaxy-farm/core";

/**
 * One animal said in sentences, and the one piece of news that leads her page
 * (look K5). Pure: the page hands in what it has already worked out from her
 * records, and this only words it, so the same cow reads the same wherever
 * her story is told.
 */

export interface Pronoun {
  readonly subject: "She" | "He" | "It" | "They";
  readonly object: "her" | "him" | "it" | "them";
  readonly possessive: "Her" | "His" | "Its" | "Their";
}

/** A flock, a group: more than one. */
export const THEY: Pronoun = { subject: "They", object: "them", possessive: "Their" };

export function pronounOf(animal: Pick<Animal, "sex">): Pronoun {
  if (animal.sex === "female") return { subject: "She", object: "her", possessive: "Her" };
  if (animal.sex === "male" || animal.sex === "steer") {
    return { subject: "He", object: "him", possessive: "His" };
  }
  return { subject: "It", object: "it", possessive: "Its" };
}

const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];
const word = (count: number) => WORDS[count] ?? String(count);

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Her age in the unit somebody would say: days, then weeks, months, years. */
function ageOf(
  animal: Pick<Animal, "dob" | "dobIsEstimate">,
  now: Date,
): { readonly count: number; readonly unit: string } | undefined {
  const days = ageInDays(animal, now);
  if (days === undefined || days < 0) return undefined;
  if (days < 14) return { count: days, unit: "day" };
  if (days < 91) return { count: Math.floor(days / 7), unit: "week" };
  if (days < 730) return { count: Math.floor(days / 30.437), unit: "month" };
  return { count: Math.floor(days / 365.25), unit: "year" };
}

/** "March 7", and the year too when it is not this one. */
export function storyDay(date: Date, now: Date): string {
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "a, b and c". */
export function listed(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export interface StoryInput {
  readonly animal: Pick<Animal, "sex" | "dob" | "dobIsEstimate">;
  /** What she is, in one lowercase word: "cow", "heifer", "bull", "mare", "dog". */
  readonly kind?: string | undefined;
  readonly now: Date;
  /** Her breed makeup, a part at a time: ["½ Maine-Anjou", "½ Angus"]. */
  readonly breed?: readonly string[] | undefined;
  /** True when the makeup was worked out from her parents, not read off her papers. */
  readonly breedFromParents?: boolean | undefined;
  readonly dam?: string | undefined;
  readonly sire?: string | undefined;
  /** The breeding she is carrying a calf from. */
  readonly bred?:
    | { readonly date: Date; readonly method: string; readonly sire?: string | undefined }
    | undefined;
  /** The last heat seen, said only when she is not bred. */
  readonly lastHeat?: Date | undefined;
  readonly lastCalf?:
    | {
        readonly name?: string | undefined;
        readonly sex?: Sex | undefined;
        readonly bornOn: Date;
        /** Stillborn: said as a loss, never as a calf born. */
        readonly lost?: boolean | undefined;
        /** She had twins: said so, since one calf's name is half of it. */
        readonly twins?: boolean | undefined;
      }
    | undefined;
  readonly lastWeight?: { readonly lb: number; readonly on: Date } | undefined;
}

/** How much of a breed makeup is said in a sentence before it reads as a table. */
const BREED_PARTS = 3;

const METHOD_WORDS: Readonly<Record<string, string>> = {
  natural: "",
  AI: " by AI",
  ET: " by embryo transfer",
};

const CALF_WORDS: Readonly<Partial<Record<Sex, string>>> = {
  female: "a heifer",
  male: "a bull",
  steer: "a steer",
};

/** Her story, a sentence at a time, in the order somebody would tell it. */
export function animalStory(input: StoryInput): string[] {
  const { animal, kind, now } = input;
  const they = pronounOf(animal);
  const sentences: string[] = [];

  const age = ageOf(animal, now);
  if (age !== undefined && kind !== undefined) {
    sentences.push(
      animal.dobIsEstimate
        ? `${capital(kind)}, about ${word(age.count)} ${age.unit}${age.count === 1 ? "" : "s"} old.`
        : `${capital(word(age.count))}-${age.unit}-old ${kind}.`,
    );
  } else if (age !== undefined) {
    sentences.push(
      `${animal.dobIsEstimate ? "About " : ""}${animal.dobIsEstimate ? word(age.count) : capital(word(age.count))} ${age.unit}${age.count === 1 ? "" : "s"} old.`,
    );
  } else if (kind !== undefined) {
    sentences.push(`${capital(kind)}.`);
  }

  if (input.breed !== undefined && input.breed.length > 0) {
    // The three biggest parts say what she is; the rest is one tap away.
    const parts = input.breed.slice(0, BREED_PARTS);
    sentences.push(
      `${they.subject} is ${listed(parts)}${input.breed.length > BREED_PARTS ? ", among others" : ""}${
        input.breedFromParents === true ? `, going by ${they.possessive.toLowerCase()} parents` : ""
      }.`,
    );
  }

  // A parent on file with no name says nothing rather than "Out of .".
  const dam = input.dam === "" ? undefined : input.dam;
  const sire = input.sire === "" ? undefined : input.sire;
  if (dam !== undefined && sire !== undefined) {
    sentences.push(`Out of ${dam}, by ${sire}.`);
  } else if (dam !== undefined) {
    sentences.push(`Out of ${dam}.`);
  } else if (sire !== undefined) {
    sentences.push(`Sired by ${sire}.`);
  }

  if (input.bred !== undefined) {
    const how = METHOD_WORDS[input.bred.method] ?? ` by ${input.bred.method}`;
    const to =
      input.bred.sire === undefined || input.bred.sire === "" ? "" : ` to ${input.bred.sire}`;
    sentences.push(`Bred ${storyDay(input.bred.date, now)}${how}${to}.`);
  } else if (input.lastHeat !== undefined) {
    sentences.push(`Last seen in heat ${storyDay(input.lastHeat, now)}.`);
  }

  if (input.lastCalf?.lost === true) {
    sentences.push(
      `${they.subject} lost ${they.possessive.toLowerCase()} last calf ${storyDay(input.lastCalf.bornOn, now)}.`,
    );
  } else if (input.lastCalf?.twins === true) {
    sentences.push(`${they.subject} had twins ${storyDay(input.lastCalf.bornOn, now)}.`);
  } else if (input.lastCalf !== undefined) {
    const { name, sex, bornOn } = input.lastCalf;
    const what = sex === undefined ? undefined : CALF_WORDS[sex];
    const born = `born ${storyDay(bornOn, now)}`;
    const calf =
      name !== undefined && name !== ""
        ? what === undefined
          ? `${name}, ${born}`
          : `${name}, ${what}, ${born}`
        : what === undefined
          ? born
          : `${what}, ${born}`;
    sentences.push(`${they.possessive} last calf was ${calf}.`);
  }

  if (input.lastWeight !== undefined) {
    sentences.push(
      `Weighed ${Math.round(input.lastWeight.lb).toLocaleString("en-US")} lb on ${storyDay(input.lastWeight.on, now)}.`,
    );
  }

  return sentences;
}

/** The one thing to know before anything else, as the navy block says it. */
export interface AnimalNews {
  readonly text: string;
  readonly detail?: string | undefined;
  /** Danger is something that hurts somebody, sends meat where it must not go, or is overdue. */
  readonly tone: "danger" | "plain";
}

const DAY = 86_400_000;
const startOfDay = (value: Date) =>
  new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();

/** How far off a day is, in calendar days: "today", "tomorrow", "in 3 days", "3 days ago". */
export function daysAway(date: Date, now: Date): string {
  const days = Math.round((startOfDay(date) - startOfDay(now)) / DAY);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

const shortDay = (date: Date) =>
  date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

/** "Due Monday, Dec 14", "in 3 days"; past her day, "Was due Monday, Dec 7", "4 days ago". */
export function dueNews(due: Date, now: Date): AnimalNews {
  const past = startOfDay(due) < startOfDay(now);
  return {
    text: `${past ? "Was due" : "Due"} ${shortDay(due)}`,
    detail: daysAway(due, now),
    tone: "plain",
  };
}

const STATUS_NEWS: Readonly<Partial<Record<AnimalStatus, string>>> = {
  retired: "Retired",
  sold: "Sold",
  processed: "Processed",
  departed: "Left the farm",
  expected: "Not here yet",
};

/**
 * The news for one animal, chosen in the order it matters: that she is not
 * working here any more, then a withdrawal, then a calving due, then care that
 * is due or late (the farrier, a booster). Nothing, when nothing is up. That
 * she has no pen is said where she is, beside the button that fixes it; that
 * she is a customer's is said under her name. Neither is news.
 */
export function animalNews(input: {
  readonly animal: Pick<Animal, "status" | "diedOn">;
  readonly withdrawal?:
    { readonly clearsOn: Date; readonly product?: string | undefined } | undefined;
  readonly due?: Date | undefined;
  /** Care with a date on it: "Farrier", "Rabies". */
  readonly care?:
    { readonly label: string; readonly dueOn: Date; readonly overdue: boolean } | undefined;
  readonly now: Date;
}): AnimalNews | undefined {
  const { animal, now } = input;
  if (animal.status === "deceased") {
    return {
      text: animal.diedOn === undefined ? "Died" : `Died ${storyDay(animal.diedOn, now)}`,
      tone: "plain",
    };
  }
  if (animal.status !== "active" && animal.status !== "boarding") {
    return { text: STATUS_NEWS[animal.status] ?? capital(animal.status), tone: "plain" };
  }
  if (input.withdrawal !== undefined) {
    return withdrawalNews(input.withdrawal.clearsOn, input.withdrawal.product);
  }
  if (input.due !== undefined) return dueNews(input.due, now);
  if (input.care !== undefined) return careNews(input.care, now);
  return undefined;
}

/** "Farrier due Monday, Dec 14", "in 3 days"; or "Farrier overdue", "was due Monday, Dec 7". */
export function careNews(
  care: { readonly label: string; readonly dueOn: Date; readonly overdue: boolean },
  now: Date,
): AnimalNews {
  return care.overdue
    ? { text: `${care.label} overdue`, detail: `was due ${shortDay(care.dueOn)}`, tone: "danger" }
    : {
        text: `${care.label} due ${shortDay(care.dueOn)}`,
        detail: daysAway(care.dueOn, now),
        tone: "plain",
      };
}

/** "Under withdrawal", "clears Sunday, Dec 20". */
export function withdrawalNews(clearsOn: Date, product?: string): AnimalNews {
  return {
    text: "Under withdrawal",
    detail: `clears ${shortDay(clearsOn)}${product === undefined || product === "" ? "" : `, ${product}`}`,
    tone: "danger",
  };
}
