"use client";

import { useEffect, useState } from "react";

import { PageBody, PageHeader, Tabs, readHashValue } from "@galaxy-farm/ui";
import { addCalendarDays, startOfDay, type Ulid } from "@galaxy-farm/core";
import type {
  Bed,
  Crop,
  GardenCareLog,
  HarvestLog,
  Planting,
  PreservationLog,
  Variety,
} from "@galaxy-farm/module-garden";

import { HarvestLogPanel } from "@/app/(admin)/admin/garden/harvest/_components/harvest-log-panel";
import { PantryPanel } from "@/app/(admin)/admin/garden/harvest/_components/pantry-panel";
import { pantryShelf } from "@/lib/garden";
import { useRecords } from "@/lib/local/use-records";

/**
 * Harvest and preservation (spec §5.5, §7 `/admin/garden/harvest`).
 *
 * The pantry is the half that earns the screen. A harvest log is a diary and
 * gets read once; a pantry is an inventory and gets read every time somebody
 * plans a week of meals or wonders whether to can more tomatoes. So the shelf
 * is folded into lines — twelve entries of six jars is seventy-two jars of
 * salsa, not twelve things to scroll past — and the facts beside the title
 * lead with what is on the shelf rather than what happened this month.
 */

/** How far back the "picked recently" fact looks. */
const RECENT_DAYS = 30;

export function HarvestScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: harvests, loading: harvestLoading } = useRecords<HarvestLog>(
    "harvestLogs",
    query,
  );
  const { records: pantry, loading: pantryLoading } = useRecords<PreservationLog>(
    "preservationLogs",
    query,
  );
  const { records: plantings } = useRecords<Planting>("plantings", query);
  const { records: varieties } = useRecords<Variety>("varieties", query);
  const { records: crops } = useRecords<Crop>("crops", query);
  const { records: beds } = useRecords<Bed>("beds", query);
  // Only to warn about a picking inside a spray's or manure's interval.
  const { records: care } = useRecords<GardenCareLog>("gardenCareLogs", query);

  const [tab, setTab] = useState("pantry");
  /** A picking the harvest log sent over to be put by, until the form opens. */
  const [preserveFrom, setPreserveFrom] = useState<HarvestLog | undefined>();

  // `?tab=harvest` opens on the log, so a link or a Back lands where it left.
  // Read off `window` once, so the page needs no Suspense boundary.
  useEffect(() => {
    if (readHashValue(window.location.hash, undefined) !== undefined) return;
    const asked = new URLSearchParams(window.location.search).get("tab");
    if (asked === "harvest" || asked === "pantry") setTab(asked);
  }, []);

  const since = startOfDay(addCalendarDays(new Date(), -RECENT_DAYS));
  const recent = harvests.filter((log) => log.harvestedOn >= since);
  const shelf = pantryShelf(pantry);
  const jars = pantry
    .filter((log) => log.unit === "jar" || log.unit === "quart" || log.unit === "pint")
    .reduce((total, log) => total + (log.quantity ?? 0), 0);

  // What the tiles used to count, as facts beside the title: what is on the
  // shelf first, because that is what gets read.
  const facts =
    shelf.length === 0 && harvests.length === 0
      ? "Nothing put by yet"
      : [
          `${shelf.length} on the shelf`,
          jars === 0 ? undefined : `${Number.isInteger(jars) ? jars : jars.toFixed(1)} jars`,
          `${recent.length} picked in ${RECENT_DAYS} days`,
        ]
          .filter((part) => part !== undefined)
          .join(" · ");

  return (
    <PageBody>
      <PageHeader eyebrow="Places" title="Harvest & pantry" subtitle={facts} />

      <Tabs
        label="Harvest"
        activeTab={tab}
        onTabChange={setTab}
        tabs={[
          { id: "pantry", label: "Pantry" },
          { id: "harvest", label: "Harvest log" },
        ]}
      >
        {(active) =>
          active === "pantry" ? (
            <PantryPanel
              pantry={pantry}
              harvests={harvests}
              plantings={plantings}
              varieties={varieties}
              crops={crops}
              loading={pantryLoading}
              propertyId={propertyId}
              actorId={actorId}
              {...(preserveFrom === undefined ? {} : { startFrom: preserveFrom })}
              onStarted={() => setPreserveFrom(undefined)}
            />
          ) : (
            <HarvestLogPanel
              harvests={harvests}
              pantry={pantry}
              care={care}
              plantings={plantings}
              beds={beds}
              varieties={varieties}
              crops={crops}
              loading={harvestLoading}
              propertyId={propertyId}
              actorId={actorId}
              onPreserve={(from) => {
                setPreserveFrom(from);
                setTab("pantry");
              }}
            />
          )
        }
      </Tabs>
    </PageBody>
  );
}
