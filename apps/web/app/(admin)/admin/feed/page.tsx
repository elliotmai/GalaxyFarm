import { redirect } from "next/navigation";

import { FeedScreen } from "@/app/(admin)/admin/feed/_components/feed-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Feed" };

export default async function AdminFeedPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/feed");

  // The segment is read from the hash on the client (`view=plan`).
  return <FeedScreen propertyId={actor.propertyId} actorId={actor.id} />;
}
