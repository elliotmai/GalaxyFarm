"use client";

import { useRouter } from "next/navigation";

import { PageBody, PageHeader, Section } from "@galaxy-farm/ui";
import type { Property, Ulid } from "@galaxy-farm/core";
import {
  frostDatesFor,
  type Crop,
  type PlannedPlanting,
  type Planting,
  type Variety,
} from "@galaxy-farm/module-garden";

import { formatDate } from "@/app/(admin)/admin/garden/_components/labels";
import { UpNextPanel } from "@/app/(admin)/admin/garden/plantings/_components/up-next-panel";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Garden today (spec §5.5, §7 `/admin/garden`).
 *
 * The jobs for the next fortnight, drawn by the same panel the plantings tab
 * uses, so the two cannot disagree. Each job's button opens its answer on the
 * section that holds it: a planting or a sowing hands over by address, the
 * plan by its tab.
 */
export function GardenTodayScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const router = useRouter();
  const query = { propertyId };
  const { records: plantings, loading } = useRecords<Planting>("plantings", query);
  const { records: planned } = useRecords<PlannedPlanting>("plannedPlantings", query);
  const { records: varieties } = useRecords<Variety>("varieties", query);
  const { records: crops } = useRecords<Crop>("crops", query);
  const { records: properties } = useRecords<Property>("properties", query);
  const property = properties.find((held) => held.id === propertyId) ?? properties[0];
  const frost =
    property === undefined
      ? undefined
      : frostDatesFor(property.growingZone, new Date().getFullYear(), property);

  const inGround = plantings.filter(
    (planting) => planting.status === "growing" || planting.status === "harvesting",
  ).length;

  if (loading) return <RecordsWait label="Loading the garden…" />;

  return (
    <PageBody>
      <PageHeader eyebrow="Garden" title="Today" subtitle={`${inGround} in the ground`} />

      <UpNextPanel
        planned={planned}
        plantings={plantings}
        varieties={varieties}
        crops={crops}
        frost={frost}
        propertyId={propertyId}
        actorId={actorId}
        onOpenPlan={() => router.push("/admin/garden/plantings?tab=plan")}
        onPlantOut={(planting) =>
          router.push(`/admin/garden/plantings?planting=${encodeURIComponent(planting.id)}`)
        }
        onRecordSowing={(varietyId) =>
          router.push(`/admin/garden/plantings?variety=${encodeURIComponent(varietyId)}`)
        }
      />

      <Section title="Frost dates">
        {frost === undefined ? (
          <p className="text-muted">Set the property&rsquo;s growing zone to see frost dates.</p>
        ) : (
          <p className="text-sm text-ink">
            Last spring frost {formatDate(frost.lastSpringFrost)} · first fall frost{" "}
            {formatDate(frost.firstFallFrost)} · {frost.growingDays} growing days
          </p>
        )}
      </Section>
    </PageBody>
  );
}
