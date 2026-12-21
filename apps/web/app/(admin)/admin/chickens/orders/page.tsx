import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { AfterMount } from "@/lib/device-clock";
import { EggOrdersScreen } from "@/app/(admin)/admin/chickens/orders/_components/egg-orders-screen";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { eggPriceCents, listEggOrders, type EggOrder } from "@/lib/egg-order-store";

export const metadata = { title: "Egg orders" };
export const dynamic = "force-dynamic";

/**
 * Egg orders: what people asked for on the public page, plus ones typed in by
 * hand. Read on the server only; a stranger's name never reaches a barn screen.
 */
export default async function AdminEggOrdersPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/chickens/orders");
  const now = new Date();
  if (!can(actor, "records.write", now)) redirect("/admin");

  let orders: EggOrder[] = [];
  let priceCents = 0;
  let unavailable = false;
  try {
    [orders, priceCents] = await withDeadline(
      Promise.all([listEggOrders(actor.propertyId), eggPriceCents(actor.propertyId)]),
      "the egg orders",
    );
  } catch (error) {
    console.error("[eggs:orders]", error);
    unavailable = true;
  }
  return (
    <AfterMount>
      <EggOrdersScreen
        propertyId={actor.propertyId}
        actorId={actor.id}
        orders={orders}
        priceCents={priceCents}
        unavailable={unavailable}
      />
    </AfterMount>
  );
}
