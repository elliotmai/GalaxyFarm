import { describe, expect, it } from "vitest";

import {
  enteredProblem,
  pickUpComplete,
  pickedUpWithoutDraft,
  draftTotals,
} from "../lib/invoice-queue.js";

const T = new Date("2026-12-01T00:00:00Z");
const drop = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, groupId: "g", ownerId: "o", droppedOffOn: T, animalIds: [], ...extra }) as never;
const draft = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    ownerId: "o",
    invoiceDate: T,
    status: "draft",
    lines: [{ item: "x", description: "", quantity: 2, unitCents: 500 }],
    ...extra,
  }) as never;

describe("enteredProblem", () => {
  it("needs the QuickBooks number to mark an invoice entered", () => {
    expect(enteredProblem("entered", "  ")).toMatch(/invoice number/);
    expect(enteredProblem("entered", "ZZ-1001")).toBeUndefined();
  });

  it("asks for nothing for drafts that are not entered", () => {
    expect(enteredProblem("draft", "")).toBeUndefined();
    expect(enteredProblem("ready", "")).toBeUndefined();
  });
});

describe("draftTotals", () => {
  it("sums all drafts and the ones not yet entered", () => {
    const totals = draftTotals([
      draft("a"),
      draft("b", { status: "entered", quickbooksNumber: "1" }),
      draft("c", { status: "ready" }),
    ]);
    expect(totals).toEqual({ totalCents: 3000, notEnteredCents: 2000, notEnteredCount: 2 });
  });
});

describe("pickedUpWithoutDraft", () => {
  it("lists picked-up drop-offs with no draft, oldest pick-up first", () => {
    const late = new Date("2026-12-05T00:00:00Z");
    const early = new Date("2026-12-02T00:00:00Z");
    const list = pickedUpWithoutDraft(
      [
        drop("billed", { pickedUpOn: early }),
        drop("open-late", { pickedUpOn: late }),
        drop("open-early", { pickedUpOn: early }),
        drop("still-here"),
        drop("gone", { pickedUpOn: early, deletedAt: late }),
      ],
      [draft("d", { dropOffId: "billed" })],
      late,
    );
    expect(list.map((entry) => entry.id)).toEqual(["open-early", "open-late"]);
  });

  it("leaves out pick-ups older than the lookback", () => {
    const now = new Date(T.getTime() + 90 * 86_400_000);
    expect(pickedUpWithoutDraft([drop("old", { pickedUpOn: T })], [], now)).toEqual([]);
  });

  it("ignores a deleted draft", () => {
    const list = pickedUpWithoutDraft(
      [drop("x", { pickedUpOn: T })],
      [draft("d", { dropOffId: "x", deletedAt: T })],
      T,
    );
    expect(list.map((entry) => entry.id)).toEqual(["x"]);
  });
});

describe("pickUpComplete", () => {
  const picked = new Date("2026-12-03T00:00:00Z");
  it("is not ready to tell for a customer-only draft with no pick-up behind it", () => {
    expect(pickUpComplete(draft("d1") as never, [drop("x", { pickedUpOn: picked })] as never)).toBe(
      false,
    );
  });

  it("is not ready while a cow of the drop-off is still on the farm", () => {
    const partial = drop("x", {
      animalIds: ["c1", "c2"],
      cows: [{ animalId: "c1", pickedUpOn: picked }],
    });
    expect(pickUpComplete(draft("d1", { dropOffId: "x" }) as never, [partial] as never)).toBe(
      false,
    );
  });

  it("is ready once the drop-off is picked up", () => {
    const done = drop("x", { animalIds: ["c1", "c2"], pickedUpOn: picked });
    expect(pickUpComplete(draft("d1", { dropOffId: "x" }) as never, [done] as never)).toBe(true);
  });
});
