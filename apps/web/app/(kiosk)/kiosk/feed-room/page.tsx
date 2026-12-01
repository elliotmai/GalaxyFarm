import { redirect } from "next/navigation";

import { FeedRoomScreen } from "@/app/(kiosk)/kiosk/feed-room/feed-room-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Feed room" };

export default async function KioskFeedRoomPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/kiosk/pair?next=/kiosk/feed-room");

  return <FeedRoomScreen propertyId={actor.propertyId} />;
}
