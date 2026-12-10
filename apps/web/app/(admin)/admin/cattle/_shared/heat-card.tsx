"use client";

import { Button, TextInput } from "@galaxy-farm/ui";
import type { LiveHeat } from "@galaxy-farm/module-cattle";

import { BullPicker } from "./bull-picker";
import type { BreederStraw } from "@/lib/breeder-store";
import type { Ulid } from "@galaxy-farm/core";

/**
 * The one heat sheet (redesign: pain 3), as the body of the bottom sheet that
 * opens when a tag is tapped (audit A1): the choices appear where the thumb
 * is, not under the last row of the grid. For one cow: what she is showing
 * (standing, patch, or nothing), the breed-by time (twelve hours after she
 * was first seen), the three things a person does ("Seen standing", "Heat
 * patch rubbed", "Bred her"), the time of it, and the bull picker when "Bred
 * her" is chosen. The sheet's title names her.
 *
 * "Bred her" with no bull stays as it is: the picker's "Mark bred" needs no
 * straw. Plain props: the caller reads the records and does the writes.
 */

export interface HeatCardCow {
  readonly id: Ulid;
  /** The cow's name as the farm says it, for the title and the picker. */
  readonly label: string;
  readonly ownerId?: Ulid | undefined;
  /** Her owner's name, for the picker's "Bob Waller's straws". */
  readonly ownerName?: string | undefined;
}

export interface HeatCardProps {
  readonly cow: HeatCardCow;
  /** What she is showing now, from `openHeat`; undefined when she is not in heat. */
  readonly signs: LiveHeat | undefined;
  /** The bull planned for her, if any. */
  readonly planned?:
    { readonly strawId?: string | undefined; readonly sire?: string | undefined } | undefined;
  readonly tank: readonly BreederStraw[];
  readonly busy: boolean;
  /** The time of the sign or the breeding, datetime-local. Blank means now. */
  readonly when: string;
  readonly onWhen: (value: string) => void;
  readonly choosing: boolean;
  readonly onChoose: () => void;
  readonly onCancelChoose: () => void;
  readonly onHeat: (kind: "standing" | "patch") => void;
  readonly onBred: (choice: { strawId?: string; note?: string }) => void;
}

/** The breed-by time: twelve hours after she was first seen. */
export function breedBy(signs: LiveHeat): Date {
  return new Date(signs.first.getTime() + 12 * 3600_000);
}

export function HeatCard({
  cow,
  signs,
  planned,
  tank,
  busy,
  when,
  onWhen,
  choosing,
  onChoose,
  onCancelChoose,
  onHeat,
  onBred,
}: HeatCardProps) {
  const sign =
    signs === undefined
      ? "Not in heat"
      : signs.standing
        ? `Standing since ${formatClock(signs.first)}`
        : `Heat patch rubbed ${formatClock(signs.first)}`;

  return (
    <div className="flex flex-col gap-density">
      <p className="text-sm text-ink">
        {sign}
        {signs === undefined ? null : <> · breed by {formatClock(breedBy(signs))}</>}
      </p>
      {choosing ? null : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button variant="primary" block busy={busy} onClick={() => onHeat("standing")}>
            Seen standing
          </Button>
          <Button block disabled={busy} onClick={() => onHeat("patch")}>
            Heat patch rubbed
          </Button>
          <Button block disabled={busy} onClick={onChoose}>
            Bred her
          </Button>
        </div>
      )}
      <TextInput
        label="When"
        hint="Leave blank for right now."
        type="datetime-local"
        value={when}
        onChange={(event) => onWhen(event.target.value)}
      />
      {choosing ? (
        <BullPicker
          cow={{
            id: cow.id,
            label: cow.label,
            ...(cow.ownerId === undefined ? {} : { ownerId: cow.ownerId }),
            ...(cow.ownerName === undefined ? {} : { ownerName: cow.ownerName }),
            strawId: planned?.strawId,
            sire: planned?.sire,
          }}
          tank={tank}
          mode="breed"
          pending={busy}
          onSubmit={onBred}
          onCancel={onCancelChoose}
        />
      ) : null}
    </div>
  );
}

function formatClock(date: Date): string {
  return date.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}
