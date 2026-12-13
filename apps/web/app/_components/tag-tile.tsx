import Link from "next/link";

import type { Animal, TaggedAnimal } from "@galaxy-farm/core";

import { EarTag } from "@/app/_components/ear-tag";
import type { OwnerSwatch } from "@/lib/owner-color";

/**
 * One animal in the herd grid (look K3): her ear tag, and the whole tag is
 * the way to her page.
 *
 * Our own herd goes by name, so her name is set first with her number small
 * under it. A customer's cow keeps her number first, and a band across the
 * bottom of the tag says whose she is, in that owner's color. When something
 * is up with her (a withdrawal, a calving due, a handful) a strip on the tag
 * says what.
 */

/** What is up with her, in a word or two, and how loud to say it. */
export interface TagStrip {
  readonly tone: "danger" | "action" | "neutral";
  readonly label: string;
}

const STRIP_TONE: Readonly<Record<TagStrip["tone"], string>> = {
  danger: "bg-danger text-panel",
  action: "bg-action text-action-ink",
  neutral: "bg-raised text-ink",
};

const BAND = "block w-full truncate px-1 py-0.5 text-xs font-semibold leading-4";

/** The strip's classes, for a tile that is not an ear tag but says the same thing the same way. */
export const stripClass = (tone: TagStrip["tone"]) => `${BAND} ${STRIP_TONE[tone]}`;

type TileAnimal = TaggedAnimal & Pick<Animal, "ownership">;

export function TagTile({
  animal,
  href,
  name,
  owner,
  strip,
}: {
  readonly animal: TileAnimal;
  readonly href: string;
  /** How she is said out loud: "Andromeda 6001A", "Waller Green 75". */
  readonly name: string;
  /** A customer's cow: the owner's last name and color, for the band. */
  readonly owner?: { readonly name: string; readonly swatch: OwnerSwatch } | undefined;
  readonly strip?: TagStrip | undefined;
}) {
  const theirs = animal.ownership === "client";
  const foot =
    owner === undefined && strip === undefined ? undefined : (
      <>
        {owner === undefined ? null : (
          <span
            data-owner-band
            className={BAND}
            style={{ backgroundColor: owner.swatch.bg, color: owner.swatch.ink }}
          >
            {owner.name}
          </span>
        )}
        {strip === undefined ? null : (
          <span data-tag-strip={strip.tone} className={stripClass(strip.tone)}>
            {strip.label}
          </span>
        )}
      </>
    );
  return (
    <Link
      href={href}
      // Everything written on the tag is in its name: her owner when her title does not say it, and the strip.
      aria-label={[
        name,
        owner === undefined || name.includes(owner.name) ? undefined : owner.name,
        strip?.label,
      ]
        .filter((part) => part !== undefined)
        .join(", ")}
      className="flex w-full rounded-density transition-transform duration-100 ease-out hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action active:scale-[0.97] motion-reduce:transition-none"
    >
      <EarTag
        animal={animal}
        lead={theirs ? undefined : animal.callName || animal.name}
        foot={foot}
      />
    </Link>
  );
}
