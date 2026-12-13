import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * The animal editor's Horns choice is written to the cattle profile's
 * `hornStatus` and nowhere else: the kernel `Animal.horns` is no longer written
 * by the editor, so the one source for horns stays the profile.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;

const writes = vi.hoisted(() => [] as unknown[][]);
const data = vi.hoisted(() => ({ profiles: [] as unknown[] }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) =>
    store === "cattleProfiles"
      ? { records: data.profiles, loading: false }
      : { records: [], loading: false },
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (value: unknown) => {
      writes.push([store, "create", value]);
      return { ok: true, value: { id: "NEW", ...(value as object) } };
    },
    update: async (id: string, value: unknown) => {
      writes.push([store, "update", id, value]);
      return { ok: true, value: {} };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { AnimalEditor } = await import("../app/_components/animal-editor.js");

// A cow whose horns were recorded only on the old kernel field, which is still
// the case for rows that were never given a profile value.
const cow = {
  id: COW,
  species: "cattle",
  ownership: "own",
  status: "active",
  tagNumber: "6001",
  color: "Black",
  sex: "female",
  horns: "polled",
  safetyLevel: 1,
  photoKeys: [],
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  propertyId: PROPERTY,
} as unknown as Animal;

beforeEach(() => {
  writes.length = 0;
  data.profiles = [
    { id: "PROFILE", animalId: COW, breedComposition: [], registrations: [], geneticTests: [] },
  ];
});

function view() {
  return render(
    <ToastProvider>
      <AnimalEditor
        animal={cow}
        animals={[cow]}
        propertyId={PROPERTY}
        actorId={ACTOR}
        onSaved={() => {}}
        onCancel={() => {}}
      />
    </ToastProvider>,
  );
}

describe("the editor's Horns choice", () => {
  it("starts on the horns the cow already has, from the old field", () => {
    view();
    expect(screen.getByLabelText(/^Horns/)).toHaveValue("polled");
  });

  it("writes a changed choice to the cattle profile's hornStatus, not the animal", async () => {
    const user = userEvent.setup();
    view();

    await user.selectOptions(screen.getByLabelText(/^Horns/), "horned");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(writes.some(([, kind]) => kind === "update")).toBe(true));
    const animalWrite = writes.find(([store]) => store === "animals");
    expect(animalWrite).toBeDefined();
    expect(animalWrite?.[3]).not.toHaveProperty("horns");
    expect(writes).toContainEqual([
      "cattleProfiles",
      "update",
      "PROFILE",
      { hornStatus: "horned" },
    ]);
  });

  it("leaves the profile alone when the horns were not touched", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(writes.some(([store]) => store === "animals")).toBe(true));
    expect(writes.some(([store]) => store === "cattleProfiles")).toBe(false);
  });
});

describe("recording a death (decision 99)", () => {
  const animalWrites = () => writes.filter(([store]) => store === "animals");

  it("asks once, in place, before it saves, and Go back writes nothing", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("radio", { name: "Died" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    // By what she goes by: this cow has a tag and no name.
    expect(screen.getByText(/^Record that 6001 died\?/)).toBeInTheDocument();
    expect(animalWrites()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.queryByText(/^Record that/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(animalWrites()).toEqual([]);
  });

  it("saves the death on the second tap", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("radio", { name: "Died" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Record death" }));

    await waitFor(() =>
      expect(animalWrites().at(-1)).toMatchObject([
        "animals",
        "update",
        COW,
        { status: "deceased" },
      ]),
    );
  });

  it("drops the question when she is changed again, and asks nothing for any other place", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("radio", { name: "Died" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("radio", { name: "Sold" }));

    expect(screen.queryByText(/^Record that/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(animalWrites().at(-1)).toMatchObject(["animals", "update", COW, { status: "sold" }]),
    );
  });
});
