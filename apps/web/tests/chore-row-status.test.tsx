import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { ChoreEntry, Ulid } from "@galaxy-farm/core";

/**
 * A chore on the Chores day sheet (audit B15, C16): an open chore is always an
 * empty circle, and its status is one muted line under the name, never a chip
 * beside it that cuts the name off. Made-up chores only.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async () => ({ ok: true, value: {} }),
    update: async () => ({ ok: true, value: {} }),
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/chores",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {} }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { DaySheet } = await import("../app/(admin)/admin/chores/_components/day-sheet.js");

function providers(children: ReactNode) {
  return (
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}

const owed: ChoreEntry = {
  id: "owed-1",
  title: "Put away RFI feed bags in the barn loft",
  dueAt: new Date(2026, 11, 7, 23, 59),
  carriedOver: true,
  overdue: true,
};

describe("a chore row on the Chores day sheet", () => {
  it("shows an owed chore as an empty circle with its status under the name", () => {
    render(
      providers(
        <DaySheet
          entries={[owed]}
          templates={[]}
          zones={[]}
          animals={[]}
          date={new Date(2026, 11, 18)}
          dayName="Friday"
          propertyId={PROPERTY}
          actorId={ACTOR}
          onAdd={() => {}}
        />,
      ),
    );

    const tick = screen.getByRole("button", {
      name: "Mark Put away RFI feed bags in the barn loft done",
    });
    const circle = tick.querySelector("span");
    expect(circle).not.toHaveClass("border-danger");
    expect(circle).not.toHaveClass("bg-calm");

    expect(screen.getByText(/^Owed since Dec 7/)).toBeInTheDocument();
    expect(screen.queryByText(/Owed from Dec 7/)).not.toBeInTheDocument();

    const name = screen.getByText("Put away RFI feed bags in the barn loft");
    expect(name).not.toHaveClass("truncate");
  });
});
