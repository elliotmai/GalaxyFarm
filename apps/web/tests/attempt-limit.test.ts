import { afterEach, describe, expect, it } from "vitest";

import {
  callerKey,
  clearFailures,
  countFailure,
  isLimited,
  resetAttemptLimits,
} from "@/lib/attempt-limit";

const LIMIT = { max: 3, windowMs: 60_000 };

describe("attempt limit", () => {
  afterEach(() => resetAttemptLimits());

  it("refuses a key after too many failures in the window", () => {
    for (let i = 0; i < 3; i += 1) countFailure("k", LIMIT, 1_000);
    expect(isLimited("k", LIMIT, 2_000)).toBe(true);
    expect(isLimited("other", LIMIT, 2_000)).toBe(false);
  });

  it("lets the key try again once the window has passed", () => {
    for (let i = 0; i < 3; i += 1) countFailure("k", LIMIT, 1_000);
    expect(isLimited("k", LIMIT, 62_000)).toBe(false);
  });

  it("forgets the failures after a success", () => {
    for (let i = 0; i < 3; i += 1) countFailure("k", LIMIT, 1_000);
    clearFailures("k");
    expect(isLimited("k", LIMIT, 2_000)).toBe(false);
  });

  it("reads the caller's address from Netlify's header first", () => {
    const headers = new Headers({
      "x-nf-client-connection-ip": "203.0.113.5",
      "x-forwarded-for": "198.51.100.1, 10.0.0.1",
    });
    expect(callerKey(headers)).toBe("203.0.113.5");
    expect(callerKey(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe(
      "198.51.100.1",
    );
    expect(callerKey(new Headers())).toBe("unknown");
  });
});
