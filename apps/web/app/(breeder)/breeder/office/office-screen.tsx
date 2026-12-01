import { BreederScreen } from "@/app/(breeder)/breeder/_components/breeder-screen";
import { OfficePanel } from "@/app/(breeder)/breeder/office/office-panel";
import { withDeadline } from "@/lib/deadline";
import { breederView, EMPTY_BREEDER_VIEW } from "@/lib/breeder-store";
import { EMPTY_OFFICE_VIEW, listNotes, officeView, type OfficeNote } from "@/lib/office-store";
import type { Ulid } from "@galaxy-farm/core";

/**
 * The ZNT office (spec §5.2): the breeder's page on the left, the way he works
 * it, and the office on the right: the board, the tank, and who is coming and
 * going. Read on the server each time. Shown on the breeder's link at
 * `/breeder/office` and on the paired office tablet at `/kiosk/office`.
 */
export async function OfficeScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const now = new Date();
  const [group, office, notes] = await Promise.all([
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
  ]);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-density">
        <BreederScreen view={group.view} unavailable={group.unavailable} />
      </div>
      <OfficePanel
        office={office.view}
        officeUnavailable={office.unavailable}
        notes={notes.list}
        notesUnavailable={notes.unavailable}
      />
    </div>
  );
}
