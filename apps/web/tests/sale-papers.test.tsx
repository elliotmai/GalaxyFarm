import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * A sale across a state line (CATTLE-R9, CATTLE-R31): the form asks where she
 * is going, says what she is short of for the trip, and still records the
 * sale. The papers warn; the vet in the other state decides.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

const saved = vi.hoisted(() => ({ created: [] as Record<string, unknown>[] }));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      saved.created.push(input);
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5L02", ...input } };
    },
    update: async () => ({ ok: true, value: {} }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("@/lib/local/use-animal-label", () => ({
  useAnimalLabel: () => (animal: { name: string }) => animal.name,
}));

const { SalesScreen } =
  await import("../app/(admin)/admin/cattle/sales/_components/sales-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

/** A grown cow, so the eartag rule is in play as well as the health paper. */
const MAPLE = {
  ...base,
  id: COW,
  species: "cattle",
  name: "Maple",
  sex: "female",
  dob: new Date("2022-03-01T12:00:00"),
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
};

const FARM = { ...base, id: PROPERTY, name: "Home Place", timezone: "America/Chicago" };

async function openSale(farm: Record<string, unknown>, animal: Record<string, unknown> = MAPLE) {
  stored.current = { animals: [animal], properties: [farm] };
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ConfirmProvider>
        <SalesScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Record sale" }));
  await user.selectOptions(screen.getByLabelText(/^Animal/), COW);
  return user;
}

beforeEach(() => {
  saved.created = [];
});

describe("a sale across a state line", () => {
  it("opens on the farm's own state and says nothing while she stays in it", async () => {
    await openSale({ ...FARM, state: "TX" });

    expect((screen.getByLabelText(/^Going to/) as HTMLSelectElement).value).toBe("TX");
    expect(screen.queryByText(/short of papers/)).toBeNull();
  });

  it("says what she is short of once she is going to another state", async () => {
    const user = await openSale({ ...FARM, state: "TX" });

    await user.selectOptions(screen.getByLabelText(/^Going to/), "OK");

    expect(screen.getByText("She is short of papers to go to Oklahoma")).toBeTruthy();
    expect(screen.getByText("No official eartag on file")).toBeTruthy();
    expect(screen.getByText("No health paper (CVI) on file")).toBeTruthy();
    expect(screen.getByText(/The sale can still be recorded/)).toBeTruthy();
  });

  it("is quiet when her papers are on file, and when the farm has no state set", async () => {
    const today = new Date();
    const through = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 20, 12);
    const user = await openSale(
      { ...FARM, state: "TX" },
      {
        ...MAPLE,
        identifiers: [{ kind: "official_eartag", value: "840003123456789" }],
        papers: [
          {
            id: "01ARZ3NDEKTSV4RRFFQ69G5P01",
            kind: "cvi",
            number: "TX-48211",
            issuedOn: new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3, 12),
            expiresOn: through,
          },
        ],
      },
    );
    await user.selectOptions(screen.getByLabelText(/^Going to/), "OK");
    expect(screen.queryByText(/short of papers/)).toBeNull();
  });

  it("asks for nothing when the farm's own state is not set", async () => {
    const user = await openSale(FARM);

    expect((screen.getByLabelText(/^Going to/) as HTMLSelectElement).value).toBe("");
    await user.selectOptions(screen.getByLabelText(/^Going to/), "OK");
    expect(screen.queryByText(/short of papers/)).toBeNull();
  });

  it("records the sale all the same, with the state she went to", async () => {
    const user = await openSale({ ...FARM, state: "TX" });

    await user.selectOptions(screen.getByLabelText(/^Going to/), "OK");
    await user.selectOptions(screen.getByLabelText(/^Sold to/), screen.getByText("Someone new…"));
    await user.type(screen.getByLabelText(/^Buyer's name/), "Pat Waller");
    await user.type(screen.getByLabelText(/^Price/), "2500");
    const submit = screen
      .getAllByRole("button", { name: "Record sale" })
      .find((button) => button.getAttribute("type") === "submit");
    if (submit === undefined) throw new Error("no submit button");
    await user.click(submit);

    await waitFor(() =>
      expect(saved.created.some((row) => row["destinationState"] === "OK")).toBe(true),
    );
  });
});
