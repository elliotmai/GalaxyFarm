import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

/**
 * A delivery to the processor under a drug withdrawal (CATTLE-R6; the owner,
 * 2026-12-10: no override at the packer). The form holds the delivery to the
 * day typed in, offers nothing to type a reason into, and writes no record.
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
const STEER = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const BRISKET = {
  ...base,
  id: STEER,
  species: "cattle",
  name: "Brisket",
  sex: "steer",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
};

/** A day as a date input holds it, `days` from today. */
function day(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Treated two days ago with an 18-day withdrawal: she clears 16 days from now. */
function treated() {
  return {
    ...base,
    id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
    animalId: STEER,
    type: "treatment",
    date: new Date(`${day(-2)}T12:00:00`),
    product: "Draxxin",
    withdrawalDays: 18,
  };
}

async function openDelivery(health: readonly unknown[]) {
  stored.current = { animals: [BRISKET], healthRecords: health };
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <ConfirmProvider>
        <SalesScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
  await user.click(screen.getByRole("tab", { name: "Processing" }));
  await user.click(screen.getByRole("button", { name: "Record delivery" }));
  await user.selectOptions(screen.getByLabelText(/^Animal/), STEER);
  return user;
}

/** The form's own button, not the header's that opened it. */
function submitButton(): HTMLButtonElement {
  const found = screen
    .getAllByRole("button", { name: "Record delivery" })
    .find((button) => button.getAttribute("type") === "submit");
  if (found === undefined) throw new Error("no submit button");
  return found as HTMLButtonElement;
}

beforeEach(() => {
  saved.created = [];
});

describe("a delivery to the processor under withdrawal", () => {
  it("is refused today, with the drug and the day she clears, and nothing to override it", async () => {
    const user = await openDelivery([treated()]);

    expect(screen.getByText(/Brisket is under withdrawal until/)).toBeTruthy();
    expect(screen.getByText(/Draxxin\./)).toBeTruthy();
    expect(screen.getByText(/Nothing overrides this/)).toBeTruthy();
    expect(screen.queryByLabelText(/say why/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /override/i })).toBeNull();

    const submit = submitButton();
    expect(submit).toHaveAttribute("aria-disabled", "true");
    await user.click(submit);
    expect(saved.created).toEqual([]);
  });

  it("is judged on the delivery day: a day on or after she clears goes through", async () => {
    const user = await openDelivery([treated()]);

    fireEvent.change(screen.getByLabelText(/^Delivered/), { target: { value: day(16) } });

    expect(screen.queryByText(/is under withdrawal until/)).toBeNull();
    const submit = submitButton();
    expect(submit).not.toHaveAttribute("aria-disabled", "true");
    await user.click(submit);

    expect(saved.created).toHaveLength(1);
    expect(saved.created[0]?.["animalId"]).toBe(STEER);
    expect(saved.created[0]?.["notes"]).toBeUndefined();
  });

  it("is still refused the day before she clears", async () => {
    await openDelivery([treated()]);

    fireEvent.change(screen.getByLabelText(/^Delivered/), { target: { value: day(15) } });

    expect(screen.getByText(/is under withdrawal until/)).toBeTruthy();
    expect(submitButton()).toHaveAttribute("aria-disabled", "true");
  });

  it("marks her in the picker for the delivery day in the form, not for today", async () => {
    await openDelivery([treated()]);
    const option = () =>
      (screen.getByRole("option", { name: /^Brisket/ }) as HTMLOptionElement).textContent;

    expect(option()).toBe("Brisket · under withdrawal that day");

    fireEvent.change(screen.getByLabelText(/^Delivered/), { target: { value: day(16) } });
    expect(option()).toBe("Brisket");
  });

  it("goes through for an animal that was never treated", async () => {
    const user = await openDelivery([]);

    expect(screen.queryByText(/is under withdrawal until/)).toBeNull();
    await user.click(submitButton());
    expect(saved.created).toHaveLength(1);
  });
});
