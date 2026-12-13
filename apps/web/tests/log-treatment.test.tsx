import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * Log > Treatment (audit A16).
 *
 * Ten empty fields and "Save for 1 animal" used to write a health record that
 * said nothing. A treatment now needs its product, the button says so while it
 * is off, and a dose is kept with its unit.
 */

const created = vi.hoisted(() => [] as Record<string, unknown>[]);
const stored = vi.hoisted(() => ({ records: {} as Record<string, readonly unknown[]> }));
// Set by a test to make the next save come back refused, as the schema would.
const refused = vi.hoisted(() => ({ error: undefined as unknown }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.records[store] ?? [], loading: false }),
}));
vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      created.push(input);
      if (refused.error !== undefined) return { ok: false, error: refused.error };
      return { ok: true, value: input };
    },
    update: async () => ({ ok: true, value: {} }),
  }),
}));

const { TreatmentDetails } =
  await import("../app/(admin)/admin/log/_components/treatment-details.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COW = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid,
  propertyId: PROPERTY,
  species: "cattle",
  name: "Andromeda",
  status: "active",
} as Animal;

function open(animals: readonly Animal[] = [COW]) {
  const saved: string[] = [];
  render(
    <TreatmentDetails
      propertyId={PROPERTY}
      actorId={"01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid}
      kind="treatment"
      onKind={() => {}}
      animals={animals}
      onSaved={(summary) => saved.push(summary.headline)}
    />,
  );
  return saved;
}

beforeEach(() => {
  created.length = 0;
  stored.records = {};
  refused.error = undefined;
});

/** A treatment already on the device, made up for the test. */
function given(product: string, day: string, extra: Record<string, unknown> = {}) {
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G5H${day.replace(/-/g, "")}${product.length}` as Ulid,
    propertyId: PROPERTY,
    animalId: COW.id,
    type: "vaccination",
    date: new Date(`${day}T12:00:00`),
    product,
    route: "subcutaneous",
    ...extra,
  };
}

describe("a treatment", () => {
  it("cannot be saved blank, and the button says what is missing", () => {
    open();

    const save = screen.getByRole("button", { name: "Save for 1 animal" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription("Say what was given, then save.");
  });

  it("saves once the product is named, with the dose and its unit", async () => {
    const user = userEvent.setup();
    const saved = open();

    await user.type(screen.getByLabelText(/^Product/), "Pyrantel");
    await user.type(screen.getByLabelText(/^Dose, each animal/), "5");
    await user.selectOptions(screen.getByLabelText("Dose unit"), "cc");

    const save = screen.getByRole("button", { name: "Save for 1 animal" });
    expect(save).toBeEnabled();
    await user.click(save);

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      animalId: COW.id,
      product: "Pyrantel",
      dose: { amount: 5, unit: "cc" },
    });
    expect(saved).toEqual(["Saved for 1 animal"]);
  });
});

describe("a pet's treatment from the Log (PETS-R8)", () => {
  const DOG = {
    ...COW,
    id: "01ARZ3NDEKTSV4RRFFQ69G5C02" as Ulid,
    species: "dog",
    name: "Test Dog",
  } as Animal;

  it("asks nothing about withdrawal and never says clear for sale", async () => {
    const user = userEvent.setup();
    open([DOG]);
    await user.click(screen.getByRole("button", { name: "More details" }));
    expect(screen.queryByLabelText(/^Withdrawal/)).toBeNull();
    expect(screen.queryByText(/withdrawal|clear for sale/i)).toBeNull();

    await user.type(screen.getByLabelText(/^Product/), "Test Ointment");
    await user.click(screen.getByRole("button", { name: "Save for 1 animal" }));
    expect(created[0]).toMatchObject({ animalId: DOG.id, product: "Test Ointment" });
    expect(created[0]?.["withdrawalDays"]).toBeUndefined();
  });

  it("still asks when a cow is in the run", async () => {
    const user = userEvent.setup();
    open([DOG, COW]);
    await user.click(screen.getByRole("button", { name: "More details" }));
    expect(screen.getByLabelText(/^Withdrawal/)).toBeTruthy();
  });
});

describe("a treatment's first screen (audit B10)", () => {
  it("puts Product, Dose and When up front and the rest under More details", async () => {
    const user = userEvent.setup();
    open();

    expect(screen.getByLabelText(/^Product/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Dose, each animal/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^When/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Route")).toBeNull();
    expect(screen.queryByLabelText("Given by")).toBeNull();

    await user.click(screen.getByRole("button", { name: "More details" }));
    expect(screen.getByLabelText("Route")).toBeInTheDocument();
    expect(screen.getByLabelText("From the fridge")).toBeInTheDocument();
    expect(screen.getByLabelText("Withdrawal (days)")).toBeInTheDocument();
    expect(screen.getByLabelText("Given by")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toBeInTheDocument();
  });

  it("offers the last products given, newest first, each named once, about five", async () => {
    const user = userEvent.setup();
    stored.records = {
      healthRecords: [
        given("Blackleg 7-way", "2026-11-01"),
        given("Pyrantel", "2026-11-20"),
        given("Blackleg 7-way", "2026-11-25"),
        given("Ivermectin", "2026-10-02"),
        given("Clostridial 8", "2026-09-14"),
        given("Lutalyse", "2026-08-30"),
        given("Vitamin B", "2026-08-01"),
      ],
    };
    open();

    const group = screen.getByRole("group", { name: "Last used products" });
    const names = within(group)
      .getAllByRole("button")
      .map((button) => button.textContent);
    expect(names).toEqual([
      "Blackleg 7-way",
      "Pyrantel",
      "Ivermectin",
      "Clostridial 8",
      "Lutalyse",
    ]);

    await user.click(within(group).getByRole("button", { name: "Pyrantel" }));
    expect(screen.getByLabelText(/^Product/)).toHaveValue("Pyrantel");
    expect(within(group).getByRole("button", { name: "Pyrantel" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows no chips when there is no treatment yet", () => {
    open();
    expect(screen.queryByRole("group", { name: "Last used products" })).toBeNull();
  });

  it("a chip for a bottle since used up saves without a fridge bottle", async () => {
    const user = userEvent.setup();
    stored.records = {
      healthRecords: [
        given("Pyrantel", "2026-11-20", { medInventoryId: "01ARZ3NDEKTSV4RRFFQ69G5M01" }),
      ],
      medInventory: [],
    };
    open();

    await user.click(screen.getByRole("button", { name: "Pyrantel" }));
    await user.click(screen.getByRole("button", { name: "Save for 1 animal" }));
    expect(created[0]?.["medInventoryId"]).toBeUndefined();
  });

  it("opens More details when a save is refused, so the field at fault shows", async () => {
    const user = userEvent.setup();
    refused.error = { kind: "validation", issues: [{ message: "withdrawalDays: too large" }] };
    open();
    expect(screen.queryByLabelText("Withdrawal (days)")).toBeNull();

    await user.type(screen.getByLabelText(/^Product/), "Pyrantel");
    await user.click(screen.getByRole("button", { name: "Save for 1 animal" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Withdrawal (days)")).toBeInTheDocument();
  });
});

describe("the lot on a treatment (CATTLE-R7)", () => {
  const bottle = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5M07" as Ulid,
    propertyId: PROPERTY,
    product: "Draxxin",
    onHand: { amount: 100, unit: "ml" },
    lotNumber: "B7781",
    defaultWithdrawalDays: 18,
  };

  it("is copied off the bottle from the fridge and saved on every animal's record", async () => {
    const user = userEvent.setup();
    stored.records = { medInventory: [bottle] };
    open();

    await user.click(screen.getByRole("button", { name: "More details" }));
    await user.selectOptions(screen.getByLabelText("From the fridge"), bottle.id);
    expect(screen.getByLabelText(/^Lot/)).toHaveValue("B7781");

    await user.click(screen.getByRole("button", { name: "Save for 1 animal" }));
    expect(created[0]).toMatchObject({ product: "Draxxin", lotNumber: "B7781" });
  });

  it("can be typed for a bottle that is not in the fridge, and is left off when blank", async () => {
    const user = userEvent.setup();
    open();

    await user.type(screen.getByLabelText(/^Product/), "Pyrantel");
    await user.click(screen.getByRole("button", { name: "Save for 1 animal" }));
    expect(created[0]?.["lotNumber"]).toBeUndefined();

    await user.click(screen.getByRole("button", { name: "More details" }));
    await user.type(screen.getByLabelText(/^Lot/), "L-42");
    await user.click(screen.getByRole("button", { name: "Save for 1 animal" }));
    expect(created[1]?.["lotNumber"]).toBe("L-42");
  });

  it("does not carry last time's lot onto a bottle that has none", async () => {
    stored.records = {
      healthRecords: [given("Pyrantel", "2026-11-20", { lotNumber: "OLD-1" })],
    };
    const user = userEvent.setup();
    open();

    await user.click(screen.getByRole("button", { name: "More details" }));
    expect(screen.getByLabelText(/^Lot/)).toHaveValue("");
  });
});
