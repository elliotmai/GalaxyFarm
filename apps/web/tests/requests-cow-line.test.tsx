import { describe, expect, it, vi } from "vitest";

import type { OwnerCow } from "../lib/owner-cattle-store.js";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
// The screen's server actions reach the auth library; the cow line needs none of it.
vi.mock("../app/(admin)/admin/requests/_components/customer-actions.js", () => ({}));

const { cowLine } = await import("../app/(admin)/admin/requests/_components/customers-screen.js");

/**
 * A customer's cow as the Requests card lists her. Customer cattle go by tag,
 * and a cow just added shows her name too, so the owner can find her.
 */

const cow = (fields: Partial<OwnerCow>): OwnerCow =>
  ({
    id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    tag: "No tag",
    bornIsEstimate: false,
    status: "expected",
    editable: true,
    ...fields,
  }) as OwnerCow;

describe("a customer's cow on the Requests card", () => {
  it("shows her name after her tag", () => {
    expect(cowLine(cow({ tag: "12", name: "Bessie", color: "Black" }))).toBe(
      "Tag 12, Bessie, Black",
    );
  });

  it("leads with her name when she has no tag", () => {
    expect(cowLine(cow({ name: "Bessie", color: "Black" }))).toBe("Bessie, Black");
  });

  it("keeps the old line for a cow with neither tag nor name", () => {
    expect(cowLine(cow({ color: "Black" }))).toBe("No tag, Black");
  });
});
