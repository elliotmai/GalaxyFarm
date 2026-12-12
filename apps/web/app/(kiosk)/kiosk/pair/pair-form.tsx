"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";

import { Button, Card, TextInput } from "@galaxy-farm/ui";

import { redeemPairingCode } from "@/app/(kiosk)/kiosk/pair/_actions";
import { DEVICE_ID_STORAGE_KEY } from "@/lib/local/store";

/**
 * Pairing, from the barn screen's side (spec §4.4).
 *
 * Two round trips, deliberately not one. `redeemPairingCode` spends the code
 * and mints a device token on the server; only then does the browser trade
 * that token for its own session via `signIn`, the same client-side call
 * `/login` makes. Folding them into one action would work exactly the same
 * way right up until a session could not be established after the code was
 * already spent — and a burned code with no session to show for it is a
 * screen that has to walk back to the house for a second one.
 */
/** A code as it is checked: no spaces, capitals, six characters. */
function tidyCode(typed: string): string {
  return typed.replace(/\s+/g, "").toUpperCase().slice(0, 6);
}

export function PairForm() {
  const [code, setCode] = useState("");

  // The owner's sheet shows a QR code that opens this page with the code in
  // the address (`#code=ABC123`), so a tablet's camera fills it in. The code is
  // taken out of the address once read. It is not sent until Pair is tapped.
  useEffect(() => {
    const take = () => {
      const carried = new URLSearchParams(window.location.hash.slice(1)).get("code");
      if (carried === null) return;
      setCode(tidyCode(carried));
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    };
    take();
    // A scan while this page is already open only changes the part after the #.
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const pairedBefore = usePairedBefore();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // A second tap while the first is on its way would spend the code twice (audit A28).
    if (busy) return;
    setBusy(true);
    setError(undefined);

    // No answer at all, where the Wi-Fi dropped between the tap and the farm,
    // is said and the form given back, not left busy.
    const redeemed = await redeemPairingCode(code).catch(() => ({
      ok: false as const,
      error: "No answer from the farm. Check the Wi-Fi and try again.",
    }));
    if (!redeemed.ok) {
      setError(redeemed.error);
      setBusy(false);
      return;
    }

    // The code is spent by now, so a sign-in that never answers is said the
    // same way as one that is refused: a fresh code is what gets past it.
    const result = await signIn("kiosk-device", { token: redeemed.token, redirect: false }).catch(
      () => ({ error: "unreachable" }),
    );
    if (result?.error !== undefined && result.error !== null) {
      setError(
        "Paired, but this screen could not start its session. Ask Settings for a fresh code.",
      );
      setBusy(false);
      return;
    }

    // The paired device's own id, not a fresh browser-generated one — so a
    // kiosk that is re-paired or has its storage cleared resumes under the
    // identity Postgres already knows rather than forking its sync history
    // under a new one (spec §4.2). Read by `apps/web/lib/local/store.ts`'s
    // `deviceId()` the first time anything touches the local store.
    globalThis.localStorage?.setItem(DEVICE_ID_STORAGE_KEY, redeemed.deviceId);

    // A full navigation, not a router push: the session cookie was just set,
    // and the layout past this point reads it server-side.
    window.location.assign("/kiosk");
  }

  return (
    <Card title="Enter the pairing code" weight="action" className="w-full max-w-sm">
      {pairedBefore ? (
        // A hint printed where somebody is already standing — see
        // `usePairedBefore` for what it can and cannot tell.
        <p className="mb-density text-base text-muted">
          Paired before, but something cleared this browser&rsquo;s cookies. If it keeps happening,
          check the kiosk launcher&rsquo;s &ldquo;clear cookies on restart&rdquo; setting.
        </p>
      ) : null}

      <form onSubmit={submit} className="flex flex-col gap-density">
        <TextInput
          label="Pairing code"
          value={code}
          // Spaces are dropped as they arrive, so a code pasted with one before
          // or after it is not cut short by a length limit.
          onChange={(event) => setCode(tidyCode(event.target.value))}
          autoComplete="off"
          autoCapitalize="characters"
          inputMode="text"
          // The card is navy: the label takes the card's light ink, not page ink.
          className="text-center text-2xl tracking-[0.3em] [&_label]:text-action-ink"
          required
        />

        {error === undefined ? null : (
          <p role="alert" className="text-base text-danger">
            {error}
          </p>
        )}

        <Button type="submit" variant="primary" block busy={busy}>
          {busy ? "Pairing…" : "Pair this screen"}
        </Button>
      </form>
    </Card>
  );
}

/**
 * Whether this browser has been paired before but no longer holds the token.
 *
 * This form only renders when the server found no device-token cookie, so
 * reaching it is already "no credential". The interesting question is whether
 * anything *else* this screen wrote survived — and `deviceId` in
 * `localStorage` is exactly that, written beside the cookie at pairing and
 * never removed by the app.
 *
 * The two answers say different things, and both are worth more than the bare
 * form:
 *
 *   - **`deviceId` present, cookie gone.** Something cleared cookies and left
 *     the rest. That is not the app: nothing here deletes the token except
 *     unpairing, which clears `localStorage`'s half in the same breath. A
 *     kiosk launcher set to clear cookies on restart does exactly this, and it
 *     would do it on whatever schedule it restarts on.
 *   - **Nothing at all.** Either a screen that has genuinely never been
 *     paired, or one whose storage was wiped wholesale.
 *
 * It is a hint printed where somebody is already standing, not a diagnosis —
 * but a screen that says "this happened again, and here is the setting that
 * does it" is worth a great deal more than one that just asks for a code.
 */
function usePairedBefore(): boolean {
  const [pairedBefore, setPairedBefore] = useState(false);

  useEffect(() => {
    try {
      setPairedBefore(globalThis.localStorage?.getItem(DEVICE_ID_STORAGE_KEY) != null);
    } catch {
      // Storage can throw outright rather than answer — a browser set to block
      // site data does. That is not knowing, so it is not a claim.
      setPairedBefore(false);
    }
  }, []);

  return pairedBefore;
}
