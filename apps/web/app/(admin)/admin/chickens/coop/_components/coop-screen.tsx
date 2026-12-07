"use client";

import { useMemo, useState } from "react";

import {
  Button,
  Callout,
  EmptyState,
  PageBody,
  PageHeader,
  StatusChip,
  SkeletonScreen,
  Tabs,
} from "@galaxy-farm/ui";
import {
  doorWords,
  hensNow,
  readerStatus,
  signalWord,
  type CoopEvent,
  type CoopSnapshot,
  type CoopTag,
  type DoorReading,
  type HenNow,
  type ReaderStatus,
} from "@galaxy-farm/module-poultry";

import {
  ago,
  clock,
  eventWords,
  readerName,
  whereWords,
} from "@/app/(admin)/admin/chickens/coop/_components/coop-format";
import { HenSheet } from "@/app/(admin)/admin/chickens/coop/_components/hen-sheet";
import { TagEditor } from "@/app/(admin)/admin/chickens/coop/_components/tag-editor";
import { useCoop } from "@/app/(admin)/admin/chickens/coop/_components/use-coop";
import { useDoor } from "@/app/(admin)/admin/chickens/coop/_components/use-door";

/**
 * The coop, as its RFID readers see it (spec §5.4 "Coop readers").
 *
 * The drawing at the top is the coop itself — the pop door and the four nest
 * boxes — with whoever is on each nest right now written in it, because "who
 * is laying" is the question somebody walking up with a basket is asking.
 * Below it, every hen with where she probably is, what the readers saw, the
 * tag list, and the readers' own health.
 *
 * Nothing here is stored in this app. It is Hive's record, read live.
 */

const TABS = [
  { id: "hens", label: "Hens" },
  { id: "activity", label: "Activity" },
  { id: "tags", label: "Tags" },
  { id: "readers", label: "Readers" },
] as const;

export function CoopScreen({ canEdit }: { readonly canEdit: boolean }) {
  const { state, refresh } = useCoop();
  const door = useDoor(state);

  if (state.status === "loading") return <SkeletonScreen title="Coop" stats={0} rows={5} />;

  if (state.status === "not-connected") {
    return (
      <PageBody>
        <PageHeader eyebrow="Chickens" title="Coop" />
        <EmptyState
          title="The coop readers aren't connected"
          detail="The RFID readers in the coop report to Hive. Add Hive's coop login as HIVE_COOP_DATABASE_URL in the site's settings and they show up here."
        />
      </PageBody>
    );
  }

  const snapshot = state.status === "ready" ? state.snapshot : state.last;
  return (
    <PageBody>
      {state.status === "unreachable" ? (
        <Callout
          tone="danger"
          title="Hive isn't answering"
          actions={
            <Button variant="secondary" onClick={() => void refresh()}>
              Try again
            </Button>
          }
        >
          {snapshot === undefined
            ? "The coop readings come from Hive. Nothing has loaded yet."
            : `Showing what the readers said at ${clock(snapshot.readAt)}.`}
        </Callout>
      ) : null}
      {snapshot === undefined ? (
        <PageHeader eyebrow="Chickens" title="Coop" />
      ) : (
        <CoopView snapshot={snapshot} canEdit={canEdit} onSaved={refresh} door={door} />
      )}
    </PageBody>
  );
}

function CoopView({
  snapshot,
  canEdit,
  onSaved,
  door,
}: {
  readonly snapshot: CoopSnapshot;
  readonly canEdit: boolean;
  readonly onSaved: () => Promise<void>;
  readonly door: { readonly reading: DoorReading | undefined; readonly live: boolean };
}) {
  const now = snapshot.readAt;
  const hens = useMemo(() => hensNow(snapshot, now), [snapshot, now]);
  const readers = useMemo(() => readerStatus(snapshot, now), [snapshot, now]);
  const tagsByNumber = useMemo(
    () => new Map(snapshot.tags.map((tag) => [tag.tag, tag])),
    [snapshot.tags],
  );
  const [openHen, setOpenHen] = useState<string | undefined>();
  const [editing, setEditing] = useState<CoopTag | "new" | undefined>();

  const count = (state: HenNow["where"]["state"]) =>
    hens.filter((hen) => hen.where.state === state).length;
  const troubled = readers.filter((status) => status.health !== "ok");
  const sitsToday = hens.reduce((total, hen) => total + hen.sitsToday, 0);
  const hen = hens.find((candidate) => candidate.tag.tag === openHen);

  return (
    <>
      <PageHeader
        eyebrow="Chickens"
        title="Coop"
        subtitle={
          // A node, not a string: the line is facts, and a long string turns
          // into the "?" explanation toggle.
          <span>
            {hens.length === 0
              ? `Updated ${clock(now)}`
              : [
                  count("nest") > 0 ? `${count("nest")} on a nest` : undefined,
                  `${count("in")} probably in`,
                  `${count("out")} probably out`,
                  sitsToday > 0 ? `${sitsToday} long nest sits today` : undefined,
                  `updated ${clock(now)}`,
                ]
                  .filter((part) => part !== undefined)
                  .join(" · ")}
          </span>
        }
      />

      {troubled.length > 0 ? (
        <Callout tone="danger" title={readerTrouble(troubled)}>
          Hens that pass it aren't being counted, so where they are may be wrong.
        </Callout>
      ) : null}

      {/* Live from Hive when it answers; the last reading kept here otherwise. */}
      <p className="text-sm text-muted">
        Pop door:{" "}
        <span className="font-semibold text-ink">{doorWords(door.reading, new Date())}</span>
        {door.live ? "" : " · last stored reading"}
      </p>

      <CoopDrawing hens={hens} readers={readers} />

      <Tabs label="Coop" tabs={TABS}>
        {(active) =>
          active === "hens" ? (
            <HensPanel
              hens={hens}
              now={now}
              canEdit={canEdit}
              onOpen={setOpenHen}
              onAddTag={() => setEditing("new")}
            />
          ) : active === "activity" ? (
            <ActivityPanel events={snapshot.events} tags={tagsByNumber} now={now} />
          ) : active === "tags" ? (
            <TagsPanel tags={snapshot.tags} canEdit={canEdit} onEdit={setEditing} />
          ) : (
            <ReadersPanel readers={readers} now={now} />
          )
        }
      </Tabs>

      {hen === undefined ? null : (
        <HenSheet
          hen={hen}
          events={snapshot.events}
          now={now}
          canEdit={canEdit}
          onEdit={() => setEditing(hen.tag)}
          onClose={() => setOpenHen(undefined)}
        />
      )}
      {editing === undefined ? null : (
        <TagEditor
          tag={editing === "new" ? undefined : editing}
          taken={snapshot.tags.map((tag) => tag.tag)}
          onClose={() => setEditing(undefined)}
          onSaved={async () => {
            setEditing(undefined);
            await onSaved();
          }}
        />
      )}
    </>
  );
}

function readerTrouble(troubled: readonly ReaderStatus[]): string {
  const first = troubled[0];
  if (troubled.length > 1 || first === undefined) {
    return `${troubled.length} readers need a look`;
  }
  const name = readerName(first.reader.name);
  const where = name === "the door" ? "The door reader" : `The ${name} reader`;
  switch (first.health) {
    case "restarting":
      return `${where} restarted ${first.restartsLastHour} times in the last hour`;
    case "quiet":
      return `${where} hasn't reported in over a day`;
    default:
      return `${where} has never reported`;
  }
}

/**
 * The coop, drawn: the pop door on the left, the nest boxes in a row.
 *
 * A nest shows the hen on it, or that it is empty, or — if its reader is in
 * trouble — that it cannot say. The door shows how many are probably out,
 * since that is the number that matters at dusk.
 */
function CoopDrawing({
  hens,
  readers,
}: {
  readonly hens: readonly HenNow[];
  readonly readers: readonly ReaderStatus[];
}) {
  const nests = readers.filter((status) => status.reader.role === "nest");
  const door = readers.find((status) => status.reader.role === "door");
  const out = hens.filter((hen) => hen.where.state === "out");

  return (
    <figure
      aria-label="The coop now"
      className="grid grid-cols-[minmax(5.5rem,auto)_1fr] gap-2 rounded-density border border-rule bg-panel p-2"
    >
      <div
        className={[
          "flex flex-col justify-end gap-1 rounded-t-[2.5rem] rounded-b-md border-2 border-dashed px-3 pb-3 pt-6",
          door?.health === "ok" ? "border-edge" : "border-danger",
        ].join(" ")}
      >
        <span className="text-sm font-semibold text-ink">Door</span>
        <span className="text-sm text-muted">
          {out.length === 0 ? "None out" : `${out.length} probably out`}
        </span>
      </div>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {nests.map((status) => {
          const sitting = hens.filter(
            (hen) => hen.where.state === "nest" && hen.where.reader === status.reader.name,
          );
          return (
            <li
              key={status.reader.name}
              className={[
                "flex min-h-[5.5rem] flex-col justify-between gap-1 rounded-md border-t-2 bg-raised px-3 py-2",
                sitting.length > 0
                  ? "border-brass"
                  : status.health === "ok"
                    ? "border-edge"
                    : "border-danger",
              ].join(" ")}
            >
              <span className="text-sm text-muted">{readerName(status.reader.name)}</span>
              {sitting.length > 0 ? (
                <span className="font-heading text-density font-semibold text-ink">
                  {sitting.map((hen) => hen.name).join(", ")}
                </span>
              ) : (
                <span className="text-sm text-muted">
                  {status.health === "ok" ? "Empty" : "Reader needs a look"}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

const WHERE_KIND = { nest: "info", in: "neutral", out: "neutral", unknown: "neutral" } as const;

function HensPanel({
  hens,
  now,
  canEdit,
  onOpen,
  onAddTag,
}: {
  readonly hens: readonly HenNow[];
  readonly now: Date;
  readonly canEdit: boolean;
  readonly onOpen: (tag: string) => void;
  readonly onAddTag: () => void;
}) {
  if (hens.length === 0) {
    return (
      <EmptyState
        title="No tags yet"
        detail="Put a band or disk on a hen and add its number here, and the readers will follow her."
        action={
          canEdit ? (
            <Button variant="primary" onClick={onAddTag}>
              Add a tag
            </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
      {hens.map((hen) => (
        <li key={hen.tag.tag}>
          <button
            type="button"
            onClick={() => onOpen(hen.tag.tag)}
            className="flex w-full flex-wrap items-center justify-between gap-2 px-density py-3 text-left hover:bg-raised focus-visible:bg-raised"
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold text-ink">{hen.name}</span>
              <span className="text-sm text-muted">
                {hen.lastSeenAt === null
                  ? "No reader has seen her this week"
                  : `Last read ${ago(hen.lastSeenAt, now)}`}
                {hen.sitsToday > 0
                  ? `, ${hen.sitsToday} long nest ${hen.sitsToday === 1 ? "sit" : "sits"} today`
                  : ""}
              </span>
            </span>
            <StatusChip
              kind={WHERE_KIND[hen.where.state]}
              label={
                hen.where.state === "nest"
                  ? `On ${readerName(hen.where.reader)}`
                  : whereWords(hen.where)
              }
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

function ActivityPanel({
  events,
  tags,
  now,
}: {
  readonly events: readonly CoopEvent[];
  readonly tags: ReadonlyMap<string, CoopTag>;
  readonly now: Date;
}) {
  const [showRestarts, setShowRestarts] = useState(false);
  const shown = events.filter((event) => showRestarts || event.kind !== "boot").slice(0, 100);
  const restarts = events.filter((event) => event.kind === "boot").length;

  return (
    <div className="flex flex-col gap-density">
      {restarts > 0 ? (
        <div>
          <Button variant="ghost" onClick={() => setShowRestarts((value) => !value)}>
            {showRestarts ? "Hide reader restarts" : `Show reader restarts (${restarts})`}
          </Button>
        </div>
      ) : null}
      {shown.length === 0 ? (
        <EmptyState
          title="Nothing read this week"
          detail="When a hen walks through the door or sits on a nest, it shows up here within half a minute."
        />
      ) : (
        <ol className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
          {shown.map((event) => (
            <li
              key={event.id}
              className="flex items-baseline justify-between gap-3 px-density py-2"
            >
              <span className={event.kind === "boot" ? "text-sm text-muted" : "text-ink"}>
                {eventWords(event, tags)}
              </span>
              <time
                dateTime={event.firstAt.toISOString()}
                title={event.firstAt.toLocaleString("en-US")}
                className="gf-numeric shrink-0 text-sm text-muted"
              >
                {now.getTime() - event.firstAt.getTime() < 12 * 3_600_000
                  ? clock(event.firstAt)
                  : event.firstAt.toLocaleDateString("en-US", { weekday: "short" }) +
                    " " +
                    clock(event.firstAt)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function TagsPanel({
  tags,
  canEdit,
  onEdit,
}: {
  readonly tags: readonly CoopTag[];
  readonly canEdit: boolean;
  readonly onEdit: (tag: CoopTag | "new") => void;
}) {
  const sorted = [...tags].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) || (a.label ?? a.tag).localeCompare(b.label ?? b.tag),
  );
  return (
    <div className="flex flex-col gap-density">
      {canEdit ? (
        <div>
          <Button variant="primary" onClick={() => onEdit("new")}>
            Add a tag
          </Button>
        </div>
      ) : null}
      {sorted.length === 0 ? (
        <EmptyState title="No tags yet" detail="Add the number printed on a band or disk." />
      ) : (
        <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
          {sorted.map((tag) => (
            <li
              key={tag.tag}
              className="flex flex-wrap items-center justify-between gap-2 px-density py-3"
            >
              <span className="flex min-w-0 flex-col">
                <span
                  className={tag.active ? "font-semibold text-ink" : "font-semibold text-muted"}
                >
                  {tag.hen ?? "Not on a hen"}
                </span>
                <span className="gf-numeric text-sm text-muted">
                  {[tag.label, `${tag.kind === "disk" ? "Disk" : "Band"} ${tag.tag}`]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {tag.active ? null : <StatusChip kind="neutral" label="Retired" />}
                {canEdit ? (
                  <Button variant="secondary" onClick={() => onEdit(tag)}>
                    Edit
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const HEALTH_KIND = { ok: "done", quiet: "due", restarting: "due", never: "overdue" } as const;

const HEALTH_WORDS = {
  ok: "Working",
  quiet: "Quiet for a day",
  restarting: "Restarting",
  never: "Never reported",
} as const;

function ReadersPanel({
  readers,
  now,
}: {
  readonly readers: readonly ReaderStatus[];
  readonly now: Date;
}) {
  if (readers.length === 0) {
    return (
      <EmptyState title="No readers" detail="Readers appear once they first report to Hive." />
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
      {readers.map(({ reader, health, restartsLastHour }) => (
        <li
          key={reader.name}
          className="flex flex-wrap items-center justify-between gap-2 px-density py-3"
        >
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold text-ink">
              {reader.role === "door" ? "Door" : readerName(reader.name)}
            </span>
            <span className="text-sm text-muted">
              {reader.lastSeenAt === null
                ? "Has not reported yet"
                : `Heard ${ago(reader.lastSeenAt, now)}, ${signalWord(reader.lastRssi)}`}
              {restartsLastHour > 0
                ? `, restarted ${restartsLastHour} ${restartsLastHour === 1 ? "time" : "times"} this hour`
                : ""}
            </span>
          </span>
          <StatusChip kind={HEALTH_KIND[health]} label={HEALTH_WORDS[health]} />
        </li>
      ))}
    </ul>
  );
}
