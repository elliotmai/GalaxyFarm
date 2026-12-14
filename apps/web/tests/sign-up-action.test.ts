import { beforeEach, describe, expect, it, vi } from "vitest";

const signUpCustomer = vi.fn(async (..._args: unknown[]) => ({ ok: true as const }));
vi.mock("@/lib/portal-store", () => ({ signUpCustomer }));
vi.mock("@galaxy-farm/infra-auth", () => ({ hashPassword: async () => "hash" }));

const { signUp } = await import("@/app/(public)/signup/sign-up");

/** What the form sends when a visitor fills in only what it requires. */
const FORM = {
  name: "Audit Customer",
  email: "audit@example.com",
  phone: "",
  password: "a phrase long enough",
  website: "",
  headCount: 3,
  preferredOn: "",
};

describe("signUp", () => {
  beforeEach(() => signUpCustomer.mockClear());

  it("takes the form's default, breeding, and starts the ask at full service", async () => {
    expect(await signUp({ ...FORM, kind: "breeding" })).toEqual({ ok: true });
    expect(signUpCustomer.mock.calls[0]?.[0]).toMatchObject({
      ask: { kind: "breeding", headCount: 3, service: "full" },
    });
  });

  it("keeps the service the customer chose, and falls back to full for one the farm does not offer", async () => {
    await signUp({ ...FORM, kind: "breeding", service: "own_cidr" });
    await signUp({ ...FORM, kind: "breeding", service: "spa" });
    expect(
      signUpCustomer.mock.calls.map((call) => (call[0] as { ask: unknown }).ask),
    ).toMatchObject([{ service: "own_cidr" }, { service: "full" }]);
  });

  it("sends no service with a boarding ask", async () => {
    expect(await signUp({ ...FORM, kind: "boarding" })).toEqual({ ok: true });
    const sent = signUpCustomer.mock.calls[0]?.[0] as { ask: { kind: string; service?: string } };
    expect(sent.ask.kind).toBe("boarding");
    expect(sent.ask.service).toBeUndefined();
  });

  it("keeps the state their cattle are in, and drops one that is not a state", async () => {
    await signUp({ ...FORM, kind: "breeding", state: "OK" });
    await signUp({ ...FORM, kind: "breeding", state: "Narnia" });
    await signUp({ ...FORM, kind: "breeding" });
    expect(signUpCustomer.mock.calls.map((call) => (call[0] as { state?: string }).state)).toEqual([
      "OK",
      undefined,
      undefined,
    ]);
  });
});
