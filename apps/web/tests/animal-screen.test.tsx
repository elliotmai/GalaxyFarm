import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * One animal's page (spec §7, V2 Animal).
 *
 * The page is a navy block with her name and the news, her story in
 * sentences, her details one tap away, where she is, six buttons into the Log
 * flow, Coming up, and one merged History (look K5). Pinned here: the buttons
 * carry the Log's query contract for *this* animal, History merges every kind
 * of record newest first, and the details (the papers above all) are one tap
 * from the top and still write.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  writes: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useStoresReady: () => true,
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      stored.writes.push(input);
      return { ok: true, value: input };
    },
    update: async (_id: string, patch: Record<string, unknown>) => {
      stored.writes.push(patch);
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/cattle/42",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: () => {}, push: () => {} }),
}));

// The photo controls reach for the attachment pipeline, which is not what is
// under test here.
vi.mock("@/app/_components/photo-panel", () => ({
  PhotoQuickCapture: () => <button type="button">Photo</button>,
  PhotoPanel: () => <p>Photos</p>,
}));

vi.mock("@/lib/photos/use-photos", () => ({
  useAttachPhotos: () => ({
    busy: false,
    problem: undefined,
    attach: async () => {},
    clearProblem: () => {},
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { AnimalScreen } =
  await import("../app/(admin)/admin/cattle/[id]/_components/animal-screen.js");

const COW: Animal = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  species: "cattle",
  name: "Daisy",
  tagNumber: "42",
  sex: "female",
  dob: new Date("2019-04-01"),
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 4,
  photoKeys: [],
} as Animal;

function view() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <AnimalScreen slug="42" propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

// The records below are from 2026, and a date from another year says its year.
afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T12:00:00") });
  stored.current = { animals: [COW] };
  stored.writes = [];
});

const ZONE = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;

describe("the animal page", () => {
  it("leads with who she is and opens the Log for her from its buttons", async () => {
    view();

    expect(screen.getByRole("heading", { level: 1, name: "Daisy 42" })).toBeTruthy();
    expect(screen.getAllByText("42").length).toBeGreaterThan(0);
    expect(screen.queryAllByRole("tab")).toHaveLength(0);

    // Six buttons: five lead, chosen by her state, the likeliest first and
    // filled in; the sixth is More, with the rest under it.
    expect(screen.getByRole("heading", { level: 2, name: "What happened?" })).toBeTruthy();
    const actions = screen.getByRole("navigation", { name: "Log for this animal" });
    const leading = within(actions).getAllByRole("link");
    expect(leading.map((link) => link.textContent)).toEqual([
      "In heat",
      "Bred",
      "Treated",
      "Weighed",
      "Moved",
    ]);
    expect(leading[0]?.hasAttribute("data-lead")).toBe(true);
    expect(leading.filter((link) => link.hasAttribute("data-lead"))).toHaveLength(1);
    expect(leading[0]?.getAttribute("href")).toBe(
      `/admin/log?kind=heat&animals=${COW.id}&from=%2Fadmin%2Fcattle%2F42`,
    );

    const moreButton = within(actions).getByRole("button", { name: "More" });
    expect(moreButton.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(moreButton);
    expect(moreButton.getAttribute("aria-expanded")).toBe("true");
    const more = screen.getByRole("navigation", { name: "More things to log for this animal" });
    // Died shows for a live animal; Photo is the camera and is not a link.
    expect(within(more).getAllByRole("link")).toHaveLength(3);
    expect(within(more).getByLabelText("Photo")).toBeTruthy();
    expect(
      within(actions)
        .getByRole("link", { name: /Treated/ })
        .getAttribute("href"),
    ).toBe(`/admin/log?kind=treatment&animals=${COW.id}&from=%2Fadmin%2Fcattle%2F42`);
    expect(
      within(more)
        .getByRole("link", { name: /Calved/ })
        .getAttribute("href"),
    ).toBe(`/admin/log?kind=calving&animals=${COW.id}&from=%2Fadmin%2Fcattle%2F42`);
  });

  it("says her name and the news in one navy block, then her story in sentences", () => {
    const BRED = "01ARZ3NDEKTSV4RRFFQ69G5B01";
    const due = new Date();
    due.setDate(due.getDate() + 3);
    const bredOn = new Date(due.getTime() - 283 * 86_400_000);
    stored.current = {
      animals: [COW],
      breedingRecords: [
        {
          id: BRED,
          damId: COW.id,
          method: "AI",
          sireName: "Ridgeline",
          date: bredOn,
          gestationDays: 283,
        },
      ],
    };
    const { container } = view();

    const hero = container.querySelector("[data-animal-hero]") as HTMLElement;
    expect(hero.getAttribute("data-theme")).toBe("flying-iron");
    expect(within(hero).getByRole("heading", { level: 1, name: "Daisy 42" })).toBeTruthy();
    const news = hero.querySelector("[data-animal-news]")?.textContent ?? "";
    expect(news).toMatch(/^Due \w+day, \w+ \d+/);
    expect(news).toContain("in 3 days");

    const story = container.querySelector("[data-animal-story]")?.textContent ?? "";
    expect(story).toMatch(/^Seven-year-old cow\. Bred .+ by AI to Ridgeline\.$/);
    // A bred cow leads with Calved.
    const actions = screen.getByRole("navigation", { name: "Log for this animal" });
    expect(within(actions).getAllByRole("link")[0]?.textContent).toBe("Calved");
  });

  it("shows where she is, with Move her beside it", () => {
    stored.current = {
      animals: [COW],
      zones: [{ id: ZONE, name: "Pasture 3", type: "pasture", indoor: false, active: true }],
      zoneAssignments: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5M01",
          animalId: COW.id,
          zoneId: ZONE,
          periodFrom: new Date("2026-03-01T12:00:00"),
          slot: "outside",
        },
      ],
    };
    const { container } = view();

    const where = container.querySelector("[data-animal-where]") as HTMLElement;
    expect(within(where).getByRole("link", { name: "Pasture 3" }).getAttribute("href")).toBe(
      `/admin/farm/${ZONE}`,
    );
    expect(where.textContent).toContain("Since March 1");
    expect(within(where).getByRole("link", { name: "Move her" }).getAttribute("href")).toBe(
      `/admin/log?kind=move&animals=${COW.id}&from=%2Fadmin%2Fcattle%2F42`,
    );
  });

  it("says whose a customer's cow is, under her name", () => {
    const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;
    stored.current = {
      animals: [{ ...COW, ownership: "client", ownerId: OWNER, status: "boarding" }],
      contacts: [{ id: OWNER, name: "Dana Whitlow", tags: [], emails: [], phones: [] }],
    };
    const { container } = view();

    const hero = container.querySelector("[data-animal-hero]") as HTMLElement;
    expect(within(hero).getByText("Belongs to Dana Whitlow")).toBeTruthy();
    // Boarding is how she is here, not news.
    expect(hero.querySelector("[data-animal-news]")).toBeNull();
  });

  it("still says she is a customer's when the owner is not on this device", () => {
    stored.current = {
      animals: [{ ...COW, ownership: "client", status: "boarding" }],
    };
    const { container } = view();
    const hero = container.querySelector("[data-animal-hero]") as HTMLElement;
    expect(within(hero).getByText("Belongs to a customer")).toBeTruthy();
  });

  it("says a cow in a stall has no pasture, beside the move", () => {
    const STALL = "01ARZ3NDEKTSV4RRFFQ69G5S01" as Ulid;
    stored.current = {
      animals: [COW],
      zones: [{ id: STALL, name: "Barn stall 2", type: "stall", indoor: true, active: true }],
      zoneAssignments: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5M02",
          animalId: COW.id,
          zoneId: STALL,
          periodFrom: new Date("2026-03-01T12:00:00"),
          slot: "inside",
        },
      ],
    };
    const { container } = view();
    const where = container.querySelector("[data-animal-where]") as HTMLElement;
    expect(within(where).getByRole("link", { name: "Barn stall 2" })).toBeTruthy();
    expect(where.textContent).toContain("No pen or pasture");
  });

  it("says a stillborn calf as a loss in her story", () => {
    stored.current = {
      animals: [COW],
      calvingRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5K01",
          damId: COW.id,
          date: new Date("2026-03-03T12:00:00"),
          calvingEase: 1,
          vigor: "stillborn",
          assisted: false,
        },
      ],
    };
    const { container } = view();
    const story = container.querySelector("[data-animal-story]")?.textContent ?? "";
    expect(story).toContain("She lost her last calf March 3.");
    expect(story).not.toContain("was born");
  });

  it("says she has no pen, and still offers the move", () => {
    const { container } = view();
    const where = container.querySelector("[data-animal-where]") as HTMLElement;
    expect(where.textContent).toContain("No pen or pasture");
    expect(within(where).getByRole("link", { name: "Move her" })).toBeTruthy();
    // Said once, beside the button that fixes it, and not again as the news.
    expect(container.querySelector("[data-animal-news]")).toBeNull();
  });

  it("merges every kind of record into one History, newest first", () => {
    stored.current = {
      animals: [COW],
      zones: [{ id: ZONE, name: "Pasture 3", indoor: false, active: true }],
      zoneAssignments: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5M01",
          animalId: COW.id,
          zoneId: ZONE,
          periodFrom: new Date("2026-03-01"),
          slot: "outside",
        },
      ],
      weightRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5W01",
          animalId: COW.id,
          date: new Date("2026-10-02"),
          weightLb: 1084,
          context: "other",
        },
      ],
      healthRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
          animalId: COW.id,
          type: "vaccination",
          product: "Scour vaccine",
          date: new Date("2026-09-20"),
        },
      ],
      heatRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5E01",
          animalId: COW.id,
          observedAt: new Date("2026-05-10"),
          intensity: "standing",
        },
      ],
    };
    view();

    const list = screen.getByRole("list", { name: "History for Daisy 42" });
    const titles = within(list)
      .getAllByRole("listitem")
      .map((item) => item.querySelector(".font-semibold")?.textContent);
    expect(titles).toEqual([
      "Weighed 1,084 lb",
      "Scour vaccine",
      "In heat · standing",
      "Moved to Pasture 3",
    ]);
  });

  it("makes a withdrawal the news and puts it at the top of Coming up", () => {
    stored.current = {
      animals: [COW],
      healthRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5H02",
          animalId: COW.id,
          type: "treatment",
          product: "LA-200",
          date: new Date(),
          withdrawalDays: 28,
        },
      ],
    };
    view();

    const coming = screen.getByRole("list", { name: "Coming up" });
    expect(within(coming).getByText(/Withdrawal ends/)).toBeTruthy();
    const news = document.querySelector("[data-animal-news]")?.textContent ?? "";
    expect(news).toContain("Under withdrawal");
    expect(news).toContain("LA-200");
  });

  it("keeps her details one tap from the top, and adds a registration", async () => {
    const user = userEvent.setup();
    view();

    // Pedigree, registrations and genetics lead the row, and nothing is open yet.
    const details = screen.getByRole("group", { name: "Her details" });
    expect(
      within(details)
        .getAllByRole("button")
        .slice(0, 3)
        .map((chip) => chip.textContent),
    ).toEqual(["Pedigree", "Registrations", "Genetics"]);
    expect(screen.queryByRole("button", { name: /Add registration/ })).toBeNull();

    // Each of the three opens by its own tap, one at a time.
    for (const name of ["Pedigree", "Genetics"]) {
      const other = within(details).getByRole("button", { name });
      await user.click(other);
      expect(other.getAttribute("aria-pressed")).toBe("true");
      expect(
        within(details)
          .getAllByRole("button")
          .filter((button) => button.getAttribute("aria-pressed") === "true"),
      ).toHaveLength(1);
      // Something is drawn under the chips for it.
      expect(details.children.length).toBeGreaterThan(1);
    }

    // One tap.
    const chip = within(details).getByRole("button", { name: "Registrations" });
    await user.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");

    await user.click(screen.getByRole("button", { name: /Add registration/ }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/Registration number/), "4219133");
    await user.click(within(panel).getByRole("button", { name: "Add registration" }));

    const written = stored.writes[0]?.["registrations"] as { regNumber: string }[] | undefined;
    expect(written?.[0]?.regNumber).toBe("4219133");
  });
});
