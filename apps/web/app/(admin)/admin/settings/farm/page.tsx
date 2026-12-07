import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import { SettingsFrame } from "@/app/(admin)/admin/settings/_components/settings-frame";
import { BrandingScreen } from "@/app/(admin)/admin/settings/_components/branding-screen";
import { PropertyScreen } from "@/app/(admin)/admin/settings/_components/property-screen";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Settings: Farm" };

/**
 * Settings › Farm: the farm's name (owners only, renames it for everyone) and
 * the place itself. Members see the place; the name form is absent for them.
 */
export default async function SettingsFarmPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings/farm");

  const mayManageBranding = can(actor, "branding.manage", new Date());

  return (
    <SettingsFrame title="Farm">
      {mayManageBranding ? (
        <BrandingScreen propertyId={actor.propertyId} actorId={actor.id} />
      ) : null}
      <PropertyScreen propertyId={actor.propertyId} actorId={actor.id} />
    </SettingsFrame>
  );
}
