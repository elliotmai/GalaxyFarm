import { describe, expect, it } from "vitest";

import { cowLabelIn, tagDetailIn } from "../app/(admin)/admin/cattle/group/_components/format";

/** Two cows of one owner can carry the same tag; color and marks tell them apart. */
const cow = (id: string, extra = {}) =>
  ({ id, tagNumber: "ZZ1", ownerId: "owner1", color: "Red", marks: undefined, ...extra }) as never;

describe("a tag two cows share is told apart by color and marks", () => {
  it("adds the color when another cow of the same owner has the same tag", () => {
    const herd = [cow("a", { color: "Red" }), cow("b", { color: "Roan" })];
    expect(tagDetailIn(herd[0] as never, herd as never)).toBe("Red");
    expect(cowLabelIn(herd[1] as never, herd as never, [])).toBe("ZZ1 · Roan");
  });

  it("says nothing when the tag is unique in the herd", () => {
    const herd = [cow("a"), cow("b", { tagNumber: "ZZ2" })];
    expect(tagDetailIn(herd[0] as never, herd as never)).toBeUndefined();
  });

  it("does not match a cow of another owner with the same tag", () => {
    const herd = [cow("a"), cow("b", { ownerId: "owner2", color: "Black" })];
    expect(tagDetailIn(herd[0] as never, herd as never)).toBeUndefined();
  });

  it("includes the marks when the cow has some", () => {
    const herd = [cow("a", { marks: "Brand left hip" }), cow("b", { color: "Roan" })];
    expect(tagDetailIn(herd[0] as never, herd as never)).toBe("Red, Brand left hip");
  });
});
