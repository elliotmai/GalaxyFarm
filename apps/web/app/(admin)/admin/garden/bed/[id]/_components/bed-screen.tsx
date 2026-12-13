"use client";

import Link from "next/link";

import { DetailList, EmptyState, PageBody, PageHeader, useToast } from "@galaxy-farm/ui";
import type { Ulid, Zone } from "@galaxy-farm/core";
import {
  bedAreaSqFt,
  expectedHarvestDate,
  gardenCareLogSchema,
  harvestHold,
  type Bed,
  type Crop,
  type GardenCareAction,
  type GardenCareLog,
  type HarvestLog,
  type Planting,
  type Variety,
} from "@galaxy-farm/module-garden";

import {
  ActionButton,
  ActionLink,
  AnimalHeader,
  AnimalStory,
  ComingUpSection,
  DetailChips,
  HeroEdit,
  HistorySection,
  WhatHappened,
  WhereBlock,
  type TimelineRow,
} from "@/app/(admin)/_components/animal-page";
import {
  BED_TYPE_LABEL,
  CARE_ACTION_LABEL,
  STATUS_LABEL,
  formatDate,
  holdSource,
  intervalLine,
} from "@/app/(admin)/admin/garden/_components/labels";
import { pronounOf, storyDay } from "@/lib/animal-story";
import { bedNews, bedStory } from "@/lib/bed-story";
import { byId, varietyLabel } from "@/lib/garden";
import { bedReport, fillLabel } from "@/lib/garden-plan";
import { useMutations } from "@/lib/local/mutations";
import type { LocalStoreName } from "@/lib/local/store";
import { useRecords, useStoresReady } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * One garden bed (spec §5.5, look K5): the name and the news in one navy
 * block, the bed in a sentence or two, where it is, what happened, what is
 * coming, and one history of everything planted, done and picked here.
 *
 * Watering, weeding and feeding are one tap each: they are done many times a
 * week with nothing to add, and a form for "watered" is a form nobody fills
 * in. The toast offers Undo. What needs a form (a planting, a picking, the
 * bed's own details) goes to the screen that already has it.
 */

/** Every table the page draws from, so it paints once with all of it. */
const READS: readonly LocalStoreName[] = [
  "beds",
  "zones",
  "plantings",
  "varieties",
  "crops",
  "gardenCareLogs",
  "harvestLogs",
];

const VIEWS = [
  { id: "grew", label: "What grew here" },
  { id: "details", label: "Details" },
] as const;

/** A bed is an "it": the where block and its Move wording follow the pronoun. */
const IT = pronounOf({ sex: "unknown" });

const plantedAt = (planting: Planting) => planting.plantedOn?.getTime() ?? Number.MAX_SAFE_INTEGER;

const line = (...parts: readonly (string | undefined)[]) =>
  parts.filter((part) => part !== undefined && part !== "").join(" · ");

export function BedScreen({
  bedId,
  propertyId,
  actorId,
}: {
  readonly bedId: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: beds, loading } = useRecords<Bed>("beds", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: plantings } = useRecords<Planting>("plantings", query);
  const { records: varieties } = useRecords<Variety>("varieties", query);
  const { records: crops } = useRecords<Crop>("crops", query);
  const { records: care } = useRecords<GardenCareLog>("gardenCareLogs", query);
  const { records: harvests } = useRecords<HarvestLog>("harvestLogs", query);
  const ready = useStoresReady(READS, propertyId);

  const careApi = useMutations<GardenCareLog>(
    "gardenCareLogs",
    "gardenCareLogs",
    gardenCareLogSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  if (loading || !ready) return <RecordsWait />;

  const bed = beds.find((entry) => entry.id === bedId);
  if (bed === undefined) {
    return (
      <PageBody>
        <PageHeader title="We couldn't find that bed" />
        <EmptyState
          title="No bed here"
          detail="Nothing on this device has that id. It may have been deleted; deleted records can be put back from Trash for thirty days."
          action={
            <Link
              href="/admin/garden/plantings?tab=beds"
              className="inline-flex min-h-target items-center text-action underline"
            >
              Back to the beds
            </Link>
          }
        />
      </PageBody>
    );
  }

  const now = new Date();
  const zone = zones.find((entry) => entry.id === bed.zoneId);
  const nameOf = (planting: Planting) =>
    varietyLabel(byId(varieties).get(planting.varietyId), crops);
  const cropOf = (planting: Planting) => {
    const variety = byId(varieties).get(planting.varietyId);
    return variety === undefined ? undefined : byId(crops).get(variety.cropId);
  };

  // Everything that was ever put in this bed, and what is in it now.
  const here = plantings.filter((planting) => planting.bedId === bed.id);
  const hereIds = new Set(here.map((planting) => planting.id));
  const inGround = here.filter(
    (planting) => planting.status === "growing" || planting.status === "harvesting",
  );
  const cropNames = (rows: readonly Planting[]) => [
    ...new Set(rows.map((planting) => cropOf(planting)?.name ?? nameOf(planting))),
  ];
  // A ripe crop inside a pre-harvest interval is not ready, whatever its
  // status says (GARDEN-R7): it is not news to pick, and Picked does not lead.
  const onHold = (planting: Planting) => harvestHold(planting, care, now) !== undefined;
  const ripe = inGround.filter((planting) => planting.status === "harvesting");
  const picking = ripe.filter((planting) => !onHold(planting));
  const report = bedReport(bed, plantings, varieties, crops);
  const fill = inGround.length === 0 ? undefined : fillLabel(report.fill);

  // What was done to the bed, or to something growing in it.
  const careHere = care.filter(
    (entry) =>
      entry.bedId === bed.id || (entry.plantingId !== undefined && hereIds.has(entry.plantingId)),
  );
  const lastWatered = careHere
    .filter((entry) => entry.action === "water")
    .sort((left, right) => right.performedOn.getTime() - left.performedOn.getTime())[0];

  const news = bedNews({
    bed,
    picking: cropNames(picking),
    held: cropNames(ripe.filter(onHold)),
    clashes: report.clashes,
    growing: inGround.length,
    fill,
  });
  const story = bedStory({
    bed,
    growing: cropNames(inGround),
    fill,
    lastWatered: lastWatered?.performedOn,
    now,
  });

  /** One tap: it happened today, to this bed. The toast takes it back. */
  async function did(action: GardenCareAction, to: Bed) {
    const result = await careApi.create({ bedId: to.id, action, performedOn: new Date() });
    if (!result.ok) {
      show({ message: "Could not save that. Try again.", tone: "danger" });
      return;
    }
    const written = result.value;
    show({
      message: `${CARE_ACTION_LABEL[action]}: ${to.name}`,
      tone: "success",
      action: {
        label: "Undo",
        // crud-guard: allow-unconfirmed — takes back the entry this tap just wrote
        onAct: () => void careApi.remove(written.id, "Undone"),
      },
    });
  }

  // What is growing toward a picking, soonest first. A crop that is held has
  // its own row below, and no second one calling it ready.
  const ahead: TimelineRow[] = inGround
    .filter((planting) => planting.status === "growing" && !onHold(planting))
    .flatMap((planting): TimelineRow[] => {
      const variety = byId(varieties).get(planting.varietyId);
      const expected =
        variety === undefined
          ? undefined
          : expectedHarvestDate(planting, variety, cropOf(planting));
      if (expected === undefined) return [];
      const ripe = expected.getTime() <= now.getTime();
      return [
        {
          key: `pick:${planting.id}`,
          date: expected,
          title: `${nameOf(planting)} ready to pick`,
          line: ripe
            ? `Since about ${storyDay(expected, now)}`
            : `About ${storyDay(expected, now)}`,
          chip: ripe ? { tone: "action", label: "Ready" } : undefined,
        },
      ];
    })
    .sort((left, right) => left.date.getTime() - right.date.getTime());

  // What a spray or manure is holding back, and until when (GARDEN-R7). Said
  // first, ahead of whatever else is ripening.
  const held: TimelineRow[] = inGround
    .flatMap((planting): TimelineRow[] => {
      const hold = harvestHold(planting, care, now);
      if (hold === undefined) return [];
      return [
        {
          key: `hold:${planting.id}`,
          date: hold.allowedFrom,
          title: `Wait to pick ${nameOf(planting)}`,
          line: line(
            `Harvest allowed from ${formatDate(hold.allowedFrom)}`,
            holdSource(hold.entry),
          ),
          chip: { tone: "danger", label: "Held" },
        },
      ];
    })
    .sort((left, right) => left.date.getTime() - right.date.getTime());

  // Everything planted, done and picked here in one line, newest first.
  const past: TimelineRow[] = [
    ...careHere.map((entry): TimelineRow => ({
      key: `care:${entry.id}`,
      date: entry.performedOn,
      title: CARE_ACTION_LABEL[entry.action],
      line: line(formatDate(entry.performedOn), entry.product, entry.rate, intervalLine(entry)),
      notes: entry.notes,
    })),
    ...here.flatMap((planting): TimelineRow[] =>
      planting.plantedOn === undefined
        ? []
        : [
            {
              key: `planted:${planting.id}`,
              date: planting.plantedOn,
              title: `Planted ${nameOf(planting)}`,
              line: line(
                formatDate(planting.plantedOn),
                planting.quantity === undefined ? undefined : `${planting.quantity} planted`,
              ),
              notes: planting.notes,
            },
          ],
    ),
    ...harvests.flatMap((entry): TimelineRow[] => {
      const planting = hereIds.has(entry.plantingId)
        ? byId(plantings).get(entry.plantingId)
        : undefined;
      if (planting === undefined) return [];
      return [
        {
          key: `picked:${entry.id}`,
          date: entry.harvestedOn,
          title: `Picked ${nameOf(planting)}`,
          line: line(
            formatDate(entry.harvestedOn),
            entry.quantity === undefined ? undefined : `${entry.quantity} ${entry.unit}`,
          ),
          notes: entry.notes,
        },
      ];
    }),
  ].sort((left, right) => right.date.getTime() - left.date.getTime());

  const area = bedAreaSqFt(bed);
  const edit = `/admin/garden/plantings?tab=beds&bed=${bed.id}`;
  // Something ripe is the likely thing to record; on any other day it is water.
  const pickLeads = picking.length > 0;

  return (
    <PageBody>
      <AnimalHeader
        badge={undefined}
        // A bed wears no tag and has no count: the name stands alone.
        mark={null}
        title={bed.name}
        facts=""
        news={news}
        share={[...story, ...(zone === undefined ? [] : [`In ${zone.name}.`])]}
        action={<HeroEdit href={edit} />}
      />

      <AnimalStory sentences={story} />

      <DetailChips label="Its details" views={VIEWS}>
        {(active) =>
          active === "grew" ? (
            here.length === 0 ? (
              <p className="text-sm text-muted">Nothing has been planted here yet.</p>
            ) : (
              <ul
                aria-label="What grew here"
                className="m-0 flex list-none flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel p-0"
              >
                {[...here]
                  // Newest first; what has no date yet is still to come, so it leads.
                  .sort((left, right) => plantedAt(right) - plantedAt(left))
                  .map((planting) => (
                    <li key={planting.id} className="flex min-h-12 flex-col gap-0.5 px-4 py-2">
                      <span className="font-semibold text-ink [overflow-wrap:anywhere]">
                        {nameOf(planting)}
                      </span>
                      <span className="text-sm text-muted">
                        {line(
                          STATUS_LABEL[planting.status],
                          planting.plantedOn === undefined
                            ? undefined
                            : `planted ${formatDate(planting.plantedOn)}`,
                        )}
                      </span>
                    </li>
                  ))}
              </ul>
            )
          ) : (
            <DetailList
              items={[
                { label: "Type", value: BED_TYPE_LABEL[bed.type] },
                { label: "In", value: zone?.name },
                {
                  label: "Size",
                  value:
                    area === undefined
                      ? undefined
                      : `${bed.lengthFt} by ${bed.widthFt} feet, ${area} square feet`,
                },
                { label: "In use", value: bed.active ? "Yes" : "Switched off" },
                { label: "Soil notes", value: bed.soilNotes, wide: true },
              ]}
            />
          )
        }
      </DetailChips>

      {zone === undefined ? null : (
        <WhereBlock they={IT} zones={zones} zone={zone} label={zone.name} now={now} />
      )}

      {/* A bed taken out of use has nothing left to do to it; its history stays. */}
      {!bed.active ? null : (
        <WhatHappened
          subject="bed"
          more={
            <>
              <ActionButton icon="spray" onClick={() => void did("pest_treatment", bed)}>
                Pests treated
              </ActionButton>
              <ActionButton icon="soil" onClick={() => void did("amend", bed)}>
                Soil amended
              </ActionButton>
              {/* A product with a label needs its interval, so it gets the form. */}
              <ActionLink icon="spray" href={`/admin/garden/plantings?careFor=${bed.id}`}>
                Spray or manure
              </ActionLink>
            </>
          }
        >
          {pickLeads ? (
            <>
              <ActionLink lead icon="pick" href="/admin/garden/harvest?tab=harvest">
                Picked
              </ActionLink>
              <ActionButton icon="water" onClick={() => void did("water", bed)}>
                Watered
              </ActionButton>
            </>
          ) : (
            <>
              <ActionButton lead icon="water" onClick={() => void did("water", bed)}>
                Watered
              </ActionButton>
              <ActionLink icon="pick" href="/admin/garden/harvest?tab=harvest">
                Picked
              </ActionLink>
            </>
          )}
          <ActionLink icon="plant" href={`/admin/garden/plantings?plantIn=${bed.id}`}>
            Planted
          </ActionLink>
          <ActionButton icon="weed" onClick={() => void did("weed", bed)}>
            Weeded
          </ActionButton>
          <ActionButton icon="feed" onClick={() => void did("fertilize", bed)}>
            Fed
          </ActionButton>
        </WhatHappened>
      )}

      <ComingUpSection rows={[...held, ...ahead]} />

      <HistorySection rows={past} name={bed.name} />
    </PageBody>
  );
}
