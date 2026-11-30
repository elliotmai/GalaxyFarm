import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { CustomersScreen } from "@/app/(admin)/admin/customers/_components/customers-screen";
import { currentActor } from "@/lib/auth";
import { customersBoard, type CustomersBoard } from "@/lib/customer-flow-store";
import { withDeadline } from "@/lib/deadline";

export const metadata = { title: "Customers" };
export const dynamic = "force-dynamic";

/**
 * Who to get in touch with, and putting customers in a group (spec §5.7).
 * Read on the server: accounts, asks and the contact log never reach a device.
 */
export default async function AdminCustomersPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/customers");
  const now = new Date();
  if (!can(actor, "records.write", now)) redirect("/admin");

  let board: CustomersBoard = { owners: [], groups: [], straws: [] };
  let unavailable = false;
  try {
    board = await withDeadline(customersBoard(actor.propertyId, now), "the customer list");
  } catch (error) {
    console.error("[customers:list]", error);
    unavailable = true;
  }

  return (
    <CustomersScreen
      board={board}
      mayMerge={can(actor, "users.manage", now)}
      unavailable={unavailable}
      now={now}
    />
  );
}
