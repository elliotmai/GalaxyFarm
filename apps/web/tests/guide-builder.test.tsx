import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import type { CareGuide } from "@galaxy-farm/module-housesitting";

/**
 * The owner's own line on the guide (PETS-R26): what a sitter may spend at
 * the vet without ringing first. Optional, in dollars, stored in cents, and
 * taken off again by blanking it.
 */

const saved = vi.hoisted(() => ({ updates: [] as Record<string, unknown>[] }));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => ({ ok: true, value: input }),
    update: async (_id: string, patch: Record<string, unknown>) => {
      saved.updates.push(patch);
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { GuideBuilder } =
  await import("../app/(admin)/admin/housesitter/_components/guide-builder.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const AT = new Date("2026-12-12T09:00:00Z");

const guide: CareGuide = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5G01" as Ulid,
  propertyId: PROPERTY,
  createdAt: AT,
  updatedAt: AT,
  title: "While we are away",
  includes: ["pets"],
  active: true,
};

async function openGuide(chosen: CareGuide) {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ConfirmProvider>
        <GuideBuilder
          guides={[chosen]}
          sections={[]}
          chosen={chosen}
          onChoose={() => {}}
          counts={{ pets: 1 }}
          loading={false}
          propertyId={PROPERTY}
          actorId={ACTOR}
        />
      </ConfirmProvider>
    </ToastProvider>,
  );
  await user.click(screen.getByRole("button", { name: /While we are away/ }));
  const dialog = screen.getByRole("dialog");
  return { user, dialog, limit: within(dialog).getByLabelText(/^Emergency vet limit/) };
}

beforeEach(() => {
  saved.updates = [];
});

describe("the sitter's emergency limit on the guide", () => {
  it("starts blank and saves dollars as whole cents", async () => {
    const { user, dialog, limit } = await openGuide(guide);
    expect(limit).toHaveValue("");

    await user.type(limit, "$1,250.50");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(saved.updates).toHaveLength(1);
    expect(saved.updates[0]).toMatchObject({ emergencyLimit: { cents: 125050 } });
  });

  it("offers no equipment quirks box, since it cannot be used yet", async () => {
    await openGuide(guide);

    expect(screen.getByText("What goes in the guide")).toBeInTheDocument();
    expect(screen.queryByText("Equipment quirks")).toBeNull();
    expect(screen.queryByText("Not available yet")).toBeNull();
  });

  it("refuses something that is not an amount, on the field, and writes nothing", async () => {
    const { user, dialog, limit } = await openGuide(guide);

    await user.type(limit, "a few hundred");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(
      within(dialog).getByText("Type an amount in dollars, like 500, or leave it blank."),
    ).toBeInTheDocument();
    expect(saved.updates).toEqual([]);
  });

  it.each([
    ["1,250", 125000],
    [".50", 50],
    ["500.", 50000],
    ["$ 2,000.5", 200050],
  ])("reads %s as an amount", async (typed, cents) => {
    const { user, dialog, limit } = await openGuide(guide);

    await user.type(limit, typed);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(saved.updates).toEqual([expect.objectContaining({ emergencyLimit: { cents } })]);
  });

  // "12,50" is a slip for 12.50: dropping the comma would save $1,250.
  it.each(["$", "1e3", "0x1F", "-5", "0", "12.345", "12,50", "1,2,5", "1,0000", ",500", "."])(
    "refuses %s over a limit on file, and leaves that limit alone",
    async (typed) => {
      const { user, dialog, limit } = await openGuide({
        ...guide,
        emergencyLimit: { cents: 50000 },
      });

      await user.clear(limit);
      await user.type(limit, typed);
      await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

      expect(
        within(dialog).getByText("Type an amount in dollars, like 500, or leave it blank."),
      ).toBeInTheDocument();
      expect(saved.updates).toEqual([]);
    },
  );

  it("shows the limit on file and takes it off when blanked", async () => {
    const { user, dialog, limit } = await openGuide({
      ...guide,
      emergencyLimit: { cents: 50000 },
    });
    expect(limit).toHaveValue("500");

    await user.clear(limit);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(saved.updates).toHaveLength(1);
    expect("emergencyLimit" in (saved.updates[0] ?? {})).toBe(true);
    expect(saved.updates[0]?.["emergencyLimit"]).toBeUndefined();
  });
});
