import { bedAreaSqFt, type Bed } from "@galaxy-farm/module-garden";

import { listed, storyDay, type AnimalNews } from "@/lib/animal-story";

/**
 * One garden bed said in sentences, and the one piece of news that leads its
 * page (look K5: a bed's page takes the shape one animal's has). Pure: the
 * page hands in what it has worked out from the bed's plantings and care log,
 * and this only words it.
 */

/** A bed's own page. The id, never the name: a bed gets renamed. */
export const bedHref = (id: string) => `/admin/garden/bed/${id}`;

const BED_WORDS: Readonly<Record<Bed["type"], string>> = {
  raised_bed: "Raised bed",
  row: "Row",
  container: "Container",
  in_ground: "In-ground bed",
};

const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** "Tomato, basil and pepper": the first as it is written, the rest in lowercase. */
function crops(names: readonly string[]): string {
  return listed(names.map((name, index) => (index === 0 ? name : name.toLowerCase())));
}

export interface BedStoryInput {
  readonly bed: Pick<Bed, "type" | "lengthFt" | "widthFt">;
  /** What is in the ground here now, by crop, each said once. */
  readonly growing: readonly string[];
  /** "about 60% full", "full", "overcrowded": said only when it is known. */
  readonly fill?: string | undefined;
  readonly lastWatered?: Date | undefined;
  readonly now: Date;
}

/** The bed in two or three sentences: what it is, what is in it, when it last had water. */
export function bedStory(input: BedStoryInput): string[] {
  const { bed, growing, fill, lastWatered, now } = input;
  const area = bedAreaSqFt(bed);
  const sentences = [
    area === undefined || bed.lengthFt === undefined || bed.widthFt === undefined
      ? `${BED_WORDS[bed.type]}.`
      : `${BED_WORDS[bed.type]}, ${number(bed.lengthFt)} by ${number(bed.widthFt)} feet, ${number(area)} square feet.`,
  ];
  sentences.push(
    growing.length === 0
      ? "Nothing is in the ground here."
      : `${crops(growing)} ${growing.length === 1 ? "is" : "are"} growing here${
          fill === undefined ? "" : `, ${fill}`
        }.`,
  );
  if (lastWatered !== undefined) sentences.push(`Last watered ${storyDay(lastWatered, now)}.`);
  return sentences;
}

/**
 * The news for one bed, in the order it matters: that it is out of use, then
 * a ripe crop a spray or manure is holding back, then something ready to pick, then two crops that should not share it, then that
 * it is empty. A planted bed with nothing to say reads how many are growing.
 */
export function bedNews(input: {
  readonly bed: Pick<Bed, "active">;
  /** Crops being picked now. */
  readonly picking: readonly string[];
  /** Ripe crops inside a pre-harvest interval today (GARDEN-R7). */
  readonly held?: readonly string[] | undefined;
  /** Bad pairs sharing the bed. */
  readonly clashes: readonly { readonly a: string; readonly b: string }[];
  /** How many plantings are in the ground. */
  readonly growing: number;
  readonly fill?: string | undefined;
}): AnimalNews {
  if (!input.bed.active) return { text: "Switched off", tone: "plain" };
  // Said before ready: food picked inside an interval goes where it must not.
  if (input.held !== undefined && input.held.length > 0) {
    // What else is ripe is still said, after the wait. A crop with one
    // planting held and another free is said once, as a wait.
    const others = input.picking.filter((name) => !input.held?.includes(name));
    const free = others.length === 0 ? "" : `; ${crops(others).toLowerCase()} ready`;
    return {
      text: "Wait to pick",
      detail: `${crops(input.held).toLowerCase()}${free}`,
      tone: "danger",
    };
  }
  if (input.picking.length > 0) {
    return { text: "Ready to pick", detail: crops(input.picking).toLowerCase(), tone: "plain" };
  }
  const clash = input.clashes[0];
  if (clash !== undefined) {
    return {
      text: "Bad neighbors",
      detail: `${clash.a.toLowerCase()} and ${clash.b.toLowerCase()}`,
      tone: "plain",
    };
  }
  if (input.growing === 0) return { text: "Empty", tone: "plain" };
  return { text: `${input.growing} growing`, detail: input.fill, tone: "plain" };
}
