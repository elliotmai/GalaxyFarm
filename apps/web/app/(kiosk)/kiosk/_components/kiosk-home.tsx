"use client";

import { useMemo, useTransition } from "react";
import {
  AppWindow,
  CalendarDots,
  Chalkboard,
  Barn,
  Egg,
  Grains,
  HouseLine,
  ListChecks,
  SquaresFour,
  Tractor,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";

import { Button, Card, PageBody, StatusChip, useConfirmDelete, useToast } from "@galaxy-farm/ui";

import {
  choreProgress,
  dayKey,
  type Animal,
  type FeedingPlan,
  type Task,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import type { EggLog } from "@galaxy-farm/module-poultry";
import type { FeedType } from "@galaxy-farm/module-feed";

import { KioskHeader } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { unpairThisDevice } from "@/app/(kiosk)/kiosk/_actions";
import { forgetKept, useKeptTaps } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { useTodayChores } from "@/app/(kiosk)/kiosk/_components/use-today-chores";
import { feedRoomDay } from "@/lib/feed-room";
import { feedStatus, penStatus, type BoardStatus } from "@/lib/kiosk-board-status";
import { useRecords } from "@/lib/local/use-records";
import { KIOSK_BOARDS, type KioskBoardSlug } from "@/lib/kiosk-boards";
import { forgetShells } from "@/lib/shell-routes";
import { APP_SHELL_CACHE } from "@/lib/sw-contract";

/**
 * The board picker (spec §4.4).
 *
 * What a screen shows when it is not locked to one board — a large tile per board in
 * the spec's order, each carrying the one fact worth knowing before opening it.
 */
export function KioskHome({
  deviceName,
  propertyId,
  openApp = false,
}: {
  /** Set only for a paired barn screen — absent for an owner or member browsing `/kiosk` as themselves. */
  readonly deviceName?: string;
  readonly propertyId: Ulid;
  /**
   * A paired screen gets the farm app as one more door (the owner,
   * 2026-12-14: the barn tablet records everything, deletes too). Someone
   * signed in has "Back to app" in the masthead instead.
   */
  readonly openApp?: boolean;
}) {
  const status = useBoardStatus(propertyId);
  const today = useMemo(() => new Date(), []);

  return (
    <PageBody>
      <KioskHeader
        back={false}
        title={today.toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
        fact={deviceName === undefined ? "Pick a board." : `${deviceName} — pick a board.`}
      />

      <div className="gf-kiosk-board-picker grid grid-cols-2 gap-density md:grid-cols-3">
        {/* `prefetch` fetches each board whole rather than as far as its
            loading boundary — see `next.config.ts`. A handful of tiles on a screen that
            is powered on and then left alone, and the barn is the place most
            likely to be out of signal by the time one of them is pressed. */}
        {KIOSK_BOARDS.map((board) => {
          const line = status[board.slug];

          return (
            <Link
              key={board.slug}
              href={board.route}
              prefetch
              className="gf-kiosk-board-link block"
              data-board={board.slug}
            >
              <Card className="gf-kiosk-board-tile">
                <span className="gf-kiosk-board-glyph" aria-hidden="true">
                  <BoardGlyph slug={board.slug} />
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <h2>{board.label}</h2>
                  {line === undefined ? null : <StatusChip kind={line.kind} label={line.text} />}
                </span>
              </Card>
            </Link>
          );
        })}
        {openApp ? (
          <Link href="/admin" prefetch className="gf-kiosk-board-link block" data-board="app">
            <Card className="gf-kiosk-board-tile">
              <span className="gf-kiosk-board-glyph" aria-hidden="true">
                <AppWindow aria-hidden size="100%" weight="duotone" />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <h2>Farm app</h2>
                <span className="text-base text-muted">
                  Every record: herd, health, sales, more
                </span>
              </span>
            </Card>
          </Link>
        ) : null}
      </div>

      {deviceName === undefined ? null : (
        <div className="flex justify-center pt-density">
          <UnpairButton />
        </div>
      )}
    </PageBody>
  );
}

/**
 * One live line per board that has something to say, from this device's own
 * store — so the picker answers "is there anything to do?" before a tap.
 */
function useBoardStatus(propertyId: Ulid): Partial<Record<KioskBoardSlug, BoardStatus>> {
  const { entries, loading } = useTodayChores(propertyId);
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: eggLogs, loading: eggsLoading } = useRecords<EggLog>("eggLogs", query);
  const { records: zones, loading: zonesLoading } = useRecords<Zone>("zones", query);
  const { records: animals, loading: animalsLoading } = useRecords<Animal>("animals", query);
  const { records: assignments, loading: assignmentsLoading } = useRecords<ZoneAssignment>(
    "zoneAssignments",
    query,
  );
  const { records: plans, loading: plansLoading } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: feeds, loading: feedsLoading } = useRecords<FeedType>("feedTypes", query);
  const { records: tasks, loading: tasksLoading } = useRecords<Task>("tasks", query);
  const now = useMemo(() => new Date(), []);

  return useMemo(() => {
    const status: Partial<Record<KioskBoardSlug, BoardStatus>> = {};

    if (!zonesLoading && !animalsLoading && !assignmentsLoading) {
      const pens = penStatus({ zones, assignments, animals, now });
      if (pens !== undefined) status["pen-board"] = pens;
    }

    if (!plansLoading && !feedsLoading && !tasksLoading && !zonesLoading && !animalsLoading) {
      const feed = feedStatus(feedRoomDay({ plans, zones, feeds, animals, tasks, date: now }));
      if (feed !== undefined) status["feed-room"] = feed;
    }

    if (!loading && entries.length > 0) {
      const progress = choreProgress(entries);
      status.chores =
        progress.open === 0
          ? { kind: "done", text: "All done today" }
          : progress.overdue > 0
            ? { kind: "overdue", text: `${progress.open} to do · ${progress.overdue} late` }
            : { kind: "due", text: `${progress.open} to do` };
    }

    if (!eggsLoading) {
      const key = dayKey(new Date());
      const total = eggLogs
        .filter((log) => dayKey(log.collectedOn) === key)
        .reduce((sum, log) => sum + log.total, 0);
      status.eggs = { kind: "info", text: `${total} ${total === 1 ? "egg" : "eggs"} today` };
    }

    return status;
  }, [
    entries,
    loading,
    eggLogs,
    eggsLoading,
    zones,
    animals,
    assignments,
    plans,
    feeds,
    tasks,
    zonesLoading,
    animalsLoading,
    assignmentsLoading,
    plansLoading,
    feedsLoading,
    tasksLoading,
    now,
  ]);
}

const BOARD_GLYPHS: Readonly<Record<KioskBoardSlug, Icon>> = {
  "pen-board": SquaresFour,
  "feed-room": Grains,
  calendar: CalendarDots,
  chores: ListChecks,
  eggs: Egg,
  machines: Tractor,
  "program-day": Barn,
  housesitter: HouseLine,
  office: Chalkboard,
};

function BoardGlyph({ slug }: { readonly slug: KioskBoardSlug }) {
  const Glyph = BOARD_GLYPHS[slug];
  return <Glyph aria-hidden size="100%" weight="duotone" />;
}

/**
 * A screen taking itself out of service (spec §4.5's Elevated tier).
 *
 * One question, naming the action and what it costs, the same as anywhere
 * else in the app. No PIN: the owner ruled one out on the barn tablet
 * (2026-12-10, spec decision 99), and a screen unpaired by mistake is paired
 * again with a fresh code from Settings.
 */
function UnpairButton() {
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const [pending, startTransition] = useTransition();
  const waiting = useKeptTaps().kept.length;

  async function begin() {
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: "this screen",
      // Empty on purpose: the title reads "Unpair this screen?" and no
      // "kiosk device" in the middle of it.
      entity: "",
      action: "Unpair",
      dependents: [],
      consequence: `This screen stops syncing immediately and will not log eggs, complete chores, or move animals again until it is paired with a fresh code from Settings.${
        waiting === 0
          ? ""
          : ` ${waiting} ${waiting === 1 ? "tap" : "taps"} made with no signal ${waiting === 1 ? "has" : "have"} not been sent and will be lost.`
      }`,
    });
    if (!confirmed) return;

    startTransition(async () => {
      const result = await unpairThisDevice();
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      // What was kept for this screen goes with it: unsent taps, and the
      // boards held for opening with no signal.
      forgetKept();
      if ("caches" in window) {
        await caches
          .open(APP_SHELL_CACHE)
          .then(forgetShells)
          .catch(() => undefined);
      }
      window.location.assign("/kiosk/pair");
    });
  }

  return (
    <Button variant="ghost" disabled={pending} onClick={() => void begin()}>
      Unpair this screen
    </Button>
  );
}
