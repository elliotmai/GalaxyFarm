import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import type { BreedingRecord, CalvingRecord, FlushRecord } from "@galaxy-farm/module-cattle";

/**
 * Twins and flushes on the screens (CATTLE-R3, build step 2a).
 *
 * Twins are one calving with a second calf on it, never two calvings: one
 * service is answered once, and the interval and the counts stay right. A
 * flush is its own record, and an embryo put in a cow on file is recorded on
 * that cow's ET breeding only, so there is nothing to keep in step.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const saved = vi.hoisted(() => ({
  created: [] as { store: string; input: Record<string, unknown> }[],
  updated: [] as { store: string; id: string; patch: Record<string, unknown> }[],
  removed: [] as { store: string; id: string }[],
  next: 0,
  /** Which animal write fails, counted from 1. None by default. */
  failAnimal: 0,
  animals: 0,
  /** Which write to a calving already on file fails, counted from 1. */
  failCalvingUpdate: 0,
  calvingUpdates: 0,
  /** Which heat write fails, counted from 1. */
  failHeat: 0,
  heats: 0,
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: (store: string, id: string | undefined) => ({
    record: (stored.current[store] ?? []).find((r) => (r as { id: string }).id === id),
    loading: false,
  }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: (store: string) => ({
    create: async (input: Record<string, unknown>) => {
      if (store === "animals") {
        saved.animals += 1;
        if (saved.animals === saved.failAnimal) {
          return { ok: false, error: { kind: "storage", message: "The device is full" } };
        }
      }
      if (store === "heatRecords") {
        saved.heats += 1;
        if (saved.heats === saved.failHeat) {
          return { ok: false, error: { kind: "storage", message: "The device is full" } };
        }
      }
      saved.next += 1;
      const id = `01ARZ3NDEKTSV4RRFFQ69G5N${String(saved.next).padStart(2, "0")}`;
      saved.created.push({ store, input });
      return { ok: true, value: { id, ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      if (store === "calvingRecords") {
        saved.calvingUpdates += 1;
        if (saved.calvingUpdates === saved.failCalvingUpdate) {
          return { ok: false, error: { kind: "storage", message: "The device is full" } };
        }
      }
      saved.updated.push({ store, id, patch });
      const before = (stored.current[store] ?? []).find((r) => (r as { id: string }).id === id);
      return { ok: true, value: { ...(before as object), id, ...patch } };
    },
    remove: async (id: string) => {
      saved.removed.push({ store, id });
      return { ok: true, value: {} };
    },
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

const search = vi.hoisted(() => ({ current: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.current),
  usePathname: () => "/admin/cattle/breeding",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { BreedingScreen } =
  await import("../app/(admin)/admin/cattle/breeding/_components/breeding-screen.js");
const { CalvingScreen } =
  await import("../app/(admin)/admin/cattle/calving/_components/calving-screen.js");
const { history } = await import("../app/(admin)/admin/cattle/[id]/_components/animal-history.js");
const { CalvingDetails } = await import("../app/(admin)/admin/log/_components/calving-details.js");
const { BreedingDetails } =
  await import("../app/(admin)/admin/log/_components/breeding-details.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date("2026-02-14"),
  updatedAt: new Date("2026-02-14"),
};

const cow = (id: string, name: string, tagNumber: string) =>
  ({
    ...base,
    id: id as Ulid,
    species: "cattle",
    name,
    tagNumber,
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
  }) as Animal;

/** The donor: the cow that was flushed. */
const ANDROMEDA = cow("01ARZ3NDEKTSV4RRFFQ69G5A01", "Andromeda", "6001A");
/** The recipient: the cow an embryo goes into. */
const VEGA = cow("01ARZ3NDEKTSV4RRFFQ69G5A03", "Vega", "6003V");

const CALF = {
  ...cow("01ARZ3NDEKTSV4RRFFQ69G5A02", "", "601P"),
  name: undefined,
  dob: new Date("2026-11-22"),
} as Animal;

const AI_SERVICE = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid,
  damId: ANDROMEDA.id,
  method: "AI",
  sireName: "ZNT Montego Bay",
  date: new Date("2026-02-14"),
} as BreedingRecord;

/** One calf on file, so a second can be added to it. */
const CALVING = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid,
  damId: ANDROMEDA.id,
  breedingRecordId: AI_SERVICE.id,
  date: new Date("2026-11-22"),
  calvingEase: 1,
  birthType: "natural",
  vigor: "vigorous",
  calfSex: "female",
  assisted: false,
  calfAnimalId: CALF.id,
} as CalvingRecord;

/** Two embryos out of Andromeda, both frozen. */
const FLUSH = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid,
  donorId: ANDROMEDA.id,
  date: new Date("2026-01-10"),
  sireName: "ZNT Bandwagon",
  embryos: [
    { id: "E1", code: "A1", fate: "frozen", where: "Tank 1, cane 4" },
    { id: "E2", code: "A2", fate: "frozen" },
  ],
} as FlushRecord;

/** Embryo A1 went into Vega on 14 February. */
const TRANSFER = {
  ...base,
  id: "01ARZ3NDEKTSV4RRFFQ69G5B02" as Ulid,
  damId: VEGA.id,
  method: "ET",
  sireName: "ZNT Bandwagon",
  embryoDonorId: ANDROMEDA.id,
  embryoId: "E1",
  embryoCode: "A1",
  date: new Date("2026-02-14"),
} as BreedingRecord;

const named = (label: string) => new RegExp(`^${label}\\b`);
const wrote = (store: string) => saved.created.filter((write) => write.store === store);
const changed = (store: string) => saved.updated.filter((write) => write.store === store);

function view(ui: React.ReactElement) {
  return render(
    <ToastProvider>
      <ConfirmProvider>{ui}</ConfirmProvider>
    </ToastProvider>,
  );
}

/** Pick a row out of a type-to-filter picker by typing at it. */
async function pick(
  user: ReturnType<typeof userEvent.setup>,
  scope: HTMLElement,
  label: string,
  typed: string,
) {
  const box = within(scope).getByRole("combobox", { name: named(label) });
  await user.click(box);
  await user.type(box, typed);
  const list = await screen.findByRole("listbox", { name: named(label) });
  await user.click(within(list).getByRole("option", { name: new RegExp(typed) }));
}

/** The calving form, opened on a cow the way her own links open it. */
function calvingForm(dam: Animal) {
  search.current = `dam=${dam.id}`;
  view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);
  return screen.getByRole("dialog", { name: "Record a calving" });
}

async function setDate(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, day: string) {
  await user.clear(field);
  await user.type(field, day);
}

beforeEach(() => {
  search.current = "";
  saved.created = [];
  saved.updated = [];
  saved.removed = [];
  saved.next = 0;
  saved.failAnimal = 0;
  saved.animals = 0;
  saved.failCalvingUpdate = 0;
  saved.calvingUpdates = 0;
  saved.failHeat = 0;
  saved.heats = 0;
  stored.current = { animals: [ANDROMEDA, VEGA], breedingRecords: [AI_SERVICE] };
});

describe("Twins on the calving form", () => {
  it("saves one calving with both calves on it, and two animals", async () => {
    const user = userEvent.setup();
    const panel = calvingForm(ANDROMEDA);

    await user.click(within(panel).getByRole("checkbox", { name: "Twins" }));

    // The second tag is offered, and is not the first one over again.
    const first = (within(panel).getByLabelText(named("Calf tag")) as HTMLInputElement).value;
    const second = (within(panel).getByLabelText(named("Second calf tag")) as HTMLInputElement)
      .value;
    expect(first).not.toBe("");
    expect(second).not.toBe("");
    expect(second).not.toBe(first);

    await user.selectOptions(within(panel).getByLabelText(named("Second calf sex")), "bull");
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    // One calving, never two: one service is answered once.
    await vi.waitFor(() => expect(wrote("calvingRecords")).toHaveLength(1));
    expect(wrote("calvingRecords")[0]?.input).toMatchObject({
      damId: ANDROMEDA.id,
      vigor: "vigorous",
      twin: { vigor: "vigorous", sex: "male" },
    });

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(2));
    expect(wrote("animals").map((write) => write.input["tagNumber"])).toEqual([first, second]);
    // Both calves carry their dam.
    expect(wrote("cattleProfiles")).toHaveLength(2);
    for (const profile of wrote("cattleProfiles")) {
      expect(profile.input["dam"]).toEqual({ kind: "animal", id: ANDROMEDA.id });
    }

    // The calving is then told who its two calves are.
    await vi.waitFor(() => expect(changed("calvingRecords")).toHaveLength(1));
    const link = changed("calvingRecords")[0]?.patch as {
      calfAnimalId?: string;
      twin?: { animalId?: string };
    };
    expect(link.calfAnimalId).toBeTruthy();
    expect(link.twin?.animalId).toBeTruthy();
    expect(link.twin?.animalId).not.toBe(link.calfAnimalId);

    expect((await screen.findAllByText(/Calved twins\./)).length).toBeGreaterThan(0);
  });

  it("refuses two calves on one tag, and writes nothing", async () => {
    const user = userEvent.setup();
    const panel = calvingForm(ANDROMEDA);

    await user.click(within(panel).getByRole("checkbox", { name: "Twins" }));
    const first = (within(panel).getByLabelText(named("Calf tag")) as HTMLInputElement).value;
    const second = within(panel).getByLabelText(named("Second calf tag"));
    await user.clear(second);
    await user.type(second, first);
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "The two calves need different tags",
    );
    expect(saved.created).toEqual([]);
  });

  it("keeps a dead first calf's sex and brings only the live twin into the herd", async () => {
    const user = userEvent.setup();
    const panel = calvingForm(ANDROMEDA);

    await user.selectOptions(within(panel).getByLabelText(named("Vigor")), "stillborn");
    // A dead calf has no tag to give, but it was looked at.
    expect(within(panel).queryByLabelText(named("Calf tag"))).toBeNull();
    await user.selectOptions(within(panel).getByLabelText(named("Calf sex")), "heifer");

    await user.click(within(panel).getByRole("checkbox", { name: "Twins" }));
    const second = within(panel).getByLabelText(named("Second calf tag"));
    await user.clear(second);
    await user.type(second, "611P");
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(1));
    expect(wrote("calvingRecords")[0]?.input).toMatchObject({
      vigor: "stillborn",
      calfSex: "female",
      twin: { vigor: "vigorous" },
    });
    expect(wrote("animals")[0]?.input["tagNumber"]).toBe("611P");

    const link = changed("calvingRecords")[0]?.patch as {
      calfAnimalId?: string;
      twin?: { animalId?: string };
    };
    expect(link.calfAnimalId).toBeUndefined();
    expect(link.twin?.animalId).toBeTruthy();
  });
});

describe("Twins that were both born dead", () => {
  it("says so once saved, and makes no animal", async () => {
    const user = userEvent.setup();
    const panel = calvingForm(ANDROMEDA);

    await user.selectOptions(within(panel).getByLabelText(named("Vigor")), "stillborn");
    await user.click(within(panel).getByRole("checkbox", { name: "Twins" }));
    await user.selectOptions(within(panel).getByLabelText(named("Second calf vigor")), "stillborn");
    // Neither calf has a tag to give.
    expect(within(panel).queryByLabelText(named("Second calf tag"))).toBeNull();
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    await vi.waitFor(() => expect(wrote("calvingRecords")).toHaveLength(1));
    expect(wrote("calvingRecords")[0]?.input).toMatchObject({
      vigor: "stillborn",
      twin: { vigor: "stillborn" },
    });
    expect(wrote("animals")).toEqual([]);
    expect(await screen.findByText(/twins, both stillborn/)).toBeTruthy();
  });
});

describe("A second calf found later", () => {
  beforeEach(() => {
    stored.current = {
      animals: [ANDROMEDA, VEGA, CALF],
      breedingRecords: [AI_SERVICE],
      calvingRecords: [CALVING],
    };
  });

  it("is added to the calving already on file", async () => {
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });
    await user.click(within(sheet).getByRole("button", { name: "Add a second calf" }));

    const tag = within(sheet).getByLabelText(named("Second calf tag"));
    await user.clear(tag);
    await user.type(tag, "602P");
    // One Save for the sheet: it saves the second calf with the rest.
    await user.click(screen.getByRole("button", { name: "Save calving" }));

    // No second calving: the one on file gains the calf.
    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(1));
    expect(wrote("calvingRecords")).toEqual([]);
    expect(wrote("animals")[0]?.input).toMatchObject({ tagNumber: "602P" });

    const patches = changed("calvingRecords").map(
      (write) => write.patch as { twin?: { vigor?: string; animalId?: string } },
    );
    expect(patches[0]?.twin).toMatchObject({ vigor: "vigorous" });
    expect(patches.some((patch) => patch.twin?.animalId !== undefined)).toBe(true);
    // The edit that follows does not write the twin back over itself.
    expect(patches[patches.length - 1]).not.toHaveProperty("twin");
    expect((await screen.findAllByText("602P is in the herd.")).length).toBeGreaterThan(0);
  });

  it("is not dropped when the sheet is submitted from one of its fields", async () => {
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });
    await user.click(within(sheet).getByRole("button", { name: "Add a second calf" }));
    const tag = within(sheet).getByLabelText(named("Second calf tag"));
    await user.clear(tag);
    await user.type(tag, "602P");
    // Enter in a field submits the sheet's form: a browser finds the footer's
    // Save through its form attribute, which jsdom's typing does not.
    fireEvent.submit(sheet.querySelector("form") as HTMLFormElement);

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(1));
    expect(wrote("animals")[0]?.input).toMatchObject({ tagNumber: "602P" });
  });

  it("says twins on the calving log", () => {
    stored.current = {
      ...stored.current,
      animals: [
        ANDROMEDA,
        VEGA,
        CALF,
        { ...CALF, id: "01ARZ3NDEKTSV4RRFFQ69G5A04", tagNumber: "602P" },
      ],
      calvingRecords: [
        {
          ...CALVING,
          twin: { vigor: "weak", sex: "male", animalId: "01ARZ3NDEKTSV4RRFFQ69G5A04" },
        },
      ],
    };
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    const log = screen.getByRole("table", { name: /Calving records/ });
    expect(within(log).getByRole("link", { name: /601P/ })).toBeTruthy();
    expect(within(log).getByRole("link", { name: /602P/ })).toBeTruthy();
    expect(within(log).getByText("Twins")).toBeTruthy();
  });
});

describe("The flush log", () => {
  async function openFlushes(user: ReturnType<typeof userEvent.setup>) {
    view(<BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await user.click(screen.getByRole("tab", { name: named("Flushes") }));
  }

  it("says there are none yet, and how to add one", async () => {
    const user = userEvent.setup();
    await openFlushes(user);

    expect(screen.getByText("No flushes on file")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Record a flush" }).length).toBeGreaterThan(0);
  });

  it("records a flush with its embryos and where each went", async () => {
    const user = userEvent.setup();
    await openFlushes(user);
    await user.click(screen.getAllByRole("button", { name: "Record a flush" })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Record a flush" });

    await pick(user, panel, "Donor cow", "Andromeda");
    const count = within(panel).getByLabelText(named("How many to add"));
    await user.clear(count);
    await user.type(count, "2");
    await user.click(within(panel).getByRole("button", { name: "Add embryos" }));

    const second = within(panel).getByRole("group", { name: "Embryo 2" });
    await user.selectOptions(within(second).getByLabelText(named("Where it went")), "sold");
    await user.type(within(second).getByLabelText(named("Sold to")), "A neighbor");

    await user.click(screen.getByRole("button", { name: "Record flush" }));

    await vi.waitFor(() => expect(wrote("flushRecords")).toHaveLength(1));
    const input = wrote("flushRecords")[0]?.input as { donorId: string; embryos: unknown[] };
    expect(input.donorId).toBe(ANDROMEDA.id);
    expect(input.embryos).toHaveLength(2);
    // Each embryo keeps the number it was added with.
    expect(input.embryos[0]).toMatchObject({ fate: "frozen", code: "1" });
    expect(input.embryos[1]).toMatchObject({ fate: "sold", where: "A neighbor", code: "2" });
  });

  it("will not save two embryos under one label", async () => {
    const user = userEvent.setup();
    await openFlushes(user);
    await user.click(screen.getAllByRole("button", { name: "Record a flush" })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Record a flush" });

    await pick(user, panel, "Donor cow", "Andromeda");
    const count = within(panel).getByLabelText(named("How many to add"));
    await user.clear(count);
    await user.type(count, "2");
    await user.click(within(panel).getByRole("button", { name: "Add embryos" }));
    const labels = within(panel).getAllByLabelText(named("Label"));
    await user.clear(labels[0] as HTMLElement);
    await user.type(labels[0] as HTMLElement, "A1");
    await user.clear(labels[1] as HTMLElement);
    await user.type(labels[1] as HTMLElement, "a1");

    await user.click(screen.getByRole("button", { name: "Record flush" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      "Two embryos are labelled a1",
    );
    expect(saved.created).toEqual([]);
  });

  it("gives an embryo whose label was cleared a number of its own", async () => {
    const user = userEvent.setup();
    await openFlushes(user);
    await user.click(screen.getAllByRole("button", { name: "Record a flush" })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Record a flush" });

    await pick(user, panel, "Donor cow", "Andromeda");
    const count = within(panel).getByLabelText(named("How many to add"));
    await user.clear(count);
    await user.type(count, "2");
    await user.click(within(panel).getByRole("button", { name: "Add embryos" }));
    // The first is given the second one's number, and the second is cleared.
    const labels = within(panel).getAllByLabelText(named("Label"));
    await user.clear(labels[0] as HTMLElement);
    await user.type(labels[0] as HTMLElement, "2");
    await user.clear(labels[1] as HTMLElement);

    await user.click(screen.getByRole("button", { name: "Record flush" }));
    await vi.waitFor(() => expect(wrote("flushRecords")).toHaveLength(1));
    const input = wrote("flushRecords")[0]?.input as { embryos: { code?: string }[] };
    expect(input.embryos.map((embryo) => embryo.code)).toEqual(["2", "3"]);
  });

  it("keeps an embryo's number when one before it is taken off", async () => {
    const user = userEvent.setup();
    await openFlushes(user);
    await user.click(screen.getAllByRole("button", { name: "Record a flush" })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Record a flush" });

    const count = within(panel).getByLabelText(named("How many to add"));
    await user.clear(count);
    await user.type(count, "3");
    await user.click(within(panel).getByRole("button", { name: "Add embryos" }));
    await user.click(within(panel).getByRole("button", { name: "Take Embryo 1 off this flush" }));

    // The other two are still 2 and 3, and the next one added is 4.
    expect(within(panel).queryByRole("group", { name: "Embryo 1" })).toBeNull();
    expect(within(panel).getByRole("group", { name: "Embryo 2" })).toBeTruthy();
    expect(within(panel).getByRole("group", { name: "Embryo 3" })).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: "Add embryos" }));
    expect(within(panel).getByRole("group", { name: "Embryo 4" })).toBeTruthy();
  });

  it("will not save a flush with no donor", async () => {
    const user = userEvent.setup();
    await openFlushes(user);
    await user.click(screen.getAllByRole("button", { name: "Record a flush" })[0] as HTMLElement);
    const panel = screen.getByRole("dialog", { name: "Record a flush" });

    await user.click(screen.getByRole("button", { name: "Record flush" }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent("Choose the donor cow.");
    expect(saved.created).toEqual([]);
  });

  describe("with an embryo already in a cow", () => {
    beforeEach(() => {
      stored.current = {
        animals: [ANDROMEDA, VEGA],
        breedingRecords: [TRANSFER],
        flushRecords: [FLUSH],
      };
    });

    it("reads the embryo's cow off her breeding, and holds the donor", async () => {
      const user = userEvent.setup();
      await openFlushes(user);

      // The row counts it as put in without the flush having been touched.
      expect(screen.getByText(/2 embryos: 1 frozen, 1 put in/)).toBeTruthy();

      await user.click(
        screen.getAllByRole("button", { name: /^Open Andromeda.* flush/ })[0] as HTMLElement,
      );
      const panel = screen.getByRole("dialog", { name: "Flush" });

      // A1 is in Vega: said, linked, and not editable here.
      expect(within(panel).getByRole("link", { name: /Vega/ })).toBeTruthy();
      expect(within(panel).queryByRole("group", { name: "A1" })).toBeNull();
      // A2 is still in the tank, and still editable.
      expect(within(panel).getByRole("group", { name: "A2" })).toBeTruthy();
      expect(within(panel).getByRole("combobox", { name: named("Donor cow") })).toBeDisabled();
    });

    it("asks before deleting, and names the breeding it would cut loose", async () => {
      const user = userEvent.setup();
      await openFlushes(user);
      await user.click(
        screen.getAllByRole("button", { name: /^Open Andromeda.* flush/ })[0] as HTMLElement,
      );
      const panel = screen.getByRole("dialog", { name: "Flush" });

      await user.click(within(panel).getByRole("button", { name: "Delete" }));

      const ask = document.querySelector("dialog[data-tier]") as HTMLElement;
      expect(ask).toHaveAttribute("data-tier", "elevated");
      expect(ask.textContent).toContain("Vega");
      expect(saved.removed).toEqual([]);

      await user.click(within(ask).getByRole("button", { name: "Delete" }));
      await vi.waitFor(() =>
        expect(saved.removed).toEqual([{ store: "flushRecords", id: FLUSH.id }]),
      );
    });
  });
});

describe("An embryo transfer", () => {
  beforeEach(() => {
    stored.current = { animals: [ANDROMEDA, VEGA], flushRecords: [FLUSH] };
  });

  it("names the donor and the embryo on the breeding, with the flush's sire", async () => {
    const user = userEvent.setup();
    view(<BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await user.click(
      screen.getAllByRole("button", { name: "Record a breeding" })[0] as HTMLElement,
    );
    const panel = screen.getByRole("dialog", { name: "Record a breeding" });

    await pick(user, panel, "Dam", "Vega");
    await user.selectOptions(within(panel).getByLabelText(named("Method")), "ET");
    await pick(user, panel, "Donor cow", "Andromeda");
    await user.selectOptions(within(panel).getByLabelText(named("Embryo")), "E1");

    await user.click(screen.getByRole("button", { name: "Record breeding" }));

    await vi.waitFor(() => expect(wrote("breedingRecords")).toHaveLength(1));
    expect(wrote("breedingRecords")[0]?.input).toMatchObject({
      damId: VEGA.id,
      method: "ET",
      embryoDonorId: ANDROMEDA.id,
      embryoId: "E1",
      embryoCode: "A1",
      sireName: "ZNT Bandwagon",
    });
  });

  it("does not offer an embryo that is already in a cow", async () => {
    stored.current = { ...stored.current, breedingRecords: [TRANSFER] };
    const user = userEvent.setup();
    view(<BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await user.click(
      screen.getAllByRole("button", { name: "Record a breeding" })[0] as HTMLElement,
    );
    const panel = screen.getByRole("dialog", { name: "Record a breeding" });

    await user.selectOptions(within(panel).getByLabelText(named("Method")), "ET");
    await pick(user, panel, "Donor cow", "Andromeda");

    const options = within(within(panel).getByLabelText(named("Embryo"))).getAllByRole("option");
    expect(options.map((option) => (option as HTMLOptionElement).value)).not.toContain("E1");
    expect(options.map((option) => (option as HTMLOptionElement).value)).toContain("E2");
  });

  it("puts the donor, not the cow who carried it, on the calf's papers", async () => {
    stored.current = { animals: [ANDROMEDA, VEGA], breedingRecords: [TRANSFER] };
    const user = userEvent.setup();
    const panel = calvingForm(VEGA);

    await setDate(user, within(panel).getByLabelText(named("Date calved")), "2026-11-22");
    expect(within(panel).getByText(/Sire from the ET service/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    await vi.waitFor(() => expect(wrote("cattleProfiles")).toHaveLength(1));
    // Vega calved it; Andromeda is its dam.
    expect(wrote("calvingRecords")[0]?.input).toMatchObject({ damId: VEGA.id });
    expect(wrote("cattleProfiles")[0]?.input["dam"]).toEqual({
      kind: "animal",
      id: ANDROMEDA.id,
    });
  });
});

describe("Twins from the Log", () => {
  function logForm(dam: Animal, customerCalf = false) {
    const calved: Animal[] = [];
    render(
      <ToastProvider>
        <CalvingDetails
          propertyId={PROPERTY}
          actorId={ACTOR}
          kind="calving"
          onKind={() => {}}
          animals={[dam]}
          onSaved={() => {}}
          onCalved={(calf) => calved.push(calf)}
          customerCalf={customerCalf}
        />
      </ToastProvider>,
    );
    return calved;
  }

  it("saves both calves on the one calving, and tells the caller about each", async () => {
    const user = userEvent.setup();
    const calved = logForm(ANDROMEDA);

    await user.click(screen.getByRole("checkbox", { name: "Twins" }));
    const first = (screen.getByLabelText(named("Calf tag")) as HTMLInputElement).value;
    const second = (screen.getByLabelText(named("Second calf tag")) as HTMLInputElement).value;
    expect(second).not.toBe(first);
    await user.click(screen.getByRole("button", { name: "Save calving" }));

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(2));
    expect(wrote("calvingRecords")).toHaveLength(1);
    expect(wrote("calvingRecords")[0]?.input).toMatchObject({ twin: { vigor: "vigorous" } });
    await vi.waitFor(() => expect(calved).toHaveLength(2));
  });

  it("asks a customer's second calf for a color when it has no tag yet", async () => {
    const user = userEvent.setup();
    const theirs = { ...VEGA, ownership: "client" } as Animal;
    logForm(theirs, true);

    await user.type(screen.getByLabelText(named("Calf color")), "black");
    await user.click(screen.getByRole("checkbox", { name: "Twins" }));
    // No tag is suggested for a customer's calf: theirs are another series.
    expect((screen.getByLabelText(named("Second calf tag")) as HTMLInputElement).value).toBe("");
    await user.click(screen.getByRole("button", { name: "Save calving" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Give the second calf's color, or its tag once it has one, so it can be found",
    );
    expect(saved.created).toEqual([]);

    await user.type(screen.getByLabelText(named("Second calf color")), "red");
    await user.click(screen.getByRole("button", { name: "Save calving" }));

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(2));
    expect(wrote("animals").map((write) => write.input["ownership"])).toEqual(["client", "client"]);
  });
});

describe("An embryo transfer, read back", () => {
  /** The calf Vega carried out of Andromeda's embryo, and a twin born with it. */
  const ET_CALVING = {
    ...CALVING,
    damId: VEGA.id,
    breedingRecordId: TRANSFER.id,
    twin: { vigor: "vigorous", sex: "male", animalId: "01ARZ3NDEKTSV4RRFFQ69G5A04" },
  } as CalvingRecord;

  const rows = (animal: Animal) =>
    history({
      animal,
      animals: [ANDROMEDA, VEGA, CALF],
      outsiders: [],
      zones: [],
      placements: [],
      health: [],
      weights: [],
      breedings: [TRANSFER],
      calvings: [ET_CALVING],
      heats: [],
      flushes: [FLUSH],
      now: new Date("2026-12-01"),
    });

  it("says on the calf's history whose embryo it was and who carried it", () => {
    const born = rows(CALF).find((row) => row.title === "Born");

    expect(born?.line).toContain("embryo A1 out of Andromeda");
    expect(born?.line).toContain("carried by Vega");
    expect(born?.line).toContain("a twin");
    expect(born?.line).not.toContain("out of Vega");
  });

  it("says on the carrier's history whose embryo went in, and that she had twins", () => {
    const all = rows(VEGA);

    expect(all.find((row) => row.title.startsWith("ET"))?.line).toContain(
      "embryo A1 out of Andromeda",
    );
    expect(all.some((row) => row.title.startsWith("Calved twins"))).toBe(true);
  });

  it("lists the flush on the donor's history, counted off the breeding", () => {
    const flushed = rows(ANDROMEDA).find((row) => row.title === "Flushed");

    expect(flushed?.line).toContain("2 embryos: 1 frozen, 1 put in");
  });

  it("names the donor on the breeding log's row", () => {
    stored.current = { animals: [ANDROMEDA, VEGA], breedingRecords: [TRANSFER] };
    view(<BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    const log = screen.getByRole("table", { name: /Breeding records/ });
    const cell = within(log).getByText(/Embryo A1 out of/).parentElement as HTMLElement;
    expect(within(cell).getByRole("link", { name: /Andromeda/ })).toBeTruthy();
  });
});

describe("A calf that did not make it into the herd", () => {
  it("closes the form once the calving is on file, so it cannot be recorded twice", async () => {
    // The second animal write fails: the calving and the first calf are saved.
    saved.failAnimal = 2;
    const user = userEvent.setup();
    const panel = calvingForm(ANDROMEDA);

    await user.click(within(panel).getByRole("checkbox", { name: "Twins" }));
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    const after = await screen.findByRole("dialog", { name: "Recorded" });
    expect(within(after).getByRole("alert")).toHaveTextContent(
      "Calving saved with one calf. The other is not in the herd yet. Open the calving in the calving log to add it.",
    );
    // Nothing left to press that would write the calving again.
    expect(screen.queryByRole("button", { name: "Record calving" })).toBeNull();
    expect(wrote("calvingRecords")).toHaveLength(1);
    expect(wrote("animals")).toHaveLength(1);
    // It does not say the other calf was stillborn: it was not.
    expect(within(after).queryByText(/stillborn/)).toBeNull();
  });

  it("keeps the form when nothing was saved at all", async () => {
    const user = userEvent.setup();
    const panel = calvingForm(ANDROMEDA);

    await user.click(within(panel).getByRole("checkbox", { name: "Assisted" }));
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent(/cannot be ease 1/);
    expect(screen.getByRole("button", { name: "Record calving" })).toBeTruthy();
    expect(saved.created).toEqual([]);
  });

  it("is added from the calving, with its dam and sire, when it is the first calf", async () => {
    stored.current = {
      animals: [ANDROMEDA, VEGA],
      breedingRecords: [{ ...AI_SERVICE, bullId: VEGA.id }],
      calvingRecords: [{ ...CALVING, calfAnimalId: undefined }],
    };
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });
    const missing = within(sheet).getByRole("group", { name: "The calf is not in the herd yet" });
    const tag = within(missing).getByLabelText(named("Calf tag"));
    await user.clear(tag);
    await user.type(tag, "603P");
    await user.click(within(missing).getByRole("button", { name: "Add the calf to the herd" }));

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(1));
    expect(wrote("animals")[0]?.input).toMatchObject({ tagNumber: "603P", sex: "female" });
    expect(wrote("cattleProfiles")[0]?.input).toMatchObject({
      dam: { kind: "animal", id: ANDROMEDA.id },
      sire: { kind: "animal", id: VEGA.id },
    });
    // No second calving: the one on file is pointed at the calf.
    expect(wrote("calvingRecords")).toEqual([]);
    await vi.waitFor(() => expect(changed("calvingRecords")).toHaveLength(1));
    expect(changed("calvingRecords")[0]?.patch["calfAnimalId"]).toBeTruthy();
    expect((await screen.findAllByText("603P is in the herd.")).length).toBeGreaterThan(0);
  });

  it("is added from the calving when it is the twin, keeping what is on file about it", async () => {
    stored.current = {
      animals: [ANDROMEDA, VEGA, CALF],
      breedingRecords: [AI_SERVICE],
      calvingRecords: [{ ...CALVING, twin: { vigor: "weak", sex: "male", birthWeightLb: 61 } }],
    };
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });
    const missing = within(sheet).getByRole("group", {
      name: "The second calf is not in the herd yet",
    });

    // It cannot take the first calf's tag.
    const tag = within(missing).getByLabelText(named("Second calf tag"));
    await user.clear(tag);
    await user.type(tag, "601P");
    await user.click(
      within(missing).getByRole("button", { name: "Add the second calf to the herd" }),
    );
    expect(within(missing).getByRole("alert")).toHaveTextContent(
      "The two calves need different tags.",
    );
    expect(saved.created).toEqual([]);

    await user.clear(tag);
    await user.type(tag, "604P{Enter}");

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(1));
    expect(wrote("animals")[0]?.input).toMatchObject({ tagNumber: "604P", sex: "male" });
    expect(wrote("weightRecords")[0]?.input).toMatchObject({ weightLb: 61, context: "birth" });
    await vi.waitFor(() => expect(changed("calvingRecords")).toHaveLength(1));
    expect(changed("calvingRecords")[0]?.patch["twin"]).toMatchObject({
      vigor: "weak",
      sex: "male",
      birthWeightLb: 61,
    });
  });
});

describe("A calf made before its calving was marked", () => {
  beforeEach(() => {
    stored.current = {
      animals: [ANDROMEDA, VEGA, CALF],
      breedingRecords: [AI_SERVICE],
      // The calving does not name the calf: the write that marks it never landed.
      calvingRecords: [{ ...CALVING, calfAnimalId: undefined }],
      cattleProfiles: [{ animalId: CALF.id, dam: { kind: "animal", id: ANDROMEDA.id } }],
    };
  });

  it("is found again and marked on the calving, never made a second time", async () => {
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });

    // It says which calf, and asks for no tag: the animal already has one.
    expect(within(sheet).getByText(/601P was added for this calving/)).toBeTruthy();
    expect(within(sheet).queryByLabelText(named("Calf tag"))).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Add the calf to the herd" })).toBeNull();

    await user.click(within(sheet).getByRole("button", { name: "Mark the calving" }));

    await vi.waitFor(() => expect(changed("calvingRecords")).toHaveLength(1));
    expect(changed("calvingRecords")[0]?.patch).toEqual({ calfAnimalId: CALF.id });
    expect(wrote("animals")).toEqual([]);
  });

  it("still asks for a tag when no animal was left behind", async () => {
    stored.current = { ...stored.current, cattleProfiles: [] };
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });
    expect(within(sheet).getByLabelText(named("Calf tag"))).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Add the calf to the herd" })).toBeTruthy();
  });
});

describe("A customer's cow on the calving screen", () => {
  const THEIRS = { ...VEGA, ownership: "client" } as Animal;

  beforeEach(() => {
    stored.current = { animals: [ANDROMEDA, THEIRS], breedingRecords: [] };
  });

  it("offers no herd tag, and takes the calf's color in its place", async () => {
    const user = userEvent.setup();
    const panel = calvingForm(THEIRS);

    // A customer's calves are not in the herd's run of numbers.
    const tag = within(panel).getByLabelText(/^Calf tag \(optional\)/) as HTMLInputElement;
    expect(tag.value).toBe("");

    await user.click(screen.getByRole("button", { name: "Record calving" }));
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Give the calf's color");
    expect(saved.created).toEqual([]);

    await user.type(within(panel).getByLabelText(named("Calf color")), "black baldy");
    await user.click(screen.getByRole("button", { name: "Record calving" }));

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(1));
    expect(wrote("animals")[0]?.input).toMatchObject({ color: "black baldy", ownership: "client" });
    expect(wrote("animals")[0]?.input["tagNumber"]).toBeUndefined();
  });
});

describe("A save that stops part way through the cows", () => {
  it("says who was saved and who was not, and leaves no live form to press again", async () => {
    saved.failHeat = 2;
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <ToastProvider>
        <BreedingDetails
          propertyId={PROPERTY}
          actorId={ACTOR}
          kind="heat"
          onKind={() => {}}
          animals={[ANDROMEDA, VEGA]}
          onSaved={onSaved}
        />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Save for 2 animals" }));

    // The first cow saved; the second did not. That is the result, not an
    // error over a form whose Save would give the first cow a second heat.
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(wrote("heatRecords").map((write) => write.input["animalId"])).toEqual([ANDROMEDA.id]);
    const summary = onSaved.mock.calls[0]?.[0] as { headline: string; detail: string };
    expect(summary.headline).toBe("Saved for 1 of 2 animals");
    expect(summary.detail).toContain("Not saved for Vega");
    expect(summary.detail).toContain("Log it again for that one only.");
  });

  it("keeps the form, with the reason, when not one cow was saved", async () => {
    saved.failHeat = 1;
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <ToastProvider>
        <BreedingDetails
          propertyId={PROPERTY}
          actorId={ACTOR}
          kind="heat"
          onKind={() => {}}
          animals={[ANDROMEDA, VEGA]}
          onSaved={onSaved}
        />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Save for 2 animals" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save that");
    expect(onSaved).not.toHaveBeenCalled();
    expect(wrote("heatRecords")).toEqual([]);
  });
});

describe("A second press while the first is still saving", () => {
  it("records one calving, not two", async () => {
    const panel = calvingForm(ANDROMEDA);
    const form = panel.querySelector("form") as HTMLFormElement;

    // Two submits back to back, as a held Enter sends them.
    fireEvent.submit(form);
    fireEvent.submit(form);

    await vi.waitFor(() => expect(wrote("animals")).toHaveLength(1));
    expect(wrote("calvingRecords")).toHaveLength(1);
  });
});

describe("A tag typed before the cow was changed", () => {
  it("does not follow the form from one of ours to a customer's cow", async () => {
    const theirs = { ...VEGA, ownership: "client" } as Animal;
    stored.current = { animals: [ANDROMEDA, theirs], breedingRecords: [] };
    const user = userEvent.setup();
    const panel = calvingForm(ANDROMEDA);

    const tag = within(panel).getByLabelText(named("Calf tag"));
    await user.clear(tag);
    await user.type(tag, "777P");
    await user.selectOptions(within(panel).getByLabelText(named("Dam")), theirs.id);

    // The herd's number is gone: a customer's calf is not in that run.
    expect((within(panel).getByLabelText(named("Calf tag")) as HTMLInputElement).value).toBe("");
    expect(within(panel).getByLabelText(named("Calf color"))).toBeTruthy();
  });
});

describe("Twins that were made and never marked on the calving", () => {
  it("gives the bull calf's place the bull calf, and asks for the heifer", async () => {
    const BULL = { ...CALF, id: "01ARZ3NDEKTSV4RRFFQ69G5A05", tagNumber: "602P", sex: "male" };
    stored.current = {
      animals: [ANDROMEDA, VEGA, BULL],
      breedingRecords: [AI_SERVICE],
      // A heifer first and a bull second, neither marked on the calving.
      calvingRecords: [
        { ...CALVING, calfAnimalId: undefined, twin: { vigor: "vigorous", sex: "male" } },
      ],
      cattleProfiles: [{ animalId: BULL.id, dam: { kind: "animal", id: ANDROMEDA.id } }],
    };
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });

    // The heifer was never made: she is asked for. The bull is only marked.
    const first = within(sheet).getByRole("group", { name: "The calf is not in the herd yet" });
    const second = within(sheet).getByRole("group", {
      name: "The second calf is not in the herd yet",
    });
    expect(within(first).getByLabelText(named("Calf tag"))).toBeTruthy();
    expect(within(second).getByText(/602P was added for this calving/)).toBeTruthy();

    await user.click(within(second).getByRole("button", { name: "Mark the calving" }));
    await vi.waitFor(() => expect(changed("calvingRecords")).toHaveLength(1));
    expect(changed("calvingRecords")[0]?.patch).toEqual({
      twin: { vigor: "vigorous", sex: "male", animalId: BULL.id },
    });
    expect(wrote("animals")).toEqual([]);
  });
});

describe("The sire an embryo brought", () => {
  beforeEach(() => {
    stored.current = { animals: [ANDROMEDA, VEGA], flushRecords: [FLUSH] };
  });

  it("leaves with the embryo, so one flush's bull is not saved on another pick", async () => {
    const user = userEvent.setup();
    view(<BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await user.click(
      screen.getAllByRole("button", { name: "Record a breeding" })[0] as HTMLElement,
    );
    const panel = screen.getByRole("dialog", { name: "Record a breeding" });

    await pick(user, panel, "Dam", "Vega");
    await user.selectOptions(within(panel).getByLabelText(named("Method")), "ET");
    await pick(user, panel, "Donor cow", "Andromeda");
    await user.selectOptions(within(panel).getByLabelText(named("Embryo")), "E1");
    // Changed their mind: no embryo off the flush after all.
    await user.selectOptions(within(panel).getByLabelText(named("Embryo")), "");
    await user.click(screen.getByRole("button", { name: "Record breeding" }));

    await vi.waitFor(() => expect(wrote("breedingRecords")).toHaveLength(1));
    const input = wrote("breedingRecords")[0]?.input ?? {};
    expect(input["embryoDonorId"]).toBe(ANDROMEDA.id);
    expect(input["embryoId"]).toBeUndefined();
    expect(input["sireName"]).toBeUndefined();
  });
});

describe("A second press after half a save", () => {
  it("does not add the second calf again when the edit after it failed", async () => {
    stored.current = {
      animals: [ANDROMEDA, VEGA, CALF],
      breedingRecords: [AI_SERVICE],
      calvingRecords: [CALVING],
    };
    // The twin goes on, its animal is made and marked, and then the edit fails.
    saved.failCalvingUpdate = 3;
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });
    await user.click(within(sheet).getByRole("button", { name: "Add a second calf" }));
    const tag = within(sheet).getByLabelText(named("Second calf tag"));
    await user.clear(tag);
    await user.type(tag, "602P");
    await user.click(screen.getByRole("button", { name: "Save calving" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Could not save that");
    // The calf is on file, and the sheet says so in place of the fields.
    expect(within(sheet).getByText("The second calf is saved.")).toBeTruthy();
    expect(within(sheet).queryByLabelText(named("Second calf tag"))).toBeNull();
    expect(wrote("animals")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Save calving" }));

    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(wrote("animals")).toHaveLength(1);
    // The twin was written once, and never written back without its animal.
    const twins = changed("calvingRecords")
      .map((write) => write.patch as { twin?: { animalId?: string } })
      .filter((patch) => patch.twin !== undefined);
    expect(twins).toHaveLength(2);
    expect(twins[1]?.twin?.animalId).toBeTruthy();
    expect((await screen.findAllByText("602P is in the herd.")).length).toBeGreaterThan(0);
  });

  it("marks the calving with a calf already made, and never makes it twice", async () => {
    stored.current = {
      animals: [ANDROMEDA, VEGA],
      breedingRecords: [AI_SERVICE],
      calvingRecords: [{ ...CALVING, calfAnimalId: undefined }],
    };
    // The animal is made, and marking the calving with it fails once.
    saved.failCalvingUpdate = 1;
    const user = userEvent.setup();
    view(<CalvingScreen propertyId={PROPERTY} actorId={ACTOR} />);

    await user.click(
      screen.getAllByRole("button", { name: /^Edit Andromeda.* calving/ })[0] as HTMLElement,
    );
    const sheet = screen.getByRole("dialog", { name: "Edit this calving" });
    const missing = within(sheet).getByRole("group", { name: "The calf is not in the herd yet" });
    const tag = within(missing).getByLabelText(named("Calf tag"));
    await user.clear(tag);
    await user.type(tag, "603P");
    await user.click(within(missing).getByRole("button", { name: "Add the calf to the herd" }));

    expect(await within(missing).findByRole("alert")).toHaveTextContent(
      "603P is in the herd, but this calving is not marked with it yet. Press Mark the calving to finish.",
    );
    // The tag is no longer asked for: there is no second animal to make.
    expect(within(missing).queryByLabelText(named("Calf tag"))).toBeNull();
    expect(wrote("animals")).toHaveLength(1);

    await user.click(within(missing).getByRole("button", { name: "Mark the calving" }));

    await vi.waitFor(() => expect(changed("calvingRecords")).toHaveLength(1));
    expect(wrote("animals")).toHaveLength(1);
    expect(wrote("cattleProfiles")).toHaveLength(1);
    expect(changed("calvingRecords")[0]?.patch["calfAnimalId"]).toBeTruthy();
  });

  it("still takes an embryo's sire back out after the method was changed and changed back", async () => {
    stored.current = { animals: [ANDROMEDA, VEGA], flushRecords: [FLUSH] };
    const user = userEvent.setup();
    view(<BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />);
    await user.click(
      screen.getAllByRole("button", { name: "Record a breeding" })[0] as HTMLElement,
    );
    const panel = screen.getByRole("dialog", { name: "Record a breeding" });

    await pick(user, panel, "Dam", "Vega");
    await user.selectOptions(within(panel).getByLabelText(named("Method")), "ET");
    await pick(user, panel, "Donor cow", "Andromeda");
    await user.selectOptions(within(panel).getByLabelText(named("Embryo")), "E1");
    // The embryo fields go away and come back; the pick is kept beside them.
    await user.selectOptions(within(panel).getByLabelText(named("Method")), "AI");
    await user.selectOptions(within(panel).getByLabelText(named("Method")), "ET");
    await user.selectOptions(within(panel).getByLabelText(named("Embryo")), "");
    await user.click(screen.getByRole("button", { name: "Record breeding" }));

    await vi.waitFor(() => expect(wrote("breedingRecords")).toHaveLength(1));
    const input = wrote("breedingRecords")[0]?.input ?? {};
    expect(input["embryoId"]).toBeUndefined();
    expect(input["sireName"]).toBeUndefined();
  });
});
