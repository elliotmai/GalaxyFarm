import { describe, expect, it, vi } from "vitest";

import { zonedNoon } from "../lib/farm-time.js";

/**
 * The dates Business prints are written in the farm's zone (audit A27).
 *
 * The zone is passed in, never taken from the process, so these expectations
 * hold on any machine: a server on UTC and a device in another zone must print
 * the same words. Intl puts a narrow no-break space before AM and PM on newer
 * runtimes, so the text is normalized before it is compared.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));
vi.mock("@/app/(breeder)/breeder/_actions", () => ({}));
vi.mock("@/app/(admin)/admin/cattle/group/_components/use-group", () => ({
  useGroup: () => ({ loading: true }),
}));
vi.mock("@/app/(admin)/admin/business/_components/money-list", () => ({ MoneyList: () => null }));

const { day } = await import("../app/(admin)/admin/business/_components/business-screen.js");
const { when } = await import("../app/_components/office-board.js");

// Tokyo is neither UTC nor Chicago, so a missing or ignored zone cannot pass.
const TOKYO = "Asia/Tokyo";
const CHICAGO = "America/Chicago";
const words = (text: string) => text.replace(/\s+/g, " ");

describe("a day is written in the farm's zone", () => {
  it("a farm drop-off stored at noon reads as the day the farm meant", () => {
    const dropOff = zonedNoon("2026-12-10", TOKYO);
    expect(words(day(dropOff, TOKYO))).toBe("Thu, Dec 10");
  });

  it("a midnight UTC instant is still the day before in Chicago, which is why drop-offs are stored at noon", () => {
    const midnightUtc = new Date("2026-12-10T00:00:00Z");
    expect(words(day(midnightUtc, CHICAGO))).toBe("Wed, Dec 9");
  });
});

describe("a time is written in the farm's zone", () => {
  it("a late-evening instant reads the farm's clock, not UTC or the device's", () => {
    // 02:11 UTC on Dec 11 is 11:11 AM on Friday, Dec 11 in Tokyo.
    const evening = new Date("2026-12-11T02:11:00Z");
    expect(words(when(evening, TOKYO))).toBe("Fri, Dec 11, 11:11 AM");
  });
});
