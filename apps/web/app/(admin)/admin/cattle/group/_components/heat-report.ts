import { ownedName, surnameOf, type Animal, type Contact } from "@galaxy-farm/core";
import {
  breedingBatches,
  needsBred,
  type GroupFacts,
  type HeatRecord,
} from "@galaxy-farm/module-cattle";

import { batchLabel, cowLabel } from "./format";

import { ownerNamesOf } from "@/lib/cattle-names";

/** How long a sighting counts toward her heat: the same day `liveHeat` uses. */
const HEAT_GOOD_FOR_MS = 24 * 60 * 60 * 1000;

const RULE = "━━━━━━━━━━━";

type ReportCow = Pick<
  Animal,
  | "id"
  | "tagNumber"
  | "name"
  | "status"
  | "ownership"
  | "ownerId"
  | "tagColor"
  | "secondTag"
  | "color"
  | "marks"
> &
  Partial<Pick<Animal, "callName" | "nameParts" | "horns" | "breed">>;

type ReportHeat = Pick<HeatRecord, "id" | "animalId" | "observedAt" | "intensity"> &
  Partial<Pick<HeatRecord, "observedBy" | "notes">>;

export interface HeatReportFacts extends Omit<GroupFacts<ReportCow>, "heats"> {
  readonly heats: readonly ReportHeat[];
}

/**
 * The heats Eli has logged, as a text to paste to Dad, who does the breeding
 * and won't open the app. Ported from ZNT's "Copy" on Currently in Heat: the
 * same header, one block per cow with her tag, owner, hours in heat and every
 * sighting. Two things are new: when to breed her (the same batches the
 * breeder's view uses) and the tag's color, since in the pen Dad reads the
 * color before the number.
 *
 * Only cows in heat now and not yet bred, standing heats first. Undefined
 * when nobody is in heat, so there is nothing to send.
 */
export function heatReport(
  facts: HeatReportFacts,
  contacts: readonly Pick<Contact, "id" | "name" | "lastName">[],
  now: Date,
): string | undefined {
  const { inHeat } = needsBred(facts, now);
  if (inHeat.length === 0) return undefined;

  const breedAt = new Map<string, string>();
  for (const batch of breedingBatches(inHeat, now)) {
    for (const hot of batch.cows) breedAt.set(hot.cow.id, batchLabel(batch.at, batch.late, now));
  }

  const lines = [
    `CATTLE IN HEAT - ${now.toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}`,
    "",
  ];
  for (const { cow, heat } of inHeat) {
    const owner =
      cow.ownership === "client"
        ? contacts.find((contact) => contact.id === cow.ownerId)
        : undefined;
    const looks = [cow.color, cow.marks]
      .map((part) => part?.trim() ?? "")
      .filter((part) => part !== "")
      .join(", ");
    const sightings = facts.heats
      .filter(
        (sighting) =>
          sighting.animalId === cow.id &&
          now.getTime() - sighting.observedAt.getTime() <= HEAT_GOOD_FOR_MS &&
          sighting.observedAt.getTime() <= now.getTime() + 60_000,
      )
      .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());

    lines.push(RULE);
    lines.push(`TAG: ${tagLine(cow)}`);
    // The name the farm picked for her, when it is not just her tag: "Philly"
    // though her tag says Paisley, "Butch's Longhorn" (Eli, 2026-12-03).
    const called =
      cow.nameParts === undefined
        ? undefined
        : ownedName(cow, owner === undefined ? undefined : ownerNamesOf(owner));
    if (called !== undefined && called.toLowerCase() !== tagLine(cow).toLowerCase()) {
      lines.push(`CALLED: ${called}`);
    }
    lines.push(
      `OWNER: ${cow.ownership === "client" ? (owner === undefined ? "Not recorded" : ownerName(owner)) : "ZNT"}`,
    );
    if (looks !== "") lines.push(`DESCRIPTION: ${looks}`);
    lines.push(
      `HOURS IN HEAT: ${Math.max(0, Math.floor((now.getTime() - heat.first.getTime()) / 3_600_000))}`,
    );
    const breed = breedAt.get(cow.id);
    if (breed !== undefined) lines.push(`BREED: ${breed.replace(/^Breed /, "")}`);
    if (sightings.length > 0) {
      lines.push("", "DETECTION LOG:");
      sightings.forEach((sighting, index) => {
        lines.push(`  ${index + 1}. ${when(sighting.observedAt)}`);
        lines.push(`     Method: ${method(sighting)}`);
        const note = sighting.notes?.trim();
        if (note !== undefined && note !== "") lines.push(`     Comments: ${note}`);
      });
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

/** "Yellow 52": the tag's color, then what is on it (or her name). */
function tagLine(cow: ReportCow): string {
  const label = cowLabel(cow);
  const color = cow.tagColor;
  if (color === undefined || cow.tagNumber === undefined) return label;
  if (label.toLowerCase().includes(color.toLowerCase())) return label;
  return `${color[0]!.toUpperCase()}${color.slice(1)} ${label}`;
}

function ownerName(owner: Pick<Contact, "name" | "lastName">): string {
  return owner.name.trim() === "" ? surnameOf(owner) : owner.name;
}

function method(sighting: ReportHeat): string {
  if (sighting.intensity === "standing") return "Standing heat";
  const seen = sighting.observedBy?.trim();
  if (seen === "Heat patch rubbed") return "Heat patch";
  return seen === undefined || seen === "" ? "Heat patch" : seen;
}

function when(date: Date): string {
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
