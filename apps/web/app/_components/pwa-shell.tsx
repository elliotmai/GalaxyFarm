"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@galaxy-farm/ui";

import { ReloadButton } from "./reload-button";

import {
  installOfferBelongs,
  installOfferIsDue,
  isRunningInstalled,
  readDismissal,
  recordDismissal,
  type InstallPromptEvent,
} from "@/lib/install-prompt";
import {
  applyUpdate,
  applyWhenIdle,
  isStaleActionError,
  isTypingInField,
  shouldReloadOnControllerChange,
  watchForUpdates,
} from "@/lib/sw-update";

/**
 * The installed app's own chrome (spec §3, §4.2).
 *
 * Registers the service worker, offers to install the app where the browser
 * allows it, and decides when a new build takes over. It renders nothing at all
 * most of the time, which is the intended state: this is the part of the app
 * that only speaks up when there is something to say.
 *
 * Mounted by each surface layout rather than by the root, and that is
 * deliberate. Everything visible here has to sit inside a `[data-theme]` to
 * have any colors at all — the tokens are declared on the surface element, not
 * on `:root` (see `globals.css`) — and inside a `[data-density]` to be the
 * right size for the screen it is on. A bar mounted at the root would be
 * transparent text at laptop scale on a barn kiosk. `route-map.test.ts` checks
 * every surface mounts it, so a new surface cannot quietly ship without one.
 */

/**
 * Everywhere except development, where there is no worker to register:
 * `next.config.ts` disables Serwist there, `/sw.js` does not exist, and a
 * worker caching a build that changes on every keystroke would be its own kind
 * of ghost. Written as "not development" rather than "production" so the test
 * environment is on the same side of the line as the browser — a component
 * whose whole behavior is switched off under test is one nothing can check.
 */
const ENABLED = process.env.NODE_ENV !== "development";

export interface PwaShellProps {
  /**
   * True for a screen nobody is holding — a kiosk on a barn wall.
   *
   * Such a screen applies a new build by itself once it has sat untouched for a
   * minute, because the alternative is that it never applies one: nobody walks
   * out to the barn to reload a wall-mounted tablet. Every other surface is
   * offered the update and takes it on a tap, because the person in front of it
   * may be halfway through typing something.
   */
  readonly unattended?: boolean;
  /**
   * Whether to offer installing the app.
   *
   * Off for the public pages. Somebody reading about the farm for the first
   * time is deciding whether to send a calf here, not whether to put a herd
   * management app on their phone, and being asked is the web at its most
   * tiresome.
   */
  readonly offerInstall?: boolean;
}

export function PwaShell({ unattended = false, offerInstall = true }: PwaShellProps) {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (!ENABLED || !("serviceWorker" in navigator)) return;

    /**
     * Whether this page was already under a worker before we started.
     *
     * Read now, because it is about to change: the first worker claims the page
     * moments after it activates, and by the time `controllerchange` fires the
     * question "was there one before?" can no longer be asked.
     */
    const wasControlled = navigator.serviceWorker.controller !== null;
    let reloading = false;
    let stopWatching: (() => void) | undefined;
    let cancelled = false;

    /**
     * The new build has taken over. Reload, so the document and the assets it
     * is about to ask for come from the same build — which is the entire reason
     * the worker waited rather than skipping.
     */
    const onControllerChange = (): void => {
      if (!shouldReloadOnControllerChange(wasControlled, reloading)) return;
      reloading = true;
      // Half-typed words get to finish: reload once they leave the field.
      if (isTypingInField()) {
        document.addEventListener("focusout", () => window.location.reload(), { once: true });
        return;
      }
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    void navigator.serviceWorker
      // `updateViaCache: "none"` so the check for a new build is never answered
      // out of the HTTP cache. A screen that asks every fifteen minutes and is
      // told each time what it was told this morning has not checked at all.
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registered) => {
        if (cancelled) return;
        registration.current = registered;
        stopWatching = watchForUpdates({
          registration: registered,
          onUpdateReady: () => setUpdateReady(true),
        });
      })
      .catch((error: unknown) => {
        // Worth saying out loud: silently having no worker is exactly the state
        // that looks fine until the day the network is down.
        console.warn("Service worker registration failed", error);
      });

    return () => {
      cancelled = true;
      stopWatching?.();
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  const apply = useCallback(() => {
    const registered = registration.current;
    if (registered !== undefined) applyUpdate(registered);
  }, []);

  /**
   * A save refused because the server is a newer build than this page (see
   * `isStaleActionError`). Said out loud, because otherwise it is lost in
   * silence, and the way out is the same reload the update bar offers.
   */
  const [staleSave, setStaleSave] = useState(false);
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent): void => {
      if (!isStaleActionError(event.reason)) return;
      event.preventDefault();
      setStaleSave(true);
      // Fetch the new build now, so the reload lands on it.
      void registration.current?.update().catch(() => undefined);
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);

  const reloadAfterStaleSave = useCallback(() => {
    const registered = registration.current;
    // A waiting build takes over and the controller change reloads; with none
    // waiting, a plain reload fetches the new pages from the server.
    if (registered === undefined || !applyUpdate(registered)) window.location.reload();
  }, []);

  useEffect(() => {
    // Nobody is there to read a message on a barn wall: just reload.
    if (staleSave && unattended) reloadAfterStaleSave();
  }, [staleSave, unattended, reloadAfterStaleSave]);

  useEffect(() => {
    if (!updateReady || !unattended) return;
    return applyWhenIdle(apply);
  }, [updateReady, unattended, apply]);

  return (
    <>
      {staleSave && !unattended ? <StaleSaveBar onReload={reloadAfterStaleSave} /> : null}
      {updateReady && !unattended && !staleSave ? <UpdateBar onReload={apply} /> : null}
      {offerInstall ? <InstallBar /> : null}
    </>
  );
}

/**
 * Where both bars sit: over the page, above the phone's bottom tabs so the
 * tabs stay tappable (`--bottom-nav-h`, see globals.css).
 */
const BAR =
  "fixed inset-x-0 bottom-[var(--bottom-nav-h,0px)] z-50 mx-auto flex w-full max-w-2xl flex-wrap " +
  "items-center justify-between gap-density rounded-density border border-edge " +
  "bg-panel p-density text-ink shadow-overlay";

/**
 * The install offer, in the page's flow so it never covers what is under it.
 * It sits after the page, so the bottom margin keeps it clear of the fixed tab
 * bar on the phone layouts (the tab bar's own height is 5.5rem plus the inset).
 */
const INSTALL =
  "mx-auto mb-24 mt-density flex w-full max-w-2xl flex-wrap items-center justify-between " +
  "gap-density rounded-density border border-edge bg-panel p-density text-ink";

/**
 * Tells the page how tall the bar is while it shows (`--bottom-bar-h`), so a
 * toast and its Undo sit above the bar and not under it.
 */
function useBarHeight(): (bar: HTMLDivElement | null) => void {
  return useCallback((bar) => {
    const root = document.documentElement;
    // crud-guard: allow-unconfirmed — clears a CSS variable, nothing persisted
    if (bar === null) root.style.removeProperty("--bottom-bar-h");
    else root.style.setProperty("--bottom-bar-h", `${bar.offsetHeight}px`);
  }, []);
}

function UpdateBar({ onReload }: { readonly onReload: () => void }) {
  const measure = useBarHeight();
  return (
    <div ref={measure} role="status" className={BAR}>
      <p className="text-sm">
        A newer version of the app is ready.
        <span className="block text-muted">
          Nothing you have logged is affected — it is on this device already.
        </span>
      </p>
      <ReloadButton label="Reload to update" onReload={onReload} />
    </div>
  );
}

function StaleSaveBar({ onReload }: { readonly onReload: () => void }) {
  const measure = useBarHeight();
  return (
    <div ref={measure} role="alert" className={BAR}>
      <p className="text-sm">
        That save didn’t go through.
        <span className="block text-muted">
          The app was updated while this page was open. Reload, then save it again.
        </span>
      </p>
      <ReloadButton label="Reload and save again" onReload={onReload} />
    </div>
  );
}

/**
 * The install offer.
 *
 * Nothing is rendered until the browser says an install is possible, so on iOS
 * and on an already-installed app this is a component that never draws.
 */
function InstallBar() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | undefined>();
  const pathname = usePathname();

  useEffect(() => {
    if (isRunningInstalled(window)) return;
    if (!installOfferIsDue(readDismissal(window.localStorage), new Date())) return;

    const onPromptable = (event: InstallPromptEvent): void => {
      // Holding the browser's own prompt rather than letting it fire is the
      // whole point of the event: it is raised on a tap below instead of over
      // whatever the person was reading.
      event.preventDefault();
      setPrompt(event);
    };
    const onInstalled = (): void => setPrompt(undefined);

    window.addEventListener("beforeinstallprompt", onPromptable);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onPromptable);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // The prompt is held from whichever page it arrived on, and offered on the
  // surface's front page alone.
  if (prompt === undefined || !installOfferBelongs(pathname)) return null;

  // In the page's flow, not floating over it: the offer sits after the page
  // content rather than on top of the rows and buttons people are using.
  return (
    <div role="status" className={INSTALL}>
      <p className="text-sm">
        Install the app
        <span className="block text-muted">
          Opens full screen, and keeps working when the signal does not.
        </span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          onClick={() => {
            recordDismissal(window.localStorage, new Date());
            setPrompt(undefined);
          }}
        >
          Not now
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            // The outcome is the browser's to report and the user's to choose;
            // either way this prompt has been used and cannot be raised again.
            void prompt.prompt();
            setPrompt(undefined);
          }}
        >
          Install
        </Button>
      </div>
    </div>
  );
}
