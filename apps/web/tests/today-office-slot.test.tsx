import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TodayOffice, type OfficeNotes } from "@/app/(admin)/admin/_components/today-office";

/**
 * The office board on Today must hold its place while the server is still
 * reading the notes. Today draws before that answer can land, and a board that
 * appeared out of nothing pushed the pen board down the page (the layout shift
 * QA kept measuring on a full load). The slot is the folded board's own height,
 * and the real board replaces it without anything else moving.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/app/(breeder)/breeder/_actions", () => ({
  addOfficeNote: vi.fn(),
  wipeOfficeNote: vi.fn(),
  pinOfficeNote: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("the office board's place on Today", () => {
  it("reserves the folded board's space while the notes are still being read", () => {
    const pending = deferred<OfficeNotes>();
    const { container } = render(<TodayOffice notes={pending.promise} open={false} />);

    const slot = container.querySelector("[data-office-slot]");
    expect(slot).not.toBeNull();
    expect(slot?.getAttribute("aria-hidden")).toBe("true");
    expect(slot?.className).toContain("rounded-density border border-rule bg-panel p-density");
    expect(container.querySelector("details")).toBeNull();
  });

  it("gives way to the real board once the notes are read", () => {
    // A promise React has already seen settle renders in the same pass, so the
    // resolved board is checked without waiting on the Suspense retry.
    const settled = Object.assign(Promise.resolve<OfficeNotes>({ notes: [], unavailable: false }), {
      status: "fulfilled" as const,
      value: { notes: [], unavailable: false } satisfies OfficeNotes,
    });
    const { container } = render(<TodayOffice notes={settled} open={false} />);

    expect(container.querySelector("[data-office-slot]")).toBeNull();
    expect(screen.getByText("Nothing up")).toBeTruthy();
    expect(container.querySelector("details")).not.toBeNull();
  });
});
