import { ownedName, surnameOf, type Animal, type Contact } from "@galaxy-farm/core";
import {
  breedingBatches,
  needsBred,
  type GroupFacts,
  type HeatRecord,
} from "@galaxy-farm/module-cattle";

import { batchLabel } from "./format";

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
 * and won't open the app. Ported from ZNT's "Copy" on Currently in Heat, in
 * the layout Eli asked for (2026-12-03): for each cow, what the farm calls
 * her, her owner's last name ("ZNT" for ours), hours in heat, when to breed
 * her (the same batches the breeder's view uses) and every sighting.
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
    const sightings = facts.heats
      .filter(
        (sighting) =>
          sighting.animalId === cow.id &&
          now.getTime() - sighting.observedAt.getTime() <= HEAT_GOOD_FOR_MS &&
          sighting.observedAt.getTime() <= now.getTime() + 60_000,
      )
      .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());

    lines.push(RULE);
    // What the farm calls her: "Green 75", "Philly", "Andromeda 6001A".
    lines.push(`Cow: ${ownedName(cow, owner === undefined ? undefined : ownerNamesOf(owner))}`);
    lines.push(
      `Owner: ${cow.ownership === "client" ? (owner === undefined ? "Not recorded" : surnameOf(owner)) : "ZNT"}`,
    );
    lines.push(
      `Hours in Heat: ${Math.max(0, Math.floor((now.getTime() - heat.first.getTime()) / 3_600_000))}`,
    );
    const breed = breedAt.get(cow.id);
    if (breed !== undefined) lines.push(`Breed at: ${breed.replace(/^Breed (at )?/, "")}`);
    if (sightings.length > 0) {
      lines.push("Detection Log:");
      for (const sighting of sightings) {
        const note = sighting.notes?.trim();
        lines.push(
          `  ${when(sighting.observedAt)} - ${method(sighting)}${note === undefined || note === "" ? "" : ` (${note})`}`,
        );
      }
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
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
