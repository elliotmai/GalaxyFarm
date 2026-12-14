"use client";

import { useEffect, useState } from "react";

import { PageBody, PageHeader, Section, Tabs, readHashValue } from "@galaxy-farm/ui";
import type { Property, Ulid, Zone } from "@galaxy-farm/core";
import {
  frostDatesAhead,
  frostDatesFor,
  plantingWindows,
  type Bed,
  type Crop,
  type GardenCareLog,
  type HarvestLog,
  type PlannedPlanting,
  type Planting,
  type SeasonPlan,
  type Variety,
} from "@galaxy-farm/module-garden";

import { BedsPanel } from "@/app/(admin)/admin/garden/plantings/_components/beds-panel";
import { CareLogPanel } from "@/app/(admin)/admin/garden/plantings/_components/care-log-panel";
import { PlantingCalendarPanel } from "@/app/(admin)/admin/garden/plantings/_components/planting-calendar-panel";
import { PlantingsPanel } from "@/app/(admin)/admin/garden/plantings/_components/plantings-panel";
import { UpNextPanel } from "@/app/(admin)/admin/garden/plantings/_components/up-next-panel";
import { SeasonPlanPanel } from "@/app/(admin)/admin/garden/plantings/_components/season-plan-panel";
import { StatusLine } from "@/app/(admin)/admin/pastures/_components/land-kit";
import { useRecords } from "@/lib/local/use-records";

/**
 * Plantings (spec §5.5, §7 `/admin/garden/plantings`).
 *
 * Four tabs for one loop: the beds, what went in them, what was done to it,
 * and what is meant to go in next. The season plan sits on this screen rather
 * than on one of its own because the one tap that turns a plan into a real
 * planting has to land somewhere the result is visible — converting a plan on
 * a page that does not show plantings would leave somebody wondering whether
 * anything happened.
 *
 * Every read happens once here. Four panels each opening their own live query
 * over `plantings` would give the rotation guard a different history from the
 * one the rows are drawn from, which is the worst possible place for a
 * disagreement.
 */

/** How far ahead the season-plan tab counts a window as news. */
const WINDOW_LEAD_DAYS = 7;

export function PlantingsScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: beds, loading: bedsLoading } = useRecords<Bed>("beds", query);
  const { records: plantings, loading: plantingsLoading } = useRecords<Planting>(
    "plantings",
    query,
  );
  const { records: care, loading: careLoading } = useRecords<GardenCareLog>(
    "gardenCareLogs",
    query,
  );
  const { records: plans, loading: plansLoading } = useRecords<SeasonPlan>("seasonPlans", query);
  const { records: planned } = useRecords<PlannedPlanting>("plannedPlantings", query);
  const { records: varieties } = useRecords<Variety>("varieties", query);
  const { records: crops } = useRecords<Crop>("crops", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: properties } = useRecords<Property>("properties", query);
  const property = properties.find((held) => held.id === propertyId) ?? properties[0];
  const frost =
    property === undefined
      ? undefined
      : frostDatesAhead(property.growingZone, new Date(), property);
  // Only to say what a planting's deletion would take with it (§4.5 clause 3).
  const { records: harvests } = useRecords<HarvestLog>("harvestLogs", query);

  const [tab, setTab] = useState("next");
  /** Up next asking the plantings tab to open a planting, or start a sowing. */
  const [handoff, setHandoff] = useState<
    | { readonly openPlantingId: Ulid }
    | { readonly newVarietyId: Ulid }
    | { readonly startNew: true }
    | undefined
  >();
  const [focusedBed, setFocusedBed] = useState<Ulid | undefined>();
  /** A bed the address asked to open — the layout's bed rows link here. */
  const [openBed, setOpenBed] = useState<Ulid | undefined>();
  /** A bed whose page asked to record a spray or manure on it. */
  const [careFor, setCareFor] = useState<Ulid | undefined>();
  /**
   * Every way off the Care tab. A bed's hand-over opens the care form once:
   * leaving drops it, so coming back shows the log and not a second blank form.
   */
  const goTo = (next: string) => {
    setTab(next);
    if (next !== "care") setCareFor(undefined);
  };

  // `?tab=beds&bed=<id>` opens that bed's editor; `?tab=care` or `?tab=plan`
  // opens on that tab. Read off `window` once, so the page needs no Suspense
  // boundary — the same convention as the pets screen.
  useEffect(() => {
    if (readHashValue(window.location.hash, undefined) !== undefined) return;
    const params = new URLSearchParams(window.location.search);
    const asked = params.get("tab");
    if (
      asked === "next" ||
      asked === "plantings" ||
      asked === "beds" ||
      asked === "care" ||
      asked === "plan" ||
      asked === "calendar"
    ) {
      // "When to plant" is part of the plan now; an old link still lands there.
      setTab(asked === "calendar" ? "plan" : asked);
    }
    const bed = params.get("bed");
    if (bed !== null && bed !== "") {
      setTab("beds");
      setOpenBed(bed as Ulid);
    }
    // A bed's own page hands over "Planted": the form opens on that bed.
    const plantIn = params.get("plantIn");
    if (plantIn !== null && plantIn !== "") {
      setFocusedBed(plantIn as Ulid);
      setHandoff({ startNew: true });
      setTab("plantings");
    }
    // A bed's own page hands over "Spray or manure": the care form opens on it.
    const careBed = params.get("careFor");
    if (careBed !== null && careBed !== "") {
      setCareFor(careBed as Ulid);
      setTab("care");
    }
    // Today's jobs hand a planting or a sowing over by address, the same way
    // Up next does in place.
    const planting = params.get("planting");
    if (planting !== null && planting !== "") {
      setTab("plantings");
      setHandoff({ openPlantingId: planting as Ulid });
    }
    const variety = params.get("variety");
    if (variety !== null && variety !== "") {
      setTab("plantings");
      setHandoff({ newVarietyId: variety as Ulid });
    }
  }, []);

  const now = new Date();

  const live = plantings.filter(
    (planting) => planting.status === "growing" || planting.status === "harvesting",
  );
  const bedsInUse = new Set(live.map((planting) => planting.bedId));
  const windows = plantingWindows(planned, now, WINDOW_LEAD_DAYS);
  const openNow = windows.filter((window) => window.open);
  const activeBeds = beds.filter((bed) => bed.active).length;

  // The facts, beside the title — what four tiles used to say, minus the
  // ones that were zero or "From the season plan" most days.
  const facts =
    beds.length === 0
      ? "No beds yet"
      : `${live.length} in the ground · ${bedsInUse.size} of ${activeBeds} beds in use`;

  return (
    <PageBody>
      <PageHeader eyebrow="Garden" title="Plantings" subtitle={facts} />

      {/*
        Status by exception: the one thing on this screen with a deadline. Not
        drawn on the plan tab, which lists the same windows by name.
      */}
      {openNow.length === 0 || tab === "plan" ? null : (
        <StatusLine tone="action">
          {openNow.length} planting window{openNow.length === 1 ? "" : "s"} open now.{" "}
          <button
            type="button"
            onClick={() => goTo("plan")}
            className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
          >
            See the plan
          </button>
        </StatusLine>
      )}

      <Tabs
        label="Plantings"
        activeTab={tab}
        onTabChange={goTo}
        // Five, so they fit a phone: the plan second, because planning is
        // the way in, and "When to plant" inside it rather than a tab of its
        // own — it is the page somebody reads while deciding the plan.
        tabs={[
          { id: "next", label: "Up next" },
          {
            id: "plan",
            label: "Plan",
            adornment: openNow.length === 0 ? undefined : openNow.length,
          },
          { id: "plantings", label: "Plantings" },
          { id: "beds", label: "Beds" },
          { id: "care", label: "Care" },
        ]}
      >
        {(active) =>
          active === "next" ? (
            <UpNextPanel
              planned={planned}
              plantings={plantings}
              varieties={varieties}
              crops={crops}
              frost={frost}
              propertyId={propertyId}
              actorId={actorId}
              onOpenPlan={() => setTab("plan")}
              onPlantOut={(planting) => {
                setHandoff({ openPlantingId: planting.id });
                setTab("plantings");
              }}
              onRecordSowing={(varietyId) => {
                setHandoff({ newVarietyId: varietyId });
                setTab("plantings");
              }}
            />
          ) : active === "plantings" ? (
            <PlantingsPanel
              // Remounted when a bed row sends us here, so the form opens on
              // the bed whose row was tapped rather than on whatever was
              // chosen last.
              key={`${focusedBed ?? "any"}:${handoff === undefined ? "" : JSON.stringify(handoff)}`}
              {...(handoff ?? {})}
              plantings={plantings}
              beds={beds}
              varieties={varieties}
              crops={crops}
              harvests={harvests}
              care={care}
              loading={plantingsLoading || bedsLoading}
              propertyId={propertyId}
              actorId={actorId}
              {...(focusedBed === undefined ? {} : { focusedBedId: focusedBed })}
              onNeedsBeds={() => setTab("beds")}
            />
          ) : active === "beds" ? (
            <BedsPanel
              beds={beds}
              zones={zones}
              plantings={plantings}
              varieties={varieties}
              crops={crops}
              care={care}
              loading={bedsLoading}
              propertyId={propertyId}
              actorId={actorId}
              openBedId={openBed}
              onPlantHere={(bed) => {
                setFocusedBed(bed.id);
                setTab("plantings");
              }}
            />
          ) : active === "care" ? (
            <CareLogPanel
              // Remounted when the address names a bed, so the form opens on it.
              key={careFor ?? "care"}
              startForBedId={careFor}
              care={care}
              beds={beds}
              plantings={plantings}
              varieties={varieties}
              crops={crops}
              loading={careLoading}
              propertyId={propertyId}
              actorId={actorId}
            />
          ) : (
            <div className="flex flex-col gap-density">
              <SeasonPlanPanel
                plans={plans}
                planned={planned}
                beds={beds}
                varieties={varieties}
                crops={crops}
                plantings={plantings}
                loading={plansLoading}
                propertyId={propertyId}
                actorId={actorId}
                leadDays={WINDOW_LEAD_DAYS}
                frostFor={(year) =>
                  property === undefined
                    ? undefined
                    : frostDatesFor(property.growingZone, year, property)
                }
              />
              <Section title="When to plant">
                <PlantingCalendarPanel
                  crops={crops}
                  frostFor={(year) =>
                    property === undefined
                      ? undefined
                      : frostDatesFor(property.growingZone, year, property)
                  }
                />
              </Section>
            </div>
          )
        }
      </Tabs>
    </PageBody>
  );
}
