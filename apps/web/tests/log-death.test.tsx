import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import type { SavedSummary } from "../app/(admin)/admin/log/_components/log-parts.js";

/**
 * Log > Death (audit A15).
 *
 * "Whole House 4" then "Record death for 4" used to mark four pets dead in two
 * taps, with nothing to take it back. Held down here: nothing is written until
 * a sheet that names the animals is confirmed, and Undo puts each one back as
 * it was.
 */

const writes = vi.hoisted(() => [] as { id: string; patch: Record<string, unknown> }[]);

vi.mock("@/lib/local/use-animal-label", async () => {
  const { labelerFor } = await import("@galaxy-farm/core");
  return { useAnimalLabel: () => labelerFor([]) };
});

// The chores and feedings that end with an animal have their own test
// (end-care.test.ts); here there are none to offer.
vi.mock("@/lib/end-care", () => ({
  careWords: () => undefined,
  useEndCare: () => ({
    find: () => ({ chores: [], plans: [] }),
    end: async () => ({ ok: true, undo: async () => {} }),
  }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    update: async (id: string, patch: Record<string, unknown>) => {
      writes.push({ id, patch });
      return { ok: true, value: patch };
    },
  }),
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { DeathDetails } = await import("../app/(admin)/admin/log/_components/death-details.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const pet = (n: number, name: string, status: Animal["status"] = "active") =>
  ({
    id: `01ARZ3NDEKTSV4RRFFQ69G5D0${n}` as Ulid,
    propertyId: PROPERTY,
    species: "cat",
    name,
    status,
  }) as Animal;

const HALSEY = pet(1, "Halsey");
const MOSS = pet(2, "Moss", "retired");

function open(animals: readonly Animal[]) {
  const saved: SavedSummary[] = [];
  render(
    <ToastProvider>
      <DeathDetails
        propertyId={PROPERTY}
        actorId={ACTOR}
        kind="death"
        onKind={() => {}}
        animals={animals}
        onSaved={(summary) => saved.push(summary)}
      />
    </ToastProvider>,
  );
  return saved;
}

beforeEach(() => {
  writes.length = 0;
});

describe("recording a death", () => {
  it("writes nothing until a sheet naming the animal is confirmed", async () => {
    const user = userEvent.setup();
    const saved = open([HALSEY]);

    await user.click(screen.getByRole("button", { name: "Record death" }));

    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("heading")).toHaveTextContent(
      /^Record that Halsey died on \w+ \d+\?$/,
    );
    expect(writes).toHaveLength(0);

    await user.click(within(sheet).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes).toHaveLength(0);
    expect(saved).toHaveLength(0);
  });

  it("names every animal of a group before recording for all of them", async () => {
    const user = userEvent.setup();
    const saved = open([HALSEY, MOSS]);

    await user.click(screen.getByRole("button", { name: "Record death for 2 animals" }));
    const sheet = screen.getByRole("dialog");
    expect(
      within(sheet)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Halsey", "Moss"]);

    await user.click(within(sheet).getByRole("button", { name: "Record death for 2 animals" }));

    expect(writes.map((write) => write.patch["status"])).toEqual(["deceased", "deceased"]);
    expect(saved[0]?.headline).toBe("Recorded for 2 animals");
    expect(saved[0]?.detail).toMatch(
      /^Died \w+ \d+, \d{4}\. Each one's page keeps every record\.$/,
    );
  });

  it("puts each animal back as it was, from the Undo in the toast", async () => {
    const user = userEvent.setup();
    const saved = open([HALSEY, MOSS]);

    await user.click(screen.getByRole("button", { name: "Record death for 2 animals" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Record death for 2 animals",
      }),
    );
    writes.length = 0;

    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(writes).toEqual([
      { id: HALSEY.id, patch: { status: "active", diedOn: undefined, causeOfDeath: undefined } },
      { id: MOSS.id, patch: { status: "retired", diedOn: undefined, causeOfDeath: undefined } },
    ]);
    expect(saved.at(-1)?.headline).toBe("Taken back");
  });
});
