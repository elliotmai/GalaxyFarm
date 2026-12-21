import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Forgot your password?" (audit A12). The form must say the same thing for
 * an address with an account and one without, and the link must come from the
 * site's own address. Made-up people.
 */

const state = vi.hoisted(() => ({
  account: undefined as
    { token: string; name: string; email: string; propertyId: string; minutes: number } | undefined,
  asked: [] as string[],
  sent: [] as { to: string; subject: string; body: string }[],
  email: true,
  ip: "203.0.113.9",
  fail: false,
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-forwarded-for": state.ip,
      host: "evil.example",
      "x-forwarded-host": "evil.example",
    }),
}));
vi.mock("@/lib/user-store", () => ({
  startPasswordReset: async (email: string) => {
    state.asked.push(email);
    if (state.fail) throw new Error("database is away");
    return state.account;
  },
}));
vi.mock("@/lib/farm-name", () => ({ farmName: async () => "Test Farm" }));
vi.mock("@/lib/notifier", () => ({
  emailConfig: () =>
    state.email ? { ok: true } : { ok: false, reason: "RESEND_API_KEY is not set" },
  emailNotifier: () =>
    state.email
      ? {
          send: async (message: { to: string; subject: string; body: string }) => {
            state.sent.push(message);
            return {};
          },
        }
      : undefined,
}));

const { requestPasswordReset } = await import("../app/(public)/login/forgot/request-reset.js");
const { resetAttemptLimits } = await import("@/lib/attempt-limit");

beforeEach(() => {
  state.account = undefined;
  state.asked = [];
  state.sent = [];
  state.email = true;
  state.fail = false;
  resetAttemptLimits();
  // The answer's fixed wait, skipped: these tests are about what it says.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void) => {
    run();
    return 0;
  }) as never);
  vi.stubEnv("URL", "https://farm.example/");
  vi.stubEnv("AUTH_URL", "");
  vi.stubEnv("NEXTAUTH_URL", "");
});

describe("asking for a reset link", () => {
  it("emails the account a link on the site's own address, not the request's", async () => {
    state.account = {
      token: "tok/en+1",
      name: "Sam",
      email: "sam@example.com",
      propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
      minutes: 60,
    };

    expect(await requestPasswordReset("  Sam@Example.com ")).toEqual({ ok: true });
    expect(state.asked).toEqual(["sam@example.com"]);
    expect(state.sent).toHaveLength(1);
    expect(state.sent[0]?.to).toBe("sam@example.com");
    expect(state.sent[0]?.body).toContain("https://farm.example/invite/tok%2Fen%2B1");
    expect(state.sent[0]?.body).not.toContain("evil.example");
    expect(state.sent[0]?.body).toContain("60 minutes");
  });

  it("gives an address with no account the same answer, and sends nothing", async () => {
    expect(await requestPasswordReset("nobody@example.com")).toEqual({ ok: true });
    expect(state.sent).toEqual([]);
  });

  it("asks for a real address before anything is looked up", async () => {
    const result = await requestPasswordReset("sam at example");
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/name@example\.com/) });
    expect(state.asked).toEqual([]);
  });

  it("stops after five asks from one place, whoever they are for", async () => {
    for (let n = 0; n < 5; n += 1) await requestPasswordReset(`person${n}@example.com`);
    const sixth = await requestPasswordReset("sam@example.com");

    expect(sixth).toEqual({ ok: false, error: expect.stringMatching(/fifteen minutes/) });
    expect(state.asked).toHaveLength(5);

    state.ip = "203.0.113.10";
    expect(await requestPasswordReset("sam@example.com")).toEqual({ ok: true });
    state.ip = "203.0.113.9";
  });

  it("says so when the farm cannot send email, without looking anyone up", async () => {
    state.email = false;
    const result = await requestPasswordReset("sam@example.com");
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/ask the farm/) });
    expect(state.asked).toEqual([]);
  });

  it("says it did not go through when the server cannot answer", async () => {
    state.fail = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await requestPasswordReset("sam@example.com");
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/Try again/) });
    log.mockRestore();
  });
});
