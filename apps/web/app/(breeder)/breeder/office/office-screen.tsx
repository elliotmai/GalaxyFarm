import type { ReactNode } from "react";

import { OfficeDash } from "@/app/(breeder)/breeder/office/office-dash";
import { withDeadline } from "@/lib/deadline";
import { breederView, EMPTY_BREEDER_VIEW } from "@/lib/breeder-store";
import {
  EMPTY_OFFICE_VIEW,
  listNotes,
  officeView,
  readInk,
  type OfficeNote,
} from "@/lib/office-store";
import type { InkStroke } from "@/lib/office-ink";
import type { Ulid } from "@galaxy-farm/core";

/**
 * The ZNT office (spec §5.2), drawn to fit one tablet screen: the breeding
 * group, the whiteboard, and the stock room (tank, groups, hay, who is coming
 * and going) side by side. Read on the server each time. Shown on the
 * breeder's link at `/breeder/office` and on the paired office tablet at
 * `/kiosk/office`.
 */
export async function OfficeScreen({
  propertyId,
  leading,
  trailing,
}: {
  readonly propertyId: Ulid;
  /** The way back to the boards, on a barn screen. */
  readonly leading?: ReactNode;
  /** The clock and weather, on a barn screen. */
  readonly trailing?: ReactNode;
}) {
  const now = new Date();
  const [group, office, notes, ink] = await Promise.all([
    withDeadline(breederView(propertyId, now), "the breeding group").then(
      (view) => ({ view, unavailable: false }),
      (error: unknown) => {
        console.error("[office:group]", error);
        return { view: EMPTY_BREEDER_VIEW, unavailable: true };
      },
    ),
    withDeadline(officeView(propertyId, now), "the office").then(
      (view) => ({ view, unavailable: false }),
      (error: unknown) => {
        console.error("[office:view]", error);
        return { view: EMPTY_OFFICE_VIEW, unavailable: true };
      },
    ),
    withDeadline(listNotes(propertyId), "the board").then(
      (list) => ({ list, unavailable: false }),
      (error: unknown) => {
        console.error("[office:notes]", error);
        return { list: [] as OfficeNote[], unavailable: true };
      },
    ),
    // A drawing that will not load is an empty board, not a broken one.
    readInk(propertyId).catch((error: unknown) => {
      console.error("[office:ink]", error);
      return [] as InkStroke[];
    }),
  ]);

  return (
    <OfficeDash
      ink={ink}
      group={group.view}
      groupUnavailable={group.unavailable}
      office={office.view}
      officeUnavailable={office.unavailable}
      notes={notes.list}
      notesUnavailable={notes.unavailable}
      leading={leading}
      trailing={trailing}
    />
  );
}
