import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { EggOrdersScreen } from "@/app/(admin)/admin/chickens/eggs/orders/_components/egg-orders-screen";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { listEggOrders, type EggOrder } from "@/lib/egg-order-store";

export const metadata = { title: "Egg orders" };
export const dynamic = "force-dynamic";

/** Egg orders from the public `/eggs` page and the ones typed in by hand. */
export default async function AdminEggOrdersPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/chickens/eggs/orders");
  if (!can(actor, "records.write", new Date())) redirect("/admin");

  let orders: EggOrder[] = [];
  let unavailable = false;
  try {
    orders = await withDeadline(listEggOrders(actor.propertyId), "the egg orders");
  } catch (error) {
    console.error("[eggs:list]", error);
    unavailable = true;
  }
  return <EggOrdersScreen orders={orders} unavailable={unavailable} />;
}
