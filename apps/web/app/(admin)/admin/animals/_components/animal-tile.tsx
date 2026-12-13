import Link from "next/link";

import { AnimalFace } from "@galaxy-farm/ui";
import type { Animal } from "@galaxy-farm/core";

import type { AnimalEntry } from "@/app/(admin)/admin/animals/_components/animal-entries";
import { stripFor } from "@/app/(admin)/admin/cattle/_components/herd-row";
import { TagTile, stripClass } from "@/app/_components/tag-tile";
import type { OwnerSwatch } from "@/lib/owner-color";

/**
 * One animal, or one flock, in the grid on the Animals pages (look K3).
 *
 * A cow is her ear tag, the same tile the cattle page draws. A horse, a dog,
 * a cat or a reptile is her face with her name under it. A flock has no face:
 * its head count stands where the face would. The whole tile is the way to
 * the animal's own page, and a strip along the bottom says what is up.
 */

export function AnimalTile({
  entry,
  cow,
  owner,
}: {
  readonly entry: AnimalEntry;
  /** The record behind a cattle entry, so she is drawn as her ear tag. */
  readonly cow?: Animal | undefined;
  /** A customer's cow: her owner's last name and color. */
  readonly owner?: { readonly name: string; readonly swatch: OwnerSwatch } | undefined;
}) {
  const strip =
    stripFor(entry.flag, entry.onFarm) ??
    // A flock has no flag of its own, so one that is no longer kept says so here.
    (entry.onFarm
      ? undefined
      : {
          tone: "neutral" as const,
          label: entry.status.charAt(0).toUpperCase() + entry.status.slice(1),
        });
  if (cow !== undefined) {
    return (
      <TagTile animal={cow} href={entry.href} name={entry.title} owner={owner} strip={strip} />
    );
  }

  // A flock's line opens with its head count: "18 birds".
  const [count, ...unit] = (entry.line.split(" · ")[0] ?? "").split(" ");
  return (
    <Link
      href={entry.href}
      aria-label={strip === undefined ? undefined : `${entry.title}, ${strip.label}`}
      className="flex w-full flex-col overflow-hidden rounded-density border border-rule bg-panel text-center text-ink transition-transform duration-100 ease-out hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action active:scale-[0.97] motion-reduce:transition-none"
    >
      <span className="flex flex-1 flex-col items-center justify-center gap-1.5 px-1.5 py-2">
        {entry.selectable ? (
          <AnimalFace {...(entry.face ?? { name: entry.title })} decorative size="md" />
        ) : (
          <span className="flex min-h-12 items-baseline gap-1 pt-2">
            <span className="gf-numeric font-heading text-2xl font-bold leading-none">{count}</span>
            <span className="text-xs text-muted">{unit.join(" ")}</span>
          </span>
        )}
        <span className="max-w-full text-sm font-semibold leading-tight [overflow-wrap:anywhere]">
          {entry.title}
        </span>
      </span>
      {strip === undefined ? null : (
        <span data-tag-strip={strip.tone} className={stripClass(strip.tone)}>
          {strip.label}
        </span>
      )}
    </Link>
  );
}
