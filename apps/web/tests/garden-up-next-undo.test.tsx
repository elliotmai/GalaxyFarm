/**
 * Up next's one-tap writes can be taken back (audit A23): "Started" and
 * "Planted" each write a status and a date, and the toast's Undo puts the
 * planting back as it stood. Made-up plants only.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type * as Garden from "@galaxy-farm/module-garden";
import type { GardenJob, Planting } from "@galaxy-farm/module-garden";

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FAA" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FAB" as Ulid;
const VARIETY = "01ARZ3NDEKTSV4RRFFQ69G5FAC" as Ulid;
const SEEDLING = "01ARZ3NDEKTSV4RRFFQ69G5FAD" as Ulid;
const BED = "01ARZ3NDEKTSV4RRFFQ69G5FAE" as Ulid;

const { jobs, updated } = vi.hoisted(() => ({
  jobs: { current: [] as unknown[] },
  updated: [] as { id: string; patch: Record<string, unknown> }[],
}));

vi.mock("@galaxy-farm/module-garden", async (original) => ({
  ...(await original<typeof Garden>()),
  gardenJobs: () => jobs.current,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    update: async (id: string, patch: Record<string, unknown>) => {
      updated.push({ id, patch });
      return { ok: true, value: {} };
    },
  }),
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { UpNextPanel } =
  await import("../app/(admin)/admin/garden/plantings/_components/up-next-panel.js");

const NOW = new Date(2026, 3, 10, 9);

function job(kind: GardenJob["kind"]): GardenJob {
  return {
    id: `${kind}:${SEEDLING}`,
    kind,
    varietyId: VARIETY,
    plantingId: SEEDLING,
    due: NOW,
    overdue: false,
  };
}

function view(planting: Planting) {
  render(
    <ToastProvider>
      <UpNextPanel
        planned={[]}
        plantings={[planting]}
        varieties={[]}
        crops={[]}
        frost={undefined}
        propertyId={PROPERTY}
        actorId={ACTOR}
        onOpenPlan={() => {}}
        onPlantOut={() => {}}
        onRecordSowing={() => {}}
        now={NOW}
      />
    </ToastProvider>,
  );
}

const seedling = (fields: Partial<Planting>) =>
  ({ id: SEEDLING, propertyId: PROPERTY, varietyId: VARIETY, ...fields }) as Planting;

beforeEach(() => {
  updated.length = 0;
});

describe("Up next: one tap, one Undo", () => {
  it("puts a seedling back indoors when Started is undone", async () => {
    jobs.current = [job("harden_off")];
    const user = userEvent.setup();
    view(seedling({ status: "started" as Planting["status"] }));

    await user.click(screen.getByRole("button", { name: /has gone out to harden off/ }));
    expect(updated[0]?.patch).toMatchObject({ status: "hardening" });

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(updated[1]).toEqual({
      id: SEEDLING,
      patch: { status: "started", hardenedOffOn: undefined },
    });
  });

  it("takes a planting back out of its bed when Planted is undone", async () => {
    jobs.current = [job("plant_out")];
    const hardened = new Date(2026, 3, 3);
    const user = userEvent.setup();
    view(seedling({ status: "hardening", hardenedOffOn: hardened, bedId: BED }));

    await user.click(screen.getByRole("button", { name: /is planted out/ }));
    expect(updated[0]?.patch).toMatchObject({ status: "growing" });

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(updated[1]).toEqual({
      id: SEEDLING,
      patch: { status: "hardening", plantedOn: undefined },
    });
  });
});
