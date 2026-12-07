import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { ConnectedAppsScreen } from "@/app/(admin)/admin/settings/_components/connected-apps-screen";
import { SettingsFrame } from "@/app/(admin)/admin/settings/_components/settings-frame";
import { listApiTokens, type ApiToken } from "@/lib/api-token-store";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";

export const metadata = { title: "Settings: Connected apps" };

/** Settings › Connected apps (§4.3). Owners only (`integrations.manage`). */
export default async function SettingsAppsPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings/apps");

  if (!can(actor, "integrations.manage", new Date())) redirect("/admin/settings");

  let tokens: readonly ApiToken[] = [];
  let unavailable: string | undefined;
  try {
    tokens = await withDeadline(listApiTokens(actor.propertyId), "the connected apps list");
  } catch (error) {
    console.error("[settings:apps]", error);
    unavailable =
      "Could not reach the database, so the list of connected apps is not here. Everything else on this page is read from this device and is unaffected.";
  }

  return (
    <SettingsFrame title="Connected apps">
      <ConnectedAppsScreen
        tokens={tokens}
        {...(unavailable === undefined ? {} : { unavailable })}
      />
    </SettingsFrame>
  );
}
