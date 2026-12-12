import Link from "next/link";
import { Tag } from "@phosphor-icons/react/dist/ssr";

import type { AnimalLabel } from "@galaxy-farm/core";
import { OFFICIAL_TAG_MONTHS, type OfficialTagOwed } from "@galaxy-farm/module-cattle";

import type { Need } from "@/app/(admin)/admin/_components/needs-you";
import { animalHref } from "@/lib/animal-slug";

/**
 * Cattle the federal rule reaches with no official eartag on file (CATTLE-R8,
 * AI-R23): one row on "Needs you", however many there are. One animal goes
 * straight to her papers; several open a list of them here, each a link to
 * hers. The row goes when the numbers are written down.
 */

/** Her page, opened on the view that holds her official ID. */
function papersHref(owed: OfficialTagOwed): string {
  return `${animalHref(owed.animal)}#papers`;
}

function Who({
  owed,
  label,
}: {
  readonly owed: readonly OfficialTagOwed[];
  readonly label: AnimalLabel;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">
        Intact cattle {OFFICIAL_TAG_MONTHS} months or older, and anything shown, need an official
        eartag to cross a state line. Write each number on her page.
      </p>
      <ul className="flex flex-col divide-y divide-rule">
        {owed.map((entry) => (
          <li key={entry.animal.id}>
            <Link
              href={papersHref(entry)}
              className="flex min-h-target items-center justify-between gap-3 text-ink hover:text-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
            >
              <span className="min-w-0 truncate font-semibold">{label(entry.animal)}</span>
              <span className="shrink-0 text-sm text-muted">
                {entry.reason === "shown"
                  ? "On the show string"
                  : `Intact, ${OFFICIAL_TAG_MONTHS} months or older`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function officialTagNeed(
  owed: readonly OfficialTagOwed[],
  label: AnimalLabel,
): Need | undefined {
  const [first] = owed;
  if (first === undefined) return undefined;

  if (owed.length === 1) {
    return {
      key: "official-tags",
      kind: "withheld",
      icon: Tag,
      title: `${label(first.animal)} has no official eartag on file`,
      line: "Needed to cross a state line",
      action: "Add it",
      href: papersHref(first),
    };
  }

  return {
    key: "official-tags",
    kind: "withheld",
    icon: Tag,
    title: `${owed.length} cattle have no official eartag on file`,
    line: "Needed to cross a state line",
    action: "See who",
    detail: <Who owed={owed} label={label} />,
  };
}
