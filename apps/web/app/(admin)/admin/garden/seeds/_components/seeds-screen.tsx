"use client";

import { useState } from "react";

import { PageBody, PageHeader, Tabs } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import {
  isStaleSeed,
  type Crop,
  type PlannedPlanting,
  type Planting,
  type SeedInventory,
  type Variety,
} from "@galaxy-farm/module-garden";

import { PlantsPanel } from "@/app/(admin)/admin/garden/seeds/_components/plants-panel";
import { SeedBoxPanel } from "@/app/(admin)/admin/garden/seeds/_components/seed-box-panel";
import { StatusLine } from "@/app/(admin)/admin/pastures/_components/land-kit";
import { useRecords } from "@/lib/local/use-records";

/**
 * Seed (spec §5.5, §7 `/admin/garden/seeds`).
 *
 * The number that earns a line at the top of this screen is the stale one. Everything
 * else here is a list somebody browses in January; "nine of these want a
 * germination test before you count on them" is the fact that changes what
 * gets ordered, and it is invisible unless something works it out — a packet
 * does not look two years old.
 *
 * Every read happens once here and goes down as props. Two panels each opening
 * their own live query over `varieties` would redraw out of step, and the crop
 * named on a seed card would disagree with the catalog that produced it.
 */

export function SeedsScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: crops, loading: cropsLoading } = useRecords<Crop>("crops", query);
  const { records: varieties, loading: varietiesLoading } = useRecords<Variety>("varieties", query);
  const { records: seed, loading: seedLoading } = useRecords<SeedInventory>("seedInventory", query);
  // Only so the catalog can say what a variety's deletion would run into
  // (§4.5 clause 3) — a variety in the ground is not one you can quietly drop.
  const { records: plantings } = useRecords<Planting>("plantings", query);
  const { records: planned } = useRecords<PlannedPlanting>("plannedPlantings", query);

  // Ideas first: a garden starts as a list of what somebody would like to
  // grow, long before there is a packet of anything.
  const [tab, setTab] = useState("catalog");

  const now = new Date();
  // Counted by plant, as the box lists them (GARDEN-R22).
  const stale = new Set(
    seed
      .filter((entry) => entry.quantity !== 0 && isStaleSeed(entry, now))
      .map((entry) => entry.varietyId),
  );
  const withSeed = new Set(seed.map((entry) => entry.varietyId));
  // What four tiles used to say, as facts beside the title — kept short, so
  // a big seed box does not push the line past a fact into an explanation.
  // Counted as the list counts them: every plant, and a crop with none under it.
  const ideas =
    varieties.length +
    crops.filter((crop) => !varieties.some((variety) => variety.cropId === crop.id)).length;
  const facts =
    ideas === 0
      ? "Jot down anything you might grow — no seeds needed"
      : [
          `${ideas} idea${ideas === 1 ? "" : "s"}`,
          withSeed.size === 0 ? "no seeds yet" : `seeds for ${withSeed.size}`,
        ].join(" · ");

  return (
    <PageBody>
      <PageHeader eyebrow="Garden" title="Seeds" subtitle={facts} />

      {/* The stale count earns its line everywhere but the box, which says
          it again with the packets beside it. */}
      {stale.size === 0 || tab === "box" ? null : (
        <StatusLine tone="danger">
          {stale.size} worth a germination test.{" "}
          <button
            type="button"
            onClick={() => setTab("box")}
            className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
          >
            See the seeds
          </button>
        </StatusLine>
      )}

      <Tabs
        label="Seeds"
        activeTab={tab}
        onTabChange={setTab}
        tabs={[
          { id: "catalog", label: "Ideas" },
          { id: "box", label: "Seeds I have" },
        ]}
      >
        {(active) =>
          active === "box" ? (
            <SeedBoxPanel
              seed={seed}
              varieties={varieties}
              crops={crops}
              loading={seedLoading || varietiesLoading}
              propertyId={propertyId}
              actorId={actorId}
              onNeedsCatalog={() => setTab("catalog")}
            />
          ) : (
            <PlantsPanel
              crops={crops}
              varieties={varieties}
              seed={seed}
              plantings={plantings}
              planned={planned}
              loading={cropsLoading || varietiesLoading}
              propertyId={propertyId}
              actorId={actorId}
            />
          )
        }
      </Tabs>
    </PageBody>
  );
}
