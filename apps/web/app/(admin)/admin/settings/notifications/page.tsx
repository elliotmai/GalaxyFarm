import { redirect } from "next/navigation";

import type { NotificationSetting } from "@galaxy-farm/core";

import { NotificationsScreen } from "@/app/(admin)/admin/settings/_components/notifications-screen";
import { SettingsFrame } from "@/app/(admin)/admin/settings/_components/settings-frame";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { settingsFor } from "@/lib/notification-prefs";
import { pushConfig } from "@/lib/notifier";
import { listDevices as listPushDevices, type PushDevice } from "@/lib/push-store";

export const metadata = { title: "Settings: Notifications" };

/**
 * Settings › Notifications (§6). Not capability-gated: these are a person's
 * own devices and their own preferences, so every member sees their own.
 */
export default async function SettingsNotificationsPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings/notifications");

  // Push needs two VAPID keys and a contact address on the server:
  // NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT. Make a pair
  // with `pnpm vapid:keys`; they go in .env.local for a laptop or the Netlify
  // environment for the deployed site. The reason push.reason gives (which one
  // is missing) is written in packages/infrastructure/push/src/vapid.ts. The
  // owner is only told that phone alerts are not switched on.
  const push = pushConfig();

  let pushDevices: readonly PushDevice[] = [];
  let settings: readonly NotificationSetting[] = [];
  let unavailable: string | undefined;
  try {
    [pushDevices, settings] = await withDeadline(
      Promise.all([listPushDevices(actor.id), settingsFor(actor.propertyId, actor.id)]),
      "your notification settings",
    );
  } catch (error) {
    console.error("[settings:notifications]", error);
    unavailable =
      "Could not reach the database, so your notification settings are not here. Everything else on this page is read from this device and is unaffected.";
  }

  return (
    <SettingsFrame title="Notifications">
      {unavailable === undefined ? (
        <NotificationsScreen
          actorId={actor.id}
          devices={pushDevices}
          settings={settings}
          {...(push.ok ? { publicKey: push.publicKey } : { pushUnavailable: true })}
        />
      ) : (
        <p className="text-sm text-danger">{unavailable}</p>
      )}
    </SettingsFrame>
  );
}
