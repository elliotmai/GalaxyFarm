import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * Her official numbers on her page (CATTLE-R8, AI-R23): what is on file, the
 * flag when the federal rule reaches her and no official eartag is written
 * down, and the add, change and take-off, which asks first.
 */

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  updates: [] as Record<string, unknown>[],
  refuse: undefined as string | undefined,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    update: async (_id: string, patch: Record<string, unknown>) => {
      if (stored.refuse !== undefined) {
        return {
          ok: false,
          error: {
            kind: "validation",
            issues: [{ path: ["identifiers"], message: stored.refuse }],
          },
        };
      }
      stored.updates.push(patch);
      return { ok: true, value: patch };
    },
  }),
}));

const { OfficialIdSection } =
  await import("../app/(admin)/admin/cattle/[id]/_components/official-id-section.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;

/** An intact cow well past 18 months, with nothing official on file. */
function juniper(over: Partial<Animal> = {}): Animal {
  return {
    id: COW,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    species: "cattle",
    name: "Juniper",
    sex: "female",
    dob: new Date(2022, 2, 1, 12),
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...over,
  } as Animal;
}

function view(animal: Animal) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <OfficialIdSection animal={animal} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.current = {};
  stored.updates = [];
  stored.refuse = undefined;
});

describe("official ID on her page", () => {
  it("flags an intact cow of 18 months or more with no official eartag, and says why", () => {
    view(juniper());

    expect(screen.getByText("No official eartag on file")).toBeTruthy();
    expect(screen.getByText(/Intact cattle 18 months or older need one/)).toBeTruthy();
  });

  it("flags a shown calf at any age", () => {
    const calf = juniper({ dob: new Date(2026, 3, 1, 12), sex: "steer" });
    stored.current = {
      programEnrollments: [{ id: "e1", animalId: COW, active: true, startDate: new Date() }],
    };
    view(calf);

    // A steer is "he", here as on the rest of the section.
    expect(screen.getByText(/^He is on the show string/)).toBeTruthy();
  });

  it("says nothing is recorded, with no flag, for a young heifer", () => {
    view(juniper({ dob: new Date(2026, 3, 1, 12) }));

    expect(screen.queryByText("No official eartag on file")).toBeNull();
    expect(screen.getByText("No official numbers recorded.")).toBeTruthy();
  });

  it("adds the official eartag with the day it was read off her", async () => {
    const user = userEvent.setup();
    view(juniper());

    await user.click(screen.getByRole("button", { name: "Add official ID" }));
    const panel = screen.getByRole("dialog");
    expect((within(panel).getByLabelText("Which") as HTMLSelectElement).value).toBe(
      "official_eartag",
    );
    await user.type(within(panel).getByLabelText(/^Number/), "840003123456789");
    await user.type(within(panel).getByLabelText(/^Checked against her on/), "2026-12-03");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const written = stored.updates[0]?.["identifiers"] as { checkedOn?: Date }[];
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ kind: "official_eartag", value: "840003123456789" });
    expect(written[0]?.checkedOn?.getDate()).toBe(3);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("warns about an 840 number with a digit missing, without refusing it", async () => {
    const user = userEvent.setup();
    view(juniper());

    await user.click(screen.getByRole("button", { name: "Add official ID" }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/^Number/), "84000312345678");
    expect(within(panel).getByText("An 840 tag has 15 digits. This has 14.")).toBeTruthy();

    await user.click(within(panel).getByRole("button", { name: "Save" }));
    expect(stored.updates).toHaveLength(1);
  });

  it("shows what is on file and whether it has been checked, with no flag", () => {
    view(
      juniper({
        identifiers: [
          {
            kind: "official_eartag",
            value: "840003123456789",
            checkedOn: new Date(2026, 11, 3, 12),
          },
          { kind: "tattoo", value: "K12" },
        ],
      }),
    );

    expect(screen.queryByText("No official eartag on file")).toBeNull();
    expect(screen.getByText("840003123456789")).toBeTruthy();
    expect(screen.getByText("Checked against her Dec 3, 2026")).toBeTruthy();
    expect(screen.getByText("Not checked against her yet")).toBeTruthy();
  });

  it("offers only the kinds she does not have, and no Add once she has all three", async () => {
    const user = userEvent.setup();
    const { unmount } = view(
      juniper({ identifiers: [{ kind: "official_eartag", value: "840003123456789" }] }),
    );

    await user.click(screen.getByRole("button", { name: "Add official ID" }));
    const options = within(screen.getByLabelText("Which")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Calfhood vaccination tag",
      "Tattoo",
    ]);
    // The hint fits a steer or a bull as well as a cow.
    expect(screen.getByText("The orange tag from the brucellosis vaccination.")).toBeTruthy();
    unmount();

    view(
      juniper({
        identifiers: [
          { kind: "official_eartag", value: "840003123456789" },
          { kind: "calfhood_tag", value: "64VAB1234" },
          { kind: "tattoo", value: "K12" },
        ],
      }),
    );
    expect(screen.queryByRole("button", { name: "Add official ID" })).toBeNull();
  });

  it("asks before taking one off, naming the number, and writes nothing until told", async () => {
    const user = userEvent.setup();
    const before = [
      { kind: "official_eartag", value: "840003123456789" },
      { kind: "tattoo", value: "K12" },
    ] as const;
    view(juniper({ identifiers: before }));

    await user.click(screen.getByRole("button", { name: "Edit Tattoo K12" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Take off" }));

    const asking = (await screen.findByRole("heading", { name: "Take off tattoo K12?" })).closest(
      "dialog",
    ) as HTMLElement;
    expect(stored.updates).toEqual([]);

    await user.click(within(asking).getByRole("button", { name: "Cancel" }));
    expect(stored.updates).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Take off" }));
    const again = (await screen.findByRole("heading", { name: "Take off tattoo K12?" })).closest(
      "dialog",
    ) as HTMLElement;
    await user.click(within(again).getByRole("button", { name: "Take off" }));

    await waitFor(() => expect(stored.updates[0]?.["identifiers"]).toEqual([before[0]]));
  });

  it("drops the day it was checked when the number is typed over", async () => {
    const user = userEvent.setup();
    view(
      juniper({
        identifiers: [{ kind: "tattoo", value: "K12", checkedOn: new Date(2026, 11, 3, 12) }],
      }),
    );

    await user.click(screen.getByRole("button", { name: "Edit Tattoo K12" }));
    const panel = screen.getByRole("dialog");
    const day = within(panel).getByLabelText(/^Checked against her on/) as HTMLInputElement;
    expect(day.value).toBe("2026-12-03");

    await user.type(within(panel).getByLabelText(/^Number/), "9");
    expect(day.value).toBe("");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    expect(stored.updates[0]?.["identifiers"]).toEqual([{ kind: "tattoo", value: "K129" }]);
  });

  it("keeps the day it was checked when only the day or nothing changes", async () => {
    const user = userEvent.setup();
    view(
      juniper({
        identifiers: [{ kind: "tattoo", value: "K12", checkedOn: new Date(2026, 11, 3, 12) }],
      }),
    );

    await user.click(screen.getByRole("button", { name: "Edit Tattoo K12" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));

    const written = stored.updates[0]?.["identifiers"] as { checkedOn?: Date }[];
    expect(written[0]?.checkedOn?.getDate()).toBe(3);
  });

  it("does not save a blank number, and says a refusal on the field", async () => {
    const user = userEvent.setup();
    view(juniper());

    await user.click(screen.getByRole("button", { name: "Add official ID" }));
    const panel = screen.getByRole("dialog");
    const number = within(panel).getByLabelText(/^Number/) as HTMLInputElement;
    expect(number.required).toBe(true);

    stored.refuse = "One of each kind: change the one that is there";
    await user.type(number, "64ABC1234");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    expect(number.getAttribute("aria-invalid")).toBe("true");
    expect(within(panel).getByText("One of each kind: change the one that is there")).toBeTruthy();
    expect(stored.updates).toEqual([]);
  });
});

describe("a pet's numbers in the same section (PETS-R2)", () => {
  const dog = (over: Partial<Animal> = {}) =>
    juniper({ species: "dog", name: "Biscuit", sex: "male", ...over } as Partial<Animal>);

  it("names the section for a pet and owes nothing, whatever his age", () => {
    view(dog());

    expect(screen.getByRole("heading", { name: "Microchip and tags" })).toBeInTheDocument();
    expect(screen.queryByText("No official eartag on file")).toBeNull();
    expect(screen.getByText("No microchip or tag numbers recorded.")).toBeInTheDocument();
  });

  it("reads what is on file with his pronoun, and offers only what is missing", async () => {
    const user = userEvent.setup();
    view(
      dog({ identifiers: [{ kind: "microchip", value: "985112003456789" }] } as Partial<Animal>),
    );

    expect(screen.getByText("Not checked against him yet")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add microchip or tag" }));
    const dialog = screen.getByRole("dialog");
    expect([...dialog.querySelectorAll("option")].map((option) => option.textContent)).toEqual([
      "Rabies tag",
      "License",
    ]);
    expect(within(dialog).getByLabelText("Checked against him on")).toBeInTheDocument();
  });

  it("stops offering to add once a reptile's one number is on file", () => {
    view(
      dog({
        species: "reptile",
        sex: "unknown",
        identifiers: [{ kind: "microchip", value: "985112003456789" }],
      } as Partial<Animal>),
    );

    expect(screen.getByRole("heading", { name: "Microchip" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add/ })).toBeNull();
  });
});
