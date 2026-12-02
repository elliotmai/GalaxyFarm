import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { calvesAtSide, dropHead, planWithCalf, withCalves } from "../src/index.js";

/**
 * A cow that comes off the trailer with a calf at side (Eli, 2026-12-02): the
 * pair is one head, the calf rides on her plan and goes where she goes.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const COW = id(1);
const CALF = id(2);
const OTHER = id(3);

describe("calves at side", () => {
  it("finds each cow's calf from her plan", () => {
    const drop = { cows: [{ animalId: COW, calfId: CALF }, { animalId: OTHER }] };
    expect([...calvesAtSide(drop)]).toEqual([[COW, CALF]]);
  });

  it("moves a calf on and off the trailer with her", () => {
    const drop = { cows: [{ animalId: COW, calfId: CALF }] };
    expect(withCalves(drop, [COW, OTHER])).toEqual([COW, CALF, OTHER]);
    expect(withCalves({ cows: undefined }, [COW])).toEqual([COW]);
  });

  it("counts a pair as one head", () => {
    const drop = { animalIds: [COW], expectedHead: 1, cows: [{ animalId: COW, calfId: CALF }] };
    expect(dropHead(drop)).toBe(1);
  });

  it("gives a cow identified at the trailer a plan for her calf", () => {
    expect(planWithCalf({ cows: undefined }, COW, CALF)).toEqual([{ animalId: COW, calfId: CALF }]);
  });

  it("keeps her sire when a calf is added or taken off", () => {
    const drop = { cows: [{ animalId: COW, sireName: "Bull" }] };
    const added = planWithCalf(drop, COW, CALF);
    expect(added).toEqual([{ animalId: COW, sireName: "Bull", calfId: CALF }]);
    expect(planWithCalf({ cows: added }, COW, undefined)).toEqual([
      { animalId: COW, sireName: "Bull" },
    ]);
    // The plan it came from is left as it was.
    expect(drop.cows[0]).toEqual({ animalId: COW, sireName: "Bull" });
  });
});
