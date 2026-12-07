"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";

import { Button } from "@galaxy-farm/ui";

import { releaseSignIn, signInHeld } from "@/lib/sign-out-hold";

/**
 * Sign in with Hive (spec §4.3, "From Hive, as a person").
 *
 * Signed in to Hive (the household's home screen), you are signed in here
 * without typing anything. Hive vouches with a two-minute pass made for this
 * app only, which the `hive-pass` provider (lib/auth.ts) turns into an
 * ordinary session for the account with the same confirmed email.
 *
 * - Inside Hive's frame, the page asks Hive's window for one (postMessage,
 *   answered only to this site's own address).
 * - On its own, once per visit, it steps over to Hive's /api/hive/hop for a
 *   moment, which comes straight back with `#hive-pass=<pass>` when Hive is
 *   signed in and `#hive-pass=` when it is not. Not in the installed app:
 *   it keeps its own sign-in, apart from the browser's, so Hive's could not
 *   be seen from there anyway.
 *
 * Nobody signed in to Hive, or no account here for them: nothing happens and
 * the form below is the way in, as before.
 *
 * Just signed out here: nothing happens by itself either. Hive becomes a
 * "Continue with Hive" button, so the form can sign in someone else.
 */
export const HIVE_ORIGIN = "https://hive.flyingdoublemranch.com";
// The dev and sandbox Hive (branch deploys of Hive's site) also frame this app and send its pass.
const HIVE_ORIGINS = [
  HIVE_ORIGIN,
  "https://dev--fridge-board-7u23.netlify.app",
  "https://sandbox--fridge-board-7u23.netlify.app",
];
const sayHello = () => {
  // Only the real Hive (whichever address it is at) receives this; the rest are dropped.
  for (const o of HIVE_ORIGINS) window.parent.postMessage({ type: "hive:hello", v: 1 }, o);
};
const HOPPED = "galaxyfarm.hiveHop";
const SITE = "https://flyingdoublemranch.com";

const session = {
  get(): string | null {
    try {
      return window.sessionStorage.getItem(HOPPED);
    } catch {
      return null;
    }
  },
  set(): boolean {
    try {
      window.sessionStorage.setItem(HOPPED, "1");
      return window.sessionStorage.getItem(HOPPED) === "1";
    } catch {
      return false;
    }
  },
};

/** The pass in a `#hive-pass=` fragment: the pass, "" for none, undefined when absent. */
export function passFromHash(hash: string): string | undefined {
  const match = /(?:^#|&)hive-pass=([^&]*)/.exec(hash);
  if (match === null) return undefined;
  try {
    return decodeURIComponent(match[1] ?? "");
  } catch {
    return "";
  }
}

/** The email a pass names, for the button's label only (the server checks the pass). */
export function emailInPass(pass: string): string | undefined {
  const body = pass.split(".")[1];
  if (body === undefined) return undefined;
  try {
    const json = atob(body.replace(/-/g, "+").replace(/_/g, "/"));
    const email = (JSON.parse(json) as { email?: unknown }).email;
    return typeof email === "string" && email.includes("@") ? email : undefined;
  } catch {
    return undefined;
  }
}

function hop(): void {
  const back = `${window.location.origin}${window.location.pathname}${window.location.search}`;
  window.location.replace(
    `${HIVE_ORIGIN}/api/hive/hop?app=galaxyfarm&return=${encodeURIComponent(back)}`,
  );
}

/**
 * After "Sign out" (lib/sign-out-hold.ts) none of this happens by itself:
 * Hive is offered as a button, and the form is free for another account.
 */
type Offer =
  { readonly kind: "frame"; readonly email: string | undefined } | { readonly kind: "hop" };

export function HiveSignIn({ next }: { readonly next: string }) {
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<Offer | undefined>(undefined);
  const wanted = useRef(false);

  const trade = useCallback(
    async (pass: string) => {
      setBusy(true);
      const result = await signIn("hive-pass", { pass, redirect: false }).catch(() => undefined);
      if (result !== undefined && (result.error === undefined || result.error === null)) {
        releaseSignIn();
        // As the form does: a full navigation, so the new cookie is seen.
        window.location.assign(`/login/continue?next=${encodeURIComponent(next)}`);
        return;
      }
      wanted.current = false;
      setBusy(false);
    },
    [next],
  );

  useEffect(() => {
    let done = false;
    const held = signInHeld();
    function once(pass: string) {
      if (done) return;
      done = true;
      void trade(pass).then(() => {
        done = false;
      });
    }

    if (window.parent !== window) {
      const onMessage = (event: MessageEvent) => {
        if (!HIVE_ORIGINS.includes(event.origin) || event.source !== window.parent) return;
        const data = event.data as { type?: unknown; pass?: unknown } | null;
        if (data?.type !== "hive:pass" || typeof data.pass !== "string") return;
        if (!held || wanted.current) once(data.pass);
        else setOffer({ kind: "frame", email: emailInPass(data.pass) });
      };
      window.addEventListener("message", onMessage);
      sayHello();
      return () => window.removeEventListener("message", onMessage);
    }

    const fromHop = passFromHash(window.location.hash);
    if (fromHop !== undefined) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      // A pass that arrives while signed out on purpose is not used unasked.
      if (fromHop !== "" && !held) once(fromHop);
      return undefined;
    }

    // Only from the real address (Hive's catalog): the hop sends a pass back to nowhere else.
    if (window.location.origin !== SITE) return undefined;
    if (window.matchMedia?.("(display-mode: standalone)").matches) return undefined;
    if (held) {
      setOffer({ kind: "hop" });
      return undefined;
    }
    if (session.get() !== null || !session.set()) return undefined; // once a visit; no storage, no risk of a loop
    hop();
    return undefined;
  }, [trade]);

  if (busy) {
    return (
      <p role="status" className="text-sm text-muted">
        Signing you in with Hive…
      </p>
    );
  }
  if (offer === undefined) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      block
      onClick={() => {
        if (offer.kind === "hop") {
          releaseSignIn();
          hop();
          return;
        }
        // Passes last two minutes, so ask Hive for a fresh one and use that.
        wanted.current = true;
        sayHello();
      }}
    >
      {offer.kind === "frame" && offer.email !== undefined
        ? `Continue with Hive as ${offer.email}`
        : "Continue with Hive"}
    </Button>
  );
}
