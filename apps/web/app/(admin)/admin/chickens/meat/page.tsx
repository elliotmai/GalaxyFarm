import { redirect } from "next/navigation";

import { MeatScreen } from "@/app/(admin)/admin/chickens/meat/_components/meat-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Meat birds" };

/**
 * `/admin/chickens/meat`: batches of meat birds (POULTRY-R15, R16, R17).
 *
 * The chick order, the days, the processor, the counts and the weights, with
 * the yield and the cost of a bird worked out from them.
 */
export default async function AdminChickensMeatPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/chickens/meat");

  return <MeatScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
