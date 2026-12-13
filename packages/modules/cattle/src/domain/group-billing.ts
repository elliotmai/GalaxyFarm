import type { Ulid } from "@galaxy-farm/core";

import type { BreedingRecord } from "./breeding-record.js";
import {
  calvesAtSide,
  cowPickedUpOn,
  gnrhTick,
  ownerSteps,
  type GroupDropOff,
  type ProtocolStepKey,
  type ProtocolStepLog,
} from "./breeding-group.js";
import type { HealthRecord } from "./health-record.js";
import { INVOICE_ITEMS, type InvoiceItemName, type InvoiceLine } from "./invoice-draft.js";
import type { OrderedStraws } from "./semen-order.js";

/**
 * Building an owner's bill for a breeding group (Eli, 2026-12-05).
 *
 * Everything on it is already in GalaxyFarm: when the cows came and went, the
 * steps the farm did, the A.I.s, what the health log says they were given
 * here, and the straws ordered for the owner. Every line comes from something
 * somebody logged (AI-R20), so the catch list and the bill cannot disagree. The
 * builder only prices and words it the way the farm words its invoices today,
 * with the same QuickBooks item names, so the farm reads the draft, adjusts
 * it and types it in. The two things nobody can compute are left to a person:
 * the long-stay yardage discount and the loyal-customer discount. The
 * discount line is there, blank, so it is not forgotten.
 */

export interface BillingRates {
  readonly yardageCowCents: number;
  readonly yardagePairCents: number;
  readonly aiCents: number;
  readonly cidrCents: number;
  readonly cystorelinCents: number;
  readonly lutalyseCents: number;
  /** Per straw, per half-year in the tank. */
  readonly storageCentsPerStraw: number;
}

/** What QuickBooks lists today. */
export const DEFAULT_RATES: BillingRates = {
  yardageCowCents: 800,
  yardagePairCents: 900,
  aiCents: 3500,
  cidrCents: 1500,
  cystorelinCents: 700,
  lutalyseCents: 750,
  storageCentsPerStraw: 150,
};

export interface BillingCow {
  readonly id: Ulid;
  /** How the crew says her name: "Green 75", "Petty 106J". */
  readonly label: string;
}

export interface BillingInput {
  readonly dropOff: Pick<
    GroupDropOff,
    | "id"
    | "groupId"
    | "droppedOffOn"
    | "pickedUpOn"
    | "pickUpOn"
    | "animalIds"
    | "service"
    | "ownerPullsCidrs"
    | "cows"
  >;
  readonly cows: readonly BillingCow[];
  readonly steps: readonly Pick<ProtocolStepLog, "groupId" | "animalId" | "step" | "doneAt">[];
  readonly breedings: readonly Pick<
    BreedingRecord,
    "damId" | "date" | "groupId" | "method" | "sireName" | "deletedAt" | "pregCheck"
  >[];
  /** The health log, for what these cows were given while they were here. */
  readonly health?:
    | readonly Pick<HealthRecord, "animalId" | "type" | "date" | "product" | "deletedAt">[]
    | undefined;
  /** Straws ordered for this owner that nobody has billed. */
  readonly semen: readonly OrderedStraws[];
  /** Straws of theirs in the tank, for the storage line. */
  readonly storage?: { straws: number; from: Date; to: Date } | undefined;
  /** The day the bill is made, which ends a stay that is not over. */
  readonly asOf: Date;
  readonly rates?: BillingRates | undefined;
}

const DAY = 24 * 60 * 60 * 1000;

function utcDay(date: Date): number {
  return Math.floor(date.getTime() / DAY);
}

/** m/d/yy, the way the farm writes dates on its invoices. */
export function shortDate(date: Date): string {
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}/${String(date.getUTCFullYear()).slice(2)}`;
}

/** Both the day she arrived and the day she left count. */
export function yardageDays(from: Date, to: Date): number {
  return Math.max(1, utcDay(to) - utcDay(from) + 1);
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The price QuickBooks lists for an item. */
function listCents(name: InvoiceItemName): number {
  return INVOICE_ITEMS.find((item) => item.name === name)?.cents ?? 0;
}

/** The synch drugs are billed from the steps ticked, never from a health entry too. */
const PROTOCOL_DRUGS = /lutalyse|cystorelin|cidr|gnrh/i;

const GIVEN_WORDS = { vaccination: "Vaccination", deworming: "Wormer", treatment: "Treatment" };

/**
 * What a health entry is billed as. Wormer and the 7-way have an item and a
 * list price; anything else is an "Other Services" line with no price, for a
 * person to price or delete.
 */
function givenAs(
  type: keyof typeof GIVEN_WORDS,
  product: string,
): { item: InvoiceItemName; unitCents: number; check: string } {
  const priced = "From the health log. Check the price.";
  if (type === "deworming")
    return { item: "Wormer", unitCents: listCents("Wormer"), check: priced };
  if (type === "vaccination" && /7[ -]?way/i.test(product)) {
    return {
      item: "7-Way Vaccination",
      unitCents: listCents("7-Way Vaccination"),
      check: priced,
    };
  }
  return {
    item: "Other Services",
    unitCents: 0,
    check: "From the health log, with no price. Price it, or delete the line.",
  };
}

export function buildGroupInvoiceLines(input: BillingInput): InvoiceLine[] {
  const rates = input.rates ?? DEFAULT_RATES;
  const { dropOff } = input;
  const lines: InvoiceLine[] = [];
  const labelOf = new Map(input.cows.map((cow) => [cow.id, cow.label]));
  const label = (id: Ulid) => labelOf.get(id) ?? "cow";

  // Yardage: one line for cows, one for pairs. A pair is one head at the pair rate.
  // Each cow bills to her own pick-up day (Eli, 2026-12-07): a pick-up can take
  // some of the cows and keep the rest, so they are grouped by the day they left.
  const calves = calvesAtSide(dropOff);
  const stays = new Map<
    string,
    { leftOn: Date; stillHere: boolean; singles: Ulid[]; pairs: Ulid[] }
  >();
  for (const id of dropOff.animalIds) {
    const went = cowPickedUpOn(dropOff, id);
    const leftOn = went ?? dropOff.pickUpOn ?? input.asOf;
    const key = `${went === undefined ? "here" : "gone"}:${leftOn.getTime()}`;
    const stay = stays.get(key) ?? {
      leftOn,
      stillHere: went === undefined,
      singles: [],
      pairs: [],
    };
    (calves.has(id) ? stay.pairs : stay.singles).push(id);
    stays.set(key, stay);
  }
  for (const { leftOn, stillHere, singles, pairs } of [...stays.values()].sort(
    (a, b) => a.leftOn.getTime() - b.leftOn.getTime(),
  )) {
    const days = yardageDays(dropOff.droppedOffOn, leftOn);
    const stay = `arrived on ${shortDate(dropOff.droppedOffOn)}, and ${
      stillHere ? "still here on" : "picked up on"
    } ${shortDate(leftOn)}`;
    const stayCheck = stillHere
      ? `Not picked up yet, so this runs to ${shortDate(leftOn)}. Check the pick-up day.`
      : undefined;
    if (singles.length > 0) {
      lines.push({
        item: "Yardage-Cow",
        description: `${singles.map(label).join(", ")} ${stay}`,
        quantity: singles.length * days,
        unitCents: rates.yardageCowCents,
        check: stayCheck,
      });
    }
    if (pairs.length > 0) {
      lines.push({
        item: "Yardage-Cow w/Calf",
        description: `${pairs.map(label).join(", ")} pair${pairs.length === 1 ? "" : "s"} ${stay}`,
        quantity: pairs.length * days,
        unitCents: rates.yardagePairCents,
        check: stayCheck,
      });
    }
  }

  // What the farm did, from the steps it logged. The owner's own steps are not the farm's to bill.
  const mine = new Set(dropOff.animalIds);
  const theirs = ownerSteps(dropOff);
  const done = (step: ProtocolStepKey) =>
    theirs.includes(step)
      ? []
      : input.steps.filter(
          (log) => log.groupId === dropOff.groupId && log.step === step && mine.has(log.animalId),
        );
  const cidrsIn = done("cidr_in").length;
  const lutalyses = done("lutalyse").length;
  // GnRH is billed from its own tick (AI-R8), cow by cow, so a shot ticked
  // twice is one shot.
  const gotGnrh = (id: Ulid) => gnrhTick(input.steps, dropOff.groupId, id) !== undefined;
  const gnrhs = theirs.includes("gnrh") ? 0 : dropOff.animalIds.filter(gotGnrh).length;
  const cidrOnly = new Set(
    done("cidr_in")
      .map((log) => log.animalId)
      .filter((id) => !gotGnrh(id)),
  ).size;

  if (cidrsIn > 0) {
    lines.push({
      item: "CIDR",
      description: "Inserted on arrival",
      quantity: cidrsIn,
      unitCents: rates.cidrCents,
    });
  }

  const ais = input.breedings
    .filter(
      (breeding) =>
        breeding.deletedAt === undefined &&
        breeding.method === "AI" &&
        breeding.groupId === dropOff.groupId &&
        mine.has(breeding.damId),
    )
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const shots = gnrhs + ais.length;
  if (shots > 0 || cidrOnly > 0) {
    lines.push({
      item: "Cystorelin",
      description:
        gnrhs > 0 ? "Given when CIDRs inserted, and at time of A.I." : "Given at time of A.I.",
      quantity: shots,
      unitCents: rates.cystorelinCents,
      check:
        cidrOnly > 0
          ? `${plural(cidrOnly, "CIDR")} went in with no GnRH marked, so ${
              cidrOnly === 1 ? "that shot is" : "those shots are"
            } not counted. Mark GnRH on the group, or change the quantity.`
          : undefined,
    });
  }
  if (lutalyses > 0) {
    lines.push({
      item: "Lutalyse",
      description: "Given when CIDRs pulled",
      quantity: lutalyses,
      unitCents: rates.lutalyseCents,
    });
  }
  if (ais.length > 0) {
    lines.push({
      item: "A.I Service",
      description: ais
        .map(
          (breeding) =>
            `A.I.'d ${label(breeding.damId)} to ${breeding.sireName?.trim() || "(sire not recorded)"} on ${shortDate(breeding.date)}`,
        )
        .join("\n"),
      quantity: ais.length,
      unitCents: rates.aiCents,
      check: ais.some((breeding) => !breeding.sireName?.trim())
        ? "A breeding has no sire name. Add it to the breeding record."
        : undefined,
    });
  }

  // What the health log says these cows were given while they were here: one
  // line for each product on each day, so it reads like the log it came from.
  const given = new Map<
    string,
    { type: keyof typeof GIVEN_WORDS; product: string; on: Date; cows: Ulid[] }
  >();
  for (const record of input.health ?? []) {
    if (record.deletedAt !== undefined || !mine.has(record.animalId)) continue;
    if (!(record.type in GIVEN_WORDS)) continue;
    const type = record.type as keyof typeof GIVEN_WORDS;
    const product = record.product?.trim() ?? "";
    if (PROTOCOL_DRUGS.test(product)) continue;
    const on = new Date(record.date);
    const leftOn = cowPickedUpOn(dropOff, record.animalId) ?? input.asOf;
    if (utcDay(on) < utcDay(dropOff.droppedOffOn) || utcDay(on) > utcDay(leftOn)) continue;
    const key = `${utcDay(on)}:${type}:${product.toLowerCase()}`;
    const entry = given.get(key) ?? { type, product, on, cows: [] };
    if (!entry.cows.includes(record.animalId)) entry.cows.push(record.animalId);
    given.set(key, entry);
  }
  for (const { type, product, on, cows } of [...given.values()].sort(
    (a, b) => a.on.getTime() - b.on.getTime(),
  )) {
    lines.push({
      ...givenAs(type, product),
      description: `${product || GIVEN_WORDS[type]} on ${shortDate(on)}: ${cows.map(label).join(", ")}`,
      quantity: cows.length,
    });
  }

  // A pregnancy test by blood is a sample each; the postage is by hand.
  const bloods = input.breedings.filter(
    (breeding) =>
      breeding.deletedAt === undefined &&
      breeding.groupId === dropOff.groupId &&
      mine.has(breeding.damId) &&
      breeding.pregCheck?.method === "blood",
  );
  if (bloods.length > 0) {
    lines.push({
      item: "Blood sample",
      description: `Pregnancy test by blood: ${bloods.map((breeding) => label(breeding.damId)).join(", ")}`,
      quantity: bloods.length,
      unitCents: listCents("Blood sample"),
      check: "Add a Blood shipping line if the samples were mailed.",
    });
  }

  // Semen: each bull at the vendor's price, then one shipping share.
  let strawTotal = 0;
  let shippingTotal = 0;
  for (const order of input.semen) {
    lines.push({
      item: "Semen Sale",
      description: `${plural(order.straws, "unit")} ${order.sireName}`,
      quantity: order.straws,
      unitCents: order.pricePerStrawCents,
      orderId: order.orderId,
      orderLine: order.lineIndex,
    });
    strawTotal += order.straws;
    shippingTotal += order.shippingShareCents;
  }
  if (strawTotal > 0) {
    const vendor = input.semen[0]?.vendor ?? "the vendor";
    const even = shippingTotal % strawTotal === 0;
    lines.push({
      item: "Semen Sale",
      description: `Prorated shipping on ${plural(strawTotal, "unit")} from ${vendor}`,
      quantity: even ? strawTotal : 1,
      unitCents: even ? shippingTotal / strawTotal : shippingTotal,
    });
  }

  if (input.storage !== undefined && input.storage.straws > 0) {
    lines.push({
      item: "Semen Storage",
      description: `Semen storage from ${shortDate(input.storage.from)} to ${shortDate(input.storage.to)}`,
      quantity: input.storage.straws,
      unitCents: rates.storageCentsPerStraw,
      check: "Check QuickBooks first: this period may already be billed.",
    });
  }

  // The two discounts are by hand. A blank line keeps them from being forgotten.
  lines.push({
    item: "Loyal Customer Discount",
    description: "Discount to services",
    quantity: 1,
    unitCents: 0,
    check: "Blank on purpose. Enter the loyal-customer or long-stay discount, or delete the line.",
  });

  return lines;
}

/**
 * The last half-year of tank storage that is over, as the farm bills it:
 * 16 April to 15 October, and 16 October to 15 April.
 */
export function lastStoragePeriod(asOf: Date): { from: Date; to: Date } {
  const year = asOf.getUTCFullYear();
  const day = Date.UTC(year, asOf.getUTCMonth(), asOf.getUTCDate());
  if (day >= Date.UTC(year, 9, 16)) {
    return { from: new Date(Date.UTC(year, 3, 16)), to: new Date(Date.UTC(year, 9, 15)) };
  }
  if (day >= Date.UTC(year, 3, 16)) {
    return { from: new Date(Date.UTC(year - 1, 9, 16)), to: new Date(Date.UTC(year, 3, 15)) };
  }
  return { from: new Date(Date.UTC(year - 1, 3, 16)), to: new Date(Date.UTC(year - 1, 9, 15)) };
}
