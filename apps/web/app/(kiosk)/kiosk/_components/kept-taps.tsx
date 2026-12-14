"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@galaxy-farm/ui";

import {
  logKioskEggs,
  logKioskMachine,
  moveKioskAnimal,
  removeKioskEggs,
  setKioskBarnStep,
  setKioskChoreDone,
  type KioskResult,
} from "@/app/(kiosk)/kiosk/_actions";
import { loadedWords } from "@/app/_components/keep-last-good";
import { serverAnswers } from "@/app/_components/refresh-on-open";
import { useSyncEngine, useSyncStatus } from "@/app/_components/sync-provider";

/**
 * Taps made on a barn screen with no signal, kept and sent when it is back
 * (decision 100; CATTLE-R21, X-R12).
 *
 * A barn screen does not push through the sync engine (spec §4.3): each of its
 * writes is a server action that works the change out on the server. So a tap
 * that gets no answer cannot ride the outbox the owner's app has. It is kept
 * here instead, in this browser's storage, as the same call to make again:
 * which chore, which calf, how many eggs, and when it was tapped. The board
 * keeps drawing it, and the list goes out in order when the server answers.
 *
 * Sending one twice is safe, which is what makes "send it until it is
 * answered" allowed. A tick finds the row it already made, an egg count
 * carries its own id, a move to the pen she is in changes nothing, and a late
 * move gives way to one made since (`kiosk/_actions.ts`).
 *
 * A tap leaves the list only after the pull that follows it, so the board
 * never shows the old state in between.
 */

type Inputs = {
  readonly chore: Omit<Parameters<typeof setKioskChoreDone>[0], "at">;
  readonly barn: Parameters<typeof setKioskBarnStep>[0];
  readonly eggs: Omit<Parameters<typeof logKioskEggs>[0], "at" | "id"> & { readonly id: string };
  readonly "eggs-off": Parameters<typeof removeKioskEggs>[0];
  readonly move: Omit<Parameters<typeof moveKioskAnimal>[0], "at">;
  readonly machine: Omit<Parameters<typeof logKioskMachine>[0], "at">;
};

export type KeptKind = keyof Inputs;

/** What a board draws for a kept tap until the store agrees: row id to what it shows. */
export type KeptShows = Readonly<Record<string, boolean | string>>;

export type KeptTap = {
  readonly [Kind in KeptKind]: {
    readonly id: string;
    readonly kind: Kind;
    readonly input: Inputs[Kind];
    /** When it was tapped. */
    readonly at: string;
    readonly shows: KeptShows;
  };
}[KeptKind];

/** What `send` answers: the server's own answer, or that the tap is kept. */
export type SendResult = KioskResult | { readonly ok: true; readonly kept: string };

/** How a refused tap is named when it is dropped. */
const WHAT: Readonly<Record<KeptKind, string>> = {
  chore: "A tick",
  barn: "A tick",
  eggs: "An egg count",
  "eggs-off": "A removed egg count",
  move: "A move",
  machine: "A fuel or meter entry",
};

/** Every kind of tap that can wait: the ones named above. */
const KINDS = Object.keys(WHAT) as readonly KeptKind[];

/** How often a waiting list is tried again, on top of the browser's own "online". */
export const KEPT_RETRY_MS = 30_000;

/** One refresh for an older build at most this often. */
const REFRESH_EVERY_MS = 5 * 60_000;

const storageKey = (who: string) => `gf:kiosk:kept-taps:${who}`;

function isTap(value: unknown): value is KeptTap {
  if (typeof value !== "object" || value === null) return false;
  const tap = value as Record<string, unknown>;
  return (
    typeof tap.id === "string" &&
    typeof tap.at === "string" &&
    KINDS.includes(tap.kind as KeptKind) &&
    typeof tap.input === "object" &&
    tap.input !== null &&
    typeof tap.shows === "object" &&
    tap.shows !== null
  );
}

/** The taps this screen is holding. Anything unreadable is nothing. */
export function readKept(storage: Pick<Storage, "getItem">, who: string): KeptTap[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(storageKey(who)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isTap) : [];
  } catch {
    return [];
  }
}

export function writeKept(
  storage: Pick<Storage, "setItem" | "removeItem">,
  who: string,
  taps: readonly KeptTap[],
): void {
  try {
    if (taps.length === 0) storage.removeItem(storageKey(who));
    else storage.setItem(storageKey(who), JSON.stringify(taps));
  } catch {
    // Storage full or switched off: the taps live as long as this page does.
  }
}

/** What the kept taps of one kind draw, the latest tap on a row winning. */
export function keptShows(
  taps: readonly KeptTap[],
  kind: KeptKind,
): ReadonlyMap<string, boolean | string> {
  const shown = new Map<string, boolean | string>();
  for (const tap of taps) {
    if (tap.kind !== kind) continue;
    for (const [row, value] of Object.entries(tap.shows)) shown.set(row, value);
  }
  return shown;
}

/** `live`: sent the moment it was tapped, so the server's clock is the time. */
function run(tap: KeptTap, live: boolean): Promise<KioskResult> {
  const at = live ? {} : { at: tap.at };
  switch (tap.kind) {
    case "chore":
      return setKioskChoreDone({ ...tap.input, ...at });
    case "barn":
      return setKioskBarnStep(tap.input);
    case "eggs":
      return logKioskEggs({ ...tap.input, ...at });
    case "eggs-off":
      // crud-guard: allow-unconfirmed — the egg board's own Remove or Undo, sent now or kept; a tombstone
      return removeKioskEggs(tap.input);
    case "move":
      return moveKioskAnimal({ ...tap.input, ...at });
    case "machine":
      return logKioskMachine({ ...tap.input, ...at });
  }
}

interface KeptTaps {
  /** Waiting to send, oldest first. */
  readonly kept: readonly KeptTap[];
  /**
   * Send a tap now, or keep it when the server does not answer (or others are
   * already waiting, so the order holds).
   */
  send<Kind extends KeptKind>(
    kind: Kind,
    input: Inputs[Kind],
    shows?: KeptShows,
  ): Promise<SendResult>;
  /** Drop a kept tap before it is sent. False once it is on its way or gone. */
  takeBack(id: string): boolean;
}

const newId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** No provider (a board drawn on its own): every tap is sent now and nothing is kept. */
const STRAIGHT: KeptTaps = {
  kept: [],
  send: (kind, input) =>
    run({ id: "", kind, input, at: new Date().toISOString(), shows: {} } as KeptTap, true),
  takeBack: () => false,
};

const KeptTapsContext = createContext<KeptTaps>(STRAIGHT);

export function useKeptTaps(): KeptTaps {
  return useContext(KeptTapsContext);
}

export function KeptTapsProvider({
  who,
  children,
}: {
  /** Whose taps these are: the paired screen, or the person using the boards. */
  readonly who: string;
  readonly children: ReactNode;
}) {
  const { syncNow } = useSyncEngine();
  const { show } = useToast();
  const router = useRouter();

  const [kept, setKept] = useState<readonly KeptTap[]>([]);
  /** The list itself. State follows it; storage follows it. */
  const queue = useRef<readonly KeptTap[]>([]);
  /** The tap out on the wire right now. */
  const sending = useRef<string | undefined>(undefined);
  /** Answered, and still drawn until the pull lands. */
  const answered = useRef(new Set<string>());
  const flushing = useRef(false);

  const tools = useRef({ syncNow, show, router });
  useEffect(() => {
    tools.current = { syncNow, show, router };
  });

  const commit = useCallback(
    (next: readonly KeptTap[]) => {
      queue.current = next;
      setKept(next);
      writeKept(window.localStorage, who, next);
    },
    [who],
  );

  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (;;) {
        const waiting = queue.current.filter((tap) => !answered.current.has(tap.id));
        if (waiting.length === 0) break;

        let stopped = false;
        for (const tap of waiting) {
          // Taken back while an earlier one was out.
          if (!queue.current.some((other) => other.id === tap.id)) continue;

          sending.current = tap.id;
          const result = await run(tap, false).catch(() => undefined);
          sending.current = undefined;

          if (result === undefined) {
            // No answer to the call. When the server itself answers, this page
            // is most likely an older build than the server's, whose calls it
            // no longer knows: one refresh lets Next load the new one.
            if (await serverAnswers()) refreshForNewBuild(tools.current.router);
            stopped = true;
            break;
          }
          if (!result.ok && result.again === true) {
            stopped = true;
            break;
          }
          if (result.ok) {
            answered.current.add(tap.id);
            continue;
          }
          // The farm said no (the chore is gone, she has been moved since).
          // crud-guard: allow-unconfirmed — drops a kept tap the server refused; nothing stored is removed
          commit(queue.current.filter((other) => other.id !== tap.id));
          tools.current.show({
            message: `${WHAT[tap.kind]} made with no signal at ${clock(tap.at)} was not saved. ${result.error}`,
            tone: "danger",
          });
        }

        if (answered.current.size > 0) {
          await tools.current.syncNow().catch(() => undefined);
          const gone = answered.current;
          answered.current = new Set();
          commit(queue.current.filter((tap) => !gone.has(tap.id)));
        }
        if (stopped) break;
      }
    } finally {
      flushing.current = false;
    }
  }, [commit]);

  // What this screen was holding when it was last closed, then the retries.
  useEffect(() => {
    queue.current = readKept(window.localStorage, who);
    setKept(queue.current);
    const again = () => {
      if (queue.current.length > 0) void flush();
    };
    again();
    window.addEventListener("online", again);
    const timer = window.setInterval(again, KEPT_RETRY_MS);
    return () => {
      window.removeEventListener("online", again);
      window.clearInterval(timer);
    };
  }, [who, flush]);

  const send = useCallback<KeptTaps["send"]>(
    async (kind, input, shows = {}) => {
      const tap = { id: newId(), kind, input, at: new Date().toISOString(), shows } as KeptTap;
      if (queue.current.length === 0) {
        const result = await run(tap, true).catch(() => undefined);
        // Signal, but the farm's records did not answer: kept, the same as no signal.
        if (result !== undefined && !(!result.ok && result.again === true)) return result;
      }
      commit([...queue.current, tap]);
      void flush();
      return { ok: true, kept: tap.id };
    },
    [commit, flush],
  );

  const takeBack = useCallback(
    (id: string) => {
      if (sending.current === id || answered.current.has(id)) return false;
      if (!queue.current.some((tap) => tap.id === id)) return false;
      // crud-guard: allow-unconfirmed — Undo of a tap that never left this screen
      commit(queue.current.filter((tap) => tap.id !== id));
      return true;
    },
    [commit],
  );

  const value = useMemo(() => ({ kept, send, takeBack }), [kept, send, takeBack]);
  return <KeptTapsContext.Provider value={value}>{children}</KeptTapsContext.Provider>;
}

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const clock = (at: string) =>
  new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** `router.refresh()` reloads the page when the server's build is newer. Rationed, so it cannot loop. */
function refreshForNewBuild(router: { refresh(): void }) {
  const key = "gf:kiosk:kept-taps:refreshed";
  try {
    const last = Number(window.sessionStorage.getItem(key) ?? 0);
    if (Date.now() - last < REFRESH_EVERY_MS) return;
    window.sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  router.refresh();
}

/** Forget what this browser was holding: the screen has been unpaired, and the taps are nobody's. */
export function forgetKept(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      // crud-guard: allow-unconfirmed — clears this browser's own unsent taps at unpair, asked about before it runs
      if (key.startsWith(storageKey(""))) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage switched off: there was nothing kept to forget.
  }
}

/**
 * The masthead's word on the signal (audit J2, for the barn): "Offline",
 * "Offline · 3 to send", or "3 to send" while they go. Nothing when all is
 * well, which on a wall screen is nearly always.
 */
export function KioskSignal() {
  const { offline, lastSyncedAt } = useSyncStatus();
  const { kept } = useKeptTaps();
  const waiting = kept.length;
  if (!offline && waiting === 0) return null;

  // "as of": how old the boards are (X-R12), when this screen has ever pulled.
  const asOf =
    offline && lastSyncedAt !== undefined
      ? ` · as of ${loadedWords(lastSyncedAt.getTime(), Date.now(), localZone())}`
      : "";
  const label = offline
    ? `Offline${asOf}${waiting > 0 ? ` · ${waiting} to send` : ""}`
    : `${waiting} to send`;
  return (
    <p role="status" className="gf-kiosk-signal">
      {label}
    </p>
  );
}

/** What a toast adds when the tap it answers was kept rather than sent. */
export const KEPT_NOTE = "No signal: kept here, and sent when it is back.";
