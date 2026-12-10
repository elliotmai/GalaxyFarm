import { render, screen } from "@testing-library/react";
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

vi.mock("@/lib/local/use-records", () => ({
  useRecords: () => ({ records: [], loading: false }),
}));
vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      created.push(input);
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

function open() {
  const saved: string[] = [];
  render(
    <TreatmentDetails
      propertyId={PROPERTY}
      actorId={"01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid}
      kind="treatment"
      onKind={() => {}}
      animals={[COW]}
      onSaved={(summary) => saved.push(summary.headline)}
    />,
  );
  return saved;
}

beforeEach(() => {
  created.length = 0;
});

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
