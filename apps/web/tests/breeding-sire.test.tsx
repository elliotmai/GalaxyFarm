import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import type { SemenInventory } from "@galaxy-farm/module-cattle";

/**
 * Saying who the bull was (spec §5.2).
 *
 * An AI breeding could not be recorded at all. The form put the sire in a note
 * and set none of the record's sire fields, so the schema's "an AI breeding
 * needs a straw or a named sire" refused every one — and the answer it wanted
 * was one this farm often does not have. Semen is bought and thawed the same
 * morning, and cows go to somebody else's chute; there is no straw in our tank
 * for either.
 *
 * So the field takes four answers and the tests are about all four: a straw
 * out of the tank, a bull standing here, an ancestor on file, and a name typed
 * in. The last one is the one the bug was about.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
const saved = vi.hoisted(() => ({
  created: [] as { store: string; input: Record<string, unknown> }[],
  updated: [] as { store: string; id: string; patch: Record<string, unknown> }[],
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
      saved.created.push({ store, input });
      return { ok: true, value: { id: "01ARZ3NDEKTSV4RRFFQ69G5F99", ...input } };
    },
    update: async (id: string, patch: Record<string, unknown>) => {
      saved.updated.push({ store, id, patch });
      return { ok: true, value: { id, ...patch } };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/cattle/breeding",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { BreedingScreen } =
  await import("../app/(admin)/admin/cattle/breeding/_components/breeding-screen.js");

/** The day the form opens on, which is what an untouched date field stores. */
const TODAY = new Date();

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const STRAW_ID = "01ARZ3NDEKTSV4RRFFQ69G5S01" as Ulid;
const EMPTY_STRAW_ID = "01ARZ3NDEKTSV4RRFFQ69G5S02" as Ulid;

const ANDROMEDA = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  species: "cattle",
  name: "Andromeda",
  tagNumber: "6001A",
  sex: "female",
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 1,
  photoKeys: [],
} as Animal;

const straw = (fields: Partial<SemenInventory> & Pick<SemenInventory, "id" | "sireName">) =>
  ({
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    strawsOnHand: 4,
    ...fields,
  }) as SemenInventory;

const MONTEGO_EXTERNAL = "01ARZ3NDEKTSV4RRFFQ69G5E01" as Ulid;

/** A cane joined to the ancestor the catalog import brought across. */
const MONTEGO = straw({
  id: STRAW_ID,
  sireName: "ZNT Montego Bay",
  sireExternalId: MONTEGO_EXTERNAL,
  strawsOnHand: 4,
  tank: "1",
  canister: "3",
});
const USED_UP = straw({ id: EMPTY_STRAW_ID, sireName: "SULL Solution", strawsOnHand: 0 });

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <BreedingScreen propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

const named = (label: string) => new RegExp(`^${label}\\b`);

/** The form is a side panel, opened from the header. */
async function openForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole("button", { name: "Record a breeding" })[0] as HTMLElement);
}

/**
 * Pick a row out of a type-to-filter picker by typing at it.
 *
 * The last one under that label, so a second picker of the same name
 * elsewhere on the screen can never be the one typed into.
 */
async function pick(user: ReturnType<typeof userEvent.setup>, label: string, typed: string) {
  const boxes = screen.getAllByRole("combobox", { name: named(label) });
  const box = boxes[boxes.length - 1] as HTMLElement;
  await user.click(box);
  await user.type(box, typed);
  return screen.findByRole("listbox", { name: named(label) });
}

/**
 * The sire picker (`BullPicker`): the group whose heading says Sire. The last
 * one under that name, like `pick`, so nothing else on the screen is used.
 */
function sireField() {
  const groups = screen.getAllByRole("group", { name: named("Sire") });
  return within(groups[groups.length - 1] as HTMLElement);
}

/** A row the picker shows, by the name on it: a straw in the tank, or a bull. */
async function chooseSire(user: ReturnType<typeof userEvent.setup>, row: RegExp) {
  await user.click(sireField().getByRole("button", { name: row }));
}

/** A bull on file nowhere: typed into "Type a bull", then used. */
async function typeSire(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(sireField().getByRole("textbox", { name: "Type a bull" }), name);
  await user.click(sireField().getByRole("button", { name: "Use this bull" }));
}

async function recordBreeding(sire: { readonly row: RegExp } | { readonly typed: string }) {
  const user = userEvent.setup();
  view();
  await openForm(user);

  const dams = await pick(user, "Dam", "Andromeda");
  await user.click(within(dams).getByRole("option", { name: /Andromeda/ }));

  if ("typed" in sire) await typeSire(user, sire.typed);
  else await chooseSire(user, sire.row);

  await user.click(screen.getByRole("button", { name: "Record breeding" }));
  return saved.created.filter((write) => write.store === "breedingRecords");
}

beforeEach(() => {
  saved.created = [];
  saved.updated = [];
  stored.current = { animals: [ANDROMEDA], semenInventory: [MONTEGO, USED_UP] };
});

describe("Recording an AI breeding", () => {
  it("saves one whose sire was only typed in", async () => {
    // The reported bug: no straw of him in the tank, no record of him on file,
    // the cow bred at somebody else's place — and the form refused to save.
    const written = await recordBreeding({ typed: "ZNT Bandwagon" });

    expect(written).toHaveLength(1);
    expect(written[0]?.input).toMatchObject({ method: "AI", sireName: "ZNT Bandwagon" });
    expect(screen.queryByText(/needs the sire/)).toBeNull();
  });

  it("stores the day that was typed, not the day before it", async () => {
    // Reported from the farm: breeding dates rolled back a day. The field
    // hands over `2026-02-14` and `new Date` of that is midnight *UTC*, which
    // renders as the 13th anywhere west of Greenwich — so the cow, her due
    // date, her window and her preg check were all a day early.
    //
    // Asserted on the local parts, because the fix is that the zone stops
    // mattering: midday local is the 14th wherever this runs.
    const written = await recordBreeding({ typed: "ZNT Bandwagon" });
    const stored = written[0]?.input["date"] as Date;

    expect(stored.getFullYear()).toBe(TODAY.getFullYear());
    expect(stored.getMonth()).toBe(TODAY.getMonth());
    expect(stored.getDate()).toBe(TODAY.getDate());
    expect(stored.getHours()).toBe(12);
  });

  it("offers the tank, with what is in it", async () => {
    const user = userEvent.setup();
    view();
    await openForm(user);

    const row = sireField().getByRole("button", { name: /ZNT Montego Bay/ });
    expect(row.textContent).toContain("4 straws");
    expect(row.textContent).toContain("Tank 1");
    // The tank is listed under its own heading, not mixed in with the bulls.
    expect(screen.getAllByRole("heading", { name: "In the tank" }).length).toBeGreaterThan(0);
  });

  it("links the straw and takes it off the count", async () => {
    const written = await recordBreeding({ row: /ZNT Montego Bay/ });

    expect(written[0]?.input).toMatchObject({
      semenInventoryId: STRAW_ID,
      sireName: "ZNT Montego Bay",
    });
    expect(saved.updated).toContainEqual({
      store: "semenInventory",
      id: STRAW_ID,
      patch: { strawsOnHand: 3 },
    });
  });

  it("still records a breeding against a cane already emptied, leaving the count alone", async () => {
    // A service entered a fortnight late is still that cow's service. The
    // count cannot go negative (§4.5), and that is not a reason to lose it.
    const written = await recordBreeding({ row: /SULL Solution/ });

    expect(written[0]?.input).toMatchObject({ semenInventoryId: EMPTY_STRAW_ID });
    expect(saved.updated.filter((write) => write.store === "semenInventory")).toEqual([]);
  });

  it("carries the straw's own sire onto the record, unasked", async () => {
    // The point of joining a cane to an ancestor in the tank: whoever filled
    // it in did the work of saying who the bull was, and nobody is asked again
    // in the chute. `sireOf` reads this at calving to pedigree the calf.
    const written = await recordBreeding({ row: /ZNT Montego Bay/ });

    expect(written[0]?.input).toMatchObject({ sireExternalId: MONTEGO_EXTERNAL });
  });

  it("keeps the whole sire question on one field", async () => {
    // Method, sire and date, and nothing to fill in twice: the straw's own
    // sire travels onto the record so the calving flow can pedigree the calf.
    const written = await recordBreeding({ row: /ZNT Montego Bay/ });

    expect(written[0]?.input).not.toHaveProperty("notes");
  });
});

describe("The breeding log", () => {
  it("shows who the sire was, however he was recorded", () => {
    stored.current = {
      ...stored.current,
      breedingRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid,
          propertyId: PROPERTY,
          createdAt: new Date("2026-02-14"),
          updatedAt: new Date("2026-02-14"),
          damId: ANDROMEDA.id,
          method: "AI",
          sireName: "ZNT Bandwagon",
          date: new Date("2026-02-14"),
        },
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5B02" as Ulid,
          propertyId: PROPERTY,
          createdAt: new Date("2026-03-01"),
          updatedAt: new Date("2026-03-01"),
          damId: ANDROMEDA.id,
          method: "AI",
          semenInventoryId: STRAW_ID,
          date: new Date("2026-03-01"),
        },
      ],
    };
    view();

    const log = screen.getByRole("table", { name: /Breeding records/ });
    // The sire used to live in a note, invisible from here.
    expect(within(log).getByText("ZNT Bandwagon")).toBeTruthy();
    expect(within(log).getByText("ZNT Montego Bay")).toBeTruthy();
    expect(within(log).getByText("straw")).toBeTruthy();
  });
});

describe("A preg check", () => {
  it("is entered in a panel and saved onto the service", async () => {
    // It used to unfold two selects inside the table row, which widened the
    // row it was in. The write is the same either way.
    const user = userEvent.setup();
    stored.current = {
      ...stored.current,
      breedingRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5B01" as Ulid,
          propertyId: PROPERTY,
          createdAt: new Date("2026-02-14"),
          updatedAt: new Date("2026-02-14"),
          damId: ANDROMEDA.id,
          method: "AI",
          sireName: "ZNT Bandwagon",
          date: new Date("2026-02-14"),
        },
      ],
    };
    view();

    await user.click(screen.getAllByRole("button", { name: "Preg check" })[0] as HTMLElement);
    const panel = screen.getByRole("dialog");
    // The result is one tap: a radio drawn as a tile, not a dropdown.
    await user.click(within(panel).getByRole("radio", { name: "Open" }));
    await user.click(within(panel).getByRole("button", { name: "Save result" }));

    expect(saved.updated).toContainEqual(
      expect.objectContaining({
        store: "breedingRecords",
        patch: { pregCheck: expect.objectContaining({ result: "open", method: "ultrasound" }) },
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
