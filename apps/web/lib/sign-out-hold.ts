/**
 * Signing out means signed out, even while Hive is signed in.
 *
 * The login page signs you in with Hive by itself (`HiveSignIn`): inside
 * Hive's frame it asks for a pass, and on its own it hops to Hive and back.
 * Right after somebody taps "Sign out" that is exactly wrong: they were
 * dropped at /login and straight back into the account they just left, with
 * no chance to sign in as anyone else (a laptop shared between two people,
 * or the owner checking the customer portal).
 *
 * So signing out leaves a mark in this browser, and while it is there the
 * login page offers Hive as a button instead of using it unasked. Any sign-in
 * that goes through, by password or by that button, takes the mark away
 * again. Kept in localStorage, not sessionStorage, so a new tab or a reopened
 * laptop stays signed out too.
 */
export const SIGNED_OUT_KEY = "galaxyfarm.signedOut";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function local(): Store | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function holdSignIn(store: Store | undefined = local()): void {
  try {
    store?.setItem(SIGNED_OUT_KEY, "1");
  } catch {
    // Blocked storage: Hive signs in by itself again, as it did before.
  }
}

export function releaseSignIn(store: Store | undefined = local()): void {
  try {
    store?.removeItem(SIGNED_OUT_KEY);
  } catch {
    // Nothing was kept, so there is nothing to take away.
  }
}

export function signInHeld(store: Store | undefined = local()): boolean {
  try {
    return store?.getItem(SIGNED_OUT_KEY) === "1";
  } catch {
    return false;
  }
}
