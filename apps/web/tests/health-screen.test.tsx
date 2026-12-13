import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { HealthRecord } from "@galaxy-farm/module-cattle";

import type * as Csv from "@/lib/csv";

/**
 * The health log (spec §5.2, issue #17).
 *
 * The form moved off the page into a panel. What must survive the move is the
 * two-tap path from her profile — the link arrives with `?animal=` and the
 * panel is already open with her chosen — and the withdrawal list, which is
 * the one thing on this screen with a legal edge to it.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  params: "",
  writes: [] as Record<string, unknown>[],
  removed: [] as string[],
  restored: [] as string[],
  failRemove: false,
  /** What the record's own rules say back, when a test wants a refusal. */
  refuse: undefined as { path: string[]; message: string } | undefined,
  updates: [] as { id: string; patch: Record<string, unknown> }[],
  downloads: [] as { name: string; contents: string }[],
}));

vi.mock("@/lib/csv", async (original) => ({
  ...(await original<typeof Csv>()),
  downloadCsv: (name: string, contents: string) => stored.downloads.push({ name, contents }),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      if (stored.refuse !== undefined) {
        return { ok: false, error: { kind: "validation", issues: [stored.refuse] } };
      }
      stored.writes.push(input);
      return { ok: true, value: input };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      stored.updates.push({ id, patch });
      return { ok: true, value: {} };
    },
    remove: async (id: string) => {
      stored.removed.push(id);
      if (stored.failRemove) {
        return { ok: false, error: { kind: "not-found", entity: "healthRecords", id } };
      }
      return { ok: true, value: {} };
    },
    restoreRecord: async (id: string) => {
      stored.restored.push(id);
      return { ok: true, value: {} };
    },
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(stored.params),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { HealthScreen } =
  await import("../app/(admin)/admin/cattle/health/_components/health-screen.js");

const DAISY = {
  id: COW,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  species: "cattle",
  name: "Daisy",
  sex: "female",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
} as Animal;

function treated(daysAgo: number, withdrawalDays: number): HealthRecord {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5H01" as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    animalId: COW,
    type: "treatment",
    date: new Date(Date.now() - daysAgo * 86_400_000),
    product: "LA-200",
    route: "subcutaneous",
    withdrawalDays,
  } as HealthRecord;
}

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <HealthScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.current = { animals: [DAISY] };
  stored.params = "";
  stored.writes = [];
  stored.removed = [];
  stored.restored = [];
  stored.failRemove = false;
  stored.refuse = undefined;
  stored.updates = [];
  stored.downloads = [];
});

describe("the health screen", () => {
  it("lists an animal under withdrawal by name", () => {
    stored.current = { animals: [DAISY], healthRecords: [treated(2, 28)] };
    view();

    const list = screen.getByRole("list", { name: "Under withdrawal" });
    expect(within(list).getByText("Daisy")).toBeTruthy();
  });

  it("says a quiet day in one line", () => {
    stored.current = { animals: [DAISY], healthRecords: [treated(60, 28)] };
    view();

    expect(screen.queryByRole("list", { name: "Under withdrawal" })).toBeNull();
    expect(screen.getByText(/Nobody under withdrawal/)).toBeTruthy();
  });

  it("keeps a pet's treatments off the cattle page, and prints the kind with a capital", () => {
    const CAT = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;
    const whiskers = { ...DAISY, id: CAT, species: "cat", name: "Whiskers" } as Animal;
    const wormed = {
      ...treated(3, 0),
      id: "01ARZ3NDEKTSV4RRFFQ69G5H02" as Ulid,
      animalId: CAT,
      type: "deworming",
      product: "Pyrantel",
    } as HealthRecord;
    stored.current = { animals: [DAISY, whiskers], healthRecords: [treated(60, 0), wormed] };
    view();

    expect(screen.queryByText("Whiskers")).toBeNull();
    expect(screen.queryByText(/Pyrantel/)).toBeNull();
    expect(screen.getByText(/Treatment · LA-200/)).toBeTruthy();
  });

  it("opens with her chosen when her page sent her, and records in one tap", async () => {
    const user = userEvent.setup();
    stored.params = `animal=${COW}`;
    // The last product used is already filled in, which is what makes it one tap.
    stored.current = { animals: [DAISY], healthRecords: [treated(60, 0)] };
    view();

    const panel = screen.getByRole("dialog");
    expect((within(panel).getByLabelText(/Animal/) as HTMLSelectElement).value).toBe(COW);

    await user.click(within(panel).getByRole("button", { name: "Record treatment" }));
    expect(stored.writes[0]?.["animalId"]).toBe(COW);
    expect(stored.writes[0]?.["product"]).toBe("LA-200");
  });

  it("does not record a treatment that names no product", async () => {
    const user = userEvent.setup();
    stored.params = `animal=${COW}`;
    view();

    const panel = screen.getByRole("dialog");
    const product = within(panel).getByRole("textbox", { name: /^Product/ }) as HTMLInputElement;
    expect(product.value).toBe("");
    expect(product.required).toBe(true);

    await user.click(within(panel).getByRole("button", { name: "Record treatment" }));
    expect(stored.writes).toEqual([]);
  });

  it("keeps the lot and the dose with its unit on the record", async () => {
    const user = userEvent.setup();
    stored.params = `animal=${COW}`;
    view();

    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByRole("textbox", { name: /^Product/ }), "Draxxin");
    await user.type(within(panel).getByRole("textbox", { name: /^Lot/ }), "A1234");
    await user.type(within(panel).getByRole("spinbutton", { name: /^Dose/ }), "5");
    await user.selectOptions(within(panel).getByLabelText(/^Dose unit/), "cc");
    await user.click(within(panel).getByRole("button", { name: "Record treatment" }));

    expect(stored.writes[0]?.["lotNumber"]).toBe("A1234");
    expect(stored.writes[0]?.["dose"]).toEqual({ amount: 5, unit: "cc" });
  });

  it("copies the lot off the bottle chosen from the fridge", async () => {
    const user = userEvent.setup();
    stored.params = `animal=${COW}`;
    const bottle = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5M01",
      propertyId: PROPERTY,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
      product: "Draxxin",
      category: "antibiotic",
      onHand: { amount: 100, unit: "ml" },
      lotNumber: "B7781",
      defaultWithdrawalDays: 18,
    };
    stored.current = { animals: [DAISY], medInventory: [bottle] };
    view();

    const panel = screen.getByRole("dialog");
    await user.selectOptions(within(panel).getByLabelText(/^From the fridge/), bottle.id);

    expect((within(panel).getByRole("textbox", { name: /^Lot/ }) as HTMLInputElement).value).toBe(
      "B7781",
    );
    // The bottle counts in its own unit, so no unit is asked for.
    expect(within(panel).queryByLabelText(/^Dose unit/)).toBeNull();
  });

  it("an edit shows the dose and the unit the record was written with, and can clear it", async () => {
    const user = userEvent.setup();
    // A unit that is not one of the five offered for a loose dose.
    const record = { ...treated(60, 0), dose: { amount: 2, unit: "dose" } } as HealthRecord;
    stored.current = { animals: [DAISY], healthRecords: [record] };
    view();

    await user.click(screen.getByRole("button", { name: /^Edit treatment for Daisy/ }));
    const panel = screen.getByRole("dialog");
    const dose = within(panel).getByRole("spinbutton", { name: /^Dose/ }) as HTMLInputElement;
    expect(dose.value).toBe("2");
    expect((within(panel).getByLabelText(/^Dose unit/) as HTMLSelectElement).value).toBe("dose");

    await user.clear(dose);
    await user.click(within(panel).getByRole("button", { name: "Save treatment" }));
    expect(stored.updates[0]?.id).toBe(record.id);
    expect("dose" in (stored.updates[0]?.patch ?? {})).toBe(true);
    expect(stored.updates[0]?.patch["dose"]).toBeUndefined();
  });

  it("an edit against the same bottle keeps the unit the dose was written in", async () => {
    const user = userEvent.setup();
    const bottle = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5M01",
      propertyId: PROPERTY,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
      product: "LA-200",
      category: "antibiotic",
      // Recounted in mL since the dose was written in cc.
      onHand: { amount: 100, unit: "ml" },
    };
    const record = {
      ...treated(60, 0),
      medInventoryId: bottle.id,
      dose: { amount: 2, unit: "cc" },
    } as HealthRecord;
    stored.current = { animals: [DAISY], healthRecords: [record], medInventory: [bottle] };
    view();

    await user.click(screen.getByRole("button", { name: /^Edit treatment for Daisy/ }));
    const panel = screen.getByRole("dialog");
    const dose = within(panel).getByRole("spinbutton", { name: /^Dose \(cc\)/ });
    await user.clear(dose);
    await user.type(dose, "3");
    await user.click(within(panel).getByRole("button", { name: "Save treatment" }));

    expect(stored.updates[0]?.patch["dose"]).toEqual({ amount: 3, unit: "cc" });
  });

  it("says a second refusal under the form, with the one on its field", async () => {
    const user = userEvent.setup();
    stored.params = `animal=${COW}`;
    stored.current = { animals: [DAISY], healthRecords: [treated(60, 0)] };
    view();
    const panel = screen.getByRole("dialog");

    // The mock answers with one issue; two are needed, so it is swapped here.
    stored.refuse = {
      path: ["boosterDueOn"],
      message: "A booster is due after the shot, not before it",
    };
    await user.click(within(panel).getByRole("button", { name: "Record treatment" }));

    expect(within(panel).getByRole("alert").textContent).toBe(
      "A booster is due after the shot, not before it",
    );
  });

  it("exports the rows on screen as a sheet, so a filter is what gets exported", async () => {
    const user = userEvent.setup();
    const shot = {
      ...treated(10, 0),
      id: "01ARZ3NDEKTSV4RRFFQ69G5H03" as Ulid,
      type: "vaccination",
      product: "Blackleg 7-way",
      lotNumber: "V-22",
    } as HealthRecord;
    stored.current = { animals: [DAISY], healthRecords: [treated(60, 28), shot] };
    view();

    await user.click(screen.getByRole("button", { name: "Vaccinations" }));
    await user.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(stored.downloads).toHaveLength(1);
    expect(stored.downloads[0]?.name).toMatch(/^galaxy-farm-treatments-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = (stored.downloads[0]?.contents ?? "").split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("Daisy");
    expect(lines[1]).toContain("Blackleg 7-way,V-22");
  });

  it("says what the record refused on the field it is about", async () => {
    const user = userEvent.setup();
    stored.params = `animal=${COW}`;
    stored.current = { animals: [DAISY], healthRecords: [treated(60, 0)] };
    stored.refuse = { path: ["dose"], message: "A dose is more than zero" };
    view();

    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByRole("spinbutton", { name: /^Dose/ }), "0");
    await user.click(within(panel).getByRole("button", { name: "Record treatment" }));

    const dose = within(panel).getByRole("spinbutton", { name: /^Dose/ });
    expect(dose.getAttribute("aria-invalid")).toBe("true");
    expect(within(panel).getByText("A dose is more than zero")).toBeTruthy();
    expect(stored.writes).toEqual([]);
  });

  it("deletes a treatment after the confirm, and Undo restores that same record", async () => {
    const record = treated(2, 28);
    stored.current = { animals: [DAISY], healthRecords: [record] };
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /^Edit treatment for Daisy/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    // The panel closes first, so the confirmation is the only dialog left.
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Health record deleted")).toBeTruthy();
    expect(stored.removed).toEqual([record.id]);

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(stored.restored).toEqual([record.id]);
  });

  it("says so, and offers no Undo, when the delete does not go through", async () => {
    const record = treated(2, 28);
    stored.current = { animals: [DAISY], healthRecords: [record] };
    stored.failRemove = true;
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: /^Edit treatment for Daisy/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Could not delete that record")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
});
