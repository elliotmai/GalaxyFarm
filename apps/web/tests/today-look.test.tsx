import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Contact, Ulid, Zone } from "@galaxy-farm/core";

/**
 * The stock catalog look on Today (packages/ui/src/tokens/catalog.css) is set on
 * the wrapper outside the data gate, so the desk is there before the records
 * are. These pin what the look relies on in the markup: the scope on the
 * skeleton, the masthead figures left out when they have no source, the breeding
 * facts drawn only from recorded dates, and ear tags only for customer cattle.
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

describe("the Today look on the first paint", () => {
  it("puts the skeleton inside the catalog scope, so the desk shows before the data does", () => {
    gate.ready = false;
    const { container } = dashboard(document.createElement("div"));
    const scope = container.querySelector('[data-look="catalog"]');
    expect(scope).not.toBeNull();
    expect(scope?.querySelector("h1")?.textContent).toBe("Today");
  });
});

describe("the masthead figures", () => {
  it("leaves out a figure that has no source, and keeps the others", () => {
    const { container } = dashboard(document.createElement("div"));
    const figures = [...container.querySelectorAll(".look-figure")];
    const captions = figures.map((figure) => figure.querySelector(".look-figure-cap")?.textContent);
    // No chores are set up and no group is open, so only the late count has a source.
    expect(captions).toEqual(["running late"]);
    expect(container.querySelector(".look-figure-num")?.textContent).toBe("0");
    expect(container.querySelector(".look-figure-num.is-late")).toBeNull();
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
    expect(container.querySelectorAll(".look-tag")).toHaveLength(1);
    expect(container.querySelector(".look-tag-shape")?.textContent).toBe("14");
    // The tag has her number, so the line under it is only whose she is.
    expect(container.querySelector(".look-tag-caption")?.textContent).toBe("Owner");
    // Bell is a customer's cow with no tag number. Clover is ours, so she is not counted.
    expect(container.querySelector(".look-tags-more")?.textContent).toBe("and 1 more");
  });

  it("shows only the dates the record has: no Lutalyse without a given date, no derived heat date", () => {
    const { container } = render(<BreedingGroupEntry breeding={breeding() as never} />);
    const labels = [...container.querySelectorAll(".look-fact-label")].map(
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
    const labels = [...container.querySelectorAll(".look-fact-label")].map(
      (node) => node.textContent,
    );
    expect(labels).toEqual(["CIDR in", "Lutalyse"]);
  });
});
