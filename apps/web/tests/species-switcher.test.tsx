import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * Getting to a species (decision 45, look K3): every animal page has the
 * species across its top with their counts, and All, and the choice is kept so
 * the Animals tab reopens it.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));
vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

const { SpeciesSwitcher } = await import("../app/(admin)/_components/species-switcher.js");
const { lastAnimalHome, rememberAnimalHome } = await import("../lib/last-species.js");

const animal = (id: string, species: string, status = "active"): Animal =>
  ({ id: id as Ulid, propertyId: PROPERTY, species, status, sex: "female" }) as unknown as Animal;

beforeEach(() => {
  window.localStorage.clear();
  stored.current = {
    animals: [
      animal("01ARZ3NDEKTSV4RRFFQ69G5A01", "cattle"),
      animal("01ARZ3NDEKTSV4RRFFQ69G5A02", "cattle"),
      animal("01ARZ3NDEKTSV4RRFFQ69G5A03", "cattle", "sold"),
      animal("01ARZ3NDEKTSV4RRFFQ69G5A04", "dog"),
    ],
    flocks: [{ id: "01ARZ3NDEKTSV4RRFFQ69G5F01", active: true }],
  };
});

describe("the species switcher", () => {
  it("names the page, and shows every species that is here without a press", () => {
    render(<SpeciesSwitcher propertyId={PROPERTY} current="/admin/cattle" detail="2 head" />);

    expect(screen.getByRole("heading", { level: 1, name: "Cattle" })).toBeTruthy();
    expect(screen.getByText("2 head")).toBeTruthy();

    const items = within(screen.getByRole("navigation", { name: "Species" })).getAllByRole("link");
    // The farm's own species always; the pets share one cell once there is one.
    expect(items.map((item) => item.textContent)).toEqual([
      "Cattle2",
      "Horses0",
      "Chickens1",
      "Pets1",
      "All4",
    ]);
    // Off a pet page, the pets are not spelled out.
    expect(screen.queryByRole("navigation", { name: "Pets" })).toBeNull();
    expect(items[0]?.getAttribute("aria-current")).toBe("page");
    expect(items[3]?.getAttribute("href")).toBe("/admin/pets/dogs");
  });

  it("remembers the species it stands on, for the Animals tab", () => {
    render(<SpeciesSwitcher propertyId={PROPERTY} current="/admin/horses" />);
    expect(lastAnimalHome()).toBe("/admin/horses");
  });

  it("spells the pets out on a pet page, with the page's own kind even when it is empty", () => {
    const { unmount } = render(
      <SpeciesSwitcher propertyId={PROPERTY} current="/admin/pets/cats" />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Cats" })).toBeTruthy();
    // The Pets cell is where this page is, and comes back to it.
    const cell = within(screen.getByRole("navigation", { name: "Species" })).getByRole("link", {
      name: /Pets/,
    });
    expect(cell.getAttribute("aria-current")).toBe("page");
    expect(cell.getAttribute("href")).toBe("/admin/pets/cats");
    const kinds = within(screen.getByRole("navigation", { name: "Pets" })).getAllByRole("link");
    expect(kinds.map((kind) => kind.textContent)).toEqual(["Dogs1", "Cats0"]);
    expect(kinds[1]?.getAttribute("aria-current")).toBe("page");
    unmount();

    render(<SpeciesSwitcher propertyId={PROPERTY} current="/admin/animals" />);
    expect(screen.getByRole("heading", { level: 1, name: "Animals" })).toBeTruthy();
  });
});

describe("where the Animals tab opens", () => {
  it("opens on every animal until a species has been chosen, and ignores junk", () => {
    expect(lastAnimalHome()).toBe("/admin/animals");
    window.localStorage.setItem("gf-animals-home", "https://example.com");
    expect(lastAnimalHome()).toBe("/admin/animals");
    rememberAnimalHome("/admin/pets/cats");
    expect(lastAnimalHome()).toBe("/admin/pets/cats");
  });
});
