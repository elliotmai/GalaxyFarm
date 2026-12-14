import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Contact, Ulid } from "@galaxy-farm/core";
import type { Equipment, MaintenanceLog, MeterReading } from "@galaxy-farm/module-equipment";

/**
 * Equipment day (build step 15): the meter read from where the fill is
 * written, a breakdown that takes the machine down until it is fixed, and the
 * pre-use check whose problems become repairs. Made-up machines and people.
 */

const calls = vi.hoisted(() => ({
  creates: [] as { store: string; input: Record<string, unknown> }[],
  updates: [] as { store: string; id: string; patch: Record<string, unknown> }[],
  removes: [] as { store: string; id: string }[],
  next: 0,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      calls.creates.push({ store, input });
      calls.next += 1;
      return {
        ok: true,
        value: { id: `01ARZ3NDEKTSV4RRFFQ69G5X${String(calls.next).padStart(2, "0")}`, ...input },
      };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      calls.updates.push({ store, id, patch });
      return { ok: true, value: { id, ...patch } };
    },
    remove: async (id: string) => {
      calls.removes.push({ store, id });
      return { ok: true, value: {} };
    },
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const { CheckForm, FuelForm, MeterForm, RepairForm, meterKindFor } =
  await import("../app/(admin)/admin/equipment/[id]/_components/equipment-forms.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const TRACTOR: Equipment = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5M01" as Ulid,
  name: "Blue tractor",
  category: "vehicle",
  status: "in_service",
  photoKeys: [],
  checklist: ["Oil level", "Tires", "Lights"],
  mechanicId: "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid,
};

const MECHANIC: Contact = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid,
  name: "Sam Wrench",
  tags: ["mechanic"],
  phones: [],
  emails: [],
};

const common = {
  machine: TRACTOR,
  propertyId: PROPERTY,
  actorId: ACTOR,
  onClose: () => undefined,
};

function wrap(node: React.ReactNode) {
  return render(
    <ToastProvider>
      <ConfirmProvider>{node}</ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  calls.creates = [];
  calls.updates = [];
  calls.removes = [];
  calls.next = 0;
  window.localStorage.clear();
});

describe("the meter, read where the fill is written (EQUIP-R4)", () => {
  it("reads a machine by the meter it was read on before, else miles on the road and hours off it", () => {
    const reading = {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5R01" as Ulid,
      equipmentId: TRACTOR.id,
      kind: "hours",
      value: 10,
      readOn: new Date("2026-11-01"),
    } as MeterReading;
    expect(meterKindFor(TRACTOR, [reading])).toBe("hours");
    expect(meterKindFor(TRACTOR, [])).toBe("miles");
    expect(meterKindFor({ ...TRACTOR, category: "implement" }, [])).toBe("hours");
  });

  it("opens with the reading box ready to type", () => {
    wrap(<MeterForm {...common} readings={[]} />);
    expect(screen.getByRole("spinbutton", { name: /Reading/ })).toHaveFocus();
  });

  it("a fill with a higher meter figure writes a reading beside it; the prefilled last one writes none", async () => {
    const user = userEvent.setup();
    wrap(<FuelForm {...common} hours={100} miles={undefined} />);
    await user.type(screen.getByRole("spinbutton", { name: /Gallons/ }), "12");
    const hours = screen.getByRole("spinbutton", { name: /Hours at the pump/ });
    await user.clear(hours);
    await user.type(hours, "112.5");
    await user.click(screen.getByRole("button", { name: "Record fill" }));

    const readings = calls.creates.filter((call) => call.store === "meterReadings");
    expect(readings).toHaveLength(1);
    expect(readings[0]?.input).toMatchObject({ kind: "hours", value: 112.5 });
    expect(await screen.findByText("Fill and meter recorded")).toBeInTheDocument();
  });

  it("an unchanged meter figure writes only the fill", async () => {
    const user = userEvent.setup();
    wrap(<FuelForm {...common} hours={100} miles={undefined} />);
    await user.type(screen.getByRole("spinbutton", { name: /Gallons/ }), "12");
    await user.click(screen.getByRole("button", { name: "Record fill" }));
    expect(calls.creates.filter((call) => call.store === "meterReadings")).toHaveLength(0);
  });
});

describe("a breakdown (EQUIP-R16, R17)", () => {
  it("writes a repair with its symptom and the machine's mechanic, and takes the machine down", async () => {
    const user = userEvent.setup();
    wrap(<RepairForm {...common} logs={[]} contacts={[MECHANIC]} />);
    await user.type(screen.getByRole("textbox", { name: /What went wrong/ }), "Won't start");
    await user.click(screen.getByRole("button", { name: "Record breakdown" }));

    const repair = calls.creates.find((call) => call.store === "maintenanceLogs");
    expect(repair?.input).toMatchObject({
      kind: "repair",
      symptom: "Won't start",
      contactId: MECHANIC.id,
    });
    expect(repair?.input["fixedOn"]).toBeUndefined();
    expect(calls.updates.at(-1)).toMatchObject({
      store: "equipment",
      id: TRACTOR.id,
      patch: { status: "down", downReason: "Won't start" },
    });
  });

  it("fixing the last open repair puts the machine back in service", async () => {
    const user = userEvent.setup();
    const open = {
      ...base,
      id: "01ARZ3NDEKTSV4RRFFQ69G5L01" as Ulid,
      equipmentId: TRACTOR.id,
      kind: "repair",
      task: "Won't start",
      symptom: "Won't start",
      performedOn: new Date("2026-12-01T12:00:00"),
    } as MaintenanceLog;
    wrap(
      <RepairForm
        {...common}
        machine={{ ...TRACTOR, status: "down", downReason: "Won't start" }}
        logs={[open]}
        contacts={[MECHANIC]}
        editing={open}
        fixing
      />,
    );
    await user.click(screen.getByRole("button", { name: "Save repair" }));

    expect(
      calls.updates.find((call) => call.store === "maintenanceLogs")?.patch["fixedOn"],
    ).toBeInstanceOf(Date);
    expect(calls.updates.at(-1)).toMatchObject({
      store: "equipment",
      patch: { status: "in_service", downReason: undefined },
    });
  });
});

describe("fixing one of two open repairs", () => {
  it("keeps the machine down and names only what is left", async () => {
    const user = userEvent.setup();
    const open = (id: string, symptom: string) =>
      ({
        ...base,
        id: id as Ulid,
        equipmentId: TRACTOR.id,
        kind: "repair",
        task: symptom,
        symptom,
        performedOn: new Date("2026-12-01T12:00:00"),
      }) as MaintenanceLog;
    const tires = open("01ARZ3NDEKTSV4RRFFQ69G5L01", "Tires");
    const lights = open("01ARZ3NDEKTSV4RRFFQ69G5L02", "Lights");
    wrap(
      <RepairForm
        {...common}
        machine={{ ...TRACTOR, status: "down", downReason: "Tires, Lights" }}
        logs={[tires, lights]}
        contacts={[MECHANIC]}
        editing={tires}
        fixing
      />,
    );
    await user.click(screen.getByRole("button", { name: "Save repair" }));
    expect(calls.updates.at(-1)).toMatchObject({
      store: "equipment",
      patch: { downReason: "Lights" },
    });
    expect(calls.updates.at(-1)?.patch["status"]).toBeUndefined();
  });
});

describe("the pre-use check (EQUIP-R15)", () => {
  it("asks about an item left unanswered rather than passing it", async () => {
    const user = userEvent.setup();
    wrap(<CheckForm {...common} logs={[]} />);
    const list = within(screen.getByRole("list", { name: "Pre-use check" }));
    await user.click(
      within(list.getByRole("group", { name: "Oil level" })).getByRole("button", { name: "OK" }),
    );
    await user.type(screen.getByRole("textbox", { name: /Checked by/ }), "Pat");
    await user.click(screen.getByRole("button", { name: "Record check" }));

    expect(await screen.findByText("Mark each item OK or a problem: 2 left.")).toBeInTheDocument();
    expect(calls.creates).toHaveLength(0);
  });

  it("a problem becomes a repair linked to the check, the machine goes down, and Undo takes it all back", async () => {
    const user = userEvent.setup();
    wrap(<CheckForm {...common} logs={[]} />);
    const list = within(screen.getByRole("list", { name: "Pre-use check" }));
    for (const item of ["Oil level", "Lights"]) {
      await user.click(
        within(list.getByRole("group", { name: item })).getByRole("button", { name: "OK" }),
      );
    }
    await user.click(
      within(list.getByRole("group", { name: "Tires" })).getByRole("button", { name: "Problem" }),
    );
    await user.type(screen.getByRole("textbox", { name: /Checked by/ }), "Pat");
    await user.click(screen.getByRole("button", { name: "Record check and repairs" }));

    const [check, repair] = calls.creates;
    expect(check?.input).toMatchObject({
      kind: "check",
      doneBy: "Pat",
      notes: "Problem with Tires",
    });
    expect(repair?.input).toMatchObject({
      kind: "repair",
      symptom: "Tires",
      contactId: MECHANIC.id,
    });
    expect(repair?.input["checkId"]).toBe("01ARZ3NDEKTSV4RRFFQ69G5X01");
    expect(calls.updates.at(-1)?.patch).toMatchObject({
      status: "down",
      downReason: "Tires",
    });
    expect(window.localStorage.getItem("gf.equipment.checkedBy")).toBe("Pat");

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(calls.removes.map((call) => call.id)).toEqual([
      "01ARZ3NDEKTSV4RRFFQ69G5X01",
      "01ARZ3NDEKTSV4RRFFQ69G5X02",
    ]);
    expect(calls.updates.at(-1)?.patch).toMatchObject({ status: "in_service" });
  });

  it("all OK writes one check and leaves the machine alone", async () => {
    const user = userEvent.setup();
    wrap(<CheckForm {...common} logs={[]} />);
    const list = within(screen.getByRole("list", { name: "Pre-use check" }));
    for (const item of ["Oil level", "Tires", "Lights"]) {
      await user.click(
        within(list.getByRole("group", { name: item })).getByRole("button", { name: "OK" }),
      );
    }
    await user.type(screen.getByRole("textbox", { name: /Checked by/ }), "Pat");
    await user.click(screen.getByRole("button", { name: "Record check" }));

    expect(calls.creates).toHaveLength(1);
    expect(calls.creates[0]?.input).toMatchObject({ kind: "check", notes: "All 3 OK" });
    expect(calls.updates).toHaveLength(0);
    expect(await screen.findByText("Checked, all 3 OK")).toBeInTheDocument();
  });
});
