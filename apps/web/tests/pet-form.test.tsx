import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * The pet form (Eli, 2026-12-16): every pet has a color, a dog can wear a
 * collar, and the form says what it is adding.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const stored = vi.hoisted(() => ({ writes: [] as Record<string, unknown>[] }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: () => ({ records: [], loading: false }),
  useStoresReady: () => true,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      stored.writes.push(input);
      return { ok: true, value: input };
    },
    update: async (_id: string, patch: Record<string, unknown>) => {
      stored.writes.push(patch);
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { PetEditor } = await import("../app/(admin)/admin/pets/_components/pet-panel.js");

const DOG = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5D01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
  species: "dog",
  name: "Biscuit",
  sex: "male",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
} as unknown as Animal;

function editor(pet: Animal | undefined, species?: "dog" | "cat" | "reptile") {
  render(
    <ToastProvider>
      <ConfirmProvider>
        <PetEditor
          pet={pet}
          {...(species === undefined ? {} : { species })}
          health={[]}
          plans={[]}
          propertyId={PROPERTY}
          actorId={ACTOR}
          onClose={() => {}}
        />
      </ConfirmProvider>
    </ToastProvider>,
  );
  return screen.getByRole("dialog");
}

beforeEach(() => {
  stored.writes = [];
});

describe("the pet form", () => {
  it("says what it is adding: the Cats page adds a cat", () => {
    const dialog = editor(undefined, "cat");
    expect(within(dialog).getByRole("heading", { name: "Add a cat" })).toBeTruthy();
    // No collar on a cat.
    expect(within(dialog).queryByRole("group", { name: "Collar" })).toBeNull();
  });

  it("asks for a color before it saves", async () => {
    const user = userEvent.setup();
    const dialog = editor(DOG);

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(stored.writes).toEqual([]);
    expect(within(dialog).getByText(/Say their color/)).toBeTruthy();

    // Answered, the ask goes.
    await user.type(within(dialog).getByLabelText(/^Color/), "black");
    expect(within(dialog).queryByText(/Say their color/)).toBeNull();
  });

  it("saves a dog's color and collar", async () => {
    const user = userEvent.setup();
    const dialog = editor(DOG);

    await user.type(within(dialog).getByLabelText(/^Color/), "brindle");
    const collar = within(dialog).getByRole("group", { name: "Collar" });
    await user.click(within(collar).getByRole("button", { name: "Red" }));
    expect(within(collar).getByText("Red collar.")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(stored.writes.at(-1)).toMatchObject({ color: "brindle", collarColor: "red" });
  });

  it("drops the collar when a dog is switched to a cat", async () => {
    const user = userEvent.setup();
    const dialog = editor({ ...DOG, color: "black", collarColor: "blue" } as Animal);

    await user.selectOptions(within(dialog).getByLabelText("Species"), "cat");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    const patch = stored.writes.at(-1) ?? {};
    expect(patch).toHaveProperty("collarColor", undefined);
    expect(patch).toMatchObject({ species: "cat", color: "black" });
  });

  it("puts its face beside the color, with the collar on", async () => {
    const user = userEvent.setup();
    const dialog = editor({ ...DOG, color: "black", collarColor: "blue" } as Animal);

    expect(dialog.querySelector("[data-face] [data-collar='blue']")).not.toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Blue" }));
    expect(dialog.querySelector("[data-face] [data-collar]")).toBeNull();
  });
});
