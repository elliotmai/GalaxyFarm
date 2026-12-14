import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AppearanceSetting } from "@/app/(admin)/admin/settings/_components/appearance-setting";
import { SettingsFrame } from "@/app/(admin)/admin/settings/_components/settings-frame";
import { TodayFocusSetting } from "@/app/(admin)/admin/settings/_components/today-focus-setting";
import { ViewSetting } from "@/app/(admin)/admin/settings/_components/view-setting";
import { currentActor } from "@/lib/auth";
import { VIEW_COOKIE } from "@/lib/view-setting";
import { readSavedView } from "@/lib/view-store";

export const metadata = { title: "Settings: Display on this device" };

/**
 * Settings › Display on this device. Per-person and per-device: the Simple or
 * Full view, the appearance and what Today leads with. Above the tabs it used to sit, because every
 * person changes it for themselves.
 */
export default async function SettingsDisplayPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings/display");

  return (
    <SettingsFrame title="Display on this device">
      <ViewSetting
        initial={await readSavedView(actor.id, (await cookies()).get(VIEW_COOKIE)?.value)}
      />
      <AppearanceSetting />
      <TodayFocusSetting />
    </SettingsFrame>
  );
}
