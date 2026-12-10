import { describe, expect, it } from "vitest";

import { validate, type Ulid } from "@galaxy-farm/core";
import { groupDropOffSchema } from "@galaxy-farm/module-cattle";

import { dropOffProblem } from "../lib/drop-off-problem";

const ID = (n: number) =>
  `01M94945911MNTBFPNR110PK${String(n).padStart(4, "0")}`.slice(0, 26) as Ulid;

const base = {
  id: ID(1),
  propertyId: ID(2),
  createdAt: new Date("2026-11-26T12:00:00Z"),
  updatedAt: new Date("2026-11-26T12:00:00Z"),
  groupId: ID(3),
  ownerId: ID(4),
  droppedOffOn: new Date("2026-11-26T12:00:00Z"),
  animalIds: [ID(5)],
};

describe("dropOffProblem", () => {
  it("names the service field and the value that is not a service the farm offers", () => {
    const result = validate(groupDropOffSchema, { ...base, service: "breeding" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const message = dropOffProblem(result.error.kind === "validation" ? result.error.issues : []);
    expect(message).toContain('The service is "breeding"');
    expect(message).toContain("Everything here");
    expect(message).toContain("Change it on the drop-off");
    expect(message).not.toContain("Pick one of the options");
  });

  it("says the pick-up day when that is what the save refused", () => {
    const result = validate(groupDropOffSchema, {
      ...base,
      pickUpOn: new Date("2026-11-01T12:00:00Z"),
    });
    expect(result.ok).toBe(false);
    if (result.ok || result.error.kind !== "validation") return;
    expect(dropOffProblem(result.error.issues)).toBe(
      "The planned pick-up day: The pick-up cannot be before the drop-off",
    );
  });

  it("explains a damaged id in plain words, naming the field", () => {
    const message = dropOffProblem([
      { path: ["animalIds", 0], code: "invalid_string", message: "Not a valid ULID" },
    ]);
    expect(message).toBe(
      "The cows on this drop-off holds an id the app cannot read. Reload the page; if it still fails, the record needs repair.",
    );
  });

  it("has a fallback when there are no issues", () => {
    expect(dropOffProblem([])).toMatch(/did not save/);
  });
});
