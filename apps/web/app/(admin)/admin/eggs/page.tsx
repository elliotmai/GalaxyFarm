import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { AfterMount } from "@/lib/device-clock";
import { EggsBusinessScreen } from "@/app/(admin)/admin/eggs/_components/eggs-business-screen";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { eggPriceCents, listEggOrders, type EggOrder } from "@/lib/egg-order-store";

export const metadata = { title: "Eggs" };
export const dynamic = "force-dynamic";

/**
 * The eggs business (Eli, 2026-12-22): key numbers, then Orders, Customers,
 * Sales and the price. Orders come from the server (a stranger's name never
 * reaches a barn screen); the basket and sales come from the device's egg logs.
 */
export default async function AdminEggsBusinessPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/eggs");
  if (!can(actor, "records.write", new Date())) redirect("/admin");

  let orders: EggOrder[] = [];
  let priceCents = 0;
  let unavailable = false;
  try {
    [orders, priceCents] = await withDeadline(
      Promise.all([listEggOrders(actor.propertyId), eggPriceCents(actor.propertyId)]),
      "the egg orders",
    );
  } catch (error) {
    console.error("[eggs:business]", error);
    unavailable = true;
  }
  return (
    <AfterMount>
      <EggsBusinessScreen
        propertyId={actor.propertyId}
        orders={orders}
        priceCents={priceCents}
        unavailable={unavailable}
      />
    </AfterMount>
  );
}
