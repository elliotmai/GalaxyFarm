import { describe, expect, it, vi } from "vitest";

import type { Contact, Ulid } from "@galaxy-farm/core";

import { addToGroupProblem, type AddToGroupInput } from "@/lib/customer-flow-store";
import { breederMessage, breederPush, breederTopic } from "@/lib/ntfy";
import { birthDate, cattleProblem } from "@/lib/owner-cattle-store";
import { ownerMatches, SIGNED_UP_NOTE } from "@/lib/portal-store";

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const NOW = new Date("2026-11-30T18:00:00Z");

describe("a cow as the owner types her", () => {
  it("needs only her colour: tag and identification are optional", () => {
    expect(cattleProblem({ tag: "", colour: "Black baldy" }, NOW)).toBeUndefined();
    expect(cattleProblem({ tag: "A12", colour: "" }, NOW)).toBe("Give her colour.");
    expect(
      cattleProblem({ tag: "", colour: "Red", identification: "Lazy M brand, left hip" }, NOW),
    ).toBeUndefined();
  });

  it("reads a birth month or an age, and refuses one in the future", () => {
    expect(birthDate({ bornMonth: "2021-04" }, NOW)?.dob.getUTCFullYear()).toBe(2021);
    expect(birthDate({ ageYears: 6 }, NOW)?.dob.getUTCFullYear()).toBe(2020);
    expect(birthDate({ bornMonth: "2027-01" }, NOW)).toBeUndefined();
    expect(cattleProblem({ tag: "", colour: "Grey", bornMonth: "April" }, NOW)).toMatch(/birth/);
  });
});

describe("owners who might be the same person", () => {
  const contact = (n: number, name: string, email: string, phone: string, signedUp = false) =>
    ({
      id: id(n),
      name,
      tags: ["customer"],
      emails: [{ label: "Email", address: email }],
      phones: phone === "" ? [] : [{ label: "Mobile", number: phone }],
      ...(signedUp ? { notes: SIGNED_UP_NOTE } : {}),
    }) as unknown as Contact;

  it("matches a sign-up to an owner on file by email or phone", () => {
    const owners = [
      contact(1, "Butch Smith", "butch@example.com", "(512) 555-0100"),
      contact(2, "Butch", "BUTCH@example.com", "", true),
      contact(3, "Edwin", "ed@example.com", "512.555.0199", true),
      contact(4, "Edwin Ruiz", "other@example.com", "+1 512 555 0199"),
      contact(5, "Stranger", "new@example.com", "", true),
    ];
    expect(ownerMatches(owners)).toEqual([
      { signedUpId: id(2), existingId: id(1), existingName: "Butch Smith", why: "email" },
      { signedUpId: id(3), existingId: id(4), existingName: "Edwin Ruiz", why: "phone" },
    ]);
  });
});

describe("adding to a group", () => {
  const input = (over: Partial<AddToGroupInput> = {}): AddToGroupInput => ({
    propertyId: id(80),
    actorId: id(81),
    requestId: id(82),
    groupId: id(83),
    service: "full",
    cows: [{ animalId: id(10) }],
    droppedOffOn: new Date("2026-12-01T12:00:00Z"),
    ...over,
  });

  it("needs at least one cow", () => {
    expect(addToGroupProblem(input({ cows: [] }))).toBe("Tick at least one cow.");
  });

  it("needs the day and place for breeding at their farm", () => {
    expect(addToGroupProblem(input({ service: "on_site" }))).toMatch(/day the farm goes/);
    expect(
      addToGroupProblem(
        input({ service: "on_site", breedingOn: new Date("2026-12-12T12:00:00Z") }),
      ),
    ).toMatch(/where their farm is/);
    expect(
      addToGroupProblem(
        input({
          service: "on_site",
          breedingOn: new Date("2026-12-12T12:00:00Z"),
          site: "FM 1960",
        }),
      ),
    ).toBeUndefined();
  });

  it("refuses a service it does not offer", () => {
    expect(addToGroupProblem(input({ service: "half" as never }))).toMatch(/what the farm does/);
  });
});

describe("the breeder's push", () => {
  it("is off without a topic, and refuses a topic that is not a plain name", () => {
    expect(breederTopic({})).toBeUndefined();
    expect(breederTopic({ BREEDER_NTFY_TOPIC: "../admin" })).toBeUndefined();
    expect(breederTopic({ BREEDER_NTFY_TOPIC: "farm-abc123" })).toBe("farm-abc123");
  });

  it("names no customer on the public server", async () => {
    expect(breederMessage("New customer: Edwin Ruiz")).toEqual({
      title: "New customer signed up",
      body: "Open Customers in GalaxyFarm to see it.",
    });
    const fetcher = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    await breederPush(
      "Edwin Ruiz asked for breeding",
      "Phone 512...",
      { BREEDER_NTFY_TOPIC: "farm-abc123" },
      fetcher,
    );
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://ntfy.sh/farm-abc123");
    expect(JSON.stringify(init)).not.toMatch(/Edwin|512/);
  });

  it("never throws when ntfy is down", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      breederPush("New customer: X", "", { BREEDER_NTFY_TOPIC: "t" }, fetcher),
    ).resolves.toBeUndefined();
    log.mockRestore();
  });
});
