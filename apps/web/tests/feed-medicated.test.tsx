import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

/**
 * A medicated feed says so on its record (POULTRY-R28): the flag, the days
 * its tag holds eggs, and "not for laying hens". Asked only of a feed the
 * birds eat.
 */

const stored = vi.hoisted(() => ({
  writes: [] as { kind: string; value: Record<string, unknown> }[],
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      stored.writes.push({ kind: "create", value: input });
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5NEW", ...input } };
    },
    update: async (_id: string, patch: Record<string, unknown>) => {
      stored.writes.push({ kind: "update", value: patch });
      return { ok: true, value: patch };
    },
  }),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: () => ({ records: [], loading: false }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { TypeForm } = await import("../app/(admin)/admin/feed/_components/feed-forms.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const STARTER = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5T01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date(),
  updatedAt: new Date(),
  name: "Chick starter",
  category: "starter_feed",
  unit: "bag",
  reorderLeadDays: 7,
  active: true,
  medicated: true,
  eggWithdrawalDays: 5,
  notForLayers: true,
} as FeedType;

function view(editing?: FeedType) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <TypeForm editing={editing} propertyId={PROPERTY} actorId={ACTOR} onClose={() => {}} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.writes = [];
});

describe("a medicated feed", () => {
  it("is not asked about for a feed the birds do not eat", async () => {
    const user = userEvent.setup();
    view();
    // A new feed starts as hay.
    expect(screen.queryByLabelText(/Medicated/)).toBeNull();

    await user.selectOptions(screen.getByLabelText(/Category/), "starter_feed");
    expect(screen.getByLabelText(/Medicated/)).toBeTruthy();
    // The tag's two facts only once it is ticked.
    expect(screen.queryByLabelText(/Egg withdrawal/)).toBeNull();
    expect(screen.queryByLabelText(/Not for laying hens/)).toBeNull();
  });

  it("saves the flag, the tag's days and the laying-hen warning", async () => {
    const user = userEvent.setup();
    view();
    await user.type(screen.getByLabelText(/^Name/), "Chick starter");
    await user.selectOptions(screen.getByLabelText(/Category/), "starter_feed");
    await user.click(screen.getByLabelText(/Medicated/));
    await user.type(screen.getByLabelText(/Egg withdrawal/), "5");
    await user.click(screen.getByLabelText(/Not for laying hens/));
    await user.click(screen.getByRole("button", { name: "Add feed" }));

    expect(stored.writes).toHaveLength(1);
    expect(stored.writes[0]?.value).toMatchObject({
      name: "Chick starter",
      medicated: true,
      eggWithdrawalDays: 5,
      notForLayers: true,
    });
  });

  it("opens with what is on file, and clears all three when Medicated is unticked", async () => {
    const user = userEvent.setup();
    view(STARTER);
    expect((screen.getByLabelText(/Medicated/) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText(/Egg withdrawal/) as HTMLInputElement).value).toBe("5");
    expect((screen.getByLabelText(/Not for laying hens/) as HTMLInputElement).checked).toBe(true);

    await user.click(screen.getByLabelText(/Medicated/));
    await user.click(screen.getByRole("button", { name: "Save feed" }));

    const patch = stored.writes[0]?.value as Record<string, unknown>;
    for (const key of ["medicated", "eggWithdrawalDays", "notForLayers"]) {
      // Present and empty: that is what clears the column.
      expect(key in patch).toBe(true);
      expect(patch[key]).toBeUndefined();
    }
  });

  it("drops them when the feed is filed as one the birds do not eat", async () => {
    const user = userEvent.setup();
    view(STARTER);
    await user.selectOptions(screen.getByLabelText(/Category/), "hay");
    await user.click(screen.getByRole("button", { name: "Save feed" }));

    expect(stored.writes[0]?.value["medicated"]).toBeUndefined();
    expect(stored.writes[0]?.value["notForLayers"]).toBeUndefined();
  });
});
