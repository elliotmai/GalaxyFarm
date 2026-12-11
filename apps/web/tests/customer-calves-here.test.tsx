import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import type { CalfFacts } from "@/lib/customer-calves";

/**
 * Calves here, when there are none: one line ("No calves here · Calf born"),
 * and the calves at home folded away rather than removed (B6).
 */

vi.mock("@/app/_components/customer-draft", () => ({
  CustomerDraftButtons: () => null,
}));
vi.mock("@/app/(admin)/admin/log/_components/calving-details", () => ({
  CalvingDetails: () => null,
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { CalvesHere } = await import("../app/(admin)/admin/customers/[id]/_components/calves-here");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5FW1" as Ulid;
const CALF = "01ARZ3NDEKTSV4RRFFQ69G5FK1" as Ulid;

const cow = { id: COW, propertyId: PROPERTY, sex: "female", tagNumber: "12" } as unknown as Animal;

const homeCalf: CalfFacts = {
  id: CALF,
  label: "Calf 7",
  mark: { name: undefined, tagNumber: "7", tagColor: undefined },
  sex: "female",
  damId: COW,
  damLabel: "Cow 12",
  ageDays: 30,
  sire: "Made-up Sire",
  here: false,
  flags: [],
};

function renderCalves(props: { calves: readonly CalfFacts[]; cows: readonly Animal[] }) {
  return render(
    <ToastProvider>
      <CalvesHere
        calves={props.calves}
        animals={[cow]}
        label={() => "Cow 12"}
        customerName="Morgan Lee"
        propertyId={PROPERTY}
        actorId={ACTOR}
        cows={props.cows}
      />
    </ToastProvider>,
  );
}

describe("calves here with none on the farm", () => {
  it("says so in one line, with nothing else to scroll past", () => {
    renderCalves({ calves: [], cows: [] });

    expect(screen.getByText("No calves here")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Calf born" })).toBeNull();
    expect(screen.queryByText(/Calves here \(0\)/)).toBeNull();
  });

  it("offers Calf born beside the line when one of their cows can calve", () => {
    renderCalves({ calves: [], cows: [cow] });

    expect(screen.getByText("No calves here")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Calf born" })).toBeTruthy();
  });

  it("folds the calves at home behind a Show toggle, and keeps them", () => {
    renderCalves({ calves: [homeCalf], cows: [cow] });

    const fold = screen.getByText("1 calf at home").closest("details");
    expect(fold).not.toBeNull();
    expect(fold?.open).toBe(false);
    expect(within(fold as HTMLElement).getByText("· Show")).toBeTruthy();
    expect(within(fold as HTMLElement).getByText("Calf 7")).toBeTruthy();
  });
});

describe("calves here with some on the farm", () => {
  it("keeps the full list, with its count", () => {
    renderCalves({ calves: [{ ...homeCalf, here: true }], cows: [cow] });

    expect(screen.getByRole("heading", { name: "Calves here (1)" })).toBeTruthy();
    expect(screen.queryByText(/at home/)).toBeNull();
  });
});
