import { Suspense } from "react";
import { redirect } from "next/navigation";

import { isUlid } from "@galaxy-farm/core";

import { SheetScreen } from "@/app/(admin)/admin/cattle/group/_components/sheet-screen";
import { OURS } from "@/app/(admin)/admin/cattle/group/_components/sheet";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Breeding sheets" };

export default async function AdminCattleGroupSheetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await currentActor();
  if (actor === undefined) {
    // Back to the sheet that was asked for, not to the group: only ids pass.
    const { group, owner } = await searchParams;
    const query = new URLSearchParams();
    if (typeof group === "string" && isUlid(group)) query.set("group", group);
    if (typeof owner === "string" && (owner === OURS || isUlid(owner))) query.set("owner", owner);
    const asked = query.toString();
    redirect(
      `/login?next=${encodeURIComponent(`/admin/cattle/group/sheet${asked === "" ? "" : `?${asked}`}`)}`,
    );
  }

  // `?group=` names the group and `?owner=` one owner's drop-off in it, so the
  // owner's card links straight to their sheet. Ids only, never names.
  return (
    <Suspense>
      <SheetScreen propertyId={actor.propertyId} actorId={actor.id} />
    </Suspense>
  );
}
