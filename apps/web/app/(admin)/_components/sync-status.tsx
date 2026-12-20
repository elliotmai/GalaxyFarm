"use client";

import { useEffect, useState } from "react";

import { Pill, Button, Modal, StatusChip } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

import { useSync } from "@/app/_components/sync-provider";
import { deviceId } from "@/lib/local/device-id";
import { ago, waitingItems, type WaitingItem } from "@/lib/sync-summary";

/**
 * The sync pill, and what is behind it (spec §4.2).
 *
 * The pill says the one thing worth knowing at a glance — up to date, three
 * to send, offline — and tapping it opens the rest: when this device last
 * reached the farm, what exactly is still on it, anything the server keeps
 * refusing and why, and the two things a person can do about any of it.
 *
 * On a phone the pill stays quiet when all is well, so the top bar is not a
 * permanent "Up to date"; a small green dot stands in for it, so there is
 * still something to tap.
 */

type Tone = "calm" | "action" | "danger" | "neutral";

interface Pill {
  readonly label: string;
  readonly tone: Tone;
}

export function pillFor(state: ReturnType<typeof useSync>): Pill {
  const { offline, problem, syncing, pending, stuck } = state;
  // Set-aside entries first: the only state that will not fix itself.
  if (stuck > 0) return { label: `${stuck} not sent`, tone: "danger" };
  // A refusal outranks no signal: it is the one of the two that will not pass.
  if (problem !== undefined && !syncing) {
    return { label: `Sync failing${pending > 0 ? ` · ${pending} to send` : ""}`, tone: "danger" };
  }
  // Offline before syncing: a device with no signal keeps saying so while it retries.
  if (offline)
    return { label: `Offline${pending > 0 ? ` · ${pending} to send` : ""}`, tone: "calm" };
  if (syncing) return { label: "Syncing…", tone: "neutral" };
  if (pending > 0) return { label: `${pending} to send`, tone: "action" };
  return { label: "Up to date", tone: "calm" };
}

/** The dot's colour, by the same tone the pill uses. The word is in the name. */
const DOT_TEXT: Readonly<Record<Tone, string>> = {
  calm: "text-calm",
  action: "text-action",
  danger: "text-danger",
  neutral: "text-muted",
};

/**
 * `variant="dot"` is the phone bar's: only a coloured dot in a 44px target, with
 * the full state in its accessible name and in the sheet it opens. The bar has
 * a back label to show, and a pill would squeeze it to "A…". `quiet` keeps the
 * old phone behaviour (a dot only while all is well).
 */
export function SyncStatus({
  quiet = false,
  variant = "pill",
}: {
  readonly quiet?: boolean;
  readonly variant?: "pill" | "dot";
}) {
  const sync = useSync();
  const [open, setOpen] = useState(false);
  const pill = pillFor(sync);
  const allWell = pill.label === "Up to date";
  const dot = variant === "dot";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Sync: ${pill.label}. Show details`}
        className={
          dot
            ? "inline-flex min-h-target min-w-target items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            : "inline-flex min-h-target items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        }
      >
        {dot && sync.offline && sync.stuck === 0 ? (
          <Pill tone={pill.tone} className="shrink-0 whitespace-nowrap">
            {pill.label}
          </Pill>
        ) : dot ? (
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full bg-current ${DOT_TEXT[pill.tone]}`}
          />
        ) : quiet && allWell ? (
          <span className="flex min-h-target w-8 items-center justify-center">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-calm" />
          </span>
        ) : (
          <Pill tone={pill.tone}>{pill.label}</Pill>
        )}
      </button>
      {open ? <SyncDetails onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** What the panel says first: the state, in a sentence a person can act on. */
function headline(state: ReturnType<typeof useSync>, waiting: number, setAside: number): string {
  if (setAside > 0) {
    return "Some changes were refused by the farm and set aside. They are still on this device.";
  }
  if (state.syncing) return "Talking to the farm now.";
  if (state.problem !== undefined) {
    return "The farm answered but would not take the changes. They are kept here and retried.";
  }
  if (state.offline) {
    return "No connection. Everything you do is kept on this device and sent when it is back.";
  }
  if (waiting > 0) return "Changes are waiting to go. They will send on their own.";
  return "Everything on this device has reached the farm.";
}

function SyncDetails({ onClose }: { readonly onClose: () => void }) {
  const sync = useSync();
  const [items, setItems] = useState<readonly WaitingItem[] | undefined>(undefined);
  const [now, setNow] = useState(() => new Date());
  const [busy, setBusy] = useState(false);
  const { store, pending, stuck, syncing } = sync;
  // The count and the lists come from the same read of the queue (`items`), so
  // they cannot disagree. The provider's counters only move after a sync run.
  const waiting = items?.filter((item) => !item.stuck) ?? [];
  const setAside = items?.filter((item) => item.stuck) ?? [];

  // Re-read the queue whenever the counts move, so the list empties in front
  // of the person watching it send.
  useEffect(() => {
    if (store === undefined) return;
    let live = true;
    void Promise.all([store.outbox.pending(), store.photoQueue.pending()]).then(
      ([entries, photos]) => {
        if (!live) return;
        setItems(waitingItems(entries, photos));
        setNow(new Date());
      },
    );
    return () => {
      live = false;
    };
  }, [store, pending, stuck, syncing]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  /**
   * One row's Try again: put that one change back in line, then send. The
   * set-aside footer button does the same for every refused change at once.
   * Photos wait in their own queue, so they are revived there.
   */
  async function tryAgain(item: WaitingItem) {
    if (store === undefined) return;
    await run(async () => {
      if (item.how === "photo") await store.photoQueue.revive([item.id as Ulid]);
      else await store.outbox.revive([item.id as Ulid]);
      await sync.syncNow();
    });
  }

  const facts = [
    [
      "Last synced",
      sync.lastSyncedAt === undefined
        ? "Not yet on this device"
        : `${ago(sync.lastSyncedAt, now)} · ${sync.lastSyncedAt.toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
          })}`,
    ],
    ["Connection", sync.offline ? "Offline" : "Online"],
    [
      "Waiting to send",
      items === undefined ? "Checking…" : waiting.length === 0 ? "Nothing" : String(waiting.length),
    ],
    ...(setAside.length > 0 ? [["Set aside", String(setAside.length)]] : []),
  ] as const;

  return (
    <Modal
      title="Sync"
      description={headline(sync, waiting.length, setAside.length)}
      onClose={onClose}
      placement="side"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {setAside.length > 0 ? (
            <Button disabled={busy} onClick={() => void run(sync.retryStuck)}>
              Try the set-aside ones again
            </Button>
          ) : null}
          <Button
            variant="primary"
            disabled={busy || syncing}
            onClick={() => void run(sync.syncNow)}
          >
            {syncing ? "Sending…" : "Send all now"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-density">
        {sync.problem === undefined ? null : (
          <p className="rounded-density border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-ink">
            {sync.problem}
          </p>
        )}

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {facts.map(([term, value]) => (
            <div key={term} className="contents">
              <dt className="text-muted">{term}</dt>
              <dd className="text-ink">{value}</dd>
            </div>
          ))}
        </dl>

        {(
          [
            ["Not sent", setAside],
            ["Waiting to send", waiting],
          ] as const
        ).map(([heading, list]) =>
          list.length === 0 ? null : (
            <section key={heading} aria-label={heading} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-ink">{heading}</h3>
              <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
                {list.slice(0, 30).map((item) => (
                  <li key={item.id} className="flex flex-col gap-0.5 px-3 py-2">
                    <span className="flex flex-wrap items-center gap-2 text-sm text-ink">
                      <span className="font-medium">
                        {item.what}
                        {item.name === undefined ? "" : ` · ${item.name}`}
                      </span>
                      {item.stuck ? <StatusChip kind="danger" label="Set aside" /> : null}
                    </span>
                    <span className="text-xs text-muted">
                      {item.how} · {ago(item.queuedAt, now)}
                      {/* A reason only for what the farm refused: on an item merely
                        waiting for signal it is "Failed to fetch", which says
                        nothing the Connection line has not. */}
                      {item.stuck && item.reason !== undefined ? ` · ${item.reason}` : ""}
                    </span>
                    {item.stuck || item.reason !== undefined ? (
                      <div className="pt-1">
                        <Button
                          disabled={busy || syncing}
                          onClick={() => void tryAgain(item)}
                          aria-label={`Try again: ${item.what}${item.name === undefined ? "" : ` ${item.name}`}`}
                        >
                          Try again
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              {list.length > 30 ? (
                <p className="text-xs text-muted">and {list.length - 30} more</p>
              ) : null}
            </section>
          ),
        )}

        <p className="text-xs text-muted">This device: {deviceId().slice(-8)}</p>
      </div>
    </Modal>
  );
}
