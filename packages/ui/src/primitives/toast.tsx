"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { CheckCircle, Info, Warning, WarningOctagon, X } from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

/**
 * Toasts (spec §8, and §4.5 clause 3's undo).
 *
 * The undo toast is the reason this exists. Clause 3 pairs a Standard-tier
 * delete with an undo, and an undo the user never sees is not an undo — so a
 * toast carrying one waits longer than an informational one, and hovering or
 * focusing the stack holds every timer. Someone reaching for "Undo" with a
 * mouse must not watch it disappear on the way.
 */

/**
 * `warning` is separate from `danger` on purpose.
 *
 * Danger is "that happened and it was destructive" — a delete, a purge.
 * Warning is "look at this before it becomes a problem" — a cow entering her
 * window, a tank with no heater and a freeze coming. They are announced
 * differently to a screen reader for the same reason: one is a report and the
 * other is a heads-up.
 */
export type ToastTone = "info" | "success" | "warning" | "danger";

export interface ToastAction {
  readonly label: string;
  readonly onAct: () => void;
}

export interface ToastOptions {
  readonly message: string;
  readonly tone?: ToastTone;
  readonly action?: ToastAction;
  /** Milliseconds. Defaults to 5s, or 10s when there is an action to take. */
  readonly durationMs?: number;
  /**
   * Toasts that share a key take turns: a new one takes the place of the one
   * showing. For ticks made one after another, so a run of them never stacks
   * up over the list being ticked.
   */
  readonly key?: string;
}

interface ActiveToast extends ToastOptions {
  readonly id: number;
}

export interface ToastApi {
  show(options: ToastOptions): void;
  dismiss(id: number): void;
}

const ToastContext = createContext<ToastApi | undefined>(undefined);

/** The accent bar, one per tone. */
const TONE_EDGE: Record<ToastTone, string> = {
  info: "before:bg-action",
  success: "before:bg-calm",
  warning: "before:bg-identity",
  danger: "before:bg-danger",
};

/**
 * One Phosphor icon per tone, so each tone is a shape as well as a color.
 *
 * Rendered `aria-hidden`: the message already says what happened, and
 * announcing "check circle" before it is noise.
 */
const TONE_ICON: Record<ToastTone, Icon> = {
  info: Info,
  success: CheckCircle,
  warning: Warning,
  danger: WarningOctagon,
};

const TONE_GLYPH_COLOR: Record<ToastTone, string> = {
  info: "text-action",
  success: "text-calm",
  warning: "text-identity",
  danger: "text-danger",
};

function ToneIcon({ tone }: { readonly tone: ToastTone }) {
  const Glyph = TONE_ICON[tone];
  return <Glyph aria-hidden size={18} />;
}

export const DEFAULT_TOAST_MS = 5_000;
/** An action needs time to be noticed, moved to, and pressed. */
export const ACTIONABLE_TOAST_MS = 10_000;

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (api === undefined) {
    throw new Error("useToast must be used inside a <ToastProvider>");
  }
  return api;
}

/** The toasts when a provider is above, for a kit piece that also works without one. */
export function useOptionalToast(): ToastApi | undefined {
  return useContext(ToastContext);
}

export interface ToastProviderProps {
  readonly children: ReactNode;
  /** Injected in tests so timing is asserted rather than waited out. */
  readonly setTimer?: (fn: () => void, ms: number) => number;
  readonly clearTimer?: (handle: number) => void;
}

export function ToastProvider({ children, setTimer, clearTimer }: ToastProviderProps) {
  const [toasts, setToasts] = useState<readonly ActiveToast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());
  /** The toast now showing under each key. */
  const keyed = useRef(new Map<string, number>());
  const [held, setHeld] = useState(false);
  const stack = useRef<HTMLDivElement>(null);
  /** `release` as of the last render, for `show`, which is made before it. */
  const letGo = useRef<(gone?: number) => void>(() => {});

  const schedule = setTimer ?? ((fn, ms) => window.setTimeout(fn, ms));
  const unschedule = clearTimer ?? ((handle) => window.clearTimeout(handle));

  const dismiss = useCallback(
    (id: number) => {
      const handle = timers.current.get(id);
      if (handle !== undefined) {
        unschedule(handle);
        // crud-guard: allow-unconfirmed — cancelling a timer, nothing persisted
        timers.current.delete(id);
      }
      setToasts((current) => current.filter((toast) => toast.id !== id));
    },
    [unschedule],
  );

  const show = useCallback(
    (options: ToastOptions) => {
      const id = nextId.current++;
      if (options.key !== undefined) {
        const before = keyed.current.get(options.key);
        if (before !== undefined) {
          // A toast replaced while the focus is on it goes with no blur, so
          // the hold that focus started ends with it and the others get their
          // clocks back. Not while a pointer is on the stack: that hold is
          // the pointer's too, and its leave still comes.
          const spot = stack.current?.querySelector(`[data-toast="${before}"]`);
          const focused =
            spot != null &&
            spot.contains(document.activeElement) &&
            stack.current?.matches(":hover") !== true;
          dismiss(before);
          if (focused) letGo.current(before);
        }
        keyed.current.set(options.key, id);
      }
      setToasts((current) => [...current, { ...options, id }]);

      const ms =
        options.durationMs ??
        (options.action === undefined ? DEFAULT_TOAST_MS : ACTIONABLE_TOAST_MS);
      timers.current.set(
        id,
        schedule(() => dismiss(id), ms),
      );
    },
    [dismiss, schedule],
  );

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);

  /** Pause every timer while the stack is hovered or focused. */
  const hold = () => {
    setHeld(true);
    for (const handle of timers.current.values()) unschedule(handle);
    // crud-guard: allow-unconfirmed — dropping timer handles, nothing persisted
    timers.current.clear();
  };

  /**
   * Start the clocks again once the pointer or focus has gone.
   *
   * Holding cleared every timer, and letting go used to restart none of them,
   * so a toast brushed past once stayed for good. On a phone that is worse
   * than untidy: a tap near the bottom of the screen counts as a hover, and
   * the toast it froze then sat on top of the confirmation sheet's Delete
   * button. Each one gets its whole time back — whoever let go was looking
   * at it a moment ago.
   *
   * `gone` is a toast a tap has just closed. It was under the pointer or the
   * finger when it went, so no leave ever comes for it, and the hold it
   * started has to end with it: a "Taken back" beside an Undo that was tapped
   * stayed for good, and three of them covered the row beneath (seen in the
   * browser, 2026-12-12).
   */
  const release = (gone?: number) => {
    setHeld(false);
    for (const toast of toasts) {
      if (toast.id === gone || timers.current.has(toast.id)) continue;
      const ms =
        toast.durationMs ?? (toast.action === undefined ? DEFAULT_TOAST_MS : ACTIONABLE_TOAST_MS);
      timers.current.set(
        toast.id,
        schedule(() => dismiss(toast.id), ms),
      );
    }
  };
  useEffect(() => {
    letGo.current = release;
  });

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        // The one polite region, and it is always here, which is what makes a
        // screen reader say what lands in it. A confirmation inside carries no
        // role of its own, or it would be read out twice (audit C14). The one
        // exception is a failure, which interrupts: role="alert" below.
        aria-live="polite"
        ref={stack}
        aria-label="Notifications"
        data-held={held}
        onMouseEnter={hold}
        // A tap that closes one toast lets the others go, and a mouse still
        // resting where it was is then on the stack with no enter to say so:
        // the first move it makes holds the stack again. A finger makes none.
        onMouseMove={held ? undefined : hold}
        onMouseLeave={() => release()}
        onFocus={hold}
        onBlur={() => release()}
        // Stands on the phone's tab bar where there is one, so a toast never
        // covers the four tabs for its ten seconds (audit A2). The surface
        // says how tall its bar is; with none, the stack sits on the edge.
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom-nav-h,0px)+var(--bottom-bar-h,0px))] z-50 flex flex-col items-center gap-2 p-4"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            data-toast={toast.id}
            {...(toast.tone === "danger" || toast.tone === "warning" ? { role: "alert" } : {})}
            className={[
              // The accent is a bar down the left rather than a colored
              // border all the way round. A fully outlined toast in five
              // tones competes with the safety chips, which are the one place
              // a saturated block of color means something specific.
              "pointer-events-auto relative flex min-h-target w-full max-w-md items-center justify-between gap-4",
              "overflow-hidden rounded-density border border-edge bg-panel py-2 pl-4 pr-2 text-density text-ink",
              "shadow-overlay",
              "before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:content-['']",
              TONE_EDGE[toast.tone ?? "info"],
            ].join(" ")}
          >
            <span className="flex items-center gap-2">
              <span className={TONE_GLYPH_COLOR[toast.tone ?? "info"]}>
                <ToneIcon tone={toast.tone ?? "info"} />
              </span>
              {toast.message}
            </span>
            <span className="flex items-center gap-2">
              {toast.action === undefined ? null : (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onAct();
                    dismiss(toast.id);
                    release(toast.id);
                  }}
                  className="min-h-target font-semibold text-action underline underline-offset-2"
                >
                  {toast.action.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  dismiss(toast.id);
                  release(toast.id);
                }}
                aria-label={`Dismiss: ${toast.message}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center text-muted hover:text-ink"
              >
                <X aria-hidden size={18} />
              </button>
            </span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
