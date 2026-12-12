import type { Animal, Ulid } from "@galaxy-farm/core";

import {
  KIND_LABELS,
  eligible,
  logHref,
  needsAnimals,
  singleAnimal,
  type LogKind,
} from "@/app/(admin)/admin/log/_components/log-kinds";
import { listed } from "@/lib/animal-story";
import { normalizeSearchText } from "@/lib/search-text";

/**
 * Ask (look K6): the questions to tap, and what a typed line means.
 *
 * Pure. A line is one of three things: a question the farm's own records can
 * answer, something that happened (which becomes an entry to check before it
 * is saved), or a name to search for. Everything is read from the device, so
 * Ask answers at zero bars like the rest of the admin. Nothing here guesses
 * past what it can match: a line it cannot read is a search.
 */

export const ASK_QUESTIONS = [
  { id: "late", label: "What's late?" },
  { id: "calving", label: "Who's due to calve?" },
  { id: "withdrawal", label: "Who's on withdrawal?" },
  { id: "eggs", label: "How many eggs this week?" },
  { id: "pick", label: "What's ready to pick?" },
  { id: "service", label: "What needs service?" },
] as const;

export type AskQuestionId = (typeof ASK_QUESTIONS)[number]["id"];

/** Lower case, no accents or apostrophes, punctuation as spaces. A decimal point inside a number stays. */
function plain(text: string): string {
  return (
    normalizeSearchText(text)
      // "Daisy's" is Daisy.
      .replace(/['’]s\b/g, "")
      .replace(/['’]/g, "")
      // "1,240" is one number.
      .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
      .replace(/[^a-z0-9#.]+/g, " ")
      .replace(/\./g, (_dot, at: number, whole: string) =>
        /\d/.test(whole[at - 1] ?? "") && /\d/.test(whole[at + 1] ?? "") ? "." : " ",
      )
      .replace(/\s+/g, " ")
      .trim()
  );
}

const QUESTION_START =
  /^(who|whos|what|whats|when|whens|where|wheres|which|how|is|are|any|do|does|did)\b/;

/** A line that asks, as opposed to one that tells. */
function asks(text: string): boolean {
  return text.trim().endsWith("?") || QUESTION_START.test(plain(text));
}

const QUESTION_WORDS: Readonly<Record<AskQuestionId, RegExp>> = {
  late: /\b(late|overdue|behind|owed)\b/,
  calving: /\b(calve|calving)\b/,
  withdrawal: /\bwithdraw/,
  eggs: /\beggs?\b/,
  pick: /\b(ready|ripe|pick)\b/,
  service: /\b(service|maintenance)\b/,
};

/**
 * The question a line asks, if it is one of the ones Ask can answer. A single
 * word counts ("late", "withdrawal"); a longer line has to read as a question,
 * so "Daisy calved late" is something that happened and not this.
 */
export function questionIn(text: string): AskQuestionId | undefined {
  const said = plain(text);
  if (said === "") return undefined;
  if (said.includes(" ") && !asks(text)) return undefined;
  return ASK_QUESTIONS.find((question) => QUESTION_WORDS[question.id].test(said))?.id;
}

/** "Where is Daisy?" asks for "daisy". The rest of the line, to find her by. */
export function whereAsked(text: string): string | undefined {
  const match = /^wheres?(?:\s+(?:is|are|did|does))?\s+(.+)$/.exec(plain(text));
  return match?.[1];
}

interface Hit<T> {
  readonly item: T;
  readonly at: number;
}

/**
 * Which of `items` a line names, by whole words, longest name first so that
 * "Morning Star" is not also "Star". Two with one name are both found: which
 * was meant is for the person to say, on the entry they are shown. A name the
 * words beside it set `aside` ("Daisy's calf" is not Daisy) is taken out of
 * the line without being found.
 */
function mentions<T>(
  said: string,
  items: readonly T[],
  namesOf: (item: T) => readonly (string | undefined)[],
  aside: (before: string, after: string) => boolean = () => false,
): { readonly hits: readonly Hit<T>[]; readonly rest: string } {
  const byName = new Map<string, T[]>();
  for (const item of items) {
    for (const name of namesOf(item)) {
      const key = name === undefined ? "" : plain(name);
      if (key.length < 2) continue;
      byName.set(key, [...(byName.get(key) ?? []), item]);
    }
  }

  let rest = ` ${said} `;
  const hits: Hit<T>[] = [];
  for (const key of [...byName.keys()].sort((left, right) => right.length - left.length)) {
    const at = rest.indexOf(` ${key} `);
    if (at === -1) continue;
    const before = rest.slice(0, at).trim().split(" ").pop() ?? "";
    const after = rest.slice(at + key.length + 2).split(" ")[0] ?? "";
    if (!aside(before, after)) {
      for (const item of byName.get(key) ?? []) {
        if (!hits.some((hit) => hit.item === item)) hits.push({ item, at });
      }
    }
    rest = `${rest.slice(0, at + 1)}${"_".repeat(key.length)}${rest.slice(at + 1 + key.length)}`;
  }
  return { hits, rest };
}

type Named = Pick<Animal, "id" | "name" | "callName" | "tagNumber" | "secondTag">;

/** A tag that is one of these is a color or a kind of animal in a sentence, not somebody's name. */
const NOT_A_NAME: ReadonlySet<string> = new Set(
  (
    "red blue green yellow white orange black pink purple brown gray grey none no na new old " +
    "cow calf bull heifer steer"
  ).split(" "),
);

/** What an animal is called out loud. A tag that is a word is said like a name. */
function saidNames(animal: Named): readonly (string | undefined)[] {
  return [
    animal.name,
    animal.callName,
    ...[animal.tagNumber, animal.secondTag].filter(
      (tag) => tag !== undefined && /[a-z]/i.test(tag) && !NOT_A_NAME.has(plain(tag)),
    ),
  ];
}

/** "Daisy's calf" and "Daisy's pups" are her young, who have records of their own. */
const YOUNG: ReadonlySet<string> = new Set(
  "calf calves baby foal kid kids lamb lambs pup pups puppy puppies kitten kittens chick chicks".split(
    " ",
  ),
);

const herYoung = (_before: string, after: string) => YOUNG.has(after);

/** Words that make the number before them an amount or a head count: "10 cc", "3 days", "12 cows". */
const UNITS: ReadonlySet<string> = new Set(
  (
    "cc ccs ml mls mg g kg oz lb lbs pound pounds day days week weeks month months year years " +
    "hour hours hr hrs minute minutes min mins egg eggs dozen head dose doses bale bales " +
    "gallon gallons bag bags scoop scoops flake flakes pill pills tablet tablets bolus boluses " +
    "time times percent am pm of " +
    "cow cows calf calves heifer heifers steer steers bull bulls pair pairs animal animals " +
    "hen hens bird birds chicken chickens pullet pullets horse horses goat goats sheep pig pigs"
  ).split(" "),
);

/** The animals a line names by a numbered tag, added after the ones it names in words. */
function withTags<A extends Named>(
  named: { readonly hits: readonly Hit<A>[]; readonly rest: string },
  animals: readonly A[],
  spoken: ReadonlySet<string>,
): A[] {
  const found: Hit<A>[] = [...named.hits];
  const tokens = named.rest.trim().split(" ");
  tokens.forEach((token, index) => {
    const tag = token.replace(/^#/, "");
    if (!/\d/.test(tag)) return;
    // "#12" and "tag 12" are tags whatever follows. A bare number is not one
    // when it is the weight, has a point in it, or counts something.
    const meant = token.startsWith("#") || tokens[index - 1] === "tag";
    const amount = spoken.has(tag) || tag.includes(".") || UNITS.has(tokens[index + 1] ?? "");
    if (!meant && amount) return;
    for (const animal of animals) {
      const wears = [animal.tagNumber, animal.secondTag].some(
        (worn) => worn !== undefined && plain(worn).replace(/^#/, "") === tag,
      );
      if (wears && !found.some((hit) => hit.item === animal)) {
        // Past every name, in the order the tags were said.
        found.push({ item: animal, at: named.rest.length + index });
      }
    }
  });

  return found.sort((left, right) => left.at - right.at).map((hit) => hit.item);
}

/**
 * The animals a line names, in the order it names them: by name, call name or
 * a tag that is a word, then by numbered tag ("#12", "tag 12", or a bare
 * number that is somebody's tag). `spoken` are numbers the line uses for
 * something else, a weight or a count.
 */
export function namedAnimals<A extends Named>(
  text: string,
  animals: readonly A[],
  spoken: ReadonlySet<string> = new Set(),
): A[] {
  return withTags(mentions(plain(text), animals, saidNames, herYoung), animals, spoken);
}

/** What was said to have happened, as the entry it would make. */
export interface AskDraft<A, P> {
  readonly kind: LogKind;
  readonly animals: readonly A[];
  /** Named, but this kind of entry is not written for them (a steer said to be in heat). */
  readonly leftOut: readonly A[];
  /** Where a move goes. */
  readonly place?: P | undefined;
  /** Pounds, as typed, when one animal was weighed. */
  readonly weight?: string | undefined;
  readonly eggs?: number | undefined;
  /**
   * Nothing in the line says what was done: somebody was named and more was
   * said, which may be a note about her or only a search for her.
   */
  readonly implied: boolean;
  /** The line as it was typed, for the entry's note. */
  readonly said: string;
}

const POUNDS: ReadonlySet<string> = new Set(["lb", "lbs", "pound", "pounds"]);
/** "Up 50 lb" and "gained 30" are a change, not what she weighs. */
const CHANGE: ReadonlySet<string> = new Set(
  "up down gained gain lost plus minus another".split(" "),
);
const LINKING: ReadonlySet<string> = new Set("was is of in at about around".split(" "));

/**
 * The pounds in a weight line, read from the line with the names taken out.
 * Said with its unit or after "at", it is that number. Otherwise, with
 * somebody named, the number after the verb or the last one in the line
 * ("Weighed Daisy 1240"); with two bare numbers and no name, the last
 * ("12 weighed 1240": tag 12).
 */
function weightIn(rest: string): string | undefined {
  const tokens = rest.trim().split(" ");
  const numbers = tokens.flatMap((token, index) => {
    const match = /^(\d+(?:\.\d+)?)(lbs?|pounds?)?$/.exec(token);
    const value = match?.[1];
    if (match === null || value === undefined) return [];
    const next = tokens[index + 1] ?? "";
    const pounds = match[2] !== undefined || POUNDS.has(next);
    // A change, a time of day or a count of days is not what she weighs.
    if (CHANGE.has(tokens[index - 1] ?? "") || (!pounds && UNITS.has(next))) return [];
    return [{ value, index, pounds }];
  });
  const sure =
    numbers.find((number) => number.pounds) ??
    numbers.find((number) => tokens[number.index - 1] === "at");
  if (sure !== undefined) return sure.value;

  const verb = tokens.findIndex((token) => /^(weigh(ed|s|t|ing)?|weight)$/.test(token));
  let after = verb + 1;
  while (LINKING.has(tokens[after] ?? "")) after += 1;
  const afterVerb =
    verb === -1 ? undefined : numbers.find((number) => number.index === after)?.value;
  const last = numbers[numbers.length - 1]?.value;
  if (rest.includes("_")) return afterVerb ?? last;
  return numbers.length > 1 ? last : afterVerb;
}

/** Eggs sold, eaten or broken are not a basket collected, and Ask has no entry for those. */
const NOT_COLLECTED = /\b(sold|sell|ate|eaten|broke|broken|cracked|bought|gave|given|used|lost)\b/;
const WHOLE = /^\d{1,4}$/;
/** More than this in one basket is a typo. The eggs form holds the same line. */
const MOST_EGGS = 9999;

/** The count in a line about eggs: "12 eggs", "12 brown eggs", "2 dozen eggs", "eggs 12". */
function eggsIn(said: string): number | undefined {
  const tokens = said.split(" ");
  const at = tokens.findIndex((token) => token === "egg" || token === "eggs");
  if (at === -1 || NOT_COLLECTED.test(said)) return undefined;
  const countAt = (index: number): number | undefined => {
    const token = tokens[index] ?? "";
    if (token === "dozen") {
      const many = tokens[index - 1] ?? "";
      if (many === "half") return 6;
      return WHOLE.test(many) ? Number(many) * 12 : 12;
    }
    return WHOLE.test(token) ? Number(token) : undefined;
  };
  const count = countAt(at - 1) ?? countAt(at - 2) ?? countAt(at + 1);
  return count === undefined || count === 0 || count > MOST_EGGS ? undefined : count;
}

interface Sound {
  readonly kind: LogKind;
  readonly heard: RegExp;
  /** Words that only look like it: "first aid" is not an AI. */
  readonly unless?: RegExp;
  /** Said of feed and fence as often as of a cow: an entry only when somebody is named. */
  readonly weak?: true;
}

/** What each kind sounds like, checked in this order: the first that fits wins. */
const SOUNDS: readonly Sound[] = [
  {
    kind: "supplies",
    heard:
      /\b(bought|delivered|restocked|unloaded|picked up)\b.*\b(feed|hay|grain|mineral|salt|pellets|cubes|straw|shavings|bedding|supplies|bags?|bales?)\b/,
  },
  // Before weight: "fed 20 lb of grain" is feed, not somebody weighed.
  { kind: "feeding", heard: /\b(fed|feeding)\b/ },
  // What happened to her comes before what she weighed when it did.
  { kind: "calving", heard: /\b(calved|had (a|her) calf|gave birth)\b/ },
  {
    kind: "death",
    heard: /\b(died|dead|put down|passed away)\b/,
    unless: /\bdead (grass|tree|trees|limb|limbs|wood|battery|end)\b/,
  },
  { kind: "sale", heard: /\bsold\b/ },
  { kind: "weight", heard: /\b(weigh(ed|s|t|ing)?|weight)\b/ },
  { kind: "heat", heard: /\b(heat(?! stress| lamp)|bulling)\b/ },
  { kind: "breeding", heard: /\b(bred|inseminated|ai|aid|covered by)\b/, unless: /\bfirst aid\b/ },
  { kind: "move", heard: /\b(moved?|turned out|hauled)\b/ },
  { kind: "treatment", heard: /\b(treated|vaccinated|wormed|dewormed|doctored|dosed|drenched)\b/ },
  { kind: "move", heard: /\bput\b/, weak: true },
  { kind: "treatment", heard: /\b(gave|shot)\b/, weak: true },
  // "Daisy 1240 lb": pounds with nothing else said is a weight.
  { kind: "weight", heard: /\d\s*(lbs?|pounds?)\b/, weak: true },
  { kind: "note", heard: /^notes?\b/ },
];

/** Words that join names and places without saying anything of their own. */
const FILLER: ReadonlySet<string> = new Set(
  "and the a to into in onto on from of out off with too also both all them tag".split(" "),
);

/**
 * The part of a line an entry is about. "Rose limping, Duke died" says two
 * things, and the death is Duke's alone: a clause with words of its own that
 * is not the one with the verb is left out. A clause of names only ("moved
 * Daisy, Rose and Star") belongs with the verb.
 */
function clauseOf(text: string, heard: RegExp, blanked: (clause: string) => string): string {
  const clauses = text
    .split(/;|,(?!\d{3}(?!\d))/)
    .map(plain)
    .filter((clause) => clause !== "");
  const verb = clauses.findIndex((clause) => heard.test(clause));
  if (clauses.length < 2 || verb === -1) return plain(text);
  const saysMore = (clause: string) =>
    blanked(clause)
      .split(" ")
      .some((word) => /[a-z]/.test(word) && !FILLER.has(word) && !UNITS.has(word));
  return clauses.filter((clause, index) => index === verb || !saysMore(clause)).join(" ");
}

const GOING: ReadonlySet<string> = new Set(["to", "into", "in", "onto", "on"]);
/** Who a cow is bred to, and who she is put in with, is not who the entry is for. */
const PARTNER: ReadonlySet<string> = new Set(["to", "with", "by"]);

/**
 * Where a move goes: the place said after "to" or "into". With no such word,
 * the last place named that the move is not "from", "off" or "out of".
 */
function destination<P>(said: string, hits: readonly Hit<P>[]): P | undefined {
  const padded = ` ${said} `;
  const ordered = [...hits]
    .sort((left, right) => left.at - right.at)
    .map((hit) => {
      const before = padded
        .slice(0, hit.at)
        .trim()
        .split(" ")
        .filter((word) => word !== "the");
      const last = before[before.length - 1];
      const leaving =
        last === "from" || last === "off" || (last === "of" && before[before.length - 2] === "out");
      return { item: hit.item, going: last !== undefined && GOING.has(last), leaving };
    });
  const arriving = ordered.find((hit) => hit.going) ?? ordered.filter((hit) => !hit.leaving).pop();
  return arriving?.item;
}

/**
 * A line that says what happened, read as an entry: "Daisy weighed 1240",
 * "moved Daisy and Rose to the north pasture", "12 eggs". Undefined when the
 * line is a question, a single word, or names nobody and nothing done.
 *
 * One line is one entry. Only what can be matched is filled in. The entry is
 * shown before it is saved, on the same form the Log uses, so a wrong reading
 * costs one look.
 */
export function draftFrom<A extends Animal, P extends { readonly id: Ulid; readonly name: string }>(
  text: string,
  animals: readonly A[],
  places: readonly P[],
  now: Date = new Date(),
): AskDraft<A, P> | undefined {
  const said = plain(text);
  if (!said.includes(" ") || asks(text)) return undefined;
  const trimmed = text.trim();
  const nobody = { animals: [], leftOut: [], implied: false, said: trimmed };

  // A line about eggs is a basket or it is nothing: "sold 12 eggs to Rose"
  // must not go on to become a sale of the cow called Rose.
  if (/\beggs?\b/.test(said)) {
    const eggs = eggsIn(said);
    return eggs === undefined ? undefined : { kind: "eggs", eggs, ...nobody };
  }

  const sound = SOUNDS.find((one) => one.heard.test(said) && !(one.unless?.test(said) ?? false));
  // Feed given and feed bought are written for the place, not for anybody.
  if (sound?.kind === "feeding" || sound?.kind === "supplies") {
    return { kind: sound.kind, ...nobody };
  }

  const placeName = (place: P) => [place.name];
  const aside = (before: string, after: string) =>
    herYoung(before, after) ||
    (sound?.kind === "move" && before === "with") ||
    (sound?.kind === "breeding" && PARTNER.has(before));
  // A note is about everyone in it. Anything else is about the clause its verb is in.
  const scope =
    sound === undefined || sound.kind === "note"
      ? said
      : clauseOf(
          text,
          sound.heard,
          (clause) =>
            mentions(mentions(clause, places, placeName).rest.trim(), animals, saidNames).rest,
        );

  // A move's place is taken out of the line first, so a cow called North is
  // not found inside "north pasture".
  const where = sound?.kind === "move" ? mentions(scope, places, placeName) : undefined;
  const place = where === undefined ? undefined : destination(scope, where.hits);

  const byName = mentions(where?.rest.trim() ?? scope, animals, saidNames, aside);
  const weight = sound?.kind === "weight" ? weightIn(byName.rest) : undefined;
  const named = withTags(byName, animals, new Set(weight === undefined ? [] : [weight]));

  if (sound?.weak === true && named.length === 0) return undefined;
  const kind = sound?.kind ?? (named.length > 0 ? "note" : undefined);
  if (kind === undefined) return undefined;
  // A name with nothing said about it is somebody being looked up, not a note.
  if (sound === undefined && !/[a-z]/.test(mentions(said, named, saidNames).rest)) {
    return undefined;
  }

  const fits = named.filter((animal) => eligible(kind, animal, now));
  const kept = singleAnimal(kind) ? fits.slice(0, 1) : fits;

  return {
    kind,
    animals: kept,
    leftOut: named.filter((animal) => !kept.includes(animal)),
    place,
    weight: kept.length === 1 ? weight : undefined,
    implied: sound === undefined,
    said: trimmed,
  };
}

/** The entry in words, for the card that shows it before it is saved. */
export function draftLines<A, P extends { readonly name: string }>(
  draft: AskDraft<A, P>,
  labelOf: (animal: A) => string,
): { readonly title: string; readonly lines: readonly string[]; readonly leftOut?: string } {
  const who =
    draft.animals.length > 0
      ? listed(draft.animals.map(labelOf))
      : needsAnimals(draft.kind)
        ? "Choose who on the next step"
        : undefined;
  const what =
    draft.eggs !== undefined
      ? `${draft.eggs} ${draft.eggs === 1 ? "egg" : "eggs"}`
      : draft.weight !== undefined
        ? `${draft.weight} lb`
        : draft.place !== undefined
          ? `To ${draft.place.name}`
          : draft.kind === "note" || draft.kind === "treatment"
            ? `“${draft.said}”`
            : draft.kind === "feeding"
              ? "Tick the round or log the amount on the next step"
              : draft.kind === "supplies"
                ? "Say what came in on the next step"
                : undefined;

  return {
    title: KIND_LABELS[draft.kind],
    lines: [who, what, "Today"].filter((line): line is string => line !== undefined),
    ...(draft.leftOut.length === 0
      ? {}
      : {
          leftOut: `Left out: ${listed(draft.leftOut.map(labelOf))}. ${KIND_LABELS[draft.kind]} is ${
            singleAnimal(draft.kind)
              ? "logged one animal at a time"
              : `not logged for ${draft.leftOut.length === 1 ? "that one" : "them"} here`
          }.`,
        }),
  };
}

/**
 * The Log, opened on its last step with the entry filled in. `step=3` tells
 * the Log this is an entry under way, so the fields seeded below are kept.
 */
export function draftHref<A extends { readonly id: Ulid }, P extends { readonly id: Ulid }>(
  draft: AskDraft<A, P>,
  from: string | null,
): string {
  const base = logHref({
    kind: draft.kind,
    animals: draft.animals.map((animal) => animal.id),
    to: draft.place?.id,
    from,
  });
  return `${base}&step=3${draft.eggs === undefined ? "" : `&count=${draft.eggs}`}`;
}

/** The Log's typed fields to start from, by the names `useLogDraft` keeps them under. */
export function draftSeeds<A extends { readonly id: Ulid }, P>(
  draft: AskDraft<A, P>,
): Record<string, string> {
  const one = draft.animals[0];
  if (draft.kind === "weight" && draft.weight !== undefined && one !== undefined) {
    return { "weight.values": JSON.stringify({ [one.id]: draft.weight }) };
  }
  if (draft.kind === "note") {
    return { "note.text": draft.said.replace(/^notes?\b[:,.]?\s*/i, "") };
  }
  if (draft.kind === "treatment") return { "treatment.notes": draft.said };
  return {};
}

/** "3 things are late.", "1 thing is late.", "Nothing is late." */
export function countLine(count: number, one: string, many: string, none: string): string {
  if (count === 0) return none;
  return count === 1 ? one : many;
}

/** Eggs collected in the last `days` days, today included: the total, and each flock's share. */
export function eggsLately(
  logs: readonly {
    readonly flockId?: Ulid | undefined;
    readonly collectedOn: Date;
    readonly total: number;
  }[],
  now: Date,
  days = 7,
): { readonly total: number; readonly byFlock: ReadonlyMap<Ulid | undefined, number> } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).getTime();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const byFlock = new Map<Ulid | undefined, number>();
  let total = 0;
  for (const log of logs) {
    const at = log.collectedOn.getTime();
    if (at < start || at >= tomorrow) continue;
    total += log.total;
    byFlock.set(log.flockId, (byFlock.get(log.flockId) ?? 0) + log.total);
  }
  return { total, byFlock };
}
