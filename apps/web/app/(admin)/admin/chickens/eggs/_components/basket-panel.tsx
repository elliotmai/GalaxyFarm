import { useState } from "react";

import { RowList } from "@/app/(admin)/admin/horses/_components/list-row";
import { Button, EmptyState, Section, TextInput, useToast } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import {
  eggDispositionSchema,
  eggLogSchema,
  soundEggs,
  type EggDisposition,
  type EggLog,
} from "@galaxy-farm/module-poultry";

import { todayInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";

/**
 * What is in the basket, and when it came in (redesign: the eggs basket list).
 *
 * A giving or a sale is recorded as a count, with no link to the collection it
 * came from, so there is no honest per-batch remainder. The basket is therefore
 * one count, and the list under it is the collections, day by day, newest
 * first. Nothing here is estimated.
 */

/** Days shown before the list stops; the full history is on the Log tab. */
const DAYS_SHOWN = 14;

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * "I have 30 on hand": say the real count and the difference is written as an
 * entry, so the basket matches and the history still adds up. Short of the
 * count it writes a collection (noted as a count correction); over it, a
 * "kept" entry. Nothing is edited or hidden.
 */
function SetCount({
  basket,
  propertyId,
  actorId,
}: {
  readonly basket: number;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { show } = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const logs = useMutations<EggLog>("eggLogs", "eggLogs", eggLogSchema, propertyId, actorId);
  const gone = useMutations<EggDisposition>(
    "eggDispositions",
    "eggDispositions",
    eggDispositionSchema,
    propertyId,
    actorId,
  );
  const target = text.trim() === "" ? undefined : Number(text);
  const valid = target !== undefined && Number.isInteger(target) && target >= 0;
  const diff = valid ? target - basket : 0;

  const undo = (wasLog: boolean, id: Ulid) =>
    // crud-guard: allow-unconfirmed — takes back the entry the toast's own tap wrote
    wasLog ? logs.remove(id, "Undone") : gone.remove(id, "Undone");

  async function save() {
    if (!valid || diff === 0) return;
    setBusy(true);
    try {
      const on = new Date(`${todayInput()}T12:00:00`);
      const result =
        diff > 0
          ? await logs.create({
              collectedOn: on,
              total: diff,
              breakdown: [],
              notes: "Count correction: set the eggs on hand",
            } as never)
          : await gone.create({
              disposedOn: on,
              quantity: -diff,
              kind: "kept",
              notes: "Count correction: set the eggs on hand",
            } as never);
      if (!result.ok) {
        show({ message: "Could not save the count", tone: "danger" });
        return;
      }
      show({
        message: `Basket set to ${target}`,
        tone: "success",
        action: {
          label: "Undo",
          // crud-guard: allow-unconfirmed — the Undo on the toast for a count just written
          onAct: () => void undo(diff > 0, result.value.id as Ulid),
        },
      });
      setText("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-40 flex-1">
        <TextInput
          label="Set how many are on hand"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          numeric
          value={text}
          hint={
            valid && diff !== 0
              ? `${Math.abs(diff)} ${diff > 0 ? "added" : "taken out"} to match.`
              : "Count what is really there and type it."
          }
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <Button
        variant="secondary"
        busy={busy}
        disabled={!valid || diff === 0}
        why={valid ? "That is already the count" : "Type a whole number"}
        onClick={() => void save()}
      >
        Set count
      </Button>
    </div>
  );
}

export function BasketPanel({
  logs,
  basket,
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly logs: readonly EggLog[];
  /** The count in the basket now, derived from the logs and the gone-out entries. */
  readonly basket: number;
}) {
  const byDay = new Map<string, { readonly date: Date; total: number; cracked: number }>();
  for (const log of logs) {
    const key = dayKey(log.collectedOn);
    const day = byDay.get(key) ?? { date: log.collectedOn, total: 0, cracked: 0 };
    day.total += log.total;
    // What stayed out of the basket (POULTRY-R2), said beside the day's count.
    day.cracked += log.total - soundEggs(log);
    byDay.set(key, day);
  }
  const days = [...byDay.values()].sort(
    (left, right) => right.date.getTime() - left.date.getTime(),
  );
  const shown = days.slice(0, DAYS_SHOWN);

  return (
    <Section title="In the basket">
      <p className="text-sm text-muted">
        {basket} egg{basket === 1 ? "" : "s"} now. An egg given or sold is not tied to the
        collection it came from, so the basket is one count, not a count per batch. Cracked eggs are
        left out of it.
      </p>
      <SetCount basket={basket} propertyId={propertyId} actorId={actorId} />
      {shown.length === 0 ? (
        <EmptyState
          title="No collections yet"
          detail="Count a basket on this tab and it is listed here by day."
        />
      ) : (
        <RowList label="Collected by day">
          {shown.map((day) => (
            <li
              key={dayKey(day.date)}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <span className="text-ink">
                {day.date.toLocaleDateString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </span>
              <span className="gf-numeric font-semibold text-ink">
                {day.total} egg{day.total === 1 ? "" : "s"}
                {day.cracked === 0 ? null : (
                  <span className="font-normal text-muted"> · {day.cracked} cracked</span>
                )}
              </span>
            </li>
          ))}
        </RowList>
      )}
      {days.length > DAYS_SHOWN ? (
        <p className="text-sm text-muted">
          Showing the last {DAYS_SHOWN} days of {days.length}. The full list is on the Log tab.
        </p>
      ) : null}
    </Section>
  );
}
