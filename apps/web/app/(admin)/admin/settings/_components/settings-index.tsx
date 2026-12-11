import Link from "next/link";
import { CaretRight } from "@phosphor-icons/react/dist/ssr";

/**
 * The index of Settings: one row per setting, each opening its own page on its
 * own address (`/admin/settings/<section>`). Rows a person may not open are
 * not drawn, and the page behind each one checks the same capability again.
 */

export interface SettingsRowAccess {
  readonly people: boolean;
  readonly devices: boolean;
  readonly apps: boolean;
}

export const SETTINGS_SECTIONS = [
  "farm",
  "people",
  "devices",
  "apps",
  "notifications",
  "watch",
  "display",
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

interface Row {
  readonly href: string;
  readonly title: string;
  readonly detail: string;
}

export function settingsRowsFor(access: SettingsRowAccess): readonly Row[] {
  return [
    {
      href: "/admin/settings/farm",
      title: "Farm",
      detail: "The farm's name, the place, its zone and frost dates",
    },
    ...(access.people
      ? [
          {
            href: "/admin/settings/people",
            title: "People",
            detail: "Who can sign in, their role and when their access runs",
          },
        ]
      : []),
    ...(access.devices
      ? [
          {
            href: "/admin/settings/devices",
            title: "Kiosk devices",
            detail: "The barn screens paired to this farm, and the kiosk PIN",
          },
        ]
      : []),
    ...(access.apps
      ? [
          {
            href: "/admin/settings/apps",
            title: "Connected apps",
            detail: "Apps and assistants holding a token for this farm",
          },
        ]
      : []),
    {
      href: "/admin/settings/notifications",
      title: "Notifications",
      detail: "Which alerts reach your phone or browser",
    },
    {
      href: "/admin/settings/watch",
      title: "Calving watch",
      detail: "When the calving watch raises an alarm",
    },
    {
      href: "/admin/settings/display",
      title: "Display on this device",
      detail: "Appearance and what Today leads with, on this device only",
    },
    {
      href: "/admin/chores",
      title: "Chores and feeding",
      detail: "The repeating chores and who does them. Opens under Today",
    },
    {
      href: "/admin/settings/trash",
      title: "Trash",
      detail: "Deleted records you can still restore",
    },
  ];
}

export function SettingsIndex({ rows }: { readonly rows: readonly Row[] }) {
  return (
    <nav aria-label="Settings sections">
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.href}>
            <Link
              href={row.href}
              prefetch
              className="flex min-h-target items-center gap-3 rounded-density border border-rule bg-panel px-4 py-3 shadow-card transition-[transform,box-shadow] duration-150 ease-out hover:shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action active:scale-[0.98]"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-heading text-lg font-semibold leading-tight text-ink">
                  {row.title}
                </span>
                <span className="text-sm leading-snug text-muted">{row.detail}</span>
              </span>
              <CaretRight aria-hidden size={20} className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
