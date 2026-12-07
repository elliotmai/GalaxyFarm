"use client";

import { useMemo, useState, useTransition } from "react";
import {
  CalendarDots,
  Chalkboard,
  Barn,
  Egg,
  Grains,
  HouseLine,
  ListChecks,
  SquaresFour,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";

import {
  Button,
  Card,
  Modal,
  PageBody,
  StatusChip,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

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
import { checkKioskPin, unpairThisDevice } from "@/app/(kiosk)/kiosk/_actions";
import { useTodayChores } from "@/app/(kiosk)/kiosk/_components/use-today-chores";
import { feedRoomDay } from "@/lib/feed-room";
import { feedStatus, penStatus, type BoardStatus } from "@/lib/kiosk-board-status";
import { useRecords } from "@/lib/local/use-records";
import { KIOSK_BOARDS, type KioskBoardSlug } from "@/lib/kiosk-boards";

/**
 * The board picker (spec §4.4).
 *
 * What a screen shows when it is not locked to one board — a large tile per board in
 * the spec's order, each carrying the one fact worth knowing before opening it.
 */
export function KioskHome({
  deviceName,
  pinSet,
  propertyId,
}: {
  /** Set only for a paired barn screen — absent for an owner or member browsing `/kiosk` as themselves. */
  readonly deviceName?: string;
  readonly pinSet: boolean;
  readonly propertyId: Ulid;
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
      </div>

      {deviceName === undefined ? null : (
        <div className="flex justify-center pt-density">
          <UnpairButton pinSet={pinSet} />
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
 * Two gates, not one dialog with a PIN box baked in. `useConfirmDelete`
 * answers "do you mean it" — naming the action and its consequence, the same
 * as anywhere else in the app. The PIN is a second, separate step, checked on
 * the server rather than compared against a value this component would have
 * to be holding in the clear (see `checkKioskPin`'s doc comment).
 */
function UnpairButton({ pinSet }: { readonly pinSet: boolean }) {
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const [pending, startTransition] = useTransition();
  const [pinPrompt, setPinPrompt] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | undefined>();

  async function begin() {
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: "this screen",
      entity: "kiosk device",
      action: "Unpair",
      dependents: [],
      consequence:
        "This screen stops syncing immediately and will not log eggs, complete chores, or move animals again until it is paired with a fresh code from Settings.",
    });
    if (!confirmed) return;

    if (pinSet) {
      setPinPrompt(true);
      return;
    }

    finish();
  }

  function finish() {
    startTransition(async () => {
      const result = await unpairThisDevice();
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      window.location.assign("/kiosk/pair");
    });
  }

  async function submitPin() {
    setPinError(undefined);
    const correct = await checkKioskPin(pin);
    if (!correct) {
      setPinError("That is not the kiosk PIN.");
      return;
    }
    setPinPrompt(false);
    finish();
  }

  return (
    <>
      <Button variant="ghost" disabled={pending} onClick={() => void begin()}>
        Unpair this screen
      </Button>

      {pinPrompt ? (
        <Modal title="Enter the kiosk PIN" onClose={() => setPinPrompt(false)}>
          <div className="flex flex-col gap-density">
            <TextInput
              label="PIN"
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              error={pinError}
              onChange={(event) => setPin(event.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="primary" busy={pending} onClick={() => void submitPin()}>
                Unpair
              </Button>
              <Button onClick={() => setPinPrompt(false)}>Cancel</Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
