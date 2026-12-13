"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Check } from "@phosphor-icons/react/dist/ssr";

import {
  Button,
  buttonClass,
  Callout,
  Checkbox,
  Modal,
  Select,
  StatusChip,
  TextInput,
  tickBoxClass,
  useToast,
} from "@galaxy-farm/ui";

import { openFullApp } from "@/app/(admin)/admin/settings/_components/view-actions";
import {
  countFeed,
  logTankReading,
  tickHouseChore,
  undoFeedCount,
  undoTankReading,
} from "@/app/(breeder)/breeder/_actions";
import { TryAgain } from "@/app/_components/keep-last-good";
import type { BreederStraw } from "@/lib/breeder-store";
import { AfterMount } from "@/lib/device-clock";
import { shelfAmount, shelfDays, shelfUnit, type FeedShelfLine } from "@/lib/feed-shelf";
import type { SimpleTank, SimpleView } from "@/lib/simple-view";
import { useLastGood } from "@/lib/use-last-good";

/**
 * The Simple view around the breeding board (design requirements 2026-12-10,
 * build step 1b). His three jobs on one page, in the order he works them: the
 * rows his notices are about, the breeding (the children), the feed on the
 * shelf with a count, and the house list on the days somebody is away.
 *
 * Nothing sits above the breeding unless something needs him, so the page
 * still opens on the cows. The tank, the groups and the office are one row of
 * buttons at the foot.
 */

type Sheet =
  { readonly kind: "count"; readonly feedTypeId: string } | { readonly kind: "tank" } | undefined;

const SLOT_WORDS = {
  owed: "Owed from earlier",
  morning: "Morning",
  midday: "Midday",
  evening: "Evening",
  night: "Night or any time",
} as const;

function day(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

const ROW =
  "flex flex-wrap items-center justify-between gap-3 rounded-density border-2 border-rule bg-panel p-density";

export function SimpleFrame({
  view: latest,
  straws,
  full,
  unavailable,
  children,
}: {
  readonly view: SimpleView;
  /** What is in the tank, from the breeding board's own read. */
  readonly straws: readonly BreederStraw[];
  /** Signed in as an owner or a member, who has a Full view to go back to. */
  readonly full: boolean;
  readonly unavailable: boolean;
  readonly children: ReactNode;
}) {
  const router = useRouter();
  const { show } = useToast();
  // A read that failed keeps the shelf he was using. Each write reads the page
  // again, and on a slow line one of those reads can run out of time: the
  // shelf, and the count sheet open over it, were seen to vanish (2026-12-12).
  const view = useLastGood(latest, unavailable);
  /** The read failed and there is nothing from before to show. */
  const missing = unavailable && view === latest;
  /**
   * Writes on their way to the farm and back: every button waits on this and
   * nothing here reads a transition's `pending`. That flag also covers the
   * page being read again afterwards, and with a quick Undo two of those reads
   * overlap: the page was seen in the browser to stay busy for good after the
   * last answer had landed, one run in several (2026-12-12). A count, because
   * an Undo can start before the save it follows has answered.
   */
  const [writes, setWrites] = useState(0);
  const saving = writes > 0;
  const [sheet, setSheet] = useState<Sheet>(undefined);

  /**
   * Do it, say so at the bottom edge with Undo when it can be taken back.
   * `undo` is handed the id of what was just written, when the write made one.
   */
  function run(
    action: () => Promise<{ ok: boolean; error?: string; id?: string }>,
    done: string,
    undo?: (id: string | undefined) => (() => Promise<{ ok: boolean; error?: string }>) | undefined,
  ) {
    // The sheet this write came from, if any: the only one its answer may close.
    const from = sheet;
    setWrites((count) => count + 1);
    void (async () => {
      const result: { ok: boolean; error?: string; id?: string } = await action().catch(() => ({
        ok: false,
        error: "That did not save. Check the signal and try again.",
      }));
      setWrites((count) => count - 1);
      if (!result.ok) {
        show({ message: result.error ?? "That did not save.", tone: "danger" });
        router.refresh();
        return;
      }
      // An Undo coming back closed the sheet he had opened meanwhile, with what
      // he had typed in it (seen in the browser, 2026-12-12).
      setSheet((now) => (now === from ? undefined : now));
      const back = undo?.(result.id);
      show({
        message: done,
        tone: "success",
        ...(back === undefined
          ? {}
          : { action: { label: "Undo", onAct: () => run(back, "Taken back") } }),
      });
      // No refresh here: each of these actions revalidates this page, so its
      // answer already carries the fresh one. Asking again reads the whole
      // farm a second time down the server's one database connection.
    })();
  }

  const counting =
    sheet?.kind === "count"
      ? view.feed.find((line) => line.feedTypeId === sheet.feedTypeId)
      : undefined;
  const chores = view.sitter?.chores ?? [];
  const choresDone = chores.filter((chore) => chore.done).length;

  return (
    <AfterMount>
      {view.due.length + view.holds.length === 0 ? null : (
        <section aria-label="Needs you" className="flex flex-col gap-2">
          <ul className="flex flex-col gap-2">
            {view.due.map((item) => (
              <li
                key={item.id}
                className={
                  item.urgent
                    ? "flex flex-wrap items-center justify-between gap-3 rounded-density border-2 border-danger bg-panel p-density"
                    : ROW
                }
              >
                {/* A width of its own to start from: on a phone the button drops
                    under the words instead of squeezing them into half the card. */}
                <span className="flex min-w-0 flex-1 basis-56 flex-col">
                  <span className="flex flex-wrap items-center gap-2 text-density font-semibold text-ink">
                    {item.title}
                    {/* Said, not only outlined in red. */}
                    {item.urgent ? <StatusChip kind="danger" label="Now" /> : null}
                  </span>
                  {item.line === "" ? null : (
                    <span className="text-density text-muted">{item.line}</span>
                  )}
                </span>
                {item.tank ? (
                  <Button disabled={saving} onClick={() => setSheet({ kind: "tank" })}>
                    Add reading
                  </Button>
                ) : null}
              </li>
            ))}
            {view.holds.length === 0 ? null : (
              <li className="rounded-density border-2 border-rule bg-panel p-density">
                <Holds holds={view.holds} />
              </li>
            )}
          </ul>
        </section>
      )}

      {children}

      {missing ? (
        <Callout
          tone="danger"
          title="Could not load the feed and the house list"
          actions={<TryAgain />}
        />
      ) : (
        <>
          {unavailable ? (
            <Callout
              tone="neutral"
              title="Could not read the feed and the house list again"
              actions={<TryAgain />}
            >
              This is what was read last.
            </Callout>
          ) : null}
          <section className="flex flex-col gap-3" aria-labelledby="shelf">
            <h2 id="shelf" className="text-ink">
              Feed on hand
            </h2>
            {view.feed.length === 0 ? (
              <p className="text-density text-muted">
                No feed is on file yet. Once one is added in the full app, it is counted here.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {view.feed.map((line) => {
                  const days = shelfDays(line);
                  return (
                    <li key={line.feedTypeId} className={ROW}>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-density font-semibold text-ink">{line.name}</span>
                          {line.onHand <= 0 ? (
                            <StatusChip kind="danger" label="Out" />
                          ) : line.low ? (
                            <StatusChip kind="due" label="Low" />
                          ) : null}
                        </span>
                        <span className="text-density tabular-nums text-ink">
                          {shelfAmount(line)} on hand
                          {days === undefined || line.onHand <= 0 ? "" : ` · ${days}`}
                        </span>
                        <span className="text-sm text-muted">
                          {line.overUsed
                            ? "More was used than bought. Count it."
                            : line.countedOn === undefined
                              ? "Not counted yet"
                              : `Counted ${day(line.countedOn)}`}
                        </span>
                      </span>
                      <Button
                        disabled={saving}
                        aria-label={`Count ${line.name}`}
                        onClick={() => setSheet({ kind: "count", feedTypeId: line.feedTypeId })}
                      >
                        Count
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {view.sitter === undefined ? null : (
            <section className="flex flex-col gap-3" aria-labelledby="house">
              <h2 id="house" className="text-ink">
                House list
              </h2>
              <p className="text-density text-muted">
                {view.sitter.away} away, back {day(view.sitter.backOn)}.
                {chores.length === 0 ? "" : ` ${choresDone} of ${chores.length} done.`}
              </p>
              {chores.length === 0 ? (
                <p className="text-density text-muted">Nothing on today&rsquo;s list.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {chores.map((chore) => {
                    const facts = [SLOT_WORDS[chore.slot], chore.detail ?? undefined]
                      .filter((part) => part !== undefined && part !== "")
                      .join(" · ");
                    return (
                      <li key={chore.id}>
                        {/* The whole row is the label, so the target is the line
                            and not the box, as on the sitter's own page. */}
                        <label className="flex min-h-[4rem] cursor-pointer items-center gap-3 rounded-density border-2 border-rule bg-panel px-3 py-2">
                          <input
                            type="checkbox"
                            className="peer sr-only"
                            checked={chore.done}
                            disabled={saving}
                            onChange={() =>
                              run(
                                () => tickHouseChore({ id: chore.id, done: !chore.done }),
                                chore.done ? `${chore.title}: not done` : `${chore.title}: done`,
                                () => () => tickHouseChore({ id: chore.id, done: chore.done }),
                              )
                            }
                          />
                          <span aria-hidden className={tickBoxClass(chore.done)}>
                            {chore.done ? <Check aria-hidden size={16} weight="bold" /> : null}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span
                              className={
                                chore.done
                                  ? "text-density text-muted line-through"
                                  : "text-density font-semibold text-ink"
                              }
                            >
                              {chore.title}
                            </span>
                            <span className="text-sm text-muted">{facts}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {/* Last on the page: the odd day's jobs, one row, where his thumb is. */}
      <nav
        aria-label="More"
        className={full ? "grid grid-cols-2 gap-2 sm:grid-cols-4" : "grid grid-cols-3 gap-2"}
      >
        <Button
          block
          disabled={missing}
          why={"The tank could not be read. Try again above."}
          onClick={() => setSheet({ kind: "tank" })}
        >
          Tank
        </Button>
        <Link href="/breeder/groups" className={buttonClass("secondary", { block: true })}>
          Groups
        </Link>
        <Link href="/breeder/office" className={buttonClass("secondary", { block: true })}>
          Office
        </Link>
        {full ? (
          <form action={openFullApp} className="flex">
            <Button type="submit" block>
              Full app
            </Button>
          </form>
        ) : null}
      </nav>

      {counting === undefined ? null : (
        <CountSheet
          key={counting.feedTypeId}
          line={counting}
          pending={saving}
          onClose={() => setSheet(undefined)}
          onSave={(quantity) =>
            run(
              () => countFeed({ feedTypeId: counting.feedTypeId, quantity }),
              `${counting.name} counted: ${shelfAmount({ onHand: quantity, unit: counting.unit })}`,
              (id) => (id === undefined ? undefined : () => undoFeedCount({ id })),
            )
          }
        />
      )}

      {sheet?.kind === "tank" ? (
        <TankSheet
          tanks={view.tanks}
          straws={straws}
          pending={saving}
          onClose={() => setSheet(undefined)}
          onSave={(tank, inches, frost) =>
            run(
              () => logTankReading({ tank: tank.key, inches, frost }),
              `${tank.name}: ${inches} in saved`,
              (id) => (id === undefined ? undefined : () => undoTankReading({ id })),
            )
          }
        />
      ) : null}
    </AfterMount>
  );
}

/** One line for one or two animals; a list to open when it is a penful. */
function Holds({ holds }: { readonly holds: SimpleView["holds"] }) {
  const rows = (
    <ul className="flex flex-col gap-1">
      {holds.map((hold) => (
        <li key={hold.animalId} className="text-density text-ink">
          <span className="font-semibold">{hold.label}</span>
          <span className="text-muted">
            {" "}
            until {day(hold.clearsOn)}
            {hold.product === undefined ? "" : ` · ${hold.product}`}
          </span>
        </li>
      ))}
    </ul>
  );
  const title = (
    <span className="flex flex-wrap items-center gap-2">
      <StatusChip kind="withheld" label="Withdrawal" />
      <span className="text-density font-semibold text-ink">
        Do not sell or haul{holds.length > 3 ? `: ${holds.length} animals` : ""}
      </span>
    </span>
  );
  if (holds.length <= 3) {
    return (
      <div className="flex flex-col gap-2">
        {title}
        {rows}
      </div>
    );
  }
  return (
    <details>
      <summary className="flex min-h-target cursor-pointer items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action">
        {title}
      </summary>
      <div className="pt-2">{rows}</div>
    </details>
  );
}

function CountSheet({
  line,
  pending,
  onClose,
  onSave,
}: {
  readonly line: FeedShelfLine;
  readonly pending: boolean;
  readonly onClose: () => void;
  readonly onSave: (quantity: number) => void;
}) {
  const formId = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const unit = shelfUnit(line.unit);

  function save(event: FormEvent) {
    event.preventDefault();
    // A second tap or Enter while the first is on its way would count it twice (audit A28).
    if (pending) return;
    const quantity = Number(value);
    if (value.trim() === "" || !Number.isFinite(quantity) || quantity < 0) {
      setError("Enter how many are there now, zero or more, like 12.");
      return;
    }
    setError(undefined);
    onSave(quantity);
  }

  return (
    <Modal
      title={`Count ${line.name}`}
      description={`The app says ${shelfAmount(line)}. A count replaces that.`}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={pending}>
            Save count
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id={formId} onSubmit={save} className="flex flex-col gap-density" noValidate>
        <TextInput
          label="How many are there now?"
          hint={unit === "" ? "Zero is a real count." : `In ${unit}. Zero is a real count.`}
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          numeric
          value={value}
          onChange={(event) => setValue(event.target.value)}
          error={error}
          autoFocus
        />
      </form>
    </Modal>
  );
}

const ALERT_CHIP = {
  frost: { kind: "danger", label: "Frost" },
  low: { kind: "danger", label: "Low" },
  falling: { kind: "due", label: "Falling" },
} as const;

/** The same line the bull pickers draw: a search once the list is too long to scan. */
const STRAW_SEARCH_FROM = 8;

function TankSheet({
  tanks,
  straws,
  pending,
  onClose,
  onSave,
}: {
  readonly tanks: readonly SimpleTank[];
  readonly straws: readonly BreederStraw[];
  readonly pending: boolean;
  readonly onClose: () => void;
  readonly onSave: (tank: SimpleTank, inches: number, frost: boolean) => void;
}) {
  const formId = useId();
  const [key, setKey] = useState(tanks[0]?.key ?? "");
  const [inches, setInches] = useState("");
  const [frost, setFrost] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [find, setFind] = useState("");
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = straws.filter((straw) => {
    const text = `${straw.sireName} ${straw.where ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });

  function save(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const tank = tanks.find((candidate) => candidate.key === key);
    const depth = Number(inches);
    if (tank === undefined) return;
    if (inches.trim() === "" || !Number.isFinite(depth) || depth < 0 || depth > 60) {
      setError("Enter the depth in inches, from 0 to 60, like 6.5.");
      return;
    }
    setError(undefined);
    onSave(tank, depth, frost);
  }

  if (tanks.length === 0) {
    return (
      <Modal title="Semen tank" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
        <p className="text-density text-muted">
          No straws are in a tank, so there is no level to read.
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      title="Semen tank"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={pending}>
            Save reading
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <ul className="flex flex-col gap-3">
        {tanks.map((tank) => (
          <li key={tank.key} className="flex flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-density font-semibold text-ink">{tank.name}</span>
              {tank.alert === undefined ? null : (
                <StatusChip
                  kind={ALERT_CHIP[tank.alert].kind}
                  label={ALERT_CHIP[tank.alert].label}
                />
              )}
            </span>
            <span className="text-density tabular-nums text-ink">
              {tank.level === undefined || tank.readOn === undefined
                ? "No reading on record"
                : `${tank.level} on ${day(tank.readOn)}`}
            </span>
            <span className="text-sm text-muted">{tank.contents}</span>
          </li>
        ))}
      </ul>

      <form id={formId} onSubmit={save} className="flex flex-col gap-density" noValidate>
        {tanks.length < 2 ? null : (
          <Select
            label="Tank"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            options={tanks.map((tank) => ({ value: tank.key, label: tank.name }))}
          />
        )}
        <TextInput
          label="Depth today (inches)"
          hint="Off the dipstick, where the frost line stops."
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0"
          max="60"
          numeric
          value={inches}
          onChange={(event) => setInches(event.target.value)}
          error={error}
        />
        <Checkbox
          label="Frost or sweat on the outside of the tank"
          hint="A tank that frosts on the outside has lost its vacuum."
          checked={frost}
          onChange={(event) => setFrost(event.target.checked)}
        />
      </form>

      {straws.length === 0 ? null : (
        <details>
          <summary className="flex min-h-target cursor-pointer items-center text-density font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action">
            What is in it
          </summary>
          {straws.length < STRAW_SEARCH_FROM ? null : (
            <input
              type="search"
              aria-label="Find a bull"
              placeholder="Find a bull"
              value={find}
              onChange={(event) => setFind(event.target.value)}
              className="mt-2 min-h-target w-full rounded-density border border-rule bg-panel px-3 text-density text-ink"
            />
          )}
          {shown.length === 0 ? (
            <p className="pt-2 text-density text-muted">No bull matches that.</p>
          ) : (
            // Two lines a sire at 390 px: the name and the count, then where it sits (AI-R4).
            <ul className="flex flex-col divide-y divide-rule pt-1">
              {shown.map((straw) => (
                <li key={straw.id} className="flex flex-col py-2">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-density font-semibold text-ink">
                      {straw.sireName}
                    </span>
                    <span
                      className={`shrink-0 text-density tabular-nums ${straw.strawsOnHand === 0 ? "text-danger" : "text-ink"}`}
                    >
                      {straw.strawsOnHand === 0
                        ? "None left"
                        : `${straw.strawsOnHand} straw${straw.strawsOnHand === 1 ? "" : "s"}`}
                    </span>
                  </span>
                  {straw.where === undefined ? null : (
                    <span className="truncate text-sm text-muted">{straw.where}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </Modal>
  );
}
