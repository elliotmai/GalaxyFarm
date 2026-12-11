import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import type { CattleProfile } from "@galaxy-farm/module-cattle";

/**
 * Setting a lab result (spec §5.2).
 *
 * Recording one took the whole app down with "Application error: a client-side
 * exception has occurred". The result saved fine; what could not survive was
 * reading it back. A hair card lives inside one JSON column, the sync
 * transport only revived timestamps in columns of their own, and so the card
 * came back from the server with `testedOn` as a string — which this panel
 * formatted, and React answers a render that throws by unmounting everything.
 *
 * The transport is fixed and devices re-read what they hold, but a card
 * written by an older build is still on somebody's phone. So the panel is
 * asserted against both shapes: what a device stores now, and what one that
 * has not caught up still has.
 */

const saved = vi.hoisted(() => ({ writes: [] as Record<string, unknown>[] }));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      saved.writes.push(input);
      return { ok: true, value: input };
    },
    update: async (_id: string, patch: Record<string, unknown>) => {
      saved.writes.push(patch);
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { GeneticsPanel } =
  await import("../app/(admin)/admin/cattle/[id]/_components/genetics-panel.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const ANIMAL = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;

/** `testedOn` is deliberately untyped: the point is what arrives, not what should. */
function profile(testedOn: unknown): CattleProfile {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    animalId: ANIMAL,
    breedComposition: [],
    registrations: [],
    geneticTests: [{ defect: "TH", status: "free", testedOn, lab: "Neogen" }],
  } as unknown as CattleProfile;
}

function panel(record: CattleProfile | undefined) {
  return (
    <ToastProvider>
      <GeneticsPanel
        profile={record}
        animalId={ANIMAL}
        profiles={record === undefined ? [] : [record]}
        outsiders={[]}
        propertyId={PROPERTY}
        actorId={ACTOR}
      />
    </ToastProvider>
  );
}

function view(record: CattleProfile | undefined) {
  return render(panel(record));
}

/** The profile as it reads once the last write has landed on the device. */
function landed(record: CattleProfile): CattleProfile {
  return { ...record, ...saved.writes.at(-1) } as CattleProfile;
}

beforeEach(() => {
  saved.writes = [];
});

describe("the genetics panel", () => {
  it("shows a card the device wrote itself", () => {
    view(profile(new Date("2026-05-01T00:00:00.000Z")));

    expect(screen.getByText(/tested .* · Neogen/)).toBeTruthy();
  });

  it("shows one that came back from the server as a string", () => {
    // This threw where it stood: `testedOn.toLocaleDateString is not a
    // function`, mid-render, which unmounts the app rather than the row.
    view(profile("2026-05-01T00:00:00.000Z"));

    expect(screen.getByText(/tested .* · Neogen/)).toBeTruthy();
  });

  it("still shows the card when the date cannot be read at all", () => {
    // The lab and the status are the result. A date nobody can parse is worth
    // less than the panel staying up.
    view(profile("whenever"));

    // The lab still reads, and no date is claimed beside it.
    expect(screen.getAllByText(/Neogen/).length).toBeGreaterThan(1);
    expect(document.body.textContent).not.toContain("· tested");
  });

  it("records a result against an animal with no profile yet", async () => {
    const user = userEvent.setup();
    view(undefined);

    const [first] = screen.getAllByRole("combobox");
    await user.selectOptions(first as HTMLElement, "carrier");

    const written = saved.writes[0]?.["geneticTests"] as { status: string; testedOn: Date }[];
    expect(written?.[0]?.status).toBe("carrier");
    expect(written?.[0]?.testedOn).toBeInstanceOf(Date);
  });

  it("Undo puts back the TH result a status change replaced", async () => {
    const user = userEvent.setup();
    const record = profile(new Date("2026-05-01T00:00:00.000Z"));
    const { rerender } = view(record);

    await user.selectOptions(screen.getByRole("combobox", { name: "TH status" }), "carrier");
    rerender(panel(landed(record)));
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(saved.writes.at(-1)?.["geneticTests"]).toEqual(record.geneticTests);
  });

  it("Undo clears a coat allele that was just changed and leaves the other locus", async () => {
    const user = userEvent.setup();
    const record = {
      ...profile(new Date("2026-05-01T00:00:00.000Z")),
      coatGenotype: { extension: ["E", "e"], roan: ["r", "r"] },
    } as unknown as CattleProfile;
    const { rerender } = view(record);

    await user.selectOptions(screen.getByRole("combobox", { name: "Extension" }), "ED");
    expect(saved.writes.at(-1)?.["coatGenotype"]).toMatchObject({ extension: ["ED", "e"] });
    rerender(panel(landed(record)));

    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(saved.writes.at(-1)?.["coatGenotype"]).toMatchObject({
      extension: ["E", "e"],
      roan: ["r", "r"],
    });
  });

  it("Undo does not put back a TH result that a newer one has replaced", async () => {
    const user = userEvent.setup();
    const record = profile(new Date("2026-05-01T00:00:00.000Z"));
    const { rerender } = view(record);

    await user.selectOptions(screen.getByRole("combobox", { name: "TH status" }), "carrier");
    const [carrierUndo] = screen.getAllByRole("button", { name: "Undo" });
    const afterCarrier = landed(record);
    rerender(panel(afterCarrier));
    await user.selectOptions(screen.getByRole("combobox", { name: "TH status" }), "affected");
    rerender(panel(landed(afterCarrier)));
    const writes = saved.writes.length;

    await user.click(carrierUndo as HTMLElement);

    expect(saved.writes.length).toBe(writes);
    expect(screen.getByText("Changed since, not undone")).toBeTruthy();
  });
});
