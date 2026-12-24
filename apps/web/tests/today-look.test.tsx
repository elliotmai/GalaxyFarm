import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Contact, Ulid, Zone } from "@galaxy-farm/core";

/**
 * What Today's look relies on in the markup (look stage K2): the page's name
 * on the skeleton before the records are read, a top line that leaves out a
 * count with no source, the small plan drawn only when the place has outlines,
 * the breeding facts drawn only from recorded dates, and real tag shapes only
 * for customer cattle. Made-up people and animals only.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
}));
const gate = vi.hoisted(() => ({ ready: true }));

vi.mock("@/app/(breeder)/breeder/_actions", () => ({
  addOfficeNote: vi.fn(),
  wipeOfficeNote: vi.fn(),
  pinOfficeNote: vi.fn(),
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useRecord: () => ({ record: undefined, loading: false }),
  useStoresReady: () => gate.ready,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: true, value: {} }),
    update: async () => ({ ok: true, value: {} }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {} }),
}));

vi.mock("@/app/_components/sync-provider", () => ({
  useSync: () => ({
    offline: false,
    problem: undefined,
    syncing: false,
    pending: 0,
    stuck: 0,
    retryStuck: async () => {},
  }),
  useSyncEngine: () => ({
    store: undefined,
    syncNow: async () => {},
    retryStuck: async () => {},
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { Dashboard } = await import("../app/(admin)/admin/_components/dashboard.js");
const { BreedingGroupEntry } =
  await import("../app/(admin)/admin/_components/breeding-group-card.js");

const ZONE = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5FZ1" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  name: "North Trap",
  type: "pasture",
  indoor: false,
  baselineSafetyLevel: 1,
  waterSourceIds: [],
  resting: false,
  active: true,
} as Zone;

function dashboard(container: HTMLElement) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <Dashboard propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
    { container },
  );
}

beforeEach(() => {
  gate.ready = true;
  stored.current = { zones: [ZONE], animals: [], zoneAssignments: [], waterSources: [] };
});

describe("Today on the first paint", () => {
  it("names the page on the skeleton, before the records are read", () => {
    gate.ready = false;
    const { container } = dashboard(document.createElement("div"));
    expect(container.querySelector("h1")?.textContent).toBe("Today");
    expect(container.querySelector("[data-look]")).toBeNull();
  });
});

describe("the top of Today", () => {
  it("leaves out the count when no chores are set up, and says so where the jobs go", () => {
    const { container } = dashboard(document.createElement("div"));
    // No chores and no feeding plans: a tile reading "0 of 0 done" would be a count with no source.
    expect(container.querySelector("[data-done-count]")).toBeNull();
    expect(container.querySelector('[role="progressbar"]')).toBeNull();
    expect(container.textContent).toContain("Nothing is on today's list.");
  });

  it("draws no plan for a place with no outlines", () => {
    const { container } = dashboard(document.createElement("div"));
    expect(container.querySelector('svg[aria-label="Plan of the place"]')).toBeNull();
  });

  it("draws the live plan once a zone has an outline", () => {
    stored.current = {
      ...stored.current,
      zones: [
        {
          ...ZONE,
          boundary: [
            { lat: 39.1, lng: -84.5 },
            { lat: 39.1, lng: -84.499 },
            { lat: 39.101, lng: -84.499 },
          ],
        },
      ],
    };
    const { container } = dashboard(document.createElement("div"));
    const plan = container.querySelector('svg[aria-label="Plan of the place"]');
    expect(plan?.querySelectorAll("path[data-zone]")).toHaveLength(1);
    // Ranch now: the live plan, a way to play the day, and what is late in words.
    const card = plan?.closest('section[aria-label="Ranch now"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("Nothing late on the place");
    expect(card?.textContent).toContain("Play day");
  });
});

describe("the breeding group sheet", () => {
  function cow(fields: Partial<Animal> & Pick<Animal, "id" | "name">): Animal {
    return {
      propertyId: PROPERTY,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
      species: "cattle",
      sex: "female",
      dobIsEstimate: false,
      status: "active",
      ownership: "own",
      safetyLevel: 1,
      photoKeys: [],
      ...fields,
    } as Animal;
  }

  const GROUP_ID = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
  const CUSTOMER_TAGGED = cow({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid,
    name: "Dot",
    ownership: "client",
    ownerId: OWNER,
    tagNumber: "14",
    tagColor: "yellow",
  });
  const CUSTOMER_BLANK = cow({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FA2" as Ulid,
    name: "Bell",
    ownership: "client",
    ownerId: OWNER,
    tagNumber: "   ",
  });
  const OUR_TAGGED = cow({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FA3" as Ulid,
    name: "Clover",
    tagNumber: "9",
  });

  /** A group that opened today, with the three cows in it and no protocol steps yet. */
  function breeding(steps: unknown[] = []) {
    const group = {
      id: GROUP_ID,
      name: "Spring run",
      startsOn: new Date(),
      animalIds: [CUSTOMER_TAGGED.id, CUSTOMER_BLANK.id, OUR_TAGGED.id],
    };
    const owner = {
      id: OWNER,
      propertyId: PROPERTY,
      name: "Test Owner",
      lastName: "Owner",
    } as unknown as Contact;
    return {
      group,
      facts: {
        group,
        animals: [CUSTOMER_TAGGED, CUSTOMER_BLANK, OUR_TAGGED],
        dropOffs: [],
        steps,
        heats: [],
        breedings: [],
      },
      contacts: [owner],
      drops: [],
    };
  }

  it("draws a tag only for a customer's cow with a tag number, and counts only the customer cattle not drawn", () => {
    const { container } = render(<BreedingGroupEntry breeding={breeding() as never} />);
    expect(container.querySelectorAll("[data-tag]")).toHaveLength(1);
    // A real tag shape, not a colored box.
    expect(container.querySelector("[data-tag] [data-tag-shape]")?.textContent).toBe("14");
    // The tag has her number, so the line under it is only whose she is.
    expect(container.querySelector("[data-tag-owner]")?.textContent).toBe("Owner");
    // Bell is a customer's cow with no tag number. Clover is ours, so she is not counted.
    expect(container.querySelector("[data-tags-more]")?.textContent).toBe("and 1 more");
  });

  it("shows only the dates the record has: no Lutalyse without a given date, no derived heat date", () => {
    const { container } = render(<BreedingGroupEntry breeding={breeding() as never} />);
    const labels = [...container.querySelectorAll("[data-fact] dt")].map(
      (node) => node.textContent,
    );
    expect(labels).toEqual(["CIDR in"]);
  });

  it("shows the Lutalyse date when it is recorded", () => {
    const steps = [
      {
        id: "s1",
        groupId: GROUP_ID,
        animalId: CUSTOMER_TAGGED.id,
        step: "lutalyse",
        doneAt: new Date(),
      },
    ];
    const { container } = render(<BreedingGroupEntry breeding={breeding(steps) as never} />);
    const labels = [...container.querySelectorAll("[data-fact] dt")].map(
      (node) => node.textContent,
    );
    expect(labels).toEqual(["CIDR in", "Lutalyse"]);
  });
});
