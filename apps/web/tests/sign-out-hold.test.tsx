import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();
vi.mock("next-auth/react", () => ({ signIn: (...args: unknown[]) => signIn(...args) }));

import { emailInPass, HIVE_ORIGIN, HiveSignIn } from "../app/(public)/login/hive-sign-in.js";
import { holdSignIn, releaseSignIn, SIGNED_OUT_KEY, signInHeld } from "../lib/sign-out-hold.js";

/**
 * Signing out means signed out (lib/sign-out-hold.ts): after "Sign out" the
 * login page must not sign straight back in with Hive, or nobody can switch
 * to another account on that browser.
 */

const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const PASS = `${enc({ alg: "EdDSA" })}.${enc({ email: "eli@farm.test" })}.sig`;

describe("the sign-out mark", () => {
  afterEach(() => localStorage.clear());

  it("is set by signing out and cleared by signing in", () => {
    expect(signInHeld()).toBe(false);
    holdSignIn();
    expect(localStorage.getItem(SIGNED_OUT_KEY)).toBe("1");
    expect(signInHeld()).toBe(true);
    releaseSignIn();
    expect(signInHeld()).toBe(false);
  });

  it("reads the pass's email for the button", () => {
    expect(emailInPass(PASS)).toBe("eli@farm.test");
    expect(emailInPass("nonsense")).toBeUndefined();
  });
});

describe("Hive sign-in inside Hive's frame", () => {
  const parent = { postMessage: vi.fn() };
  let original: PropertyDescriptor | undefined;

  beforeEach(() => {
    signIn.mockReset();
    signIn.mockResolvedValue({ error: null });
    parent.postMessage.mockReset();
    original = Object.getOwnPropertyDescriptor(window, "parent");
    Object.defineProperty(window, "parent", { configurable: true, get: () => parent });
  });
  afterEach(() => {
    if (original !== undefined) Object.defineProperty(window, "parent", original);
    localStorage.clear();
  });

  function hivePasses() {
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: HIVE_ORIGIN,
          source: parent as unknown as Window,
          data: { type: "hive:pass", pass: PASS },
        }),
      );
    });
  }

  it("signs in by itself when nobody signed out", async () => {
    render(<HiveSignIn next="/admin" />);
    expect(parent.postMessage).toHaveBeenCalledWith({ type: "hive:hello", v: 1 }, HIVE_ORIGIN);
    hivePasses();
    await vi.waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
  });

  it("after signing out, offers Hive as a button instead of using it", async () => {
    holdSignIn();
    render(<HiveSignIn next="/admin" />);
    hivePasses();
    const button = await screen.findByRole("button", {
      name: "Continue with Hive as eli@farm.test",
    });
    expect(signIn).not.toHaveBeenCalled();

    await userEvent.click(button);
    // One hello on load and one on the click, to the prod Hive (the dev Hives get one each too).
    expect(
      parent.postMessage.mock.calls.filter(([, origin]) => origin === HIVE_ORIGIN),
    ).toHaveLength(2);
    hivePasses();
    await vi.waitFor(() => expect(signIn).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(signInHeld()).toBe(false));
  });
});
