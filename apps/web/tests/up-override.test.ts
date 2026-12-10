import { describe, expect, it } from "vitest";

import { setUpOverride, upOverrideFor } from "@/app/(admin)/_components/up-override";

/** A pet's way up names its species, which the address alone cannot say. */
describe("setUpOverride", () => {
  const CAT = { href: "/admin/pets/cats", label: "Cats" };

  it("answers for the address it was set on, and only that one", () => {
    const clear = setUpOverride("/admin/pets/01ARZ3NDEKTSV4RRFFQ69G5FCA", CAT);
    expect(upOverrideFor("/admin/pets/01ARZ3NDEKTSV4RRFFQ69G5FCA")).toEqual(CAT);
    expect(upOverrideFor("/admin/pets/01ARZ3NDEKTSV4RRFFQ69G5FDG")).toBeUndefined();
    clear();
  });

  it("is cleared by the page that set it, and not by a later page", () => {
    const first = setUpOverride("/admin/pets/a", CAT);
    const second = setUpOverride("/admin/pets/b", { href: "/admin/pets/dogs", label: "Dogs" });
    first();
    expect(upOverrideFor("/admin/pets/b")?.label).toBe("Dogs");
    second();
    expect(upOverrideFor("/admin/pets/b")).toBeUndefined();
  });
});
