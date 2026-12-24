import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";
import { PageBody, PageHeader } from "@galaxy-farm/ui";

import { BuildStamp } from "@/app/_components/build-stamp";
import { SignOutButton } from "@/app/_components/sign-out-button";
import {
  SETTINGS_SECTIONS,
  SettingsIndex,
  settingsRowsFor,
} from "@/app/(admin)/admin/settings/_components/settings-index";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Settings" };

/**
 * Settings, as an index of rows (Visual audit, "Settings as an index, one page
 * each"). Each setting is its own page on its own address; this page reads no
 * database, so it opens at once whatever state the database is in.
 *
 * Old links named a tab: `/admin/settings?tab=people` (the shared-link form the
 * tabs used to honour) lands on that setting's page now.
 */
export default async function AdminSettingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings");

  const { tab } = await searchParams;
  const legacy = SETTINGS_SECTIONS.find((section) => section === tab);
  if (legacy !== undefined) redirect(`/admin/settings/${legacy}`);

  const now = new Date();
  const rows = settingsRowsFor({
    people: can(actor, "users.manage", now),
    devices: can(actor, "devices.manage", now),
    apps: can(actor, "integrations.manage", now),
  });

  return (
    <PageBody>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-density pt-density">
        <SettingsIndex rows={rows} />
        <SignOutButton />
        <BuildStamp />
      </div>
    </PageBody>
  );
}
